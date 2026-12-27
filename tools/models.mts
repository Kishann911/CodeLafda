/**
 * Shrinks a few CC0 models (Poly Haven, 1K glTF) into one small file: `npx tsx tools/models.mts <folder with the downloads>`.
 * Each model keeps its colour picture, scaled into a quarter of a 1024 px layer.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp, { type OverlayOptions } from "sharp";

const src = process.argv[2], out = "public/world"; mkdirSync(out, { recursive: true });
interface Pick { name: string; tris: number; slots: { layer: 0 | 1; slot: number; image: RegExp }[]; keep?: RegExp }
const PICKS: Pick[] = [
  { name: "sofa_02", tris: 2700, slots: [{ layer: 0, slot: 0, image: /sofa_02_diff/ }] },
  { name: "modern_arm_chair_01", tris: 3200, slots: [{ layer: 0, slot: 1, image: /legs_diff/ }, { layer: 0, slot: 2, image: /pillow_diff/ }] },
  { name: "desk_lamp_arm_01", tris: 2600, slots: [{ layer: 0, slot: 3, image: /lamp_arm_01_diff/ }, { layer: 0, slot: 3, image: /lamp_arm_01_diff/ }] },
  { name: "korean_fire_extinguisher_01", tris: 1500, slots: [{ layer: 1, slot: 0, image: /body_diff/ }] },
  { name: "security_camera_01", tris: 1100, slots: [{ layer: 1, slot: 1, image: /camera_01_diff/ }] },
  { name: "potted_plant_04", tris: 2200, slots: [{ layer: 1, slot: 2, image: /plant_04_diff/ }] },
  { name: "cardboard_box_01", tris: 420, slots: [{ layer: 1, slot: 3, image: /box_01_diff/ }] },
];

await MeshoptSimplifier.ready;
const head: { name: string; layer: number; verts: number; index: number }[] = [], chunks: Buffer[] = [];
const layers: OverlayOptions[][] = [[], []];
for (const p of PICKS) {
  const dir = `${src}/${p.name}/`, g = JSON.parse(readFileSync(`${dir}${p.name}.gltf`, "utf8")), bin = readFileSync(dir + g.buffers[0].uri);
  const read = (i: number): Float32Array | Uint32Array => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type], at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1, step = v.byteStride ?? size * n, o = a.componentType === 5126 ? new Float32Array(a.count * n) : new Uint32Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const q = at + k * step + c * size; o[k * n + c] = a.componentType === 5126 ? bin.readFloatLE(q) : a.componentType === 5125 ? bin.readUInt32LE(q) : a.componentType === 5123 ? bin.readUInt16LE(q) : bin[q]; }
    return o;
  };
  let total = 0; for (const m of g.meshes) for (const q of m.primitives) if (p.slots[q.material]) total += g.accessors[q.indices].count / 3;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const node of g.nodes) {
    if (node.mesh === undefined) continue; const t = node.translation ?? [0, 0, 0];
    for (const q of g.meshes[node.mesh].primitives) {
      const slot = p.slots[q.material]; if (!slot) continue;
      const P = read(q.attributes.POSITION) as Float32Array, N = read(q.attributes.NORMAL) as Float32Array, U = read(q.attributes.TEXCOORD_0) as Float32Array, I = read(q.indices) as Uint32Array;
      const goal = Math.floor((I.length / 3) * Math.min(1, p.tris / total)) * 3;
      const attr = new Float32Array((P.length / 3) * 2); attr.set(U);
      const [thin] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, attr, 2, [0.4, 0.4], null, goal, 0.05, ["LockBorder"].slice(0, 0) as never);
      const map = new Map<number, number>();
      for (const v of thin) { let k = map.get(v); if (k === undefined) { k = pos.length / 3; map.set(v, k); pos.push(P[v * 3] + t[0], P[v * 3 + 1] + t[1], P[v * 3 + 2] + t[2]); nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); const wrap = (x: number) => x - Math.floor(x); uv.push((slot.slot % 2) * 0.5 + 0.002 + wrap(Math.min(0.9999, Math.max(-0.9999, U[v * 2]))) * 0.496, 1 - ((slot.slot >> 1) * 0.5 + 0.002 + wrap(Math.min(0.9999, Math.max(-0.9999, U[v * 2 + 1]))) * 0.496)); } idx.push(k); }
    }
  }
  // Stand on the ground, centred
  let x0 = 9, x1 = -9, y0 = 9, z0 = 9, z1 = -9, y1 = -9; for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= (x0 + x1) / 2; pos[i + 1] -= y0; pos[i + 2] -= (z0 + z1) / 2; }
  console.log(p.name, "tris", total, "->", idx.length / 3, "verts", pos.length / 3, "size", [x1 - x0, y1 - y0, z1 - z0].map((v) => v.toFixed(2)).join(" x "));
  head.push({ name: p.name, layer: p.slots[0].layer, verts: pos.length / 3, index: idx.length });
  chunks.push(Buffer.from(new Float32Array(pos).buffer), Buffer.from(new Float32Array(nor).buffer), Buffer.from(new Float32Array(uv).buffer), Buffer.from(new Uint32Array(idx).buffer));
  for (const s of new Set(p.slots)) { const uri = g.images.map((i: { uri: string }) => i.uri).find((u: string) => s.image.test(u)); layers[s.layer].push({ input: await sharp(dir + uri).resize(512, 512).toBuffer(), left: (s.slot % 2) * 512, top: (s.slot >> 1) * 512 }); }
}
const json = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4); len.writeUInt32LE(json.length); const pad = Buffer.alloc((4 - ((4 + json.length) % 4)) % 4);
const file = gzipSync(Buffer.concat([len, json, pad, ...chunks]), { level: 9 }); writeFileSync(`${out}/models.bin`, file); console.log("models.bin", file.length);
for (let i = 0; i < 2; i++) await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#888" } }).composite(layers[i]).webp({ quality: 82 }).toFile(`${out}/tex/models${i ? 2 : ""}.webp`);
