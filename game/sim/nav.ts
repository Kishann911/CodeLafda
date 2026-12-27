/** Paths over the office floor. A grid with extra cost near furniture, distance fields to every station, and A* for the rest. */
import { BODY_RADIUS, FLOOR, SOLIDS, STATIONS, type Box } from "../map";

export interface Point { x: number; z: number }

const CELL = 0.25;
const W = Math.round(FLOOR.width / CELL) + 1, H = Math.round(FLOOR.depth / CELL) + 1, SIZE = W * H;
const CLEAR = BODY_RADIUS + 0.08, ROOMY = 0.62;

const free = new Uint8Array(SIZE).fill(1);
const cost = new Float32Array(SIZE).fill(1);
{
  const near = new Float32Array(SIZE).fill(9);
  for (const b of SOLIDS) {
    const i0 = Math.max(0, Math.floor((b.x0 - 1) / CELL)), i1 = Math.min(W - 1, Math.ceil((b.x1 + 1) / CELL));
    const j0 = Math.max(0, Math.floor((b.z0 - 1) / CELL)), j1 = Math.min(H - 1, Math.ceil((b.z1 + 1) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * CELL, z = j * CELL, dx = x - Math.min(Math.max(x, b.x0), b.x1), dz = z - Math.min(Math.max(z, b.z0), b.z1);
      const d = Math.hypot(dx, dz), k = j * W + i;
      if (d < near[k]) near[k] = d;
    }
  }
  for (let k = 0; k < SIZE; k++) {
    const x = (k % W) * CELL, z = Math.floor(k / W) * CELL;
    if (near[k] < CLEAR || x < CLEAR || z < CLEAR || x > FLOOR.width - CLEAR || z > FLOOR.depth - CLEAR) free[k] = 0;
    else if (near[k] < ROOMY) cost[k] = 1.6;
  }
}

/** Everything solid near a point, so that sliding along walls does not look at the whole floor. */
const BUCKET = 2, BW = Math.ceil(FLOOR.width / BUCKET) + 1, BH = Math.ceil(FLOOR.depth / BUCKET) + 1;
const buckets: Box[][] = Array.from({ length: BW * BH }, () => []);
for (const b of SOLIDS) for (let j = 0; j < BH; j++) for (let i = 0; i < BW; i++) {
  const x0 = i * BUCKET - 1.2, z0 = j * BUCKET - 1.2;
  if (b.x1 > x0 && b.x0 < x0 + BUCKET + 2.4 && b.z1 > z0 && b.z0 < z0 + BUCKET + 2.4) buckets[j * BW + i].push(b);
}
/** Solids within reach of a step of up to about a metre from this point. */
export function solidsNear(x: number, z: number): readonly Box[] {
  const i = Math.min(BW - 1, Math.max(0, Math.floor(x / BUCKET))), j = Math.min(BH - 1, Math.max(0, Math.floor(z / BUCKET)));
  return buckets[j * BW + i];
}

const cellOf = (x: number, z: number) => Math.min(H - 1, Math.max(0, Math.round(z / CELL))) * W + Math.min(W - 1, Math.max(0, Math.round(x / CELL)));

/** The closest walkable cell, searched in growing squares. */
function snap(x: number, z: number, shut?: Uint8Array): number {
  const k = cellOf(x, z);
  if (free[k] && !shut?.[k]) return k;
  const ci = k % W, cj = (k - ci) / W;
  for (let r = 1; r < 14; r++) {
    let best = -1, bd = Infinity;
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H || Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
      const n = j * W + i;
      if (!free[n] || shut?.[n]) continue;
      const d = (i * CELL - x) ** 2 + (j * CELL - z) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    if (best >= 0) return best;
  }
  return k;
}
export function nearestFree(x: number, z: number): Point { const k = snap(x, z); return { x: (k % W) * CELL, z: Math.floor(k / W) * CELL }; }
export const isFree = (x: number, z: number): boolean => free[cellOf(x, z)] === 1;

/** A binary heap over cell numbers, reused between searches. */
const heapCell = new Int32Array(SIZE * 2), heapKey = new Float32Array(SIZE * 2);
let heapLen = 0;
function push(cell: number, key: number) {
  let i = heapLen++;
  while (i > 0) { const p = (i - 1) >> 1; if (heapKey[p] <= key) break; heapKey[i] = heapKey[p]; heapCell[i] = heapCell[p]; i = p; }
  heapKey[i] = key; heapCell[i] = cell;
}
function pop(): number {
  const top = heapCell[0], key = heapKey[--heapLen], cell = heapCell[heapLen];
  let i = 0;
  for (;;) {
    let c = i * 2 + 1;
    if (c >= heapLen) break;
    if (c + 1 < heapLen && heapKey[c + 1] < heapKey[c]) c++;
    if (heapKey[c] >= key) break;
    heapKey[i] = heapKey[c]; heapCell[i] = heapCell[c]; i = c;
  }
  heapKey[i] = key; heapCell[i] = cell;
  return top;
}
const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

const fields = new Map<string, Float32Array>();
/** Walking distance in metres (a little more near furniture) from every cell to one station. Computed once per process. */
function fieldTo(stationId: string): Float32Array | undefined {
  const had = fields.get(stationId);
  if (had) return had;
  const s = STATIONS.find((q) => q.id === stationId);
  if (!s) return undefined;
  const g = new Float32Array(SIZE).fill(Infinity), start = snap(s.x, s.z);
  heapLen = 0; g[start] = 0; push(start, 0);
  while (heapLen > 0) {
    const key = heapKey[0], k = pop();
    if (key > g[k]) continue;
    const i = k % W, j = (k - i) / W;
    for (let d = 0; d < 8; d++) {
      const u = i + DI[d], v = j + DJ[d];
      if (u < 0 || v < 0 || u >= W || v >= H) continue;
      const n = v * W + u;
      if (!free[n] || (d > 3 && (!free[j * W + u] || !free[v * W + i]))) continue;
      const c = g[k] + DL[d] * CELL * cost[n];
      if (c < g[n] - 1e-6) { g[n] = c; push(n, c); }
    }
  }
  fields.set(stationId, g);
  return g;
}
/** How far it is to walk to a station from here. */
export function walkTo(stationId: string, x: number, z: number): number { const f = fieldTo(stationId); return f ? f[snap(x, z)] : Infinity; }

const gScore = new Float32Array(SIZE), from = new Int32Array(SIZE), mark = new Uint32Array(SIZE);
let turn = 0;
const shutCells = new Uint8Array(SIZE);

function astar(a: number, b: number, shut?: Uint8Array): number[] | null {
  turn++; heapLen = 0;
  const bi = b % W, bj = (b - bi) / W;
  const h = (k: number) => { const dx = Math.abs((k % W) - bi), dz = Math.abs(Math.floor(k / W) - bj); return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * CELL; };
  gScore[a] = 0; mark[a] = turn; from[a] = -1; push(a, h(a));
  while (heapLen > 0) {
    const key = heapKey[0], k = pop();
    if (k === b) { const out: number[] = []; for (let c = b; c >= 0; c = from[c]) out.push(c); return out.reverse(); }
    if (key > gScore[k] + h(k) + 1e-4) continue;
    const i = k % W, j = (k - i) / W;
    for (let d = 0; d < 8; d++) {
      const u = i + DI[d], v = j + DJ[d];
      if (u < 0 || v < 0 || u >= W || v >= H) continue;
      const n = v * W + u;
      if (!free[n] || shut?.[n] || (d > 3 && (!free[j * W + u] || !free[v * W + i]))) continue;
      const c = gScore[k] + DL[d] * CELL * cost[n];
      if (mark[n] !== turn || c < gScore[n] - 1e-5) { mark[n] = turn; gScore[n] = c; from[n] = k; push(n, c + h(n)); }
    }
  }
  return null;
}

/** True when a body can walk straight from one point to the other. */
export function straight(ax: number, az: number, bx: number, bz: number, shut?: Uint8Array): boolean {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.12));
  for (let i = 1; i < n; i++) { const k = cellOf(ax + (bx - ax) * i / n, az + (bz - az) * i / n); if (!free[k] || shut?.[k]) return false; }
  return true;
}

/**
 * A smoothed path, without the starting point. `stationId` uses the ready-made field, which is much cheaper.
 * `locked` holds the boxes of doors that are locked now. Null when there is no way through.
 */
export function findPath(ax: number, az: number, bx: number, bz: number, o: { stationId?: string; locked?: readonly Box[] } = {}): Point[] | null {
  let shut: Uint8Array | undefined;
  if (o.locked?.length) {
    shut = shutCells; shut.fill(0);
    for (const b of o.locked) for (let j = Math.floor((b.z0 - CLEAR) / CELL); j <= Math.ceil((b.z1 + CLEAR) / CELL); j++)
      for (let i = Math.floor((b.x0 - CLEAR) / CELL); i <= Math.ceil((b.x1 + CLEAR) / CELL); i++) if (i >= 0 && j >= 0 && i < W && j < H) shut[j * W + i] = 1;
  }
  const start = snap(ax, az, shut);
  let cells: number[] | null;
  const f = o.stationId && !shut ? fieldTo(o.stationId) : undefined;
  if (f) {
    if (!Number.isFinite(f[start])) return null;
    cells = [start];
    for (let k = start, guard = 0; f[k] > 0 && guard < 2000; guard++) {
      const i = k % W, j = (k - i) / W;
      let best = -1, bv = f[k];
      for (let d = 0; d < 8; d++) {
        const u = i + DI[d], v = j + DJ[d];
        if (u < 0 || v < 0 || u >= W || v >= H) continue;
        const n = v * W + u;
        if (!free[n] || (d > 3 && (!free[j * W + u] || !free[v * W + i]))) continue;
        const c = f[n] + DL[d] * CELL * 0.001;
        if (c < bv) { bv = c; best = n; }
      }
      if (best < 0) break;
      cells.push(best); k = best;
    }
  } else cells = astar(start, snap(bx, bz, shut), shut);
  if (!cells) return null;
  const pts = cells.map((k) => ({ x: (k % W) * CELL, z: Math.floor(k / W) * CELL }));
  const out: Point[] = [];
  let at: Point = { x: ax, z: az }, i = 0;
  if (!straight(ax, az, pts[0].x, pts[0].z, shut)) { out.push(pts[0]); at = pts[0]; }
  while (i < pts.length - 1) {
    // Pull the string tight: look as far ahead as a straight walk allows, in shrinking jumps.
    let j = i + 1;
    for (let step = 32; step >= 1; step >>= 1) while (j + step < pts.length && straight(at.x, at.z, pts[j + step].x, pts[j + step].z, shut)) j += step;
    out.push(pts[j]); at = pts[j]; i = j;
  }
  const end = out[out.length - 1];
  if (!end || Math.hypot(end.x - bx, end.z - bz) > 0.02) {
    if (end && out.length && Math.hypot(end.x - bx, end.z - bz) < CELL) out[out.length - 1] = { x: bx, z: bz };
    else out.push({ x: bx, z: bz });
  }
  return out;
}
