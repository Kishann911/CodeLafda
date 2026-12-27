/** Fetches and unpacks everything the office needs. Nothing here touches the page. */
import * as THREE from "three";
import { ROOMS, type RoomId } from "../game/map";
import { GROUPS, LAYER, LAYER_COUNT, TILE_LAYERS } from "./build/mesh";
import { buildOffice, readModels, type Office } from "./build/office";
import { PROBES } from "./build/probes";
import { FULL_V } from "./gl/outside";
import { paintBoards, paintGear, paintPrints, paintSigns, PAINT_FONTS } from "./paint";

const BASE = "/world/";
export async function unpack(name: string): Promise<ArrayBuffer> {
  const r = await fetch(BASE + name); if (!r.ok || !r.body) throw new Error(`Could not load ${name} (${r.status})`);
  // Some hosts already unpack gzip on the way: look at the first two bytes instead of trusting the headers
  const raw = await r.arrayBuffer(), head = new Uint8Array(raw, 0, 2); if (head[0] !== 0x1f || head[1] !== 0x8b) return raw;
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

export interface Light {
  a: THREE.DataTexture; b: THREE.DataTexture; scale: number[]; verts: Record<RoomId, { a: Uint8Array; b: Uint8Array }>;
  /** Decoded probe light: for each group, four numbers (average, then direction) per probe. */
  probes: Float32Array[];
}
function readLight(buf: ArrayBuffer, stamp: string): Light {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { stamp: string; w: number; h: number; verts: number; rooms: Record<RoomId, number>; probes: [number, number, number]; scale: number[] };
  if (h.stamp !== stamp) throw new Error(`The baked light belongs to another version of the office (${h.stamp}, expected ${stamp}). Run: npm run bake`);
  let at = 4 + n; const src = new Uint8Array(buf); const texels = h.w * h.h, A = new Uint8Array(texels * 4), B = new Uint8Array(texels * 4), VA = new Uint8Array(h.verts * 4), VB = new Uint8Array(h.verts * 4);
  const plane = (count: number, to: Uint8Array, offset: number) => { let v = 0; for (let i = 0; i < count; i++) { v = (v + src[at++]) & 255; to[i * 4 + offset] = v; } };
  for (let g = 0; g < GROUPS; g++) plane(texels, g < 4 ? A : B, g % 4); for (let g = 0; g < GROUPS; g++) plane(h.verts, g < 4 ? VA : VB, g % 4);
  const P = h.probes[0] * h.probes[1] * h.probes[2], raw = new Uint8Array(P * 4), probes: Float32Array[] = [];
  for (let g = 0; g < GROUPS; g++) { for (let c = 0; c < 4; c++) plane(P, raw, c); const f = new Float32Array(P * 4); for (let i = 0; i < P; i++) { const v = raw[i * 4] / 255, a = v * v * h.scale[g]; f[i * 4] = a; for (let c = 1; c < 4; c++) f[i * 4 + c] = ((raw[i * 4 + c] - 128) / 127) * 3 * a; } probes.push(f); }
  const tex = (d: Uint8Array<ArrayBuffer>) => { const t = new THREE.DataTexture(d, h.w, h.h, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const verts = {} as Light["verts"]; let v = 0; for (const r of ROOMS) { const c = h.rooms[r.id]; verts[r.id] = { a: VA.slice(v * 4, (v + c) * 4), b: VB.slice(v * 4, (v + c) * 4) }; v += c; }
  return { a: tex(A), b: tex(B), scale: h.scale, verts, probes };
}

/** Copies pictures into the layers of one texture on the GPU, so that no big copy stays in memory. */
export async function fillArray(renderer: THREE.WebGLRenderer, size: number, layers: (() => Promise<TexImageSource> | TexImageSource)[], aniso: number, tick: () => void) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, layers.length, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, type: THREE.UnsignedByteType, format: THREE.RGBAFormat });
  rt.texture.anisotropy = aniso; const map = { value: null as THREE.Texture | null }, mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uMap: map }, vertexShader: FULL_V, fragmentShader: "precision highp float; uniform sampler2D uMap; in vec2 vUv; layout(location = 0) out vec4 outColor; void main() { outColor = texture(uMap, vUv); }", depthTest: false, depthWrite: false });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; const scene = new THREE.Scene(); scene.add(mesh); const cam = new THREE.Camera();
  const pictures = layers.map((f) => Promise.resolve(f()));
  for (let i = 0; i < layers.length; i++) {
    const src = await pictures[i], t = new THREE.Texture(src as HTMLImageElement); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.flipY = !(src instanceof ImageBitmap); t.needsUpdate = true; map.value = t;
    if (i === layers.length - 1) rt.texture.generateMipmaps = true;
    renderer.setRenderTarget(rt, i); renderer.render(scene, cam); renderer.setRenderTarget(null); t.dispose(); if (src instanceof ImageBitmap) src.close(); tick();
  }
  mat.dispose(); geo.dispose(); return rt;
}
export const picture = async (name: string): Promise<ImageBitmap> => { const r = await fetch(`${BASE}${name.includes("/") ? "" : "tex/"}${name}.webp`); if (!r.ok) throw new Error(`Could not load the picture ${name} (${r.status})`); return createImageBitmap(await r.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }); };
const solid = (color: string) => { const c = document.createElement("canvas"); c.width = c.height = 4; const x = c.getContext("2d")!; x.fillStyle = color; x.fillRect(0, 0, 4, 4); return c; };

export interface Loaded { office: Office; light: Light; albedo: THREE.WebGLArrayRenderTarget; normal: THREE.WebGLArrayRenderTarget }
export async function loadWorld(renderer: THREE.WebGLRenderer, sharp: boolean, progress: (done: number, what: string) => void): Promise<Loaded> {
  let done = 0; const total = LAYER_COUNT + TILE_LAYERS + 3, tick = (what: string) => progress(++done / total, what);
  await Promise.all(PAINT_FONTS.map((f) => document.fonts.load(f, "Lafda 02:47").catch(() => [])));
  const names = Object.entries(LAYER).filter(([, i]) => i > 0 && i < TILE_LAYERS).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  const modelsP = unpack("models.bin"), lightP = unpack("light.bin"), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const office = buildOffice(readModels(await modelsP)); tick("Moving in the furniture"); await new Promise((r) => setTimeout(r)); const light = readLight(await lightP, office.stamp); tick("Switching on the lights");
  const albedo = await fillArray(renderer, sharp ? 1024 : 512, [() => solid("#fff"), ...names.map((n) => () => picture(n)), () => picture("models"), () => picture("models2"), paintSigns, paintBoards, paintPrints, paintGear], aniso, () => tick("Unrolling the carpet"));
  const normal = await fillArray(renderer, 512, [() => solid("rgb(128,128,150)"), ...names.map((n) => () => picture(`${n}_n`))], Math.min(4, aniso), () => tick("Polishing the floor"));
  return { office, light, albedo, normal };
}

/** Mixes the eight baked groups into the three textures that light moving things. */
export class ProbeMix {
  readonly r: THREE.Data3DTexture; readonly g: THREE.Data3DTexture; readonly b: THREE.Data3DTexture; private rooms: Int8Array; private sum: Float32Array[];
  constructor(private groups: Float32Array[]) {
    const n = PROBES.nx * PROBES.ny * PROBES.nz, make = () => { const t = new THREE.Data3DTexture(new Uint16Array(n * 4), PROBES.nx, PROBES.nz, PROBES.ny); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 4; t.needsUpdate = true; return t; };
    this.r = make(); this.g = make(); this.b = make(); this.sum = [0, 1, 2].map(() => new Float32Array(n * 4)); this.rooms = new Int8Array(n);
    for (let i = 0; i < n; i++) { const x = PROBES.x0 + (i % PROBES.nx) * PROBES.step, z = PROBES.z0 + (Math.floor(i / PROBES.nx) % PROBES.nz) * PROBES.step; this.rooms[i] = Math.max(0, ROOMS.findIndex((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1)); }
  }
  /** `colors` holds the tint and strength of each group; `accent` replaces group 5 room by room. */
  mix(colors: THREE.Vector3[], accent: THREE.Vector3[]) {
    const n = this.rooms.length;
    for (let c = 0; c < 3; c++) { const out = this.sum[c].fill(0); for (let g = 0; g < GROUPS; g++) { const src = this.groups[g]; if (g === 5) { const k = accent.map((v) => v.getComponent(c)); for (let i = 0; i < n; i++) { const q = k[this.rooms[i]]; for (let j = i * 4; j < i * 4 + 4; j++) out[j] += src[j] * q; } continue; } const k = colors[g].getComponent(c); if (k < 1e-5) continue; for (let i = 0; i < n * 4; i++) out[i] += src[i] * k; } const t = [this.r, this.g, this.b][c], d = t.image.data as unknown as Uint16Array; for (let i = 0; i < n * 4; i++) d[i] = THREE.DataUtils.toHalfFloat(out[i]); t.needsUpdate = true; }
  }
  /** Light at a point on the CPU: the average, and the direction most of it comes from. */
  at(x: number, y: number, z: number): { level: number; x: number; z: number } { const ix = Math.max(0, Math.min(PROBES.nx - 1, Math.round((x - PROBES.x0) / PROBES.step))), iz = Math.max(0, Math.min(PROBES.nz - 1, Math.round((z - PROBES.z0) / PROBES.step))), iy = y < 0.6 ? 0 : y < 1.35 ? 1 : y < 2 ? 2 : 3, o = ((iy * PROBES.nz + iz) * PROBES.nx + ix) * 4, s = this.sum; return { level: (s[0][o] + s[1][o] + s[2][o]) / 3, x: (s[0][o + 1] + s[1][o + 1] + s[2][o + 1]) / 3, z: (s[0][o + 3] + s[1][o + 3] + s[2][o + 3]) / 3 }; }
  dispose() { this.r.dispose(); this.g.dispose(); this.b.dispose(); }
}
