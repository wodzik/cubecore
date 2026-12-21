/**
 * Move times you can trust. Browsers deliver Bluetooth notifications late
 * and in bursts (a backgrounded tab, a busy main thread), and moves a GAN
 * cube re-sends after a dropped packet arrive with no local time at all —
 * so "when the notification arrived" can be seconds off. Cubes that report
 * their own clock (GAN gen2+ and others) let us do better: map the cube's
 * clock onto the page's (`performance.now()`) with the smallest observed
 * difference, i.e. the least delayed notification.
 */

export class ClockSync {
  /** On-time samples (local − cube): the offset is their minimum. */
  private samples: number[] = [];
  /** The latest samples over `jumpMs` later than the offset, with their cube times — a jump, or a late burst. */
  private late: { diff: number; cubeTime: number }[] = [];

  /**
   * @param window how many recent on-time samples the offset is estimated from (the cube clock
   *   drifts slowly). Late samples (over `jumpMs` behind the offset) never enter it — a burst
   *   longer than the window (a long solve with the screen locked) would push every good
   *   sample out and the offset with it.
   * @param jump a cube clock that lost time (GAN gen2's 16-bit move intervals roll over after
   *   ~65 s idle): this many late samples in a row that agree with each other (within `agree`
   *   ms) over at least `spanMs` of cube time — the cube clock jumped, start again from them.
   *   A burst of late notifications doesn't agree: arriving together, its samples spread by
   *   the moves' real intervals — and over `spanMs` those add up even at 20 moves a second.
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
    this.late.push({ diff, cubeTime });
    if (this.late.length > n) this.late.shift();
    if (this.late.length < n) return;
    const diffs = this.late.map((l) => l.diff);
    const span = this.late[n - 1].cubeTime - this.late[0].cubeTime;
    if (Math.max(...diffs) - Math.min(...diffs) <= agree && span >= spanMs) {
      this.samples = diffs;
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
