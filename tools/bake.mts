/**
 * Works out the lighting of the office once, offline: `npx tsx tools/bake.mts`. Takes about a minute.
 * Each of the eight light groups is traced on its own (direct light with soft shadows, then one gathered bounce), so the game
 * can mix them freely: night, blackout, overheat and dawn are all the same bake with different levels.
 * Output: public/world/light.bin (light map for walls and floors, one value per furniture vertex, and a probe grid for people).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { gunzipSync, gzipSync } from "node:zlib";
import { doorBox, roomAt, ROOMS } from "../game/map";
import { GROUP, GROUPS } from "../world/build/mesh";
import { buildOffice, readModels } from "../world/build/office";
import { ATLAS, HEAD } from "../world/build/shell";
import { PROBES, SUN } from "../world/build/probes";

const G = GROUPS, QUICK = process.argv.includes("--quick");
interface Shared { tri: SharedArrayBuffer; ref: SharedArrayBuffer; nodes: SharedArrayBuffer; links: SharedArrayBuffer; vpos: SharedArrayBuffer; vnor: SharedArrayBuffer; valb: SharedArrayBuffer; vout: SharedArrayBuffer; vdir: SharedArrayBuffer; charts: SharedArrayBuffer; calb: SharedArrayBuffer; ldir: SharedArrayBuffer; lind: SharedArrayBuffer; em: SharedArrayBuffer; probe: SharedArrayBuffer; turn: SharedArrayBuffer }

/** Average brightness of each surface layer in linear light, used for bounced light. */
const LAYER_ALBEDO = [1, 0.2, 0.45, 0.72, 0.17, 0.42, 0.34, 0.7, 0.48, 0.48, 0.55, 0.45, 0.38, 0.6, 0.35, 0.35, 0.2, 0.7, 0.4, 0.15];

function tracer(s: Shared) {
  const T = new Float32Array(s.tri), nodes = new Float32Array(s.nodes), links = new Int32Array(s.links), stack = new Int32Array(64), hit = { t: 0, tri: -1, u: 0, v: 0 };
  /** Nearest hit within `max`, or any hit when `any` is set. */
  const cast = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, any: boolean): boolean => {
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, best = max, found = false; stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp], b = n * 6; let a = (nodes[b] - ox) * ix, c = (nodes[b + 3] - ox) * ix, lo = a < c ? a : c, hi = a < c ? c : a;
      a = (nodes[b + 1] - oy) * iy; c = (nodes[b + 4] - oy) * iy; if (a > c) { const q = a; a = c; c = q; } if (a > lo) lo = a; if (c < hi) hi = c;
      a = (nodes[b + 2] - oz) * iz; c = (nodes[b + 5] - oz) * iz; if (a > c) { const q = a; a = c; c = q; } if (a > lo) lo = a; if (c < hi) hi = c;
      if (hi < 0 || lo > hi || lo > best) continue; const first = links[n * 2], count = links[n * 2 + 1];
      if (count === 0) { // the nearer child is tried first
        const l = first * 6, r = l + 6, dl = (nodes[l] + nodes[l + 3]) * dx + (nodes[l + 1] + nodes[l + 4]) * dy + (nodes[l + 2] + nodes[l + 5]) * dz, dr = (nodes[r] + nodes[r + 3]) * dx + (nodes[r + 1] + nodes[r + 4]) * dy + (nodes[r + 2] + nodes[r + 5]) * dz;
        if (dl < dr) { stack[sp++] = first + 1; stack[sp++] = first; } else { stack[sp++] = first; stack[sp++] = first + 1; } continue;
      }
      for (let i = first; i < first + count; i++) {
        const k = i * 9, e1x = T[k + 3], e1y = T[k + 4], e1z = T[k + 5], e2x = T[k + 6], e2y = T[k + 7], e2z = T[k + 8], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue; const f = 1 / det, tx = ox - T[k], ty = oy - T[k + 1], tz = oz - T[k + 2], u = (tx * px + ty * py + tz * pz) * f; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * f; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * f;
        if (t > 1e-4 && t < best) { if (any) return true; best = t; found = true; hit.t = t; hit.tri = i; hit.u = u; hit.v = v; }
      }
    }
    return found;
  };
  return { cast, hit };
}

if (!isMainThread) {
  const s = (workerData as { s: Shared; quick: boolean }).s, quick = (workerData as { quick: boolean }).quick, { cast, hit } = tracer(s), ref = new Int32Array(s.ref), turn = new Int32Array(s.turn);
  const vpos = new Float32Array(s.vpos), vnor = new Float32Array(s.vnor), valb = new Float32Array(s.valb), vdir = new Float32Array(s.vdir), vout = new Float32Array(s.vout), ch = new Float32Array(s.charts), calb = new Float32Array(s.calb), ldir = new Float32Array(s.ldir), lind = new Float32Array(s.lind), em = new Float32Array(s.em), probe = new Float32Array(s.probe);
  const EN = em.length / 16, CN = ch.length / 20, out = new Float64Array(G), sh = new Float64Array(G * 4), bounce = new Float64Array(G); let seed = 1;
  const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d); seed = Math.imul(seed ^ (seed >>> 12), 0x297a2d39); seed ^= seed >>> 15; return (seed >>> 0) / 4294967296; };
  // Low-discrepancy points (R2 sequence)
  const R2 = Array.from({ length: 256 }, (_, i) => [(0.5 + i * 0.7548776662466927) % 1, (0.5 + i * 0.5698402909980532) % 1]);
  /** Direct light at a point. With `n` it is what a surface receives; without it the light is written into `sh` as a simple directional average. */
  const direct = (x: number, y: number, z: number, nx: number, ny: number, nz: number, jitter: number, surface: boolean, fine: boolean) => {
    for (let e = 0; e < EN; e++) {
      const k = e * 16, cx = em[k] - x, cy = em[k + 1] - y, cz = em[k + 2] - z, d2 = cx * cx + cy * cy + cz * cz, reach = em[k + 13]; if (d2 > reach * reach) continue;
      const ex = em[k + 9], ey = em[k + 10], ez = em[k + 11], size = em[k + 14]; if (-(cx * ex + cy * ey + cz * ez) < -size) continue; if (surface && cx * nx + cy * ny + cz * nz < -size) continue;
      const g = em[k + 12], power = em[k + 15], near = size * size * 4 > d2, S = near ? (fine ? 16 : 12) : fine ? 8 : size > 0.5 ? 5 : 3; let sum = 0;
      for (let i = 0; i < S; i++) {
        const q = R2[(i + ((jitter * 64) | 0)) & 255], a = ((i + 0.5) / S + (fine ? (jitter - 0.5) / S : 0)) * 2 - 1, b = q[1] * 2 - 1; const lx = cx + em[k + 3] * a + em[k + 6] * b, ly = cy + em[k + 4] * a + em[k + 7] * b, lz = cz + em[k + 5] * a + em[k + 8] * b;
        const r2 = Math.max(1e-3, lx * lx + ly * ly + lz * lz), r = Math.sqrt(r2), dx = lx / r, dy = ly / r, dz = lz / r, ce = -(dx * ex + dy * ey + dz * ez); if (ce <= 0) continue; const cp = surface ? dx * nx + dy * ny + dz * nz : 1; if (cp <= 0) continue;
        if (cast(x, y, z, dx, dy, dz, r - 0.012, true)) continue; const v = (power * ce) / Math.max(r2, 0.0025); if (surface) sum += v * cp; else { const w = v / S; sh[g * 4] += w; sh[g * 4 + 1] += w * dx; sh[g * 4 + 2] += w * dy; sh[g * 4 + 3] += w * dz; }
      }
      if (surface) out[g] += sum / S;
    }
    // Sunrise, coming in low through the windows
    const cs = surface ? SUN[0] * nx + SUN[1] * ny + SUN[2] * nz : 1; if (cs > 0) { const S = fine ? 6 : 4; let c = 0; for (let i = 0; i < S; i++) { const q = R2[i], dx = SUN[0] + (q[0] - 0.5) * 0.035, dy = SUN[1] + (q[1] - 0.5) * 0.035, dz = SUN[2] + (R2[i + 9][0] - 0.5) * 0.035; if (!cast(x, y, z, dx, dy, dz, 200, true)) c++; } if (c) { const v = c / S; if (surface) out[GROUP.sun] += v * cs; else { const w = v * Math.PI; sh[GROUP.sun * 4] += w; sh[GROUP.sun * 4 + 1] += w * SUN[0]; sh[GROUP.sun * 4 + 2] += w * SUN[1]; sh[GROUP.sun * 4 + 3] += w * SUN[2]; } } }
  };
  /** Light leaving whatever the last ray hit, into `bounce`. False when it hit the back of a wall. */
  const leaving = (dx: number, dy: number, dz: number, ox: number, oy: number, oz: number): boolean => {
    const r = hit.tri * 4, kind = ref[r]; if (kind < 0) { bounce.fill(0); return true; }
    if (kind === 0) { const w0 = 1 - hit.u - hit.v, a = ref[r + 1], b = ref[r + 2], c = ref[r + 3], al = valb[a]; for (let g = 0; g < G; g++) bounce[g] = al * (vdir[a * G + g] * w0 + vdir[b * G + g] * hit.u + vdir[c * G + g] * hit.v); return true; }
    const k = ref[r + 1] * 20; if (dx * ch[k + 9] + dy * ch[k + 10] + dz * ch[k + 11] > 0) return false;
    const px = ox + dx * hit.t - ch[k], py = oy + dy * hit.t - ch[k + 1], pz = oz + dz * hit.t - ch[k + 2], w = ch[k + 14], h = ch[k + 15], i = Math.max(0, Math.min(w - 1, Math.floor((px * ch[k + 3] + py * ch[k + 4] + pz * ch[k + 5]) * ch[k + 16] * w))), j = Math.max(0, Math.min(h - 1, Math.floor((px * ch[k + 6] + py * ch[k + 7] + pz * ch[k + 8]) * ch[k + 17] * h)));
    const o = ((ch[k + 13] + j) * ATLAS.w + ch[k + 12] + i) * G, al = calb[hit.tri]; for (let g = 0; g < G; g++) bounce[g] = al * ldir[o + g]; return true;
  };
  const gather = (x: number, y: number, z: number, nx: number, ny: number, nz: number, N: number, open: boolean, jitter: number) => {
    let tx = -ny, ty = nx, tz = 0; if (Math.abs(nx) <= 0.8) { tx = 0; ty = nz; tz = -ny; } const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    for (let i = 0; i < N; i++) { const q = R2[i], a = ((q[0] + jitter) % 1) * 6.283185307, r = Math.sqrt((i + 0.5) / N), up = Math.sqrt(1 - r * r), c = Math.cos(a) * r, s2 = Math.sin(a) * r, dx = tx * c + bx * s2 + nx * up, dy = ty * c + by * s2 + ny * up, dz = tz * c + bz * s2 + nz * up; if (!cast(x, y, z, dx, dy, dz, 60, false)) { if (open) out[GROUP.sky] += (dy > 0 ? 1 : 0.35) / N; continue; } if (leaving(dx, dy, dz, x, y, z)) for (let g = 0; g < G; g++) out[g] += (bounce[g] * 1.35) / N; }
  };
  parentPort!.on("message", (pass: string) => {
    if (pass === "direct" || pass === "gather") {
      const first = pass === "direct"; // one row of a chart at a time, then vertices in blocks
      for (;;) { const c = Atomics.add(turn, 0, 1); if (c >= CN) break; const k = c * 20, w = ch[k + 14], h = ch[k + 15], open = ch[k + 18] > 0; seed = c * 7919 + (first ? 1 : 2);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = (i + 0.5) / w, b = (j + 0.5) / h, x = ch[k] + ch[k + 3] * a + ch[k + 6] * b + ch[k + 9] * 0.006, y = ch[k + 1] + ch[k + 4] * a + ch[k + 7] * b + ch[k + 10] * 0.006, z = ch[k + 2] + ch[k + 5] * a + ch[k + 8] * b + ch[k + 11] * 0.006; out.fill(0); if (first) direct(x, y, z, ch[k + 9], ch[k + 10], ch[k + 11], rnd(), true, !quick); else gather(x, y, z, ch[k + 9], ch[k + 10], ch[k + 11], quick ? 16 : 56, open, rnd()); const o = ((ch[k + 13] + j) * ATLAS.w + ch[k + 12] + i) * G; const to = first ? ldir : lind; for (let g = 0; g < G; g++) to[o + g] = out[g]; } }
      const V = vpos.length / 3; for (;;) { const b = Atomics.add(turn, 1, 1) * 2048; if (b >= V) break; for (let i = b; i < Math.min(V, b + 2048); i++) { const nx = vnor[i * 3], ny = vnor[i * 3 + 1], nz = vnor[i * 3 + 2], x = vpos[i * 3] + nx * 0.005, y = Math.max(0.004, vpos[i * 3 + 1] + ny * 0.005), z = vpos[i * 3 + 2] + nz * 0.005; out.fill(0); if (first) direct(x, y, z, nx, ny, nz, 0.5, true, false); else gather(x, y, z, nx, ny, nz, quick ? 10 : 28, vpos[i * 3] > 40 && vpos[i * 3 + 2] > 25, 0.37); const to = first ? vdir : vout; for (let g = 0; g < G; g++) to[i * G + g] = out[g]; } }
    } else {
      const P = PROBES; for (;;) { const i = Atomics.add(turn, 2, 1); if (i >= P.nx * P.ny * P.nz) break; const ix = i % P.nx, iz = Math.floor(i / P.nx) % P.nz, iy = Math.floor(i / (P.nx * P.nz)), x = P.x0 + ix * P.step, y = P.y[iy], z = P.z0 + iz * P.step; sh.fill(0); direct(x, y, z, 0, 0, 0, 0.5, false, false); for (let g = 0; g < G; g++) { sh[g * 4] *= 0.25; for (let c = 1; c < 4; c++) sh[g * 4 + c] *= 0.75; }
        const N = quick ? 40 : 110, room = roomAt(x, z), open = room?.id === "terrace"; let bad = room ? 0 : N; for (let q = 0; q < N && room; q++) { const cy = 1 - (2 * (q + 0.5)) / N, r = Math.sqrt(1 - cy * cy), a = q * 2.399963, dx = Math.cos(a) * r, dz = Math.sin(a) * r; if (!cast(x, y, z, dx, cy, dz, 60, false)) { if (open) { const l = (cy > 0 ? 1 : 0.35) / N, g = GROUP.sky * 4; sh[g] += l; sh[g + 1] += 3 * l * dx; sh[g + 2] += 3 * l * cy; sh[g + 3] += 3 * l * dz; } continue; } if (!leaving(dx, cy, dz, x, y, z)) { bad++; continue; } for (let g = 0; g < G; g++) { const l = (bounce[g] * 1.35) / N; sh[g * 4] += l; sh[g * 4 + 1] += 3 * l * dx; sh[g * 4 + 2] += 3 * l * cy; sh[g * 4 + 3] += 3 * l * dz; } }
        const o = i * (G * 4 + 1); for (let q = 0; q < G * 4; q++) probe[o + q] = sh[q]; probe[o + G * 4] = bad > N * 0.15 ? 0 : 1; }
    }
    parentPort!.postMessage("done");
  });
} else {
  const t0 = performance.now(), say = (m: string) => console.log(`${((performance.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${m}`), raw = gunzipSync(readFileSync("public/world/models.bin")), office = buildOffice(readModels(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer));
  const share = (bytes: number) => new SharedArrayBuffer(bytes), lin = (v: number) => (v / 255) ** 2.2;
  let V = 0, tris = 0; for (const r of ROOMS) { V += office.props[r.id].pos.length / 3; tris += office.props[r.id].idx.length / 3 + office.shell[r.id].idx.length / 3; } tris += office.doors.length * 2;
  const s: Shared = { tri: share(tris * 36), ref: share(tris * 16), nodes: share(tris * 2 * 24), links: share(tris * 2 * 8), vpos: share(V * 12), vnor: share(V * 12), valb: share(V * 4), vout: share(V * G * 4), vdir: share(V * G * 4), charts: share(office.charts.length * 80), calb: share(tris * 4), ldir: share(ATLAS.w * ATLAS.h * G * 4), lind: share(ATLAS.w * ATLAS.h * G * 4), em: share(office.emitters.length * 64), probe: share(PROBES.nx * PROBES.ny * PROBES.nz * (G * 4 + 1) * 4), turn: share(16) };
  const vpos = new Float32Array(s.vpos), vnor = new Float32Array(s.vnor), valb = new Float32Array(s.valb), P = new Float32Array(tris * 9), R = new Int32Array(tris * 4), A = new Float32Array(tris); let v = 0, t = 0;
  for (const r of ROOMS) {
    const m = office.props[r.id], n = m.pos.length / 3; for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) { vpos[(v + i) * 3 + c] = m.pos[i * 3 + c]; vnor[(v + i) * 3 + c] = m.nor[i * 4 + c] / 127; } valb[v + i] = Math.min(0.85, (lin(m.col[i * 4]) * 0.3 + lin(m.col[i * 4 + 1]) * 0.59 + lin(m.col[i * 4 + 2]) * 0.11) * LAYER_ALBEDO[m.mat[i * 4]]); }
    for (let i = 0; i < m.idx.length; i += 3, t++) { for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) P[t * 9 + c * 3 + q] = m.pos[m.idx[i + c] * 3 + q]; R.set([0, v + m.idx[i], v + m.idx[i + 1], v + m.idx[i + 2]], t * 4); } v += n;
  }
  const chart = new Float32Array(s.charts); office.charts.forEach((c, i) => { const uu = c.u[0] ** 2 + c.u[1] ** 2 + c.u[2] ** 2, vv = c.v[0] ** 2 + c.v[1] ** 2 + c.v[2] ** 2; chart.set([...c.o, ...c.u, ...c.v, ...c.n, c.px, c.py, c.w, c.h, 1 / uu, 1 / vv, c.room === "terrace" ? 1 : 0, 0], i * 20); });
  const find = (x: number, y: number) => office.charts.findIndex((c) => x > c.px - 0.01 && x < c.px + c.w + 0.01 && y > c.py - 0.01 && y < c.py + c.h + 0.01);
  for (const r of ROOMS) { const m = office.shell[r.id]; for (let i = 0; i < m.idx.length; i += 3, t++) { let cx = 0, cy = 0; for (let c = 0; c < 3; c++) { const q = m.idx[i + c]; for (let k = 0; k < 3; k++) P[t * 9 + c * 3 + k] = m.pos[q * 3 + k]; cx += (m.lm[q * 2] * ATLAS.w) / 3; cy += (m.lm[q * 2 + 1] * ATLAS.h) / 3; } const q = m.idx[i]; R.set([1, find(cx, cy), 0, 0], t * 4); A[t] = Math.min(0.85, (lin(m.col[q * 4]) * 0.3 + lin(m.col[q * 4 + 1]) * 0.59 + lin(m.col[q * 4 + 2]) * 0.11) * LAYER_ALBEDO[m.mat[q * 4]]); } }
  for (const { door } of office.doors) { const b = doorBox(door), x0 = door.along === "x" ? b.x0 : door.x, x1 = door.along === "x" ? b.x1 : door.x, z0 = door.along === "x" ? door.z : b.z0, z1 = door.along === "x" ? door.z : b.z1, y = HEAD.door; P.set([x0, 0, z0, x1, 0, z1, x1, y, z1], t * 9); R[t++ * 4] = -1; P.set([x0, 0, z0, x1, y, z1, x0, y, z0], t * 9); R[t++ * 4] = -1; }

  // ---- bounding volume tree: split at the best of 12 planes on the widest axis
  const order = Uint32Array.from({ length: tris }, (_, i) => i), mid = new Float32Array(tris * 3), box = new Float32Array(tris * 6); for (let i = 0; i < tris; i++) for (let c = 0; c < 3; c++) { const a = P[i * 9 + c], b = P[i * 9 + 3 + c], d = P[i * 9 + 6 + c]; box[i * 6 + c] = Math.min(a, b, d); box[i * 6 + 3 + c] = Math.max(a, b, d); mid[i * 3 + c] = (box[i * 6 + c] + box[i * 6 + 3 + c]) / 2; }
  const nodes = new Float32Array(s.nodes), links = new Int32Array(s.links); let used = 1; const todo: [number, number, number][] = [[0, 0, tris]], area = (b: number[]) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; }, none = () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  while (todo.length) {
    const [n, a, b] = todo.pop()!, bb = none(), cb = none(); for (let i = a; i < b; i++) { const q = order[i]; for (let c = 0; c < 3; c++) { bb[c] = Math.min(bb[c], box[q * 6 + c]); bb[3 + c] = Math.max(bb[3 + c], box[q * 6 + 3 + c]); cb[c] = Math.min(cb[c], mid[q * 3 + c]); cb[3 + c] = Math.max(cb[3 + c], mid[q * 3 + c]); } } nodes.set(bb, n * 6);
    const ax = cb[3] - cb[0] > cb[4] - cb[1] ? (cb[3] - cb[0] > cb[5] - cb[2] ? 0 : 2) : cb[4] - cb[1] > cb[5] - cb[2] ? 1 : 2, w = cb[3 + ax] - cb[ax]; if (b - a <= 4 || w < 1e-6) { links[n * 2] = a; links[n * 2 + 1] = b - a; continue; }
    const B = 12, bins = Array.from({ length: B }, () => ({ n: 0, b: none() })), at = (q: number) => Math.min(B - 1, Math.floor(((mid[q * 3 + ax] - cb[ax]) / w) * B)); for (let i = a; i < b; i++) { const q = order[i], e = bins[at(q)]; e.n++; for (let c = 0; c < 3; c++) { e.b[c] = Math.min(e.b[c], box[q * 6 + c]); e.b[3 + c] = Math.max(e.b[3 + c], box[q * 6 + 3 + c]); } }
    const right: number[] = []; let acc = none(), cnt = 0; for (let i = B - 1; i > 0; i--) { cnt += bins[i].n; for (let c = 0; c < 3; c++) { acc[c] = Math.min(acc[c], bins[i].b[c]); acc[3 + c] = Math.max(acc[3 + c], bins[i].b[3 + c]); } right[i] = cnt * area(acc); } acc = none(); cnt = 0; let best = 1e30, cut = 1; for (let i = 0; i < B - 1; i++) { cnt += bins[i].n; for (let c = 0; c < 3; c++) { acc[c] = Math.min(acc[c], bins[i].b[c]); acc[3 + c] = Math.max(acc[3 + c], bins[i].b[3 + c]); } const cost = cnt * area(acc) + right[i + 1]; if (cnt && cnt < b - a && cost < best) { best = cost; cut = i + 1; } }
    let i = a, j = b - 1; while (i <= j) { if (at(order[i]) < cut) i++; else { const q = order[i]; order[i] = order[j]; order[j--] = q; } } if (i === a || i === b) i = (a + b) >> 1; const l = used; used += 2; links[n * 2] = l; links[n * 2 + 1] = 0; todo.push([l, a, i], [l + 1, i, b]);
  }
  const T = new Float32Array(s.tri), ref = new Int32Array(s.ref), calb = new Float32Array(s.calb); for (let i = 0; i < tris; i++) { const q = order[i]; for (let c = 0; c < 3; c++) { T[i * 9 + c] = P[q * 9 + c]; T[i * 9 + 3 + c] = P[q * 9 + 3 + c] - P[q * 9 + c]; T[i * 9 + 6 + c] = P[q * 9 + 6 + c] - P[q * 9 + c]; } for (let c = 0; c < 4; c++) ref[i * 4 + c] = R[q * 4 + c]; calb[i] = A[q]; }
  const em = new Float32Array(s.em); office.emitters.forEach((e, i) => { const n = [e.u[1] * e.v[2] - e.u[2] * e.v[1], e.u[2] * e.v[0] - e.u[0] * e.v[2], e.u[0] * e.v[1] - e.u[1] * e.v[0]], l = Math.hypot(...n), size = Math.hypot(...e.u) + Math.hypot(...e.v), flux = (e.power * l * 4) / Math.PI; em.set([...e.at, ...e.u, ...e.v, n[0] / l, n[1] / l, n[2] / l, e.group, Math.min(22, size + Math.sqrt(flux / 0.0022)), size, flux], i * 16); });
  say(`${tris} triangles, ${V} vertices, ${office.charts.length} charts, ${office.emitters.length} lights, tree of ${used} nodes`);

  const crew = Array.from({ length: Math.max(2, Math.min(5, cpus().length - 3)) }, () => new Worker(`Promise.all([import("tsx/cjs/api"), import("tsx/esm/api")]).then((t) => { t.forEach((q) => q.register()); return import(${JSON.stringify(import.meta.url)}); })`, { eval: true, workerData: { s, quick: QUICK } }));
  const run = (pass: string) => { new Int32Array(s.turn).fill(0); return Promise.all(crew.map((w) => new Promise<void>((ok, no) => { w.once("message", () => ok()); w.once("error", no); w.postMessage(pass); }))); };
  await run("direct"); say("direct light"); await run("gather"); say("bounced light"); await run("probes"); say("probes"); await Promise.all(crew.map((w) => w.terminate()));

  // ---- smooth the noise inside each chart, add up, and pad the edges
  const ldir = new Float32Array(s.ldir), lind = new Float32Array(s.lind), map = new Float32Array(ldir.length);
  for (const c of office.charts) { const blur = (src: Float32Array, rad: number, times: number) => { for (let n = 0; n < times; n++) { const o = new Float32Array(c.w * c.h * G); for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) { let k = 0; for (let y = Math.max(0, j - rad); y <= Math.min(c.h - 1, j + rad); y++) for (let x = Math.max(0, i - rad); x <= Math.min(c.w - 1, i + rad); x++) { const w = 1 / (1 + (x - i) ** 2 + (y - j) ** 2); k += w; const q = ((c.py + y) * ATLAS.w + c.px + x) * G; for (let g = 0; g < G; g++) o[(j * c.w + i) * G + g] += src[q + g] * w; } for (let g = 0; g < G; g++) o[(j * c.w + i) * G + g] /= k; } for (let j = 0; j < c.h; j++) src.set(o.subarray(j * c.w * G, (j + 1) * c.w * G), ((c.py + j) * ATLAS.w + c.px) * G); } }; blur(ldir, 1, 1); blur(lind, 2, 2);
    for (let j = -1; j <= c.h; j++) for (let i = -1; i <= c.w; i++) { const q = ((c.py + Math.max(0, Math.min(c.h - 1, j))) * ATLAS.w + c.px + Math.max(0, Math.min(c.w - 1, i))) * G, o = ((c.py + j) * ATLAS.w + c.px + i) * G; for (let g = 0; g < G; g++) map[o + g] = ldir[q + g] + lind[q + g]; } }
  const vdir = new Float32Array(s.vdir), vout = new Float32Array(s.vout); for (let i = 0; i < vout.length; i++) vout[i] += vdir[i];
  const probe = new Float32Array(s.probe), W = G * 4 + 1, { nx, ny, nz } = PROBES; for (let round = 0; round < 6; round++) { const ok = Uint8Array.from({ length: nx * ny * nz }, (_, i) => probe[i * W + G * 4]); for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const i = (y * nz + z) * nx + x; if (ok[i]) continue; let n = 0; const sum = new Float64Array(G * 4); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Z = z + b; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; const q = (y * nz + Z) * nx + X; if (!ok[q]) continue; n++; for (let c = 0; c < G * 4; c++) sum[c] += probe[q * W + c]; } if (n) { for (let c = 0; c < G * 4; c++) probe[i * W + c] = sum[c] / n; probe[i * W + G * 4] = 1; } } }

  // ---- pack: square root coding, one scale per group, neighbours subtracted so that it compresses well
  const scale = Array.from({ length: G }, (_, g) => { const top: number[] = []; for (let i = g; i < vout.length; i += G * 5) top.push(vout[i]); for (let i = g; i < map.length; i += G * 3) top.push(map[i]); top.sort((a, b) => a - b); return Math.max(0.02, top[Math.floor(top.length * 0.9992)] * 1.05); });
  const enc = (x: number, g: number) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x) / scale[g]) * 255))), planes: Buffer[] = [];
  const plane = (n: number, f: (i: number) => number) => { const o = Buffer.alloc(n); let last = 0; for (let i = 0; i < n; i++) { const q = f(i); o[i] = (q - last) & 255; last = q; } planes.push(o); };
  for (let g = 0; g < G; g++) plane(ATLAS.w * ATLAS.h, (i) => enc(map[i * G + g], g)); for (let g = 0; g < G; g++) plane(V, (i) => enc(vout[i * G + g], g));
  for (let g = 0; g < G; g++) for (let c = 0; c < 4; c++) plane(nx * ny * nz, (i) => { const a = probe[i * W + g * 4]; if (!c) return enc(a, g); return Math.max(1, Math.min(255, Math.round((probe[i * W + g * 4 + c] / Math.max(a, 1e-6) / 3) * 127 + 128))); });
  const head = Buffer.from(JSON.stringify({ stamp: office.stamp, w: ATLAS.w, h: ATLAS.h, verts: V, rooms: Object.fromEntries(ROOMS.map((r) => [r.id, office.props[r.id].pos.length / 3])), probes: [nx, ny, nz], scale })), len = Buffer.alloc(4); len.writeUInt32LE(head.length);
  const file = gzipSync(Buffer.concat([len, head, ...planes]), { level: 9 }); writeFileSync("public/world/light.bin", file); say(`public/world/light.bin ${(file.length / 1024).toFixed(0)} kB, scales ${scale.map((q) => q.toFixed(2)).join(" ")}`);
}
