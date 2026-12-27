/**
 * The same answers as `canSee` and `canReach` in map.ts, without allocating. The simulation asks thousands of times a
 * second. A test compares them on random points.
 * Use `clearSight` for eyes and cameras, and `clearReach` for anything that needs a hand or a voice: glass stops those.
 */
import { OPAQUE_WALLS, PROPS, WALLS, type Box } from "../map";

const pack = (list: readonly Box[]) => {
  const a = new Float64Array(list.length * 4);
  list.forEach((b, i) => { a[i * 4] = b.x0; a[i * 4 + 1] = b.x1; a[i * 4 + 2] = b.z0; a[i * 4 + 3] = b.z1; });
  return a;
};
const props = PROPS.filter((q) => q.solid && q.h > 1.5).map((q) => ({ x0: q.x - q.w / 2, x1: q.x + q.w / 2, z0: q.z - q.d / 2, z1: q.z + q.d / 2 }));
const TALL = pack([...OPAQUE_WALLS, ...props]), TALL_AND_GLASS = pack([...WALLS, ...props]);

function crosses(ax: number, az: number, dx: number, dz: number, x0: number, x1: number, z0: number, z1: number): boolean {
  let t0 = 0, t1 = 1;
  if (dx < 1e-9 && dx > -1e-9) { if (ax < x0 || ax > x1) return false; }
  else {
    let a = (x0 - ax) / dx, c = (x1 - ax) / dx;
    if (a > c) { const t = a; a = c; c = t; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return false;
  }
  if (dz < 1e-9 && dz > -1e-9) return az >= z0 && az <= z1;
  let a = (z0 - az) / dz, c = (z1 - az) / dz;
  if (a > c) { const t = a; a = c; c = t; }
  if (a > t0) t0 = a;
  if (c < t1) t1 = c;
  return t0 <= t1;
}

const NONE: readonly Box[] = [];
/** Whether eyes at one point can see the other. */
export const clearSight = (ax: number, az: number, bx: number, bz: number, extra: readonly Box[] = NONE): boolean => clear(TALL, ax, az, bx, bz, extra);
/** Whether a hand or a voice gets from one point to the other. */
export const clearReach = (ax: number, az: number, bx: number, bz: number, extra: readonly Box[] = NONE): boolean => clear(TALL_AND_GLASS, ax, az, bx, bz, extra);

function clear(tall: Float64Array, ax: number, az: number, bx: number, bz: number, extra: readonly Box[]): boolean {
  const dx = bx - ax, dz = bz - az;
  const lx = Math.min(ax, bx), hx = Math.max(ax, bx), lz = Math.min(az, bz), hz = Math.max(az, bz);
  for (let i = 0; i < tall.length; i += 4) {
    if (tall[i] > hx || tall[i + 1] < lx || tall[i + 2] > hz || tall[i + 3] < lz) continue;
    if (crosses(ax, az, dx, dz, tall[i], tall[i + 1], tall[i + 2], tall[i + 3])) return false;
  }
  for (const b of extra) if (crosses(ax, az, dx, dz, b.x0, b.x1, b.z0, b.z1)) return false;
  return true;
}
