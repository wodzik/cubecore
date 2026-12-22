/**
 * Gyro smoothing: the shown orientation eases towards the gyro's with a time
 * constant τ (ms), whatever the frame rate — each frame covers 1 − e^(−dt/τ) of
 * the way. dt is capped (a frame after a pause doesn't jump), and the first
 * frame of a new ease counts as one 60 Hz frame.
 */

/** The gyro's default time constant (ms): smooth at ~16 readings a second, ~100 ms behind. */
export const GYRO_SMOOTHING_MS = 70;

export const MAX_FRAME_MS = 100;
export const FIRST_FRAME_MS = 1000 / 60;

/** How much of the way to the target one frame of `dtMs` covers (0..1); τ 0 = all of it. */
export function smoothingStep(dtMs: number, tauMs: number): number {
  if (tauMs <= 0) return 1;
  const dt = Math.min(Math.max(dtMs, 0), MAX_FRAME_MS);
  return 1 - Math.exp(-dt / tauMs);
}
