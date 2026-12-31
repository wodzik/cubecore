/**
 * Skin — how the cube looks, as plain data (serialisable, presets below).
 * Everything the renderer draws comes from here, per theme.
 */

import type { MaskState } from "@cubecore/core";
import type { Decal, FeatureUse } from "./attachments";
import type { PieceKind, StickerOverlay, StickerPaths, StickerShape } from "./shapes";

export interface Skin {
  /** Plastic colour. */
  body: string;
  /**
   * Plastic between the tiles in 2D pictures (@cubecore/image); null =
   * see-through (the page shows in the gaps). Default: `body`. Light
   * plastic with light tiles (white on ivory) blurs together in 2D.
   */
  pictureBody?: string | null;
  /** Cubie size relative to the 1-unit grid (1 = no gap between cubies). */
  cubieSize: number;
  /** Rounding of the cubie edges, 0..0.5. */
  cubieRadius: number;
  /**
   * Shrinks the black body under the tiles (cubie units per side): thick
   * stickerless tiles then form the piece's outside and the core shows only
   * deep in the gaps. Tiles reach down to meet it. Default 0.
   */
  bodyInset?: number;
  /**
   * Stickerless piece bodies shaped like their tiles instead of a box: under
   * each tile the plastic continues `depth` deep into the cubie, narrowing
   * by `taper` (the front of a piece is larger than its back; a centre piece
   * is as round as its tile), around a rounded core `core` × the cubie size.
   * Cubie units.
   */
  pieces?: {
    depth: number;
    taper: number;
    core: number;
    /**
     * Coloured plastic: the piece under each tile takes the tile's colour (a
     * corner is three coloured parts, an edge two, a centre one — like
     * stickerless cubes moulded in colour); the core stays `body`.
     */
    colored?: boolean;
    /**
     * "skirt" (default): plastic `depth` deep under each tile; "solid": the
     * same shape run through the whole piece, so the piece is filled with
     * colour — the tapered walls meet inside it, the nearer tile's outermost,
     * so inner faces split along the diagonals (a corner in three colours, an
     * edge in two). Needs `colored`.
     */
    fill?: "skirt" | "solid";
    /**
     * Straight walls: the plastic first runs straight down along the tile
     * outline to this depth, then narrows (`taper`) — real pieces have a flat
     * bit of wall behind the tile before they narrow. Default: narrows at once.
     */
    wall?: number;
    /**
     * Corner-cutting relief: behind the tile, the material at the tile's
     * corner(s) next to the face centre is cut away in a cone — `start` wide
     * right under the tile (default 0), `radius` at `depth` below it. The tile's corner
     * overhangs and passes in front of the centre when you cut a corner.
     * `tile`: the cut reaches up into the tile to this height above the face
     * (a thinner overhanging corner; at most where the tile's bevel starts).
     * Corner pieces only, unless `edges`.
     */
    relief?: { radius: number; depth: number; start?: number; tile?: number; edges?: boolean };
    /**
     * Radius of the dark mechanism ball in the middle (cubie units, default
     * 1.15). The pieces' insides are cut flat where they would reach it —
     * a corner's inner point, an edge's inner edge, a centre's back.
     */
    mechanism?: number;
  };
  stickers: {
    /** Colour of each colour class, U R F D L B home-face order. */
    colors: readonly [string, string, string, string, string, string];
    /** Side of a sticker relative to a cubie face, 0..1. */
    size: number;
    /** Corner radius relative to the sticker, 0..0.5 (0.5 = circle) — used when `shape` is not given. */
    radius: number;
    /** Per-piece-kind corner radii (see shapes.ts) — overrides `radius`. */
    shape?: StickerShape;
    /** Custom outlines as SVG path data — override `shape` per piece kind. */
    paths?: StickerPaths;
    /** How far a tile stands out from the plastic (cubie units) — stickerless tiles are thicker. */
    thickness?: number;
    /**
     * Per piece kind: a different tile size / thickness / edge round — e.g. a
     * centre cap that is smaller and stands out more than the other tiles.
     * Unset values fall back to `size` / `thickness` / `bevel`. `dome`: a top
     * that is flat inside a circle (`flat` × the tile's reach) and falls `drop`
     * lower at the corners.
     */
    kinds?: Partial<Record<PieceKind, { size?: number; thickness?: number; bevel?: number; dome?: { flat: number; drop: number } }>>;
    /** Radius of the rounded top edge of a tile (cubie units, ≤ thickness). Default 0 (sharp). */
    bevel?: number;
    /**
     * "flat" — unlit, exact colours (printed-sticker look, default);
     * "plastic" — lit with a soft highlight, so thick bevelled tiles read as moulded plastic.
     */
    material?: "flat" | "plastic";
    /** Plastic finish: 0 = glossy (UV coated) … 1 = matte. Default 0.4. */
    roughness?: number;
    /**
     * Sticker finish as on real cubes (implies lit plastic):
     * "matte" — soft, diffuse, no sharp highlight;
     * "uv" — UV-coated: a clear glossy coat with sharp reflections.
     * Overrides `roughness`.
     */
    finish?: "matte" | "uv";
    /**
     * Stickerless: rounding of the cube's outer edges (cubie units). The two
     * tiles meeting there each curve over half of it, so colour runs round
     * the edge. Default 0 (a sharp edge).
     */
    edgeRadius?: number;
    /**
     * Stickerless: tile sides on the cube's outer edge reach the edge, so two
     * faces' colours meet directly on edges and corners (no black line there);
     * gaps remain only between neighbouring pieces on a face.
     */
    fillOuter?: boolean;
    /**
     * Stickers on the tiles: the tiles become the body's plastic (a raised
     * black platform, rounded at the cube's edges) and a thin sticker of its
     * own shape lies on each, kept `margin` from the cube's edges — a
     * stickered cube.
     */
    overlay?: StickerOverlay;
    /**
     * A cube corner rounder than its edges (cubie units): the corner pieces
     * are rounded off by a ball of this radius at the cube's corners.
     */
    cornerRound?: number;
  };
  /**
   * The brand's sticker shapes for its stickered version (`withStickers`):
   * tile size, outlines, and optionally a different centre size.
   */
  stickerSet?: StickerSet;
  /**
   * Images on stickers — logos, symbols, printed patterns (see
   * attachments.ts). They follow their sticker. Brand logos are trademarks:
   * apps supply their own, the library ships none.
   */
  decals?: readonly Decal[];
  /** Extra geometry on stickers — holes, charging slots, your own types (see `defineFeature`). */
  features?: readonly FeatureUse[];
  /**
   * Your own 3D pieces (glTF / GLB URLs) instead of the built-in geometry —
   * see @cubecore/render pieceModels.ts for the convention (UFR corner, UF
   * edge, U centre; materials sticker-U / sticker-F / sticker-R are
   * recoloured). Kinds left out keep the built-in pieces; until a model has
   * loaded (or if it fails), the built-in pieces are drawn. Stickers /
   * outlines above still drive the 2D pictures.
   */
  models?: {
    corner?: string;
    edge?: string;
    center?: string;
    /** Uniform scale if the models aren't in cubie units. Default 1. */
    scale?: number;
    /** Height of the sticker surface above the cubie's face (for decals / features). Default: stickers.thickness. */
    surface?: number;
  };
  /**
   * Colours for masked stickers. `dim` fades the sticker colour towards the
   * `ignored` grey by `dimAmount` — faded, but lighter / more coloured than
   * a hidden sticker (towards the black body, white turned into that grey).
   */
  mask: { ignored: string; oriented: string; /** Default: MISORIENTED (a skin written before the state has none). */ misoriented?: string; dimAmount: number };
  /**
   * Floating "back" stickers showing the hidden faces. `colors`: a palette of
   * their own (e.g. white hints turned blue-grey so they show on a light page).
   */
  hints: { enabled: boolean; distance: number; opacity: number; ignoredOpacity: number; colors?: readonly [string, string, string, string, string, string] };
  background: string | null;
  /**
   * Adjustments for light and dark pages — whatever reads badly on one of
   * them (grey masked stickers, white back stickers, the background). Pick
   * one with `themed(skin, theme)`; renderers / pictures / the player take a
   * `theme` option.
   */
  themes?: { light?: SkinTheme; dark?: SkinTheme };
}

/**
 * A brand's stickers for its stickered cube (`withStickers`): the sticker's
 * size, margin from the cube's edges and corner radii (see StickerOverlay),
 * and how round the body is at the cube's edges.
 */
export interface StickerSet extends Omit<StickerOverlay, "thickness" | "bevel"> {
  /** Rounding of the body at the cube's edges (cubie units). Default 0.1. */
  edgeRadius?: number;
  /** The stickered cube's plastic. Default a soft black (#222222). */
  body?: string;
  /** A cube corner rounder than the edges (cubie units) — see `stickers.cornerRound`. */
  cornerRound?: number;
  /** The centre piece's top under its sticker: flat in a circle, sloping to the corners (see `kinds.dome`). */
  centerDome?: { flat: number; drop: number };
  /** Corner radii of the plastic tops the stickers lie on (fractions of a face). Default: the stickers' own. */
  base?: StickerShape;
}

/** How a stickered version's stickers stand: thick and rounded, thin (a real sticker) or a flat print. */
export type StickerStyle = "raised" | "thin" | "flat";

export interface SkinTheme {
  body?: string;
  background?: string | null;
  mask?: Partial<Skin["mask"]>;
  hints?: Partial<Skin["hints"]>;
}

export type Theme = "light" | "dark";

/** The skin as it should look on a `theme` page (its `themes` overrides applied). */
export function themed(skin: Skin, theme: Theme): Skin {
  const t = skin.themes?.[theme];
  if (!t) return skin;
  return {
    ...skin,
    ...(t.body !== undefined ? { body: t.body } : {}),
    ...(t.background !== undefined ? { background: t.background } : {}),
    mask: { ...skin.mask, ...t.mask },
    hints: { ...skin.hints, ...t.hints },
  };
}

/** Back-sticker colour: the hint palette if the skin has one, else the sticker's own. */
export function hintColor(skin: Skin, colorClass: number, state: MaskState): string | null {
  const own = skin.hints.colors?.[colorClass];
  return own && state === "regular" ? own : stickerColor(skin, colorClass, state);
}

const WESTERN = ["#ffffff", "#e8322f", "#1fb24a", "#ffd500", "#ff8a00", "#1e5eff"] as const;

/**
 * QiYi SC tile outlines (corner, edge), measured from the plates of the cube
 * model in QiYi's app: rounded corners, a big round towards the face centre
 * and the edge tiles' long curve there. Stickerless — outer sides run to the
 * cube edge.
 */
/**
 * QiYi's stickered cubes, measured from the models in QiYi's app ("black
 * rounded" / "black square"): flat stickers on black pedestals, ~0.87–0.89 of
 * a face, kept 0.21 from the cube's edges; a big round on a corner sticker
 * at the cube's corner; round centre stickers on a domed centre. The two
 * differ only in how round the body is: at the edges 0.24 / 0.15, at the
 * corners 0.37 / 0.22.
 */
export const QIYI_ROUND_STICKERS: StickerSet = {
  size: 0.892,
  centerSize: 0.86,
  margin: 0.211,
  shape: { corner: { inner: 0.06, outer: 0.06 }, edge: { inner: 0.2, outer: 0.06 }, center: 0.5 },
  cornerRadius: 0.3,
  edgeRadius: 0.24,
  cornerRound: 0.37,
  centerDome: { flat: 0.65, drop: 0.05 },
  pedestal: true,
  body: "#2e2e2e",
  // The plastic under them: a round-cornered centre, edges rounded towards it almost like their stickers.
  base: { corner: { inner: 0.14, outer: 0.03 }, edge: { inner: 0.28, outer: 0.03 }, center: 0.45 },
};
/** The square one: the same stickers and pieces, only less rounded at the cube's edges and corners. */
export const QIYI_SQUARE_STICKERS: StickerSet = { ...QIYI_ROUND_STICKERS, edgeRadius: 0.15, cornerRound: 0.22 };

const QIYI_SC_PATHS = {
  corner:
    "M0 0.499 L0 0 L0.950 0 L0.978 0.004 L0.993 0.015 L1 0.033 L1 0.856 L0.992 0.899 L0.982 0.926 L0.959 0.959 L0.931 0.979 L0.899 0.992 L0.856 1 L0.033 1 L0.015 0.993 L0.004 0.978 L0 0.950 Z",
  edge: "M1 0.499 L1 0.782 L0.995 0.810 L0.979 0.850 L0.957 0.879 L0.939 0.898 L0.902 0.927 L0.847 0.955 L0.809 0.968 L0.718 0.988 L0.610 1 L0.393 1 L0.253 0.983 L0.214 0.975 L0.152 0.955 L0.092 0.924 L0.060 0.897 L0.039 0.875 L0.020 0.849 L0 0.788 L0 0.031 L0.013 0.010 L0.044 0 L0.954 0 L0.987 0.009 L1 0.031 Z",
};

/**
 * Presets are tuned for dark pages; on light ones the greys of masked
 * stickers go lighter and a white back sticker becomes blue-grey (on white it
 * would vanish — cubing.js #394).
 */
const LIGHT_PAGE: SkinTheme = {
  mask: { ignored: "#c4c7cd" },
  hints: { opacity: 0.85, ignoredOpacity: 0.55, colors: ["#6f7b8a", "#e8322f", "#1fb24a", "#e0bb00", "#ff8a00", "#1e5eff"] },
};

/**
 * Earlier skins, kept for reference (not in SKINS): the first GAN look, the
 * i4 (with its holes — `default` is built from it), the GAN 356 M measured
 * from a 3D model (`gan` / `ganStickers` are built from it), and the first
 * generic looks `standard` (black plastic, stickers) and `stickerless`.
 */
export const ARCHIVED_SKINS = {
  /**
   * GAN-style stickerless: tiles almost fill each cubie face; corner tiles
   * round off the corner facing the centre, edge tiles round their inner side
   * into a tongue, centre tiles are nearly round. Add a logo as a decal.
   */
  gan: {
    body: "#0a0a0a",
    cubieSize: 0.99,
    cubieRadius: 0.06,
    bodyInset: 0.02,
    pieces: { depth: 0.3, taper: 0.07, core: 0.6 },
    stickers: {
      colors: ["#f7f7f5", "#f5303a", "#1fc25a", "#ffe01a", "#ff8a1f", "#1f73ea"],
      size: 0.97,
      radius: 0.08,
      shape: { corner: { inner: 0.34, outer: 0.07 }, edge: { inner: 0.3, outer: 0.07 }, center: 0.36 },
      thickness: 0.035,
      bevel: 0.016,
      edgeRadius: 0.03,
      material: "plastic",
      fillOuter: true,
    },
    mask: { ignored: "#5a5a5a", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
  /**
   * GAN i4-style smart cube (from product photos): light translucent-grey
   * internals showing in minimal gaps, thick matte tiles with soft edges, the
   * cube's edges rounded so colour runs round them, squarish centres with
   * four adjustment holes. The brand logo is up to the app (a decal).
   */
  ganI4: {
    body: "#cfd3d9",
    cubieSize: 0.992,
    cubieRadius: 0.07,
    bodyInset: 0.02,
    pieces: { depth: 0.3, taper: 0.07, core: 0.6 },
    stickers: {
      colors: ["#f3f2ee", "#f2323d", "#24c95c", "#ffe03a", "#ff7b22", "#2d6cf0"],
      size: 0.978,
      radius: 0.1,
      shape: { corner: { inner: 0.18, outer: 0.06 }, edge: { inner: 0.22, outer: 0.06 }, center: 0.22 },
      thickness: 0.04,
      bevel: 0.018,
      edgeRadius: 0.05,
      material: "plastic",
      roughness: 0.55,
      fillOuter: true,
    },
    // Tension-adjustment holes near the corners of every centre cap.
    features: [{ select: { kinds: ["center"] }, type: "holes", params: { radius: 0.045, at: [[0.64, 0.64], [-0.64, 0.64], [-0.64, -0.64], [0.64, -0.64]] } }],
    mask: { ignored: "#6a6d72", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
  /**
   * GAN 356 M (stickerless): square corner tiles, edge tiles with a round
   * "tongue" towards the centre, near-round centres; thin glossy tiles.
   * Shapes, sizes and colours measured from "GAN CUBE 356s M air" by Amyyu
   * (https://sketchfab.com/3d-models/gan-cube-356s-m-air-dd4768b8fe2841c78e418230e5d9e192,
   * CC BY 4.0); smoothed after the cube in GAN's app. No logo — that's up to the app (a decal).
   */
  gan356m: {
    body: "#1e2023",
    // The pieces nearly touch; the core is hidden (sharp is fine), a mechanism ball fills the middle.
    cubieSize: 0.998,
    cubieRadius: 0.01,
    bodyInset: 0.015,
    // Black plastic under the tiles, following them (straight walls, then narrowing), corner-cutting reliefs.
    pieces: { depth: 0.3, taper: 0.3, wall: 0.35, relief: { radius: 0.3, depth: 0.12, start: 0.16, tile: 0.01 }, mechanism: 1, core: 0.5, fill: "solid" },
    stickers: {
      colors: ["#fafafa", "#e10b2a", "#008526", "#ffe700", "#f58d1f", "#00319d"],
      size: 0.985,
      radius: 0.015,
      shape: { corner: { inner: 0.016, outer: 0.014 }, edge: { inner: 0.375, outer: 0.015 }, center: 0.285 },
      // Thick tiles with soft rounded edges and a well-rounded cube edge (smooth, as GAN's app draws it).
      thickness: 0.04,
      bevel: 0.034,
      kinds: { center: { size: 0.979, thickness: 0.05, bevel: 0.04 } }, // the centre cap: a little smaller, standing out more
      edgeRadius: 0.14,
      material: "plastic",
      roughness: 0.3,
      fillOuter: true,
    },
    // GAN's stickers (from the sticker atlas in GAN's app): rounded squares, edges with a round tongue, round centres.
    stickerSet: {
      size: 0.82,
      centerSize: 0.867,
      margin: 0.09,
      shape: { corner: { inner: 0.07, outer: 0.07 }, edge: { inner: 0.4, outer: 0.07 }, center: 0.5 },
      edgeRadius: 0.1,
    },
    mask: { ignored: "#5a5a5a", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
  /** Black plastic, rounded stickers — a typical modern speed cube. */
  standard: {
    body: "#101010",
    cubieSize: 0.97,
    cubieRadius: 0.1,
    stickers: { colors: WESTERN, size: 0.86, radius: 0.18 },
    mask: { ignored: "#5a5a5a", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
  /** Stickerless look: tiles fill the face, small radius, dark grey core. */
  stickerless: {
    body: "#1c1c1c",
    cubieSize: 0.99,
    cubieRadius: 0.08,
    bodyInset: 0.015,
    stickers: { colors: WESTERN, size: 0.975, radius: 0.1, fillOuter: true, thickness: 0.03, bevel: 0.012, edgeRadius: 0.03, material: "plastic" },
    mask: { ignored: "#4a4a4a", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
} satisfies Record<string, Skin>;

const BRANDS = {
  /**
   * The default look: a modern stickerless speed cube, after the GAN i4's
   * pieces (the sample glTF models are exported from it) — thick matte tiles
   * with soft edges, corners towards the centre rounded, squarish centres,
   * pieces moulded in colour. Stickered: `defaultStickers`.
   */
  default: {
    ...ARCHIVED_SKINS.ganI4,
    features: undefined, // plain centres (the i4's tension holes stay with the archived i4)
    body: "#1f1f1f",
    cubieSize: 0.998,
    cubieRadius: 0.01,
    bodyInset: 0.02,
    pieces: { depth: 0.3, taper: 0.3, wall: 0.35, relief: { radius: 0.3, depth: 0.12, start: 0.16, tile: 0.01 }, mechanism: 1, core: 0.5, colored: true, fill: "solid" },
    // The stickered cube: the same shapes, smaller, the plastic under them following their curves.
    stickerSet: { size: 0.84, centerSize: 0.84, margin: 0.08, shape: ARCHIVED_SKINS.ganI4.stickers.shape, edgeRadius: 0.08 },
  },
  /**
   * GAN (stickerless), after the GAN 356 M: square corner tiles, edge tiles
   * with a round tongue towards the centre, near-round centres — thick tiles
   * with soft, well-rounded edges on pieces moulded in colour. No logo —
   * that's up to the app (a decal).
   */
  gan: {
    ...ARCHIVED_SKINS.gan356m,
    body: "#2b2a28",
    pictureBody: null,
    pieces: { ...ARCHIVED_SKINS.gan356m.pieces, colored: true },
    stickers: {
      ...ARCHIVED_SKINS.gan356m.stickers,
      thickness: 0.06,
      bevel: 0.05,
      edgeRadius: 0.16,
      kinds: { center: { size: 0.979, thickness: 0.07, bevel: 0.055 } },
    },
    // The stickered cube: the same shapes as the tiles, smaller, so the black plastic shows round them.
    stickerSet: { size: 0.76, centerSize: 0.8, margin: 0.12, shape: ARCHIVED_SKINS.gan356m.stickers.shape, edgeRadius: 0.1 },
  },
  /**
   * QiYi QY-SC smart cube (from photos): stickerless, moulded in colour
   * (a corner is three coloured parts, an edge two) around an ivory core;
   * thick "pillow" tiles with minimal gaps — corner tiles nearly square,
   * edge tiles rounded towards the centre, a smaller raised squircle
   * centre. The brand logo is up to the app (a decal).
   */
  qiyiSC: {
    // Dark mechanism behind the gaps (as QiYi's app draws it): the tile shapes read, nothing shows through.
    body: "#34322e",
    pictureBody: null, // ivory plastic would blur with the white tiles in 2D
    // Pieces nearly touch: the gaps are hairlines (the core is hidden, so its corners can be sharp).
    cubieSize: 0.998,
    cubieRadius: 0.01,
    bodyInset: 0.02,
    // Pieces solid in colour, following the tile outline: straight walls 0.35 deep, then narrowing towards the
    // middle (as the real pieces); the small core stays hidden, the mechanism ball fills the middle.
    // Corner pieces: behind the tile corner next to the centre a corner-cutting relief, reaching up into the tile
    // (a thin overhanging corner, then the cut) — where real QiYi corners are cut away.
    pieces: { depth: 0.32, taper: 0.35, wall: 0.35, relief: { radius: 0.3, depth: 0.12, start: 0.16, tile: 0.01 }, mechanism: 1, core: 0.5, colored: true, fill: "solid" },
    stickers: {
      colors: ["#ebe8df", "#d8061a", "#0bc21a", "#ffe51c", "#fd7501", "#1a72f5"],
      // Tiles touch; soft, pillowy edges and a well-rounded cube edge (as the real cube).
      size: 0.996,
      radius: 0.04,
      shape: { corner: { inner: 0.14, outer: 0.03 }, edge: { inner: 0.25, outer: 0.03 }, center: 0.28 },
      paths: QIYI_SC_PATHS,
      thickness: 0.07,
      bevel: 0.06,
      // The centre cap, measured from QiYi's app model: a flat circle (radius 0.47) level with the other
      // tiles, nearly touching the sides (a crisp rim there), then a straight slope down to the rounded corners.
      kinds: { center: { size: 0.99, bevel: 0.01, dome: { flat: 0.82, drop: 0.083 } } },
      edgeRadius: 0.2,
      material: "plastic",
      roughness: 0.35,
      fillOuter: true,
    },
    // QiYi's stickers: the round black cube in QiYi's app (see QIYI_SQUARE_STICKERS for the square one).
    stickerSet: QIYI_ROUND_STICKERS,
    mask: { ignored: "#5a5a5a", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
  /**
   * MoYu smart cubes (WCU — MY32 and friends): stickerless, moulded in colour;
   * thick tiles, corner tiles nearly square with a rounder corner towards the
   * centre, edge tiles well rounded towards the centre, rounded-square
   * centres. Shapes and colours from the cube model in MoYu's app (WCU CUBE).
   * No logo — that's up to the app (a decal).
   */
  moyu: {
    body: "#2b2a28",
    pictureBody: null,
    cubieSize: 0.998,
    cubieRadius: 0.01,
    bodyInset: 0.02,
    pieces: { depth: 0.32, taper: 0.3, wall: 0.35, relief: { radius: 0.3, depth: 0.12, start: 0.16, tile: 0.01 }, mechanism: 1, core: 0.5, colored: true, fill: "solid" },
    stickers: {
      colors: ["#f7f7f5", "#d50000", "#63dd16", "#ffd600", "#ff6d00", "#2861ff"],
      size: 0.97,
      radius: 0.05,
      shape: { corner: { inner: 0.12, outer: 0.05 }, edge: { inner: 0.3, outer: 0.05 }, center: 0.3 },
      thickness: 0.06,
      bevel: 0.05,
      edgeRadius: 0.15,
      material: "plastic",
      roughness: 0.4,
      fillOuter: true,
    },
    // MoYu's stickers (the stickered cube in MoYu's app): rounded squares, the corners towards the centre rounder.
    // The pieces under them (the stickered cube in MoYu's app): nearly square blocks, the corners towards the
    // centre rounded almost like the stickers, the cube's edges hardly rounded; MoYu's dark grey plastic.
    stickerSet: {
      size: 0.875,
      margin: 0.0625,
      shape: { corner: { inner: 0.25, outer: 0.04 }, edge: { inner: 0.25, outer: 0.04 }, center: 0.25 },
      base: { corner: { inner: 0.32, outer: 0.026 }, edge: { inner: 0.31, outer: 0.026 }, center: 0.32 },
      edgeRadius: 0.03,
      body: "#313131",
    },
    mask: { ignored: "#5a5a5a", oriented: "#39c7d4", dimAmount: 0.5 },
    hints: { enabled: false, distance: 1.4, opacity: 0.75, ignoredOpacity: 0.35 },
    background: null,
    themes: { light: LIGHT_PAGE },
  },
} satisfies Record<string, Skin>;

export const SKINS = {
  ...BRANDS,
  /** GAN, stickered: GAN's stickers (rounded squares, edges with a round tongue, round centres), flat prints on black. */
  ganStickers: withStickers(BRANDS.gan, "flat"),
  /** MoYu, stickered: MoYu's stickers on black. */
  moyuStickers: withStickers(BRANDS.moyu, "thin"),
  /** The default look, stickered: its shapes as stickers on black plastic that follows their curves. */
  defaultStickers: withStickers(BRANDS.default, "thin"),
  /** QiYi, stickered — the round black cube ("black rounded" in QiYi's app). */
  qiyiStickersRounded: withStickers(BRANDS.qiyiSC, "raised", { set: QIYI_ROUND_STICKERS }),
  /** QiYi, stickered — the square black cube ("black square" in QiYi's app). */
  qiyiStickersSquare: withStickers(BRANDS.qiyiSC, "raised", { set: QIYI_SQUARE_STICKERS }),
} satisfies Record<string, Skin>;

/** Tile side of a piece kind, relative to a cubie face (`stickers.kinds` or `stickers.size`). */
export const tileSize = (skin: Skin, kind: PieceKind): number => skin.stickers.kinds?.[kind]?.size ?? skin.stickers.size;
/** How far a piece kind's tiles stand out (`stickers.kinds` or `stickers.thickness`). */
export const tileThickness = (skin: Skin, kind: PieceKind): number => skin.stickers.kinds?.[kind]?.thickness ?? skin.stickers.thickness ?? 0;

/** The colour of a misoriented sticker on a skin that names none. */
export const MISORIENTED = "#f0596b";

export function stickerColor(skin: Skin, colorClass: number, state: MaskState): string | null {
  const base = skin.stickers.colors[colorClass];
  switch (state) {
    case "regular":
      return base;
    case "dim":
      return mix(base, skin.mask.ignored, skin.mask.dimAmount);
    case "ignored":
      return skin.mask.ignored;
    case "oriented":
      return skin.mask.oriented;
    case "misoriented":
      return skin.mask.misoriented ?? MISORIENTED;
    case "invisible":
      return null;
  }
}

export function mix(hex: string, towards: string, amount: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(towards);
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, "0")).join("");
}

/** The same skin with other sticker colours (U R F D L B home-face order) — e.g. a Japanese scheme or a custom one. */
export function withColors(skin: Skin, colors: readonly [string, string, string, string, string, string]): Skin {
  return { ...skin, stickers: { ...skin.stickers, colors } };
}


/**
 * The stickered version of a skin: a black, rounded body with the brand's
 * stickers (`skin.stickerSet`, else the skin's own shapes, at most 0.88 of a face)
 * on top — `raised` (thick, rounded), `thin` (like a real sticker) or `flat`
 * (a print). `options.set`: another sticker set of the brand (e.g. QiYi's
 * square cube). Colours, logos and the rest stay.
 */
export function withStickers(skin: Skin, style: StickerStyle = "thin", options: { set?: StickerSet } = {}): Skin {
  const styles: Record<StickerStyle, { thickness: number; bevel: number }> = {
    raised: { thickness: 0.03, bevel: 0.012 },
    thin: { thickness: 0.015, bevel: 0.005 },
    flat: { thickness: 0.002, bevel: 0 },
  };
  const own = skin.stickers.shape ?? { corner: { inner: skin.stickers.radius, outer: skin.stickers.radius }, edge: { inner: skin.stickers.radius, outer: skin.stickers.radius }, center: skin.stickers.radius };
  const size = Math.min(skin.stickers.size, 0.88);
  const set = options.set ?? skin.stickerSet ?? { size, margin: (1 - size) / 2, shape: own };
  const edgeRadius = set.edgeRadius ?? 0.1;
  const platform = 0.03;
  return {
    ...skin,
    body: set.body ?? "#222222",
    pictureBody: undefined,
    // The black body: flat faces nearly touching, rounded only at the cube's edges (deep enough for the round).
    cubieSize: 0.998,
    cubieRadius: 0.01,
    bodyInset: Math.max(0.01, (1 - Math.SQRT1_2) * edgeRadius - platform + 0.005),
    pieces: { depth: 0.3, taper: 0.3, wall: 0.35, mechanism: 1, core: 0.5, fill: "solid" },
    stickers: {
      ...skin.stickers,
      size: 0.995,
      // The plastic under the stickers follows their curves (as on real stickered cubes) unless the set says otherwise.
      shape: set.base ?? set.shape,
      paths: undefined,
      kinds: set.centerDome ? { center: { dome: set.centerDome } } : undefined,
      thickness: platform,
      bevel: 0.012,
      edgeRadius,
      cornerRound: set.cornerRound,
      fillOuter: true,
      material: "plastic",
      overlay: { ...set, ...styles[style] },
    },
  };
}

/** The same skin with another finish on its tiles / stickers: `matte`, `uv` (a glossy coat) or the skin's own (undefined). */
export function withFinish(skin: Skin, finish: "matte" | "uv" | undefined): Skin {
  return { ...skin, stickers: { ...skin.stickers, finish } };
}
