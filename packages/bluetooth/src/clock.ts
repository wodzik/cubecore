/**
 * Move times you can trust. Browsers deliver Bluetooth notifications late
 * and in bursts (a backgrounded tab, a busy main thread), and moves a GAN
 * cube re-sends after a dropped packet arrive with no local time at all —
 * so "when the notification arrived" can be seconds off. Cubes that report
 * their own clock (GAN gen2+ and others) let us do better: map the cube's
 * clock onto the page's (`performance.now()`) with the smallest observed
 * difference, i.e. the least delayed notification.
 */

/** How long (page clock) a late sample can count toward a jump. */
const LATE_KEPT_MS = 10_000;

export class ClockSync {
  /** On-time samples (local − cube): the offset is their minimum. */
  private samples: number[] = [];
  /** The latest samples over `jumpMs` later than the offset, with their cube times — a jump, or a late burst. */
  private late: { diff: number; cubeTime: number; localTime: number }[] = [];

  /**
   * @param window how many recent on-time samples the offset is estimated from (the cube clock
   *   drifts slowly). Late samples (over `jumpMs` behind the offset) never enter it — a burst
   *   longer than the window (a long solve with the screen locked) would push every good
   *   sample out and the offset with it.
   * @param jump a cube clock that lost time (GAN gen2's 16-bit move intervals roll over after
   *   ~65 s idle): at least `samples` late samples within `agree` ms of the least delayed one,
   *   over at least `spanMs` of cube time (a stalled straggler, later still, is left out) — the
   *   cube clock jumped, start again from them. A burst of late notifications doesn't agree:
   *   arriving together, its samples spread by the moves' real intervals — and over `spanMs`
   *   those add up even at 20 moves a second. Up to `window` late samples are kept, so fast
   *   turning still reaches `spanMs`. Until a jump is taken, toLocal maps the moves made after
   *   it with the old offset: they come out early (and the session flags them late).
   *   Not told apart from a jump: notifications all delayed by the same second or more, for a
   *   second or more, while moves keep coming — a page that falls behind and stays exactly
   *   that far behind.
   */
  constructor(
    private readonly window = 64,
    private readonly jump = { samples: 5, jumpMs: 1000, agree: 200, spanMs: 1000 },
  ) {}

  /** Offset (local − cube) estimated so far, or null before the first sample. */
  get offset(): number | null {
    return this.samples.length ? Math.min(...this.samples) : null;
  }

  /** Feed one event: its cube time and, if it has one, the local time it arrived. */
  observe(cubeTime: number, localTime: number | null): void {
    if (localTime === null) return;
    const diff = localTime - cubeTime;
    const best = this.offset;
    const { samples: n, jumpMs, agree, spanMs } = this.jump;
    if (best === null || diff - best <= jumpMs) {
      this.samples.push(diff);
      if (this.samples.length > this.window) this.samples.shift();
      this.late = [];
      return;
    }
    // A jump is made of samples arriving now: older late ones (an earlier burst) don't count.
    this.late = this.late.filter((l) => localTime - l.localTime <= LATE_KEPT_MS);
    this.late.push({ diff, cubeTime, localTime });
    if (this.late.length > this.window) this.late.shift();
    // The late samples' least delay, and the samples within `agree` of it (a stalled
    // notification or two, later still, is left out). A jump: enough of them, over `spanMs`.
    // A burst: arriving together, the newest has the least delay and only the last moments'
    // samples are near it.
    const least = Math.min(...this.late.map((l) => l.diff));
    const near = this.late.filter((l) => l.diff - least <= agree);
    if (near.length >= n && near[near.length - 1].cubeTime - near[0].cubeTime >= spanMs) {
      this.samples = near.map((l) => l.diff);
      this.late = [];
    }
  }

  /** The cube time on the page's clock (null until an offset is known). */
  toLocal(cubeTime: number): number | null {
    const o = this.offset;
    return o === null ? null : cubeTime + o;
  }

  reset(): void {
    this.samples = [];
    this.late = [];
  }
}
