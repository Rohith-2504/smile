import type { WebGLRenderer } from "three";

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  loadTimes: Record<string, number>;
}

/** Smoothed frame timing + renderer counters + recorded asset load times. */
export class PerfStats {
  private avgDt = 1 / 60;
  readonly loadTimes: Record<string, number> = {};
  private renderer: WebGLRenderer | null = null;

  attach(renderer: WebGLRenderer): void {
    this.renderer = renderer;
  }

  frame(dt: number): void {
    if (dt > 0 && dt < 1) this.avgDt += (dt - this.avgDt) * 0.05;
  }

  recordLoad(label: string, ms: number): void {
    this.loadTimes[label] = Math.round(ms);
  }

  snapshot(): PerfSnapshot {
    const info = this.renderer?.info;
    return {
      fps: Math.round(1 / this.avgDt),
      frameMs: Math.round(this.avgDt * 1000 * 10) / 10,
      drawCalls: info?.render.calls ?? 0,
      triangles: info?.render.triangles ?? 0,
      geometries: info?.memory.geometries ?? 0,
      textures: info?.memory.textures ?? 0,
      loadTimes: { ...this.loadTimes },
    };
  }
}
