/**
 * A pretend smart cube with the same events as a real one — for tests,
 * demos and building an app without a cube at hand. `new
 * SmartCubeSession(new SimulatedCube())` behaves like a connected cube.
 */

import { type Move, type State, applyMove, faceletsOf, formatMove, parseAlg, pocketFacelets, solvedState } from "@cubecore/core";
import type { SmartCubeCommand, SmartCubeEvent } from "./vendor/smartcube-web-bluetooth";
import type { CubeConnection, CubeSize } from "./session";
import type { Quat } from "./gyro";

export class SimulatedCube implements CubeConnection {
  readonly deviceName: string;
  readonly size: CubeSize;
  readonly deviceMAC = "00:00:00:00:00:00";
  readonly protocol = { id: "simulated", name: "Simulated" };
  readonly capabilities: { gyroscope: boolean; battery: boolean; facelets: boolean; hardware: boolean; reset: boolean };
  /** Also report the whole state after every move (as QiYi cubes do). */
  private readonly faceletsOnMove: boolean;
  private subscribers = new Set<(e: SmartCubeEvent) => void>();
  private state: State = solvedState();
  private cubeClock = 0;
  /** Simulated Bluetooth latency added to local arrival times (ms). */
  latency = 20;

  /** `canReset: false` + `faceletsOnMove: true` behave like a QiYi cube; `size: 2` is a 2x2. */
  constructor(options: { canReset?: boolean; faceletsOnMove?: boolean; size?: CubeSize } = {}) {
    this.size = options.size ?? 3;
    this.deviceName = this.size === 2 ? "Simulated 2x2" : "Simulated cube";
    this.capabilities = { gyroscope: true, battery: true, facelets: true, hardware: true, reset: options.canReset ?? true };
    this.faceletsOnMove = options.faceletsOnMove ?? false;
  }

  readonly events$ = {
    subscribe: (next: (e: SmartCubeEvent) => void) => {
      this.subscribers.add(next);
      return { unsubscribe: () => this.subscribers.delete(next) };
    },
  };

  /** Turn the cube. `delayMs` = how late the notification is (e.g. a backgrounded tab); `dropLocalTime` = a resent move. */
  turn(moves: string | Move, options: { delayMs?: number; dropLocalTime?: boolean } = {}): void {
    for (const m of typeof moves === "string" ? parseAlg(moves) : [moves]) {
      if (!"URFDLB".includes(m.family)) throw new Error("A smart cube only turns faces");
      const quarters = m.amount === 2 ? [{ ...m, amount: 1 as const }, { ...m, amount: 1 as const }] : [m];
      for (const q of quarters) {
        this.state = applyMove(this.state, q);
        const happened = performance.now();
        this.cubeClock = Math.round(happened) + 100_000; // any epoch: only differences matter
        const arrived = happened + this.latency + (options.delayMs ?? 0);
        this.emit({
          type: "MOVE",
          timestamp: arrived,
          face: "URFDLB".indexOf(q.family),
          direction: q.amount === -1 ? 1 : 0,
          move: formatMove(q),
          localTimestamp: options.dropLocalTime ? null : arrived,
          cubeTimestamp: this.cubeClock,
        });
        if (this.faceletsOnMove) this.emit({ type: "FACELETS", timestamp: arrived, facelets: this.facelets() });
      }
    }
  }

  tilt(quaternion: Quat): void {
    this.emit({ type: "GYRO", timestamp: performance.now(), quaternion });
  }

  /** Change the cube behind the session's back (e.g. a missed move); it only notices on a facelets report. */
  setStateSilently(state: State): void {
    this.state = new Uint8Array(state);
  }

  async sendCommand(command: SmartCubeCommand): Promise<void> {
    const timestamp = performance.now();
    if (command.type === "REQUEST_FACELETS") this.emit({ type: "FACELETS", timestamp, facelets: this.facelets() });
    if (command.type === "REQUEST_BATTERY") this.emit({ type: "BATTERY", timestamp, batteryLevel: 87 });
    if (command.type === "REQUEST_HARDWARE") this.emit({ type: "HARDWARE", timestamp, hardwareName: "Simulated", gyroSupported: true });
    if (command.type === "REQUEST_RESET" && this.capabilities.reset) this.state = solvedState();
  }

  async disconnect(): Promise<void> {
    this.emit({ type: "DISCONNECT", timestamp: performance.now() });
  }

  private facelets(): string {
    return this.size === 2 ? pocketFacelets(this.state) : faceletsOf(this.state);
  }

  private emit(e: SmartCubeEvent): void {
    for (const s of [...this.subscribers]) s(e);
  }
}
