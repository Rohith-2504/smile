import type { MorphWeights } from "./types";

/**
 * Natural blinking: random interval 2–6 s, occasional double blink, ~150 ms close/open.
 * Suppressed while the expression already closes the eyes (e.g. sleepy) or when disabled.
 */
export class BlinkController {
  private nextAt: number;
  private blinkStart = -1;
  private pendingDouble = false;
  enabled = true;
  readonly duration = 0.16;

  constructor(private readonly random: () => number = Math.random, private time = 0) {
    this.nextAt = this.time + this.interval();
  }

  private interval(): number {
    return 2 + this.random() * 4;
  }

  /** Advances time and returns blink morph weights. */
  update(dt: number, suppressed: boolean): MorphWeights {
    this.time += dt;
    if (!this.enabled || suppressed) {
      this.blinkStart = -1;
      if (this.time >= this.nextAt) this.nextAt = this.time + this.interval();
      return {};
    }
    if (this.blinkStart < 0 && this.time >= this.nextAt) {
      this.blinkStart = this.time;
      this.pendingDouble = !this.pendingDouble && this.random() < 0.15;
    }
    if (this.blinkStart < 0) return {};
    const p = (this.time - this.blinkStart) / this.duration;
    if (p >= 1) {
      this.blinkStart = -1;
      this.nextAt = this.time + (this.pendingDouble ? 0.12 : this.interval());
      return {};
    }
    const w = Math.sin(Math.PI * p);
    return { blink_L: w, blink_R: w };
  }

  /** Force a blink now (e.g. on a look change). */
  trigger(): void {
    this.nextAt = this.time;
  }
}
