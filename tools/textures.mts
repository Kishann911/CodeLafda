/**
 * Turns downloaded CC0 textures (Poly Haven, 1K JPG) into the compact set the game loads, and draws the few that are made
 * from scratch. Run once: `npx tsx tools/textures.mts <folder with the downloads>`. The results are in public/world/tex.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const src = process.argv[2], out = "public/world/tex"; mkdirSync(out, { recursive: true });
const A = 1024, N = 512;

const noise = (seed: number) => { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const save = async (name: string, albedo: Buffer, normal: Buffer) => {
  await sharp(albedo, { raw: { width: A, height: A, channels: 3 } }).webp({ quality: 80 }).toFile(`${out}/${name}.webp`);
  await sharp(normal, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88 }).toFile(`${out}/${name}_n.webp`);
};

/** `grey`: how far to pull the colour towards grey. `mean`: brightness to normalise to, so that a tint in the game means what it says. */
async function convert(name: string, from: string, o: { grey: number; mean: number; contrast?: number; rot?: number }) {
  const rgb = await sharp(`${src}/${from}_Diffuse.jpg`).rotate(o.rot ?? 0).resize(A, A).removeAlpha().raw().toBuffer();
  const ao = await sharp(`${src}/${from}_AO.jpg`).rotate(o.rot ?? 0).resize(A, A).greyscale().raw().toBuffer({ resolveWithObject: true });
  const nor = await sharp(`${src}/${from}_nor_gl.jpg`).rotate(o.rot ?? 0).resize(N, N).removeAlpha().raw().toBuffer();
  const rough = await sharp(`${src}/${from}_Rough.jpg`).rotate(o.rot ?? 0).resize(N, N).greyscale().raw().toBuffer({ resolveWithObject: true });
  let sum = 0; for (let i = 0; i < A * A; i++) sum += rgb[i * 3] * 0.3 + rgb[i * 3 + 1] * 0.59 + rgb[i * 3 + 2] * 0.11;
  const avg = sum / (A * A), k = o.contrast ?? 1, aoC = ao.info.channels, rC = rough.info.channels;
  for (let i = 0; i < A * A; i++) {
    const l = rgb[i * 3] * 0.3 + rgb[i * 3 + 1] * 0.59 + rgb[i * 3 + 2] * 0.11, shade = 0.55 + 0.45 * ao.data[i * aoC] / 255;
    for (let c = 0; c < 3; c++) { const v = rgb[i * 3 + c] * (1 - o.grey) + l * o.grey; rgb[i * 3 + c] = Math.max(0, Math.min(255, ((v - avg) * k + avg) * (o.mean / avg) * shade)); }
  }
  for (let i = 0; i < N * N; i++) nor[i * 3 + 2] = rough.data[i * rC];
  await save(name, rgb, nor); console.log(name);
}

/** Works out a normal map from a height field and stores the roughness next to it. */
function normals(height: Float32Array, size: number, strength: number, rough: (i: number) => number) {
  const o = Buffer.alloc(N * N * 3), step = size / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = x * step, Y = y * step, at = (a: number, b: number) => height[((b + size) % size) * size + ((a + size) % size)];
    const dx = (at(X + step, Y) - at(X - step + size, Y)) * strength, dy = (at(X, Y + step) - at(X, Y - step + size)) * strength, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 3;
    o[i] = 127.5 - (dx / l) * 127.5; o[i + 1] = 127.5 + (dy / l) * 127.5; o[i + 2] = rough(Y * size + X) * 255;
  }
  return o;
}
/** Smooth tiling noise: random values on a wrapped grid. */
function field(seed: number, cells: number) {
  const r = noise(seed), g = Float32Array.from({ length: cells * cells }, r);
  return (u: number, v: number) => { const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), q = (m: number, n: number) => g[((n % cells) + cells) % cells * cells + ((m % cells) + cells) % cells]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; };
}

async function carpet() { // 1 m = four tiles, laid in turned directions like real office carpet
  const h = new Float32Array(A * A), rgb = Buffer.alloc(A * A * 3), r = noise(3), loops = 128, jit = Float32Array.from({ length: loops * loops * 2 }, r), tone = Float32Array.from({ length: loops * loops }, r), big = field(8, 9), wear = field(4, 3);
  for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) {
    const tx = x < A / 2 ? 0 : 1, ty = y < A / 2 ? 0 : 1, turned = (tx + ty) % 2 === 1, u = turned ? y : x, v = turned ? x : y;
    const cu = Math.floor(u / 8), cv = Math.floor((v + (cu % 2) * 4) / 8) % loops, k = cv * loops + cu, dx = (u % 8) / 8 - 0.5 - (jit[k * 2] - 0.5) * 0.4, dy = ((v + (cu % 2) * 4) % 8) / 8 - 0.5 - (jit[k * 2 + 1] - 0.5) * 0.4;
    const loop = Math.max(0, 1 - (dx * dx * 5 + dy * dy * 3)), ex = Math.min(x % (A / 2), A / 2 - 1 - (x % (A / 2))), ey = Math.min(y % (A / 2), A / 2 - 1 - (y % (A / 2))), seam = Math.min(1, Math.min(ex, ey) / 3);
    const i = y * A + x; h[i] = loop * 0.8 * (0.35 + 0.65 * seam);
    const line = cu % 16 === 5 ? 1.25 : 1, c = (118 + 78 * loop) * (0.72 + 0.5 * tone[k]) * (0.9 + 0.2 * big(x / A, y / A)) * (0.93 + 0.14 * wear(x / A, y / A)) * (0.55 + 0.45 * seam) * line * (turned ? 0.93 : 1.03);
    rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = Math.min(255, c);
  }
  await save("carpet", rgb, normals(h, A, 2.2, () => 0.95)); console.log("carpet");
}
async function raised() { // 1.2 m = 2 x 2 floor panels, one of them perforated for the cold air
  const h = new Float32Array(A * A), rgb = Buffer.alloc(A * A * 3), r = noise(9), speck = Float32Array.from({ length: 256 * 256 }, r), big = field(2, 7), ro = new Float32Array(A * A);
  for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) {
    const px = x % 512, py = y % 512, e = Math.min(px, 511 - px, py, 511 - py), i = y * A + x, hole = x >= 512 && y >= 512 && e > 40 && Math.hypot((px - 40) % 24 - 12, (py - 40) % 24 - 12) < 6.5;
    const c = (e < 3 ? 40 : e < 9 ? 120 : 205) * (0.9 + 0.12 * speck[((y >> 2) & 255) * 256 + ((x >> 2) & 255)]) * (0.93 + 0.1 * big(x / A, y / A)) * (hole ? 0.08 : 1);
    h[i] = e < 3 ? 0 : hole ? 0.2 : 1; ro[i] = e < 9 ? 0.7 : 0.32 + 0.2 * big(x / A, y / A);
    rgb[i * 3] = c; rgb[i * 3 + 1] = c; rgb[i * 3 + 2] = Math.min(255, c * 1.02);
  }
  await save("raised", rgb, normals(h, A, 1.2, (i) => ro[i])); console.log("raised");
}
async function brushed() { // fine horizontal brushing
  const h = new Float32Array(A * A), rgb = Buffer.alloc(A * A * 3), r = noise(21), big = field(6, 5), rows = new Float32Array(A * A);
  for (let y = 0; y < A; y++) { let v = r(); for (let x = 0; x < A * 2; x++) { v += (r() - v) * 0.035; rows[y * A + (x % A)] = v; } }
  for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) { const i = y * A + x, c = 196 + (rows[i] - 0.5) * 70 + (big(x / A, y / A) - 0.5) * 20; h[i] = rows[i]; rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = Math.max(0, Math.min(255, c)); }
  await save("metal", rgb, normals(h, A, 0.5, (i) => 0.42 + (h[i] - 0.5) * 0.5)); console.log("metal");
}
async function terrazzo() { // 1.2 m = 2 x 2 polished tiles with stone chips
  const rgb = Buffer.alloc(A * A * 3), r = noise(77), chips: [number, number, number, number, number][] = [], ro = new Float32Array(A * A), h = new Float32Array(A * A).fill(1);
  const tones = [[236, 232, 224], [150, 148, 146], [92, 90, 92], [206, 176, 150], [178, 122, 98], [224, 214, 196]];
  for (let i = 0; i < A * A; i++) { const c = 205 + r() * 8; rgb[i * 3] = c; rgb[i * 3 + 1] = c - 1; rgb[i * 3 + 2] = c - 5; ro[i] = 0.22; }
  for (let i = 0; i < 5200; i++) chips.push([r() * A, r() * A, 1.5 + r() ** 3 * 11, Math.floor(r() ** 1.4 * tones.length), r() * 6.28]);
  for (const [cx, cy, s, t, a] of chips) { const k = 5 + Math.floor(a * 3) % 3; for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) { const d = Math.hypot(x, y), an = Math.atan2(y, x) + a; if (d > s * (0.72 + 0.28 * Math.cos(an * k) * 0.6 + 0.1 * Math.cos(an * 2))) continue; const i = (((Math.floor(cy + y) + A) % A) * A + ((Math.floor(cx + x) + A) % A)); for (let c = 0; c < 3; c++) rgb[i * 3 + c] = tones[t][c]; } }
  for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) { const e = Math.min(x % 512, 511 - (x % 512), y % 512, 511 - (y % 512)), i = y * A + x; if (e < 2) { h[i] = 0; ro[i] = 0.8; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = 120; } }
  await save("terrazzo", rgb, normals(h, A, 0.5, (i) => ro[i])); console.log("terrazzo");
}

await Promise.all([
  carpet(), raised(), brushed(), terrazzo(),
  convert("concrete", "concrete_floor_worn_001", { grey: 1, mean: 186, contrast: 1.5 }), convert("plaster", "painted_plaster_wall", { grey: 1, mean: 224, contrast: 0.7 }),
  convert("brick", "red_brick_03", { grey: 0.15, mean: 118 }), convert("oak", "oak_veneer_01", { grey: 0.1, mean: 178, contrast: 0.95 }),
  convert("planks", "laminate_floor_02", { grey: 0.1, mean: 160, contrast: 1.2 }), convert("tiles", "long_white_tiles", { grey: 0.7, mean: 222 }),
  convert("fabric", "poly_wool_herringbone", { grey: 1, mean: 190, contrast: 1.3 }), convert("leather", "brown_leather", { grey: 1, mean: 190, contrast: 1.2 }),
  convert("slab", "concrete_wall_008", { grey: 0.85, mean: 170, contrast: 1.3 }),
]);
