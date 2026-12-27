/** Smooths somebody else's position: snapshots come about 12 times a second, the picture 60 times. */
interface Point { t: number; x: number; z: number; yaw: number }
const TAU = Math.PI * 2;
export const turn = (a: number, b: number) => { const d = (((b - a) % TAU) + TAU) % TAU; return d > Math.PI ? d - TAU : d; };

export class Track {
  private points: Point[] = [];
  /** Forgets the past, so that the next position is a jump and not a glide. */
  cut() { this.points.length = 0; }
  push(t: number, x: number, z: number, yaw: number) {
    const last = this.points[this.points.length - 1];
    if (last && t <= last.t) return;
    if (last && Math.hypot(x - last.x, z - last.z) > 2.2) this.points.length = 0; // a shaft or a new phase: nobody walks that fast
    // After standing still, start the glide now and not from the time of the last different position
    if (last && t - last.t > 0.3) this.points = [{ ...last, t: t - 0.1 }];
    this.points.push({ t, x, z, yaw });
    if (this.points.length > 12) this.points.shift();
  }
  /** Where they were at time `t`. Between two snapshots it glides, after the last one it waits. */
  at(t: number): { x: number; z: number; yaw: number } | undefined {
    const p = this.points; if (!p.length) return undefined;
    if (t <= p[0].t) return p[0];
    for (let i = p.length - 1; i > 0; i--) if (p[i - 1].t <= t) { const a = p[i - 1], b = p[i], k = Math.min(1, (t - a.t) / (b.t - a.t)); return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + turn(a.yaw, b.yaw) * k }; }
    return p[p.length - 1];
  }
}
