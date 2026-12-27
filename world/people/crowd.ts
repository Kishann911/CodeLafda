/** Loads the people and draws everyone on the floor. */
import * as THREE from "three";
import type { Look } from "../../game/contract";
import { roomAt, type RoomId } from "../../game/map";
import { HEAD_F, HEAD_V, LIGHT, PROBE, TANGENT } from "../gl/chunks";
import type { Stage } from "../stage";
import { BONES, HAIR_STYLES, PART, PEOPLE_LAYERS, POSITION_SCALE, type PeopleHeader } from "./format";
import { Body, type Doing } from "./rig";

const MAX = 13, SPAN = BONES.length * 3;
const V = HEAD_V + /* glsl */ `precision highp sampler2D; in vec4 position; in vec4 normal; in vec2 uv; in vec4 joints, weights; uniform sampler2D uBones; uniform int uRow; uniform float uGlasses; out vec3 vP, vN, vO; out vec2 vUv; flat out int vPart; out float vMask;
void main() { int part = int(position.w + .5); vec3 p = position.xyz / ${POSITION_SCALE.toFixed(1)}; vec4 a = vec4(0.), b = a, c = a; for (int i = 0; i < 4; i++) { float w = weights[i]; if (w <= 0.) continue; int j = int(joints[i] + .5) * 3; a += texelFetch(uBones, ivec2(j, uRow), 0) * w; b += texelFetch(uBones, ivec2(j + 1, uRow), 0) * w; c += texelFetch(uBones, ivec2(j + 2, uRow), 0) * w; }
  vec4 q = vec4(p, 1.); vP = vec3(dot(a, q), dot(b, q), dot(c, q)); vN = vec3(dot(a.xyz, normal.xyz), dot(b.xyz, normal.xyz), dot(c.xyz, normal.xyz)); vO = p; vUv = uv * 2.; vPart = part; vMask = max(normal.w, 0.); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); if (part == ${PART.glasses} && uGlasses < .5) gl_Position = vec4(2., 2., 2., 0.); }`;
const F = HEAD_F + LIGHT + TANGENT + PROBE + /* glsl */ `uniform sampler2DArray uPeople; uniform float uLayer[10]; uniform vec3 uMean, uSkin, uHair, uTop, uBottom, uShoe, uBand; uniform float uBeard, uDim, uShow; in vec3 vP, vN, vO; in vec2 vUv; flat in int vPart; in float vMask;
void main() {
  if (uShow < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > uShow) discard;
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), alb = vec3(.5); float rough = .8, dist = length(cameraPosition - vP), alpha = 1.; vec4 t = texture(uPeople, vec3(vUv, uLayer[vPart])); vec3 c;
#ifdef HAIR
  alpha = clamp((t.a - .42) / max(fwidth(t.a), .02) + .5, 0., 1.); if (alpha < .06) discard; if (!gl_FrontFacing) N = -N; N = normalize(N + V * .25); float l = t.r * t.r * 5.4; alb = uHair * mix(.55, 1.25, clamp(l, 0., 1.6) / 1.6) ; rough = .42; vec3 irr = probeLight(vP + N * .15, N); c = shade(vP, N, V, alb, rough, 0., irr) ; vec3 dn = vec3(0., 1., 0.); float h = pow(max(0., 1. - abs(dot(normalize(V + vec3(0., 1., 0.)), normalize(dn + N * .2)) - .82) * 3.2), 3.); c += irr * (uHair * .8 + .02) * h * l * .5;
#else
  if (vPart <= ${PART.skin}) { vec3 lin = pow(t.rgb, vec3(2.2)); alb = uSkin * lin / uMean; float sl = clamp(luma(lin) / luma(uMean), 0., 2.); rough = mix(.62, .47, clamp(sl, 0., 1.)); if (vMask > 0. && uBeard > 0.) { float hair = smoothstep(.05, .95, vMask) * uBeard; alb = mix(alb, uHair * .8 + .01, hair * (.5 + .35 * hash(floor(vUv * 900.)))); rough = mix(rough, .85, hair); } }
  else if (vPart == ${PART.eye}) { alb = pow(t.rgb, vec3(2.2)) * .8; rough = .07; }
  else if (vPart == ${PART.brow}) { if (t.a < .4) discard; alb = uHair * .6 + .004; }
  else if (vPart == ${PART.lanyard}) { if (!gl_FrontFacing) N = -N; if (vUv.x > 1.2) { alb = uBand; rough = .7; } else { vec2 u = vUv; alb = vec3(.82); rough = .25; if (u.y > .8) alb = uBand; if (length((u - vec2(.5, .56)) * vec2(1., 1.5)) < .17) alb = uSkin; if (u.y > .36 && u.y < .47 && abs(u.x - .5) < .24) alb = uTop; if ((abs(u.y - .26) < .025 && abs(u.x - .5) < .3) || (abs(u.y - .16) < .015 && abs(u.x - .5) < .2)) alb = vec3(.12); if (abs(u.y - .93) < .022 && abs(u.x - .5) < .1) alb = vec3(.02); } }
  else if (vPart == ${PART.glasses}) { alb = vec3(.012); rough = .22; }
  else { alb = (vPart == ${PART.top} ? uTop : vPart == ${PART.bottom} ? uBottom : uShoe) * t.r * t.r / .4; rough = vPart == ${PART.shoe} ? .5 : .92; vec2 n = t.gb * 2. - 1.; N = bumped(N, vP, vUv, vec2(n.x, n.y) * smoothstep(7., 1.5, dist) * .9); }
  if (!gl_FrontFacing && vPart != ${PART.lanyard}) N = -N;
  vec3 irr = probeLight(vP + N * .15, N); if (vPart <= ${PART.skin}) { vec3 soft = probeLight(vP + N * .15, normalize(N + V * .6)); irr = mix(irr, soft, vec3(.55, .3, .22)); } // light bleeds through skin, red furthest
  float under = vPart == ${PART.face} ? 1. - .45 * smoothstep(.2, -.9, N.y) : 1.; irr *= under; c = shade(vP, N, V, alb, rough, 0., irr); if (vPart > ${PART.skin} && vPart < ${PART.shoe}) { float rim = pow(1. - max(dot(N, V), 0.), 4.); c += irr * alb * rim * .6; }
#endif
  c *= uDim; outColor = put(haze(c, dist));
#ifdef HAIR
  outColor.a = alpha;
#endif
}`;

/** A web colour as linear light. `calm` pulls it towards grey, as worn cotton is. */
const lin = (h: number, calm = 0) => { const v = [16, 8, 0].map((k) => (((h >> k) & 255) / 255) ** 2.2), l = v[0] * 0.21 + v[1] * 0.72 + v[2] * 0.07; return new THREE.Vector3(...(v.map((c) => (c + (l - c) * calm) * (1 - calm * 0.35)) as [number, number, number])); };
const cloth = (h: number) => lin(h, 0.34), plain = (h: number) => lin(h);
const SKIN = [0xd3a07c, 0xc18a63, 0xab744f, 0x93603f, 0x7a4c32, 0x5f3a27].map(plain), HAIR = [0x17120f, 0x201612, 0x2e1c14, 0x4a2c1a, 0x55524e].map(plain), TOP = [0x9c3b2e, 0x2f5d73, 0xcaa24a, 0x3f6b4c, 0xd6cfc0, 0x5b4a78, 0x24364f, 0xc4693a, 0x7f8a90, 0x2a2c2f].map(cloth), BOTTOM = [0x2f3f57, 0x23262b, 0x8a7a5e, 0x47505a, 0x3b3330].map(cloth), SHOE = [0x6b4329, 0x26282b, 0xb9b4aa].map(plain);

export interface Person { id: string; body: Body; group: THREE.Group; doing: Doing; uniforms: Record<string, THREE.IUniform>; height: number; meshes: { mesh: THREE.Mesh; near: number; far: number; at: number }[]; row: number; dim: number; hidden: boolean; /** 0 to 1: how much of them is drawn while they come into view or leave it */ show: number }
interface Shape { geo: THREE.BufferGeometry; near: number; far: number; layers: Record<number, number> }

export class Crowd {
  private bones = new Float32Array(MAX * SPAN * 4); private tex: THREE.DataTexture; private shapes = new Map<string, Shape>(); private head!: PeopleHeader; private pictures!: THREE.WebGLArrayRenderTarget; readonly people = new Map<string, Person>(); private rows = new Set<number>(); private bodyMat!: THREE.RawShaderMaterial; private hairMat!: THREE.RawShaderMaterial; private trash: { dispose(): void }[] = [];
  constructor(private stage: Stage) { this.tex = new THREE.DataTexture(this.bones, SPAN, MAX, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.trash.push(this.tex); }
  async load(unpack: (name: string) => Promise<ArrayBuffer>, fillArray: (size: number, names: readonly string[]) => Promise<THREE.WebGLArrayRenderTarget>) {
    const [buf, pictures] = await Promise.all([unpack("people.bin"), fillArray(512, PEOPLE_LAYERS.map((n) => `people/${n}`))]); this.pictures = pictures; this.trash.push(pictures); const n = new DataView(buf).getUint32(0, true); this.head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as PeopleHeader; let at = 4 + n; const take = (bytes: number) => { const s = at; at += bytes + ((4 - (bytes % 4)) % 4); return s; };
    for (const m of this.head.meshes) { const g = new THREE.BufferGeometry(), c = m.verts; g.setAttribute("position", new THREE.BufferAttribute(new Int16Array(buf, take(c * 8), c * 4), 4)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, take(c * 4), c * 4), 4, true)); g.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(buf, take(c * 4), c * 2), 2, true)); g.setAttribute("joints", new THREE.BufferAttribute(new Uint8Array(buf, take(c * 4), c * 4), 4)); g.setAttribute("weights", new THREE.BufferAttribute(new Uint8Array(buf, take(c * 4), c * 4), 4, true)); const near = new Uint16Array(buf, take(m.near * 2), m.near), far = new Uint16Array(buf, take(m.far * 2), m.far), idx = new Uint16Array(m.near + m.far); idx.set(near); idx.set(far, m.near); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); this.trash.push(g); this.shapes.set(m.name, { geo: g, near: m.near, far: m.far, layers: m.layers }); }
    const make = (defines: Record<string, string>, o: Partial<THREE.ShaderMaterialParameters>) => { const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V, fragmentShader: F, defines: { ...defines, MOVING: "" }, side: THREE.DoubleSide, ...o }); this.trash.push(m); return m; }; this.bodyMat = make({}, {}); this.hairMat = make({ HAIR: "" }, { alphaToCoverage: true });
  }
  get(id: string) { return this.people.get(id); }
  /** Adds a person, or changes nothing when they are already here with the same look. */
  add(id: string, look: Look, band: string): Person {
    const old = this.people.get(id), key = JSON.stringify([look, band]); if (old && old.group.userData.key === key) return old; if (old) this.remove(id);
    const style = HAIR_STYLES[look.hairStyle % HAIR_STYLES.length], fig = look.hairStyle % HAIR_STYLES.length < 4 ? "m" : "f", build = look.build % 3, b = this.head.bodies.find((q) => q.figure === fig && q.build === build)!; let row = 0; while (this.rows.has(row)) row++; if (row >= MAX) throw new Error("Too many people"); this.rows.add(row);
    const seed = [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % 997, room = this.stage.rooms.get("lobby")!.uniforms, u: Record<string, THREE.IUniform> = { ...room, uEnv: { value: null }, uEnvAt: { value: null }, uBoxMin: { value: null }, uBoxMax: { value: null }, uPeople: { value: this.pictures.texture }, uBones: { value: this.tex }, uRow: { value: row }, uGlasses: { value: look.glasses ? 1 : 0 }, uSkin: { value: SKIN[look.skin % SKIN.length] }, uHair: { value: HAIR[look.hair % HAIR.length] }, uTop: { value: TOP[look.top % TOP.length] }, uBottom: { value: BOTTOM[look.bottom % BOTTOM.length] }, uShoe: { value: SHOE[(look.bottom + look.top) % SHOE.length] }, uBand: { value: lin(parseInt(band.replace("#", ""), 16)) }, uBeard: { value: fig === "m" ? [0, 0.35, 1, 0.55, 0][(look.top + look.hair) % 5] : 0 }, uDim: { value: 1 }, uShow: { value: 1 }, uMean: { value: new THREE.Vector3(...(this.head.means[PEOPLE_LAYERS.indexOf(`skin-${fig}-face`)] as [number, number, number])) }, uLayer: { value: new Array(10).fill(0) } };
    const group = new THREE.Group(), meshes: Person["meshes"] = []; group.userData.key = key; for (const [name, mat] of [[`${fig}${build}${look.top % 2}`, this.bodyMat], [`${fig}${build}-${style}`, this.hairMat]] as const) { const s = this.shapes.get(name)!, m = mat.clone(); m.uniforms = u; if (mat === this.hairMat) m.uniforms = { ...u, uLayer: { value: new Array(10).fill(0) } }; for (const [p, l] of Object.entries(s.layers)) (m.uniforms.uLayer.value as number[])[+p] = l; const geo = new THREE.BufferGeometry(); geo.setIndex(s.geo.index); for (const k of Object.keys(s.geo.attributes)) geo.setAttribute(k, s.geo.attributes[k]); geo.boundingSphere = s.geo.boundingSphere; const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.layers.set(2); group.add(mesh); meshes.push({ mesh, near: s.near, far: s.far, at: s.near }); }
    this.stage.scene.add(group); const p: Person = { id, body: new Body(b.joints, seed, b.height / 1.72), group, doing: { x: 0, z: 0, yaw: 0, posture: "stand", handY: 1, reach: 0.4, talk: 0 }, uniforms: u, height: b.height, meshes, row, dim: 1, hidden: false, show: 1 }; this.people.set(id, p); return p;
  }
  remove(id: string) { const p = this.people.get(id); if (!p) return; this.stage.scene.remove(p.group); for (const m of p.meshes) (m.mesh.material as THREE.Material).dispose(); this.rows.delete(p.row); this.people.delete(id); }
  /** Moves everyone. Call once per frame, before drawing. */
  update(dt: number, eye: THREE.Vector3) {
    const S = this.stage, B = S.blobs; let blobs = 0;
    const blob = (x: number, y: number, z: number, w: number, d: number, yaw: number, k: number) => { if (blobs >= 48) return; B.at.setXYZW(blobs, x, y, z, k); B.turn.setXYZW(blobs, w, d, yaw, 0); blobs++; };
    for (const p of this.people.values()) {
      const o = p.doing, d = Math.hypot(o.x - eye.x, o.z - eye.z); p.show = d < 3.5 && !p.hidden ? 1 : Math.max(0, Math.min(1, p.show + (p.hidden ? -dt : dt) / 0.32)); if (p.show <= 0) { p.group.visible = false; continue; } p.body.update(o, dt); p.body.write(this.bones, p.row * SPAN * 4); const room = roomAt(o.x, o.z)?.id ?? "lobby", ru = S.rooms.get(room)!.uniforms; for (const m of p.meshes) { const u = (m.mesh.material as THREE.RawShaderMaterial).uniforms; u.uEnv.value = ru.uEnv.value; u.uEnvAt.value = ru.uEnvAt.value; u.uBoxMin.value = ru.uBoxMin.value; u.uBoxMax.value = ru.uBoxMax.value; u.uDim.value = p.dim; u.uShow.value = p.show; m.mesh.geometry.setDrawRange(d > 13 ? m.near : 0, d > 13 ? m.far : m.near); } p.group.userData.room = room; p.group.visible = true;
      if (d < 16) { const sit = o.posture === "sit" || o.posture === "sitdesk"; blob(o.x, 0.012, o.z, 0.95, 0.85, o.yaw, (sit ? 0.35 : 0.5) * p.show); for (const k of [0, 1] as const) { const f = p.body.feet[k], h = Math.max(0, 1 - f.lift * 7); blob(f.x + Math.sin(f.yaw) * 0.06, 0.014, f.z + Math.cos(f.yaw) * 0.06, 0.2, 0.4, f.yaw, 0.62 * h * p.show); } }
    } B.count = blobs; this.tex.needsUpdate = true;
  }
  /** Puts one person in a pose at once, outside the normal update. */
  pose(p: Person, x: number, z: number, yaw: number) {
    Object.assign(p.doing, { x, z, yaw, posture: "stand", talk: 0, raise: 0, lookX: x - 0.2, lookY: p.height - 0.1, lookZ: z - 3 }); p.body.jump(x, z, yaw); for (let i = 0; i < 40; i++) p.body.update(p.doing, 0.05); p.body.write(this.bones, p.row * SPAN * 4); this.tex.needsUpdate = true;
    const ru = this.stage.rooms.get(roomAt(x, z)?.id ?? "lobby")!.uniforms; for (const m of p.meshes) { const u = (m.mesh.material as THREE.RawShaderMaterial).uniforms; u.uEnv.value = ru.uEnv.value; u.uEnvAt.value = ru.uEnvAt.value; u.uBoxMin.value = ru.uBoxMin.value; u.uBoxMax.value = ru.uBoxMax.value; m.mesh.geometry.setDrawRange(0, m.near); } p.group.visible = true;
  }
  /** Shows only people in the given rooms. */
  cull(rooms: readonly RoomId[] | null, except?: string) { for (const p of this.people.values()) p.group.visible = p.show > 0 && p.id !== except && (!rooms || rooms.includes(p.group.userData.room as RoomId)); }
  dispose() { for (const id of [...this.people.keys()]) this.remove(id); for (const t of this.trash) t.dispose(); }
}
