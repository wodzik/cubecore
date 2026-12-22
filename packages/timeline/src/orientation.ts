/**
 * Gyro track: a solve's recorded orientations (the cube as held, the same
 * quaternions a live view is given — x right, y up, z towards you), each
 * with its time (ms since the timer started; may start before 0). A replay
 * shows the orientation at any moment by slerping between neighbours.
 *
 * Stored compactly (`encodeOrientations`): 10 bytes a sample — Δt as uint16
 * ms, the quaternion as 4 × int16 (~0.01°).
 */

export interface Quaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface OrientationSample {
  /** ms since the timer started. Non-decreasing. */
  t: number;
  q: Quaternion;
}

/** The orientation at `t`: between two samples, slerped; before the first / after the last, those. */
export function orientationAt(samples: readonly OrientationSample[], t: number): Quaternion | null {
  if (samples.length === 0) return null;
  if (t <= samples[0].t) return samples[0].q;
  const last = samples[samples.length - 1];
  if (t >= last.t) return last.q;
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  return slerp(a.q, b.q, b.t === a.t ? 1 : (t - a.t) / (b.t - a.t));
}

export function slerp(a: Quaternion, b: Quaternion, k: number): Quaternion {
  let { x, y, z, w } = b;
  let dot = a.x * x + a.y * y + a.z * z + a.w * w;
  if (dot < 0) {
    // The short way round (q and −q are the same orientation).
    x = -x;
    y = -y;
    z = -z;
    w = -w;
    dot = -dot;
  }
  let s0 = 1 - k;
  let s1 = k;
  if (dot < 0.9995) {
    const theta = Math.acos(Math.min(1, dot));
    const sin = Math.sin(theta);
    s0 = Math.sin((1 - k) * theta) / sin;
    s1 = Math.sin(k * theta) / sin;
  }
  const q = { x: s0 * a.x + s1 * x, y: s0 * a.y + s1 * y, z: s0 * a.z + s1 * z, w: s0 * a.w + s1 * w };
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}

const VERSION = 1;
const HEADER = 9; // version u8, first t int32, count u32
const SAMPLE = 10; // Δt u16, x y z w int16
const Q = 32767;

const MAX_DT = 65535;

/** Samples → bytes (times rounded to ms; a gap over 65 s is bridged by repeats of the sample before it). */
export function encodeOrientations(input: readonly OrientationSample[]): Uint8Array {
  const samples: OrientationSample[] = [];
  for (const s of input) {
    const last = samples[samples.length - 1];
    if (last) for (let t = Math.round(last.t) + MAX_DT; t < Math.round(s.t); t += MAX_DT) samples.push({ t, q: last.q });
    samples.push(s);
  }
  const bytes = new Uint8Array(HEADER + samples.length * SAMPLE);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, VERSION);
  let prev = Math.round(samples[0]?.t ?? 0);
  view.setInt32(1, prev, true);
  view.setUint32(5, samples.length, true);
  samples.forEach((s, i) => {
    const t = Math.round(s.t);
    const at = HEADER + i * SAMPLE;
    const dt = Math.min(MAX_DT, Math.max(0, t - prev));
    view.setUint16(at, dt, true);
    prev += dt;
    const l = Math.hypot(s.q.x, s.q.y, s.q.z, s.q.w) || 1;
    view.setInt16(at + 2, Math.round((s.q.x / l) * Q), true);
    view.setInt16(at + 4, Math.round((s.q.y / l) * Q), true);
    view.setInt16(at + 6, Math.round((s.q.z / l) * Q), true);
    view.setInt16(at + 8, Math.round((s.q.w / l) * Q), true);
  });
  return bytes;
}

/** Bytes (encodeOrientations) → samples; throws on another format. */
export function decodeOrientations(bytes: Uint8Array): OrientationSample[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < HEADER || view.getUint8(0) !== VERSION) throw new Error("not a gyro track");
  const count = view.getUint32(5, true);
  if (bytes.byteLength !== HEADER + count * SAMPLE) throw new Error("gyro track cut short");
  let t = view.getInt32(1, true);
  const out: OrientationSample[] = [];
  for (let i = 0; i < count; i++) {
    const at = HEADER + i * SAMPLE;
    t += view.getUint16(at, true);
    const q = { x: view.getInt16(at + 2, true) / Q, y: view.getInt16(at + 4, true) / Q, z: view.getInt16(at + 6, true) / Q, w: view.getInt16(at + 8, true) / Q };
    const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
    out.push({ t, q: { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l } });
  }
  return out;
}
