/**
 * Who asks for a face, and who wins. Each source holds at most one expression, optionally for a limited time;
 * the highest-priority live request is shown, and when it expires the next one takes over (down to the face the
 * behaviour state asks for). Pure logic, no three.js, so it is unit-tested on its own.
 */
export type ExpressionSource = "state" | "idle" | "gesture" | "music" | "chat" | "moment" | "touch" | "user" | "preview";

export const EXPRESSION_PRIORITY: Record<ExpressionSource, number> = {
  state: 0,
  idle: 1,
  gesture: 2,
  music: 2,
  chat: 3,
  moment: 3,
  touch: 4,
  user: 5,
  preview: 6,
};

interface Layer {
  name: string;
  until: number;
  at: number;
}

export class ExpressionDirector {
  private layers = new Map<ExpressionSource, Layer>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Ask for `name` from `source` (null clears that source). `holdMs` > 0 makes it expire. */
  set(source: ExpressionSource, name: string | null, holdMs = 0): void {
    if (source === "state") return;
    if (!name) this.layers.delete(source);
    else this.layers.set(source, { name, until: holdMs > 0 ? this.now() + holdMs : Infinity, at: this.now() });
  }

  get(source: ExpressionSource): string | null {
    const l = this.layers.get(source);
    return l && l.until > this.now() ? l.name : null;
  }

  clear(): void {
    this.layers.clear();
  }

  /** The face to show now, and who asked for it. Drops expired requests. */
  resolve(stateExpression: string): { name: string; source: ExpressionSource } {
    const t = this.now();
    let best: { name: string; source: ExpressionSource; p: number; at: number } | null = null;
    for (const [source, l] of this.layers) {
      if (l.until <= t) {
        this.layers.delete(source);
        continue;
      }
      const p = EXPRESSION_PRIORITY[source];
      if (!best || p > best.p || (p === best.p && l.at > best.at)) best = { name: l.name, source, p, at: l.at };
    }
    return best ? { name: best.name, source: best.source } : { name: stateExpression, source: "state" };
  }
}
