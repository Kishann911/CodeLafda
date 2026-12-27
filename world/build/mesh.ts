/**
 * A small geometry builder. It has no browser dependency on purpose: the game builds the office with it at load time,
 * and `tools/bake.ts` builds exactly the same vertices in Node to work out the lighting for each of them.
 */

/** Slices of the surface texture array. The first group tiles, the second holds unique pictures drawn at load time. */
export const LAYER = {
  plain: 0, carpet: 1, concrete: 2, plaster: 3, brick: 4, oak: 5, planks: 6, tiles: 7, fabric: 8, leather: 9, metal: 10,
  raised: 11, slab: 12, terrazzo: 13, models: 14, models2: 15, signs: 16, boards: 17, prints: 18, gear: 19,
} as const;
export const TILE_LAYERS = 14;
export const LAYER_COUNT = 20;

/** Light groups. Each is baked on its own, so the game can dim, tint or kill any of them at run time. */
export const GROUP = { tubes: 0, warm: 1, screens: 2, sky: 3, emergency: 4, accent: 5, flicker: 6, sun: 7 } as const;
export const GROUPS = 8;

export interface Paint {
  layer?: number; color?: number; rough?: number; metal?: number;
  /** Light given off, 0 to 1 (1 is a lamp you cannot look at). It follows the level of `group`. */
  glow?: number; group?: number;
  /** Metres covered by one repeat of the texture. */
  scale?: number;
}

export interface MeshData {
  pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; mat: Uint8Array; idx: Uint32Array;
}

type M34 = [number, number, number, number, number, number, number, number, number, number, number, number];
const ident = (): M34 => [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

class Grow<T extends Float32Array | Int8Array | Uint8Array | Uint32Array> {
  data: T; size = 0;
  constructor(private make: (n: number) => T, start = 4096) { this.data = make(start); }
  need(n: number) {
    if (this.size + n <= this.data.length) return;
    const next = this.make(Math.max(this.data.length * 2, this.size + n)); next.set(this.data as never); this.data = next;
  }
  cut(): T { return this.data.slice(0, this.size) as T; }
}

export class Mesh {
  private pos = new Grow((n) => new Float32Array(n)); private nor = new Grow((n) => new Int8Array(n));
  private uv = new Grow((n) => new Float32Array(n)); private col = new Grow((n) => new Uint8Array(n));
  private mat = new Grow((n) => new Uint8Array(n)); private idx = new Grow((n) => new Uint32Array(n));
  private m: M34 = ident(); private stack: M34[] = [];
  private c = [255, 255, 255, 0]; private s = [0, 200, 0, 0]; private rep = 1;
  count = 0;

  // ---- transform
  push() { this.stack.push([...this.m]); return this; }
  pop() { this.m = this.stack.pop()!; return this; }
  /** Runs `f` inside a moved and turned frame. */
  at(x: number, y: number, z: number, yaw: number, f: () => void) { this.push(); this.move(x, y, z); if (yaw) this.turnY(yaw); f(); this.pop(); return this; }
  private mul(b: M34) {
    const a = this.m, o = ident();
    for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) {
      o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2] + (c === 3 ? a[9 + r] : 0);
    }
    this.m = o; return this;
  }
  move(x: number, y: number, z: number) { return this.mul([1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z]); }
  turnY(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, 0, -s, 0, 1, 0, s, 0, c, 0, 0, 0]); }
  turnX(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.mul([1, 0, 0, 0, c, s, 0, -s, c, 0, 0, 0]); }
  turnZ(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, s, 0, -s, c, 0, 0, 0, 1, 0, 0, 0]); }
  size(x: number, y = x, z = x) { return this.mul([x, 0, 0, 0, y, 0, 0, 0, z, 0, 0, 0]); }

  /** Where a local point ends up in the world. */
  point(x: number, y: number, z: number): [number, number, number] { const m = this.m; return [m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11]]; }
  dir(x: number, y: number, z: number): [number, number, number] { const m = this.m; return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]; }

  // ---- paint
  paint(p: Paint) {
    const hex = p.color ?? 0xffffff;
    this.c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, Math.round((p.glow ?? 0) * 255)];
    this.s = [p.layer ?? 0, Math.round((p.rough ?? 0.6) * 255), Math.round((p.metal ?? 0) * 255), p.group ?? 0];
    this.rep = p.scale ?? 1;
    return this;
  }

  // ---- raw
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const m = this.m;
    this.pos.need(3); this.nor.need(4); this.uv.need(2); this.col.need(4); this.mat.need(4);
    const p = this.pos, n = this.nor;
    p.data[p.size++] = m[0] * x + m[3] * y + m[6] * z + m[9];
    p.data[p.size++] = m[1] * x + m[4] * y + m[7] * z + m[10];
    p.data[p.size++] = m[2] * x + m[5] * y + m[8] * z + m[11];
    // Good enough for the uniform and near-uniform scales used here
    let a = m[0] * nx + m[3] * ny + m[6] * nz, b = m[1] * nx + m[4] * ny + m[7] * nz, c = m[2] * nx + m[5] * ny + m[8] * nz;
    const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
    n.data[n.size++] = Math.round(a * 127); n.data[n.size++] = Math.round(b * 127); n.data[n.size++] = Math.round(c * 127); n.data[n.size++] = 0;
    this.uv.data[this.uv.size++] = u; this.uv.data[this.uv.size++] = v;
    for (let i = 0; i < 4; i++) { this.col.data[this.col.size++] = this.c[i]; this.mat.data[this.mat.size++] = this.s[i]; }
    return this.count++;
  }
  tri(a: number, b: number, c: number) { this.idx.need(3); const i = this.idx; i.data[i.size++] = a; i.data[i.size++] = b; i.data[i.size++] = c; }
  face(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  // ---- shapes
  /** A flat grid. `o` is a corner, `u` and `v` are edge vectors; the front is the side `u x v` points to. */
  patch(o: number[], u: number[], v: number[], step = 0.35, uv?: [number, number, number, number]) {
    const lu = Math.hypot(u[0], u[1], u[2]), lv = Math.hypot(v[0], v[1], v[2]);
    const nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.round(lv / step));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
    const [u0, v0, u1, v1] = uv ?? [0, 0, lu / this.rep, lv / this.rep], base = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = i / nu, b = j / nv;
      this.vert(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b, n[0] / l, n[1] / l, n[2] / l, u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
    }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * w + i; this.face(a, a + 1, a + w + 1, a + w); }
    return this;
  }
  /** A picture standing upright, facing +z, centred on x and y. `r` is its rectangle in the layer: x, y, w, h from 0 to 1, y down. */
  picture(w: number, h: number, r: [number, number, number, number], z = 0) {
    return this.patch([-w / 2, -h / 2, z], [w, 0, 0], [0, h, 0], 9, [r[0], 1 - r[1] - r[3], r[0] + r[2], 1 - r[1]]);
  }
  /** A box with small chamfers: normals are shared across the edges, so they catch the light like real edges. */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, bevel = 0.006, step = 9) {
    const X = w / 2, Y = h / 2, Z = d / 2, b = Math.min(bevel, X * 0.9, Y * 0.9, Z * 0.9), r = this.rep;
    this.push(); this.move(cx, cy, cz);
    const faces: [number[], number[], number[], number, number][] = [
      [[-X + b, -Y + b, Z], [w - 2 * b, 0, 0], [0, h - 2 * b, 0], cx, cy], [[X - b, -Y + b, -Z], [-(w - 2 * b), 0, 0], [0, h - 2 * b, 0], -cx, cy],
      [[X, -Y + b, Z - b], [0, 0, -(d - 2 * b)], [0, h - 2 * b, 0], -cz, cy], [[-X, -Y + b, -Z + b], [0, 0, d - 2 * b], [0, h - 2 * b, 0], cz, cy],
      [[-X + b, Y, Z - b], [w - 2 * b, 0, 0], [0, 0, -(d - 2 * b)], cx, -cz], [[-X + b, -Y, -Z + b], [w - 2 * b, 0, 0], [0, 0, d - 2 * b], cx, cz],
    ];
    const grids: { base: number; nu: number; nv: number }[] = [];
    for (const [o, u, v, su, sv] of faces) {
      const lu = Math.hypot(u[0], u[1], u[2]), lv = Math.hypot(v[0], v[1], v[2]);
      grids.push({ base: this.count, nu: Math.max(1, Math.round(lu / step)), nv: Math.max(1, Math.round(lv / step)) });
      this.patch(o, u, v, step, [su / r, sv / r, (su + lu) / r, (sv + lv) / r]);
    }
    if (b > 0.0005) {
      // Chamfers: straight strips between the corner vertices of neighbouring faces
      const corner = (f: number, i: 0 | 1, j: 0 | 1) => { const g = grids[f]; return g.base + (j ? g.nv * (g.nu + 1) : 0) + (i ? g.nu : 0); };
      const [F, B, R, L, T, D] = [0, 1, 2, 3, 4, 5];
      this.face(corner(F, 1, 0), corner(R, 0, 0), corner(R, 0, 1), corner(F, 1, 1)); this.face(corner(R, 1, 0), corner(B, 0, 0), corner(B, 0, 1), corner(R, 1, 1));
      this.face(corner(B, 1, 0), corner(L, 0, 0), corner(L, 0, 1), corner(B, 1, 1)); this.face(corner(L, 1, 0), corner(F, 0, 0), corner(F, 0, 1), corner(L, 1, 1));
      this.face(corner(F, 0, 1), corner(F, 1, 1), corner(T, 1, 0), corner(T, 0, 0)); this.face(corner(R, 0, 1), corner(R, 1, 1), corner(T, 1, 1), corner(T, 1, 0));
      this.face(corner(B, 0, 1), corner(B, 1, 1), corner(T, 0, 1), corner(T, 1, 1)); this.face(corner(L, 0, 1), corner(L, 1, 1), corner(T, 0, 0), corner(T, 0, 1));
      this.face(corner(F, 1, 0), corner(F, 0, 0), corner(D, 0, 1), corner(D, 1, 1)); this.face(corner(R, 1, 0), corner(R, 0, 0), corner(D, 1, 1), corner(D, 1, 0));
      this.face(corner(B, 1, 0), corner(B, 0, 0), corner(D, 1, 0), corner(D, 0, 0)); this.face(corner(L, 1, 0), corner(L, 0, 0), corner(D, 0, 0), corner(D, 0, 1));
      this.tri(corner(F, 1, 1), corner(R, 0, 1), corner(T, 1, 0)); this.tri(corner(R, 1, 1), corner(B, 0, 1), corner(T, 1, 1));
      this.tri(corner(B, 1, 1), corner(L, 0, 1), corner(T, 0, 1)); this.tri(corner(L, 1, 1), corner(F, 0, 1), corner(T, 0, 0));
      this.tri(corner(R, 0, 0), corner(F, 1, 0), corner(D, 1, 1)); this.tri(corner(B, 0, 0), corner(R, 1, 0), corner(D, 1, 0));
      this.tri(corner(L, 0, 0), corner(B, 1, 0), corner(D, 0, 0)); this.tri(corner(F, 0, 0), corner(L, 1, 0), corner(D, 0, 1));
    }
    this.pop(); return this;
  }
  /** Sits on the ground: `y` is the bottom. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.006, step = 9) { return this.box(x, y + h / 2, z, w, h, d, bevel, step); }
  /** A soft, stuffed box: cushions, chair seats, mice. `round` is the corner radius in metres. */
  pillow(cx: number, cy: number, cz: number, w: number, h: number, d: number, round: number, n = 5, puff = 0) {
    const X = w / 2, Y = h / 2, Z = d / 2, R = Math.min(round, X, Y, Z), r = this.rep;
    this.push(); this.move(cx, cy, cz);
    const sides: [number[], number[], number[]][] = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
    // More samples near the edges, where the curve is
    const ticks: number[] = []; const k = Math.max(2, n);
    for (let i = 0; i <= k; i++) ticks.push(-Math.cos((i / k) * Math.PI));
    for (const [a, b, c] of sides) {
      const base = this.count;
      for (const v of ticks) for (const u of ticks) {
        const px = (a[0] + b[0] * u + c[0] * v) * X, py = (a[1] + b[1] * u + c[1] * v) * Y, pz = (a[2] + b[2] * u + c[2] * v) * Z;
        const qx = Math.max(-X + R, Math.min(X - R, px)), qy = Math.max(-Y + R, Math.min(Y - R, py)), qz = Math.max(-Z + R, Math.min(Z - R, pz));
        let nx = px - qx, ny = py - qy, nz = pz - qz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (l === 1 && nx === 0 && ny === 0 && nz === 0) { nx = a[0]; ny = a[1]; nz = a[2]; }
        const lift = puff * (1 - (px / X) ** 2) * (1 - (pz / Z) ** 2) * (py > 0 ? 1 : 0);
        const su = b[0] ? px : pz, sv = c[1] ? py : c[2] ? pz : py;
        this.vert(qx + nx * R, qy + ny * R + lift, qz + nz * R, nx, ny, nz, (su + cx) / r, (sv + cy) / r);
      }
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = base + j * (k + 1) + i; this.face(p, p + 1, p + k + 2, p + k + 1); }
    }
    this.pop(); return this;
  }
  /** Turned shape around y. `profile` is a list of [radius, y] from bottom to top; `hard` keeps the creases. */
  lathe(profile: [number, number][], seg = 16, hard = false, arc = Math.PI * 2) {
    const r = this.rep; let along = 0;
    const ring = (p: [number, number], n: [number, number], v: number) => { const base = this.count; for (let i = 0; i <= seg; i++) { const a = (i / seg) * arc, s = Math.sin(a), c = Math.cos(a); if (hard && Math.abs(n[1]) > 0.8) this.vert(p[0] * s, p[1], p[0] * c, n[0] * s, n[1], n[0] * c, (p[0] * s) / r, (p[0] * c) / r); else this.vert(p[0] * s, p[1], p[0] * c, n[0] * s, n[1], n[0] * c, (i / seg) * arc * Math.max(p[0], 0.02) / r, v / r); } return base; };
    const dir = (a: [number, number], b: [number, number]): [number, number] => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
    const join = (a: number, b: number) => { for (let i = 0; i < seg; i++) this.face(a + i, a + i + 1, b + i + 1, b + i); };
    if (hard) {
      for (let k = 0; k + 1 < profile.length; k++) { const n = dir(profile[k], profile[k + 1]), l = Math.hypot(profile[k + 1][0] - profile[k][0], profile[k + 1][1] - profile[k][1]); const a = ring(profile[k], n, along), b = ring(profile[k + 1], n, along + l); join(a, b); along += l; }
      return this;
    }
    let prev = -1;
    for (let k = 0; k < profile.length; k++) {
      const a = k ? dir(profile[k - 1], profile[k]) : null, b = k + 1 < profile.length ? dir(profile[k], profile[k + 1]) : null;
      const n: [number, number] = a && b ? [a[0] + b[0], a[1] + b[1]] : (a ?? b)!; const l = Math.hypot(n[0], n[1]) || 1;
      if (k) along += Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]);
      const now = ring(profile[k], [n[0] / l, n[1] / l], along); if (prev >= 0) join(prev, now); prev = now;
    }
    return this;
  }
  /** Upright cylinder standing on `y`. */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 14, caps = true) {
    return this.at(x, y, z, 0, () => { const c = Math.min(0.004, r0 * 0.3, h * 0.3); this.lathe(caps ? [[0, 0], [r0 - c, 0], [r0, c], [r1, h - c], [r1 - c, h], [0, h]] : [[r0, 0], [r1, h]], seg, true); });
  }
  ball(x: number, y: number, z: number, r: number, seg = 12, squash = 1) {
    const p: [number, number][] = []; const n = Math.max(4, seg >> 1);
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; p.push([Math.cos(a) * r, Math.sin(a) * r * squash]); }
    return this.at(x, y, z, 0, () => { this.lathe(p, seg); });
  }
  /** A pipe or cable through the given points, smoothed. */
  tube(points: number[][], radius: number, seg = 6, smooth = 4, cap = false) {
    const p: number[][] = [];
    if (smooth <= 1 || points.length < 3) p.push(...points);
    else for (let i = 0; i + 1 < points.length; i++) {
      const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
      for (let k = 0; k < smooth; k++) { const t = k / smooth, t2 = t * t, t3 = t2 * t; p.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); }
      if (i + 2 === points.length) p.push(c);
    }
    let up = [0, 1, 0], along = 0, prev = -1; const first = this.count;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]; let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(t[0], t[1], t[2]) || 1; t = t.map((v) => v / l);
      if (Math.abs(t[0] * up[0] + t[1] * up[1] + t[2] * up[2]) > 0.95) up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let s = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const sl = Math.hypot(s[0], s[1], s[2]) || 1; s = s.map((v) => v / sl);
      const w = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]; up = w;
      if (i) along += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
      const base = this.count;
      for (let k = 0; k <= seg; k++) { const an = (k / seg) * Math.PI * 2, c = Math.cos(an), q = Math.sin(an), n = [s[0] * c + w[0] * q, s[1] * c + w[1] * q, s[2] * c + w[2] * q]; this.vert(p[i][0] + n[0] * radius, p[i][1] + n[1] * radius, p[i][2] + n[2] * radius, n[0], n[1], n[2], k / seg * radius * 6.3 / this.rep, along / this.rep); }
      if (prev >= 0) for (let k = 0; k < seg; k++) this.face(prev + k, base + k, base + k + 1, prev + k + 1);
      prev = base;
    }
    if (cap) for (let k = 1; k + 1 < seg; k++) { this.tri(first, first + k, first + k + 1); this.tri(prev, prev + k + 1, prev + k); }
    return this;
  }
  /** A bent leaf: base at the origin, growing along +z and curving up and then down. Both sides are drawn. */
  leaf(len: number, wide: number, lift: number, droop: number, fold = 0.3, n = 5, tip = 1) {
    for (const side of [1, -1]) {
      const base = this.count;
      for (let i = 0; i <= n; i++) {
        const t = i / n, w = wide * Math.sin(Math.PI * Math.pow(t * 0.94 + 0.03, 0.75 / tip)) * 0.5, a = lift - droop * t, y = len * (Math.sin(lift) * t - 0.5 * droop * t * t), z = len * (Math.cos(lift) * t - 0.12 * droop * t * t);
        for (let j = -1; j <= 1; j++) { const h = Math.abs(j) * w * fold; this.vert(j * w, y + h * Math.cos(a), z - h * Math.sin(a), -j * fold * side * 0.8, Math.cos(a) * side, -Math.sin(a) * side, 0.5 + j * 0.5, t); }
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const p = base + i * 3 + j; if (side > 0) this.face(p, p + 3, p + 4, p + 1); else this.face(p, p + 1, p + 4, p + 3); }
    }
    return this;
  }
  /** Adds a ready-made model whose `uv` points into one of the model layers. */
  model(g: { pos: ArrayLike<number>; nor: ArrayLike<number>; uv: ArrayLike<number>; idx: ArrayLike<number> }) {
    const base = this.count;
    for (let i = 0; i < g.pos.length / 3; i++) this.vert(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2], g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2], g.uv[i * 2], g.uv[i * 2 + 1]);
    for (let i = 0; i < g.idx.length; i += 3) this.tri(base + g.idx[i], base + g.idx[i + 1], base + g.idx[i + 2]);
    return this;
  }

  done(): MeshData { return { pos: this.pos.cut(), nor: this.nor.cut(), uv: this.uv.cut(), col: this.col.cut(), mat: this.mat.cut(), idx: this.idx.cut() }; }
}

/** Repeatable random numbers, so the office is the same on every machine and matches its baked light. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
