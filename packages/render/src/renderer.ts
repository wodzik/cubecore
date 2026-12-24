/**
 * CubeRenderer — a three.js view of a cubecore State.
 *
 * - Headless-first: no UI of its own; you drive it (setState / animate /
 *   showPosition) and style/build controls however you like.
 * - Renders on demand (nothing is drawn while nothing changes).
 * - Animation: see layers.ts — colours of the state BEFORE the move, its layer
 *   rotated by progress × angle.
 * - A 2x2 (`cubeSize: 2`): the same State, its corners drawn alone and
 *   pulled together — moves, masks, skins and the gyroscope as for a 3x3.
 * - Gyroscope-ready: `setOrientation(quaternion)` rotates the whole cube
 *   (e.g. from a smart cube's gyro), independently of the camera.
 */

import {
  BackSide,
  Color,
  FrontSide,
  Group,
  HemisphereLight,
  NeutralToneMapping,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  type Texture,
  Quaternion,
  Scene,
  Matrix4,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import {
  CUBIES,
  type CenterSpins,
  FACELETS,
  FACE_BASIS,
  type Mask,
  type Move,
  type State,
  type TurnArrow,
  advanceSpins,
  applyMove,
  colorAt,
  maskStateAt,
  solvedSpins,
  solvedState,
} from "@cubecore/core";
import { SKINS, type Skin, type Theme, hintColor, stickerColor, themed } from "@cubecore/skin";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { layerTurn, defaultDuration } from "./layers";
import { type AttachmentSet, buildAttachments, placeAttachments } from "./build/attachments";
import { type TileKit, tileKit } from "./build/tiles";
import { loadModel, readyModel } from "./build/models";
import { PLACEMENTS, stickerFaceOf } from "./pieceModels";
import { type BackView, backPosition, viewports } from "./viewports";
import { type ArrowStyle, ARROW_REACH, ARROW_SPEED, arrowCentre, buildArrows, disposeArrows, moveArrows } from "./arrows";
import { FIRST_FRAME_MS, smoothingStep } from "./smoothing";

export interface CameraOptions {
  /** Degrees above the horizon. */
  latitude: number;
  /** Degrees around the vertical axis (0 = looking at F, positive = towards R). */
  longitude: number;
  /** Distance from the centre in cubie units, or "auto" to fit the cube (and back stickers) in view. */
  distance: number | "auto";
  /** Vertical field of view, degrees. */
  fov: number;
}

export interface RendererOptions {
  skin?: Skin;
  /** Page theme the skin is adjusted for (skin.themes). Default "dark". */
  theme?: Theme;
  camera?: Partial<CameraOptions>;
  /** Drag with mouse/touch to orbit the camera. Default true. */
  dragToRotate?: boolean;
  /** Quarter-turn animation length in ms. Default 120. */
  quarterTurnMs?: number;
  /** Second view from the opposite side showing the hidden faces. Default "none". */
  backView?: BackView;
  /** 2: a 2x2 — only the corners of the state are drawn. Default 3. */
  cubeSize?: 2 | 3;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

interface Partial3 {
  move: Move;
  progress: number;
}

export class CubeRenderer {
  readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  /** Opposite the main camera — sees the three faces the main view hides. */
  private backCamera: PerspectiveCamera;
  private backView: BackView;
  private size = { w: 1, h: 1 };
  private root = new Group(); // gyroscope orientation applies here
  private cubieGroups: Group[] = [];
  private explode = 0;
  private cubeSize: 2 | 3;
  /** Meshes coloured as the sticker at each facelet position (a built-in tile, or a model's sticker-X meshes). */
  private paintTargets: Mesh[][] = [];
  /** Tile frame at each facelet position (z = 0 on the cubie face): where decals and features attach. */
  private anchors: Object3D[] = [];
  /** Height of the sticker surface above the anchors. */
  private surface: number | null = null;
  private hintMeshes: Mesh[] = [];
  private kit: TileKit | null = null;
  private attachments: AttachmentSet | null = null;
  /** Cubie group index holding each facelet position. */
  private cubieOfFacelet: number[] = [];
  private materials = new Map<string, MeshBasicMaterial | MeshStandardMaterial>();
  /** The skin as shown: the given one with its theme adjustments applied. */
  private skin: Skin;
  private baseSkin: Skin;
  private theme: Theme;
  private cam: CameraOptions;
  private state: State = solvedState();
  /** Centre spins, tracked through every move so a logo keeps its orientation. */
  private spins: CenterSpins = solvedSpins();
  private mask: Mask | null = null;
  private partial: Partial3 | null = null;
  private frameRequested = false;
  private resizeObserver: ResizeObserver;
  private queue: { move: Move; ms: number; resolve: () => void }[] = [];
  private active: { move: Move; ms: number; start: number; resolve: () => void } | null = null;
  private quarterMs: number;
  private disposed = false;
  /** Arrows were shown: the camera keeps room for them (so it doesn't jump each time they come and go). */
  private arrowRoom = false;
  private arrows: { arrows: TurnArrow[]; style: ArrowStyle; group: Group | null; key: string; since: number } | null = null;
  private targetOrientation = new Quaternion();
  /** Gyro smoothing's time constant (ms; 0 = snap) — see smoothing.ts. */
  private orientationTauMs = 0;
  /** The last frame of an ease in progress (null: none — the next starts afresh). */
  private orientationLastFrame: number | null = null;

  constructor(private readonly container: HTMLElement, options: RendererOptions = {}) {
    this.baseSkin = options.skin ?? SKINS.default;
    this.theme = options.theme ?? "dark";
    this.skin = themed(this.baseSkin, this.theme);
    this.quarterMs = options.quarterTurnMs ?? 120;
    this.cubeSize = options.cubeSize ?? 3;
    this.cam = { latitude: 30, longitude: 35, distance: "auto", fov: 34, ...options.camera };

    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    // Lit light colours (white, yellow) would clip to flat white under the lights; this rolls off
    // the highlights instead, so their shading (bevels, domes) still shows. Flat materials opt out.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio ?? 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    container.appendChild(this.canvas);

    this.camera = new PerspectiveCamera(this.cam.fov, 1, 0.1, 100);
    this.backCamera = new PerspectiveCamera(this.cam.fov, 1, 0.1, 100);
    this.backView = options.backView ?? "none";
    this.scene.add(new HemisphereLight(0xffffff, 0x444444, 2.2));
    const sun = new DirectionalLight(0xffffff, 1.4);
    sun.position.set(4, 8, 6);
    this.scene.add(sun);
    this.scene.add(this.root);

    this.build();
    this.applyCamera();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.setDrag(options.dragToRotate !== false);
    this.enableDrag();
  }

  // ─── public API ───

  /**
   * Show a state immediately (cancels running and queued animations). A
   * permutation can't say how centres are turned — pass `spins` (see
   * `spinsAfter`) when a logo's orientation matters; default: all upright.
   */
  setState(state: State, spins: CenterSpins = solvedSpins()): void {
    this.finishAll(false);
    this.state = new Uint8Array(state);
    this.spins = new Uint8Array(spins);
    this.partial = null;
    this.requestRender();
  }

  /** Show `state` with `move` part-way (0..1) — for scrubbing / time-accurate replay. */
  showPartial(state: State, move: Move | null, progress = 0, spins: CenterSpins = solvedSpins()): void {
    this.finishAll(false);
    this.state = new Uint8Array(state);
    this.spins = new Uint8Array(spins);
    this.partial = move && progress > 0 && progress < 1 ? { move, progress } : null;
    this.requestRender();
  }

  /**
   * Animate a move from the current state. When moves come faster than they
   * animate (smart cubes do), the running animation snaps to its end and any
   * backlog is applied instantly — only the newest move animates, so the
   * picture never lags behind the real cube. Awaiting each call instead plays
   * an algorithm move by move.
   */
  animate(move: Move, ms = defaultDuration(move, this.quarterMs)): Promise<void> {
    return new Promise((resolve) => {
      this.queue.push({ move, ms, resolve });
      // A newer move arrived: the running animation snaps to its end.
      if (this.active) this.completeActive();
      this.requestRender();
    });
  }

  get currentSpins(): CenterSpins {
    return new Uint8Array(this.spins);
  }

  get currentState(): State {
    return this.state;
  }

  setMask(mask: Mask | null): void {
    this.mask = mask;
    this.requestRender();
  }

  setSkin(skin: Skin): void {
    this.baseSkin = skin;
    this.skin = themed(skin, this.theme);
    this.build();
    this.applyCamera();
    this.requestRender();
  }

  /** Show a 2x2 or a 3x3 from now on (the state, mask and camera stay). */
  setCubeSize(size: 2 | 3): void {
    if (size === this.cubeSize) return;
    this.cubeSize = size;
    this.build();
    this.applyCamera();
    this.requestRender();
  }

  get currentCubeSize(): 2 | 3 {
    return this.cubeSize;
  }

  /** Pull the pieces apart to show their shapes: 0 = assembled, ~0.5 = well apart. */
  setExplode(amount: number): void {
    this.explode = Math.max(0, amount);
    this.requestRender();
  }

  setCamera(camera: Partial<CameraOptions>): void {
    this.cam = { ...this.cam, ...camera };
    this.applyCamera();
    this.requestRender();
  }

  /** Show the hidden faces in a second view: side by side, as a corner inset, or not at all. */
  setBackView(mode: BackView): void {
    this.backView = mode;
    this.applyCamera();
    this.requestRender();
  }

  /** Light or dark page: applies the skin's theme adjustments (masked greys, back stickers, background). */
  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.setSkin(this.baseSkin);
  }

  get cameraOptions(): CameraOptions {
    return { ...this.cam };
  }

  /**
   * Orientation of the whole cube, e.g. from a smart cube's gyroscope.
   * `smoothingMs`: the time constant it eases towards the target with, at any
   * frame rate (0 = snap; gyro ~70). Pass null to reset.
   */
  setOrientation(q: Quat | null, smoothingMs = 0): void {
    this.targetOrientation.set(q?.x ?? 0, q?.y ?? 0, q?.z ?? 0, q?.w ?? 1).normalize();
    this.orientationTauMs = Math.max(smoothingMs, 0);
    if (this.orientationTauMs === 0) {
      this.orientationLastFrame = null;
      this.root.quaternion.copy(this.targetOrientation);
      this.placeArrows();
    }
    this.requestRender();
  }

  /**
   * Arrows for the next turn (core `turnArrow` / a tracker's `nextTurn`): one
   * around each turning layer, on the side facing the camera — they follow
   * the gyro and camera drags. Null to hide.
   */
  setTurnArrows(arrows: readonly TurnArrow[] | null, style: ArrowStyle = {}): void {
    if (this.arrows?.group) disposeArrows(this.arrows.group);
    this.arrows = arrows?.length ? { arrows: [...arrows], style, group: null, key: "", since: performance.now() } : null;
    if (this.arrows && !this.arrowRoom) {
      this.arrowRoom = true;
      this.applyCamera(); // places the arrows too
    }
    this.placeArrows();
    this.requestRender();
  }

  /** The picture as it is now, drawn right away (e.g. a PNG data URL for an <img>). */
  snapshot(type = "image/png"): string {
    this.paint();
    this.draw();
    return this.canvas.toDataURL(type);
  }

  dispose(): void {
    this.disposed = true;
    if (this.arrows?.group) disposeArrows(this.arrows.group);
    this.resizeObserver.disconnect();
    this.finishAll(true);
    // Scene resources first, while the context is still there to free them in…
    for (const m of this.materials.values()) m.dispose();
    this.envMap?.dispose();
    this.kit?.dispose();
    this.attachments?.dispose();
    this.renderer.dispose();
    // …then give the WebGL context back now. dispose() alone leaves it alive
    // until garbage collection, and a page that mounts cubes as they scroll
    // into view soon passes the browser's limit (~16): "Too many active WebGL
    // contexts. Oldest context will be lost."
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ─── scene ───

  private material(color: string, hint: boolean, opacity = 1): MeshBasicMaterial | MeshStandardMaterial {
    // Tiles of a "plastic" skin are lit; hint stickers always stay flat (they're a see-through aid, not plastic).
    const finish = this.skin.stickers.finish;
    const lit = !hint && (this.skin.stickers.material === "plastic" || finish !== undefined);
    const roughness = finish === "matte" ? 1 : finish === "uv" ? 0.4 : (this.skin.stickers.roughness ?? 0.4);
    const key = `${color}|${hint}|${opacity}|${lit}|${roughness}|${finish ?? ""}`;
    let m = this.materials.get(key);
    if (!m) {
      if (lit && finish === "uv") {
        // UV coat: a clear glossy layer over the colour, reflecting the room — sharp highlights that move as you turn.
        m = new MeshPhysicalMaterial({
          color: new Color(color),
          emissive: new Color(color),
          emissiveIntensity: 0.3,
          roughness,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
          envMap: this.reflections(),
          envMapIntensity: 0.18,
        });
      } else if (lit) {
        // A little of the tile's own colour as emission keeps shaded faces from going muddy; the highlight stays.
        m = new MeshStandardMaterial({
          color: new Color(color),
          emissive: new Color(color),
          // …less on light colours (they don't go muddy), so their shading stays visible.
          emissiveIntensity: (finish === "matte" ? 0.45 : 0.32) * (1 - 0.6 * lightness(color)),
          roughness,
          metalness: 0,
        });
      } else {
        m = new MeshBasicMaterial({
          color: new Color(color),
          side: hint ? BackSide : FrontSide,
          transparent: hint,
          opacity: hint ? opacity : 1,
          depthWrite: !hint,
          toneMapped: false,
        });
      }
      this.materials.set(key, m);
    }
    return m;
  }

  private envMap: Texture | null = null;
  /** A soft room to reflect (UV-coated stickers), built once. */
  private reflections(): Texture {
    if (!this.envMap) {
      const pmrem = new PMREMGenerator(this.renderer);
      this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    return this.envMap;
  }

  private build(): void {
    this.root.clear();
    this.kit?.dispose();
    this.attachments?.dispose();
    this.cubieGroups = [];
    this.paintTargets = Array.from({ length: 54 }, () => []);
    this.anchors = [];
    this.hintMeshes = [];
    const s = this.skin;
    const kit = tileKit(s);
    this.kit = kit;
    const bodyMat = new MeshStandardMaterial({ color: new Color(s.body), roughness: 0.85, metalness: 0 });

    // The mechanism sits still in the middle; layers turn around it.
    const pocket = this.cubeSize === 2;
    if (kit.mechanism && !pocket) this.root.add(new Mesh(kit.mechanism, bodyMat));

    const models = s.models;
    let waiting = false;
    this.surface = models?.surface ?? (models ? kit.thickness : null); // built-in tiles: each at its own thickness

    CUBIES.forEach((cubie, ci) => {
      const g = new Group();
      if (pocket && cubie.kind !== "corner") {
        // A 2x2 has no edges or centres: an empty group keeps the cubies' numbering.
        this.root.add(g);
        this.cubieGroups.push(g);
        return;
      }
      const place = PLACEMENTS[ci];
      const url = models?.[place.kind];
      const model = readyModel(url);
      if (url && !model) waiting = true;
      if (model) {
        // A model for this kind: rotate it onto the cubie, colour its sticker-X meshes.
        const clone = model.clone(true);
        const r = place.rotation;
        clone.matrixAutoUpdate = false;
        clone.matrix.set(r[0][0], r[0][1], r[0][2], cubie.pos[0], r[1][0], r[1][1], r[1][2], cubie.pos[1], r[2][0], r[2][1], r[2][2], cubie.pos[2], 0, 0, 0, 1);
        if (models?.scale && models.scale !== 1) clone.matrix.multiply(new Matrix4().makeScale(models.scale, models.scale, models.scale));
        clone.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          const face = stickerFaceOf((Array.isArray(m.material) ? m.material[0] : m.material)?.name);
          const fi = face ? place.stickers[face] : undefined;
          if (fi !== undefined) this.paintTargets[fi].push(m);
        });
        g.add(clone);
      } else {
        const body = new Mesh(cubie.facelets.length === 1 ? kit.centerBody : kit.body, bodyMat);
        body.position.set(...cubie.pos);
        g.add(body);
      }
      for (const fi of cubie.facelets) {
        const f = FACELETS[fi];
        const { a, b, n } = FACE_BASIS[f.face];
        const basis = new Matrix4().makeBasis(new Vector3(...a), new Vector3(...b), new Vector3(...n));
        const normal = new Vector3(...n);
        if (model) {
          // Nothing to draw here: an invisible frame for decals / features.
          const anchor = new Object3D();
          anchor.position.set(...f.pos).addScaledVector(normal, kit.faceOffset);
          anchor.quaternion.setFromRotationMatrix(basis);
          g.add(anchor);
          this.anchors[fi] = anchor;
        } else {
          // With stickers on top, the tile is the body's plastic and the sticker takes the colour.
          const sticker = kit.overlay(fi);
          const mesh = new Mesh(kit.tile(fi), sticker ? this.material(s.body, false) : this.material("#000000", false));
          mesh.position.set(...f.pos).addScaledVector(normal, kit.faceOffset);
          mesh.quaternion.setFromRotationMatrix(basis);
          g.add(mesh);
          if (sticker) {
            // A pedestal is plastic with a flat print on top; otherwise the whole sticker is coloured.
            const cap = kit.overlayCap(fi);
            const sm = new Mesh(sticker, cap ? this.material(s.body, false) : this.material("#000000", false));
            sm.position.copy(mesh.position);
            sm.quaternion.copy(mesh.quaternion);
            g.add(sm);
            const painted = cap ? new Mesh(cap, this.material("#000000", false)) : sm;
            if (cap) {
              painted.position.copy(mesh.position);
              painted.quaternion.copy(mesh.quaternion);
              g.add(painted);
            }
            this.paintTargets[fi].push(painted);
          }
          const skirt = kit.skirt(fi);
          if (skirt) {
            const m = new Mesh(skirt, bodyMat);
            m.position.copy(mesh.position);
            m.quaternion.copy(mesh.quaternion);
            g.add(m);
            // Coloured plastic: the piece under the tile is painted like the tile (and follows it through the state).
            if (s.pieces?.colored) this.paintTargets[fi].push(m);
          }
          if (!sticker) this.paintTargets[fi].push(mesh);
          this.anchors[fi] = mesh;
        }
        this.cubieOfFacelet[fi] = ci;
        if (s.hints.enabled) {
          const hint = new Mesh(kit.hint(fi), this.material("#000000", true));
          hint.position.set(...f.pos).addScaledVector(normal, 0.5 + s.hints.distance);
          hint.quaternion.setFromRotationMatrix(basis);
          g.add(hint);
          this.hintMeshes[fi] = hint;
        }
      }
      this.root.add(g);
      this.cubieGroups.push(g);
    });
    // (Logos and other features sit on centres and edges: none on a 2x2.)
    this.attachments = pocket ? null : buildAttachments(s, kit, () => this.requestRender());
    // Models still loading: rebuild with them once they're here (if this skin is still the one shown).
    if (waiting && models) {
      const urls = [models.corner, models.edge, models.center].filter((u): u is string => !!u);
      Promise.all(urls.map(loadModel)).then(() => {
        if (this.skin === s && !this.disposed) {
          this.build();
          this.requestRender();
        }
      });
    }
    this.renderer.setClearColor(s.background ? new Color(s.background) : new Color(0x000000), s.background ? 1 : 0);
  }

  private paint(): void {
    for (let i = 0; i < this.paintTargets.length; i++) {
      const st = this.mask ? maskStateAt(this.mask, this.state, i) : "regular";
      const color = stickerColor(this.skin, colorAt(this.state, i), st);
      for (const mesh of this.paintTargets[i]) {
        mesh.visible = color !== null;
        if (color) mesh.material = this.material(color, false);
      }
      if (this.anchors[i]) this.anchors[i].visible = color !== null;
      const hint = this.hintMeshes[i];
      if (hint) {
        hint.visible = color !== null;
        const hc = hintColor(this.skin, colorAt(this.state, i), st);
        if (hc) hint.material = this.material(hc, true, st === "regular" || st === "dim" ? this.skin.hints.opacity : this.skin.hints.ignoredOpacity);
      }
    }
    if (this.attachments) placeAttachments(this.attachments, this.state, this.spins, this.anchors, this.surface, this.mask);
    const turn = this.partial ? layerTurn(this.partial.move) : null;
    const axis = turn ? new Vector3(turn.axis === 0 ? 1 : 0, turn.axis === 1 ? 1 : 0, turn.axis === 2 ? 1 : 0) : null;
    CUBIES.forEach((c, i) => {
      const g = this.cubieGroups[i];
      if (turn && axis && turn.turns(c.pos)) g.quaternion.setFromAxisAngle(axis, turn.angle * this.partial!.progress);
      else g.quaternion.identity();
      // Exploded view: each piece pushed out along its place's direction (turning with its layer).
      // (A 2x2's corners are drawn where a 3x3's are, and pulled in half a cubie to meet.)
      g.position.set(c.pos[0], c.pos[1], c.pos[2]).multiplyScalar(this.explode - (this.cubeSize === 2 ? 0.5 : 0)).applyQuaternion(g.quaternion);
    });
  }

  /** (Re)build the arrows when the side facing the camera changed. */
  private placeArrows(): void {
    const a = this.arrows;
    if (!a) return;
    const toCube = this.root.quaternion.clone().invert();
    this.camera.updateMatrixWorld();
    const eye = this.camera.position.clone().applyQuaternion(toCube);
    const centres = a.arrows.map((arrow) => arrowCentre(arrow, eye));
    const key = centres.join(",");
    if (a.group && key === a.key && a.group.parent === this.root) return;
    if (a.group) disposeArrows(a.group);
    a.group = buildArrows(a.arrows, centres, a.style);
    a.key = key;
    this.root.add(a.group);
  }

  private applyCamera(): void {
    const lat = (this.cam.latitude * Math.PI) / 180;
    const lon = (this.cam.longitude * Math.PI) / 180;
    const dir: [number, number, number] = [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
    const { main, back } = viewports(this.backView, this.size.w, this.size.h);
    this.camera.aspect = main.w / main.h;
    // With a corner inset, pull the main cube back a little so the inset covers less of it.
    const inset = this.backView === "top-right" ? 1.18 : 1;
    const d = this.cam.distance === "auto" ? this.fitDistance(this.camera.aspect, this.skin.hints.enabled) * inset : this.cam.distance;
    this.camera.fov = this.cam.fov;
    this.camera.position.set(dir[0] * d, dir[1] * d, dir[2] * d);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    if (back) {
      // Back stickers are hidden in the back view (they'd float between it and the cube), so it fits the bare cube.
      this.backCamera.aspect = back.w / back.h;
      this.backCamera.fov = this.cam.fov;
      const bd = this.cam.distance === "auto" ? this.fitDistance(this.backCamera.aspect, false) : this.cam.distance;
      this.backCamera.position.set(...backPosition([dir[0] * bd, dir[1] * bd, dir[2] * bd]));
      this.backCamera.lookAt(0, 0, 0);
      this.backCamera.updateProjectionMatrix();
    }
    this.placeArrows();
  }

  /** Distance at which a sphere around the cube (and its back stickers) fits the narrower field of view, with a margin. */
  private fitDistance(aspect: number, withHints: boolean): number {
    const half = this.cubeSize === 2 ? 1 : 1.5;
    const reach = withHints ? half + this.skin.hints.distance + 0.45 : 0;
    const radius = Math.max(half * Math.sqrt(3), reach, this.arrowRoom ? ARROW_REACH : 0) * 1.06;
    const vfov = (this.cam.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    return radius / Math.sin(Math.min(vfov, hfov) / 2);
  }

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.size = { w, h };
    this.applyCamera();
    this.requestRender();
  }

  // ─── animation loop (on demand) ───

  requestRender(): void {
    if (this.frameRequested || this.disposed) return;
    this.frameRequested = true;
    requestAnimationFrame((now) => this.frame(now));
  }

  private frame(now: number): void {
    this.frameRequested = false;
    if (this.disposed) return;
    let again = false;

    // Backlog (e.g. several moves arrived within one frame): apply all but the newest instantly
    // and animate only that one, so the picture never trails the real cube.
    while (!this.active && this.queue.length > 1) {
      const skipped = this.queue.shift()!;
      this.step(skipped.move);
      skipped.resolve();
    }
    if (!this.active && this.queue.length) {
      const next = this.queue.shift()!;
      this.active = { ...next, start: now };
    }
    if (this.active) {
      const p = this.active.ms > 0 ? (now - this.active.start) / this.active.ms : 1;
      if (p >= 1) {
        this.completeActive();
      } else {
        this.partial = { move: this.active.move, progress: easeInOut(p) };
      }
      again = this.active !== null || this.queue.length > 0;
    }

    if (this.orientationTauMs > 0 && !this.root.quaternion.equals(this.targetOrientation)) {
      const dt = this.orientationLastFrame === null ? FIRST_FRAME_MS : now - this.orientationLastFrame;
      this.root.quaternion.slerp(this.targetOrientation, smoothingStep(dt, this.orientationTauMs));
      if (this.root.quaternion.angleTo(this.targetOrientation) < 1e-4) {
        this.root.quaternion.copy(this.targetOrientation);
        this.orientationLastFrame = null;
      } else {
        this.orientationLastFrame = now;
        again = true;
      }
      this.placeArrows();
    }

    // Travelling arrows: slide them on every frame while they're shown.
    const a = this.arrows;
    const speed = a?.style.speed ?? ARROW_SPEED;
    if (a?.group && speed > 0) {
      moveArrows(a.group, ((now - a.since) / 1000) * speed);
      again = true;
    }

    this.paint();
    this.draw();
    if (again) this.requestRender();
  }

  private step(move: Move): void {
    this.spins = advanceSpins(this.spins, this.state, move);
    this.state = applyMove(this.state, move);
  }

  private draw(): void {
    const { main, back } = viewports(this.backView, this.size.w, this.size.h);
    if (!back) {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.size.w, this.size.h);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.renderer.setScissorTest(true);
    this.renderer.setViewport(main.x, main.y, main.w, main.h);
    this.renderer.setScissor(main.x, main.y, main.w, main.h);
    this.renderer.render(this.scene, this.camera);
    const shown = this.hintMeshes.map((m) => m?.visible ?? false);
    this.hintMeshes.forEach((m) => m && (m.visible = false));
    this.renderer.setViewport(back.x, back.y, back.w, back.h);
    this.renderer.setScissor(back.x, back.y, back.w, back.h);
    // An inset draws over the main view: clear only depth, so it doesn't punch a hole in the main cube.
    const inset = this.backView === "top-right";
    if (inset) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
    }
    this.renderer.render(this.scene, this.backCamera);
    this.renderer.autoClear = true;
    this.hintMeshes.forEach((m, i) => m && (m.visible = shown[i]));
  }

  private completeActive(): void {
    if (!this.active) return;
    this.step(this.active.move);
    this.partial = null;
    const done = this.active.resolve;
    this.active = null;
    done();
  }

  private finishAll(apply: boolean): void {
    const pending = [...(this.active ? [this.active] : []), ...this.queue];
    this.active = null;
    this.queue = [];
    for (const p of pending) {
      if (apply) this.step(p.move);
      p.resolve();
    }
  }

  // ─── camera drag ───

  private dragOn = true;

  /** Whether dragging turns the camera (the `dragToRotate` option, changed later). */
  setDrag(on: boolean): void {
    this.dragOn = on;
    // A locked cube lets a swipe over it scroll the page.
    this.canvas.style.touchAction = on ? "none" : "auto";
  }

  private enableDrag(): void {
    let last: { x: number; y: number } | null = null;
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.dragOn) return;
      last = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!last) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      this.setCamera({ longitude: this.cam.longitude - dx * 0.5, latitude: Math.max(-85, Math.min(85, this.cam.latitude + dy * 0.5)) });
    });
    const end = () => (last = null);
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * Show a replay position: `start` plus the first `applied` moves, with move
 * `active.index` part-way — plug in `positionAt` / `ReplayClock` from
 * @cubecore/timeline without this package depending on it.
 */
export function showPosition(
  renderer: CubeRenderer,
  start: State,
  moves: readonly Move[],
  position: { applied: number; active?: { index: number; progress: number } },
  startSpins: CenterSpins = solvedSpins(),
): void {
  let s = start;
  let spins = startSpins;
  for (let i = 0; i < position.applied; i++) {
    spins = advanceSpins(spins, s, moves[i]);
    s = applyMove(s, moves[i]);
  }
  const active = position.active ? moves[position.active.index] : null;
  renderer.showPartial(s, active, position.active?.progress ?? 0, spins);
}

/** Relative luminance of a CSS colour, 0 (black) … 1 (white). */
function lightness(color: string): number {
  const c = new Color(color);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
