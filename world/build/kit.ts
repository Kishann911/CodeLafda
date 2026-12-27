/** Shared parts used to furnish the rooms: paints, lamps, screens and small things that people leave on desks. */
import { cell, frac, GEAR, PRINTS, SIGNS, type Rect, type SignName } from "./atlas";
import { ROOMS, type RoomId } from "../../game/map";
import { GROUP, LAYER, Mesh, type Paint, rng } from "./mesh";

export type Vec = [number, number, number];
/** A glowing rectangle that lights the room when it is baked. `u` and `v` are half edges; it shines towards u x v. */
export interface Emitter { at: Vec; u: Vec; v: Vec; group: number; power: number }
/** What a monitor shows. The pictures are drawn by the screen shader. */
export const SCREEN = { code: 0, logs: 1, graphs: 2, chat: 3, error: 4, lock: 5, cctv: 6, release: 7, off: 8, phone: 9, arcade: 10, lift: 11 } as const;
export interface Screen { room: RoomId; at: Vec; u: Vec; v: Vec; kind: number; seed: number; station?: string }
export interface Led { room: RoomId; at: Vec; color: number; rate: number; size: number }
export interface ModelData { pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array; layer: number }
export type Models = Record<string, ModelData>;

export const PAINT = {
  oak: { layer: LAYER.oak, color: 0xf2e2cc, rough: 0.5, scale: 1.1 }, walnut: { layer: LAYER.oak, color: 0x7a5238, rough: 0.42, scale: 1.1 },
  black: { color: 0x17181a, rough: 0.55 }, blackMetal: { layer: LAYER.metal, color: 0x26282b, rough: 0.45, metal: 0.6 }, steel: { layer: LAYER.metal, color: 0xc8ccd0, rough: 0.32, metal: 1, scale: 0.8 },
  chrome: { color: 0xe4e6e8, rough: 0.14, metal: 1 }, white: { color: 0xe9e7e2, rough: 0.5 }, grey: { color: 0x7b7f84, rough: 0.6 }, darkGrey: { color: 0x34373b, rough: 0.65 },
  rubber: { color: 0x0e0e0f, rough: 0.85 }, brass: { layer: LAYER.metal, color: 0xc79a4e, rough: 0.28, metal: 1 }, paper: { color: 0xf4f1e8, rough: 0.9 },
  chai: { color: 0xa8683a, rough: 0.25 }, soil: { color: 0x2c2018, rough: 0.95 },
} satisfies Record<string, Paint>;

/** One room being furnished: its mesh plus everything that is not plain geometry. */
export class Kit {
  readonly m = new Mesh(); readonly emitters: Emitter[] = []; readonly screens: Screen[] = []; readonly leds: Led[] = []; readonly r: () => number;
  constructor(readonly room: RoomId, readonly models: Models, seed: number) { this.r = rng(seed * 7919 + 13); }
  /** True when a point lies in this room and at least `gap` metres from its walls. */
  private inside(p: Vec, gap: number) { const r = ROOMS.find((q) => q.id === this.room)!; return p[0] > r.x0 + gap && p[0] < r.x1 - gap && p[2] > r.z0 + gap && p[2] < r.z1 - gap; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.r() * a.length) % a.length]; }
  /** Local frame as a person looking at the thing sees it: they stand at +z, `yaw` is the way they face. */
  seen(x: number, y: number, z: number, yaw: number, f: () => void) { this.m.at(x, y, z, yaw, f); }

  emit(at: Vec, u: Vec, v: Vec, group: number, power: number) { this.emitters.push({ at: this.m.point(...at), u: this.m.dir(...u), v: this.m.dir(...v), group, power }); }
  led(x: number, y: number, z: number, color: number, rate = 0, size = 0.012) { this.leds.push({ room: this.room, at: this.m.point(x, y, z), color, rate, size }); }
  decal(w: number, h: number, layer: number, r: Rect | [number, number, number, number], z = 0.002, p: Paint = {}) {
    this.m.paint({ rough: 0.6, ...p, layer }); this.m.picture(w, h, r[2] > 1 ? frac(r as Rect) : (r as [number, number, number, number]), z);
  }
  sign(name: SignName, w: number, z = 0.002, glow = 0.05) { this.decal(w, w / 8, LAYER.signs, SIGNS[name], z, { rough: 0.45, glow, group: GROUP.emergency }); }
  put(name: string, p: Paint = {}, size = 1) { const g = this.models[name]; if (!g) return; this.m.paint({ rough: 0.6, ...p, layer: g.layer }); this.m.push().size(size).model(g).pop(); }

  /** A display. Local frame: centred, facing +z. */
  screen(w: number, h: number, kind: number, o: { z?: number; power?: number; station?: string; seed?: number } = {}) {
    const z = o.z ?? 0.004;
    this.screens.push({ room: this.room, at: this.m.point(0, 0, z), u: this.m.dir(w / 2, 0, 0), v: this.m.dir(0, h / 2, 0), kind, seed: o.seed ?? Math.floor(this.r() * 1000), station: o.station });
    if (kind !== SCREEN.off) this.emit([0, 0, z + 0.01], [w / 2, 0, 0], [0, h / 2, 0], GROUP.screens, o.power ?? 1);
  }
  monitor(w: number, h: number, kind: number, o: { stand?: number; station?: string; power?: number; tilt?: number; notes?: boolean } = {}) {
    const m = this.m, up = o.stand ?? 0.14;
    m.paint(PAINT.blackMetal); m.block(0, 0, -0.03, 0.24, 0.012, 0.18, 0.004); m.block(0, 0.01, -0.07, 0.045, up + h * 0.5, 0.03, 0.006);
    m.push().move(0, up + h / 2, 0).turnX(o.tilt ?? -0.05);
    m.paint(PAINT.black); m.box(0, 0, -0.022, w + 0.018, h + 0.022, 0.03, 0.006); m.box(0, 0, -0.045, w * 0.5, h * 0.5, 0.03, 0.01);
    this.screen(w, h, kind, { z: -0.0055, power: o.power ?? 1.1, station: o.station });
    if (o.notes) for (let i = 0; i < 2 + this.r() * 2; i++) { m.push().move(-w / 2 + 0.04 + i * 0.075, -h / 2 - 0.016 + this.r() * 0.006, 0.002).turnZ((this.r() - 0.5) * 0.24).turnX(-0.18); this.note(0.06); m.pop(); }
    m.pop();
  }
  laptop(kind: number, open = 1.85) {
    const m = this.m; m.paint(PAINT.steel); m.block(0, 0, 0, 0.32, 0.012, 0.22, 0.004); m.push().move(0, 0.0125, 0).turnX(-Math.PI / 2); this.decal(0.3, 0.2, LAYER.prints, PRINTS.laptop, 0.0006, { rough: 0.5 }); m.pop();
    m.push().move(0, 0.012, -0.11).turnX(-(open - Math.PI / 2)); m.paint(PAINT.steel); m.block(0, 0, -0.004, 0.32, 0.21, 0.007, 0.003); m.move(0, 0.106, 0); m.paint(PAINT.black); m.box(0, 0, 0.0005, 0.314, 0.202, 0.002, 0.001); this.screen(0.296, 0.184, kind, { z: 0.0026, power: 0.9 }); m.pop();
  }
  keyboard() { const m = this.m; m.paint(PAINT.darkGrey); m.block(0, 0, 0, 0.43, 0.018, 0.135, 0.005); m.push().move(0, 0.0185, 0).turnX(-Math.PI / 2); this.decal(0.42, 0.125, LAYER.prints, PRINTS.keyboard, 0.0008); m.pop(); }
  mouse() { this.m.paint(PAINT.black); this.m.pillow(0, 0.017, 0, 0.062, 0.036, 0.11, 0.03, 4); }
  note(s = 0.075) { this.decal(s, s, LAYER.prints, cell(PRINTS.notes, 8, 4, Math.floor(this.r() * 32)), 0.0015, { rough: 0.95 }); }
  /** The small ribbed cutting-chai glass. */
  chai(full = this.r()) {
    const m = this.m; m.paint({ color: 0xcfe0dd, rough: 0.08, metal: 0.15 }); m.lathe([[0.022, 0], [0.024, 0.004], [0.026, 0.05], [0.031, 0.082], [0.029, 0.082], [0.024, 0.05]], 10);
    if (full > 0.3) { m.paint(PAINT.chai); m.cyl(0, 0.004, 0, 0.0235, 0.0275, 0.062, 10); } else { m.paint({ color: 0x5a3820, rough: 0.4 }); m.cyl(0, 0.004, 0, 0.0232, 0.0236, 0.006, 10); }
  }
  tumbler() { const m = this.m; m.paint(PAINT.chrome); m.lathe([[0, 0], [0.03, 0.001], [0.031, 0.01], [0.037, 0.095], [0.0385, 0.097], [0.036, 0.095], [0.03, 0.012], [0, 0.01]], 14); }
  mug(color: number) { const m = this.m; m.paint({ color, rough: 0.25 }); m.lathe([[0, 0], [0.038, 0.001], [0.041, 0.006], [0.041, 0.092], [0.039, 0.094], [0.036, 0.09], [0.036, 0.012], [0, 0.01]], 16); m.tube([[0.04, 0.075, 0], [0.066, 0.07, 0], [0.068, 0.035, 0], [0.04, 0.022, 0]], 0.006, 6, 4); m.paint({ color: 0x24130a, rough: 0.15 }); m.cyl(0, 0.012, 0, 0.0358, 0.0358, 0.055, 14); }
  bottle(color: number) { const m = this.m; m.paint({ color, rough: 0.3, metal: 0.7 }); m.lathe([[0, 0], [0.034, 0.001], [0.036, 0.006], [0.036, 0.17], [0.03, 0.195], [0.02, 0.21], [0.02, 0.22]], 14); m.paint(PAINT.steel); m.cyl(0, 0.218, 0, 0.022, 0.022, 0.03, 12); }
  snack() { const m = this.m, i = Math.floor(this.r() * 4); m.push().turnY(this.r() * 6).turnX(-Math.PI / 2 + 0.03); m.paint({ color: 0xb9bcc0, rough: 0.3, metal: 0.8 }); m.pillow(0, 0, 0.012, 0.11, 0.16, 0.028, 0.012, 4); this.decal(0.105, 0.155, LAYER.prints, cell(PRINTS.snacks, 4, 1, i), 0.0275, { rough: 0.35 }); m.pop(); }
  papers(n = 3) { for (let i = 0; i < n; i++) { this.m.push().move((this.r() - 0.5) * 0.06, 0.001 + i * 0.0014, (this.r() - 0.5) * 0.05).turnY((this.r() - 0.5) * 0.7).turnX(-Math.PI / 2); this.decal(0.21, 0.297, LAYER.prints, this.pick([PRINTS.paperA, PRINTS.paperB]), 0, { rough: 0.95 }); this.m.pop(); } }
  notebook(color: number) { const m = this.m; m.paint({ color, rough: 0.7, layer: LAYER.leather, scale: 0.3 }); m.block(0, 0, 0, 0.15, 0.014, 0.21, 0.003); m.paint(PAINT.paper); m.block(0.002, 0.002, 0.002, 0.148, 0.01, 0.208, 0.001); m.paint(PAINT.black); m.push().move(0.02, 0.02, 0).turnY(0.5).turnX(Math.PI / 2).cyl(0, -0.07, 0, 0.004, 0.004, 0.14, 6).pop(); }
  headphones() { const m = this.m; m.paint(PAINT.black); m.tube([[-0.08, 0.02, 0], [-0.085, 0.03, -0.07], [0, 0.035, -0.13], [0.085, 0.03, -0.07], [0.08, 0.02, 0]], 0.009, 6, 5); for (const s of [-1, 1]) m.pillow(s * 0.075, 0.025, 0.01, 0.04, 0.05, 0.075, 0.02, 4); }
  phone() { const m = this.m; m.paint(PAINT.black); m.block(0, 0, 0, 0.072, 0.008, 0.15, 0.003); }
  lanyard(color: number) { const m = this.m; m.paint({ color, rough: 0.8 }); m.tube([[0, 0.004, 0.06], [-0.05, 0.004, 0], [-0.03, 0.005, -0.1], [0.05, 0.006, -0.08], [0.06, 0.004, 0], [0, 0.005, 0.06]], 0.004, 4, 5); m.push().move(0, 0.006, 0.1).turnX(-Math.PI / 2); this.decal(0.054, 0.086, LAYER.prints, PRINTS.card, 0.002); m.pop(); }
  duck() { const m = this.m; m.paint({ color: 0xf2c21a, rough: 0.35 }); m.ball(0, 0.028, 0, 0.032, 12, 0.85); m.ball(0, 0.068, 0.012, 0.021, 10); m.paint({ color: 0xe0661a, rough: 0.4 }); m.pillow(0, 0.063, 0.035, 0.018, 0.007, 0.016, 0.003, 2); }
  penCup() { const m = this.m; m.paint(PAINT.darkGrey); m.lathe([[0, 0], [0.036, 0], [0.036, 0.1], [0.033, 0.1], [0.033, 0.01]], 12, true); for (let i = 0; i < 5; i++) { m.push().move(0, 0.01, 0).turnY(i * 1.3).turnX(0.2); m.paint({ color: this.pick([0x1c3f8c, 0xb0261e, 0x181818, 0xe0b020]), rough: 0.4 }); m.cyl(0, 0, 0, 0.004, 0.004, 0.15, 6); m.pop(); } }
  bin() { const m = this.m; m.paint(PAINT.blackMetal); m.lathe([[0, 0], [0.12, 0.002], [0.15, 0.32], [0.146, 0.32], [0.116, 0.01], [0, 0.01]], 18); m.paint(PAINT.paper); for (let i = 0; i < 4; i++) m.ball((this.r() - 0.5) * 0.12, 0.24 + this.r() * 0.05, (this.r() - 0.5) * 0.12, 0.04, 7); }

  // ---- plants
  pot(r: number, h: number, color: number) { const m = this.m; m.paint({ color, rough: 0.75, layer: LAYER.plaster, scale: 0.6 }); m.lathe([[0, 0], [r * 0.72, 0.003], [r * 0.78, 0.02], [r, h - 0.02], [r, h], [r * 0.93, h], [r * 0.9, h - 0.04], [0, h - 0.04]], 20); m.paint(PAINT.soil); m.cyl(0, h - 0.05, 0, r * 0.9, r * 0.9, 0.012, 16); }
  palm(h: number) {
    const m = this.m; this.pot(0.21, 0.36, this.pick([0xd8d2c6, 0x3b3f42, 0xa85f3c]));
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + this.r() * 0.4, lean = 0.12 + (i / 11) * 0.75, len = h * (0.95 - 0.28 * (i / 11)) * (0.85 + this.r() * 0.25), pts: number[][] = [];
      let fold = 1; for (let turn = 0; turn < 6; turn++) { // leaves near a wall grow upwards instead of through it
        pts.length = 0; for (let k = 0; k <= 8; k++) { const t = k / 8, bend = (lean * t + 0.75 * lean * t * t) * fold; pts.push([Math.sin(a) * Math.sin(bend) * len * t, 0.32 + Math.cos(bend) * len * t * 0.95, Math.cos(a) * Math.sin(bend) * len * t]); }
        if (pts.every((p) => this.inside(m.point(p[0], p[1], p[2]), 0.2))) break; fold *= 0.62; }
      m.paint({ color: 0x6d7f3a, rough: 0.6 }); m.tube(pts, 0.006, 4, 1);
      for (let k = 2; k <= 16; k++) { const t = k / 16 * 7.6, j = Math.min(7, Math.floor(t)), f = t - j, p = pts[j].map((v, q) => v + (pts[j + 1][q] - v) * f); for (const s of [-1, 1]) { m.paint({ color: this.pick([0x3f6b2c, 0x4c7a33, 0x355d28, 0x5a8238]), rough: 0.5 }); m.push().move(p[0], p[1], p[2]).turnY(a + s * (1.15 - k * 0.03)); m.leaf(0.3 * Math.sin(0.5 + k / 16 * 2.2), 0.03, 0.35, 0.9, 0.25, 3); m.pop(); } }
    }
  }
  snakePlant(h: number) { const m = this.m; this.pot(0.17, 0.26, this.pick([0xe4ded2, 0x505a52, 0x2f3336])); for (let i = 0; i < 13; i++) { const a = i * 2.4; m.paint({ color: this.pick([0x3f5b39, 0x55734a, 0x6f8450]), rough: 0.45 }); m.push().move(Math.sin(a) * 0.012 * i * 0.8, 0.2, Math.cos(a) * 0.012 * i * 0.8).turnY(a); m.leaf(h * (1 - i * 0.045) * (0.8 + this.r() * 0.25), 0.075, 1.42 - i * 0.022, 0.12, 0.35, 5, 1.6); m.pop(); } }
  bigLeaf(h: number, pot = true) { const m = this.m; if (pot) this.pot(0.2, 0.34, this.pick([0xd9d4ca, 0xb8683f, 0x3a4248])); for (let i = 0; i < 16; i++) { const a = i * 2.4 + 0.3, s = 0.35 + (i / 16) * 0.65, y = 0.3 + s * h * (0.55 + this.r() * 0.3), out = 0.06 + (1 - s) * 0.16; m.paint({ color: 0x55703a, rough: 0.6 }); m.tube([[0, 0.28, 0], [Math.sin(a) * out * 0.5, y * 0.7 + 0.08, Math.cos(a) * out * 0.5], [Math.sin(a) * out, y, Math.cos(a) * out]], 0.006, 4, 3); m.paint({ color: this.pick([0x2f5a33, 0x3b6b3a, 0x487a3f, 0x2a4e30]), rough: 0.32 }); m.push().move(Math.sin(a) * out, y, Math.cos(a) * out).turnY(a); m.leaf(0.34 + this.r() * 0.12, 0.2, 0.5, 1.2, 0.22, 6); m.pop(); } }

  // ---- lights. `on` false draws a fitting that is switched off for the night.
  linear(x: number, y: number, z: number, len: number, along: "x" | "z", o: { on?: boolean; group?: number; power?: number; hang?: number } = {}) {
    const m = this.m, on = o.on ?? true, g = o.group ?? GROUP.tubes;
    m.at(x, y, z, along === "x" ? 0 : Math.PI / 2, () => {
      m.paint(PAINT.black); m.box(0, 0.035, 0, len, 0.06, 0.07, 0.004); m.paint({ color: 0xfff6e8, glow: on ? 0.55 : 0, group: g, rough: 0.4 }); m.push().turnX(Math.PI / 2).patch([-len / 2 + 0.01, -0.028, -0.004], [len - 0.02, 0, 0], [0, 0.056, 0], 9).pop();
      if (o.hang) { m.paint(PAINT.black); for (const s of [-1, 1]) m.cyl(s * len * 0.4, 0.06, 0, 0.002, 0.002, o.hang, 4, false); }
      if (on) this.emit([0, -0.01, 0], [len / 2, 0, 0], [0, 0, 0.03], g, o.power ?? 14);
    });
  }
  panel(x: number, y: number, z: number, w: number, d: number, o: { on?: boolean; group?: number; power?: number; color?: number } = {}) {
    const m = this.m, on = o.on ?? true, g = o.group ?? GROUP.tubes; m.at(x, y, z, 0, () => { m.paint(PAINT.white); m.box(0, 0, 0, w + 0.04, 0.02, d + 0.04, 0.004); m.paint({ color: o.color ?? 0xf4f7ff, glow: on ? 0.42 : 0, group: g }); m.push().turnX(Math.PI / 2).patch([-w / 2, -d / 2, 0.0115], [w, 0, 0], [0, d, 0], 0.6).pop(); if (on) this.emit([0, -0.02, 0], [w / 2, 0, 0], [0, 0, d / 2], g, o.power ?? 4); });
  }
  pendant(x: number, y: number, z: number, r: number, drop: number, color: number, o: { on?: boolean; power?: number; group?: number } = {}) {
    const m = this.m, on = o.on ?? true, g = o.group ?? GROUP.warm; m.at(x, y, z, 0, () => {
      m.paint(PAINT.black); m.cyl(0, r * 0.8, 0, 0.003, 0.003, drop, 5, false); m.cyl(0, r * 0.7, 0, 0.025, 0.02, 0.07, 10); m.paint({ color, rough: 0.35, metal: 0.35 }); m.lathe([[r, 0], [r * 0.93, r * 0.28], [r * 0.6, r * 0.62], [0.03, r * 0.78]], 24);
      m.paint({ color: 0xfff0d8, rough: 0.5, glow: on ? 0.12 : 0, group: g }); m.lathe([[0.028, r * 0.76], [r * 0.58, r * 0.6], [r * 0.915, r * 0.27], [r * 0.985, 0]], 24); m.paint({ color: 0xffe3b4, glow: on ? 0.9 : 0, group: g }); m.ball(0, r * 0.36, 0, 0.045, 10);
      if (on) this.emit([0, r * 0.12, 0], [r * 0.45, 0, 0], [0, 0, r * 0.45], g, o.power ?? 18);
    });
  }
  downlight(x: number, y: number, z: number, o: { on?: boolean; power?: number; group?: number } = {}) { const m = this.m, on = o.on ?? true, g = o.group ?? GROUP.warm; m.at(x, y, z, 0, () => { m.paint(PAINT.black); m.lathe([[0.085, -0.004], [0.06, -0.006], [0.055, 0.03]], 16); m.paint({ color: 0xffeccc, glow: on ? 0.85 : 0, group: g }); m.push().turnX(Math.PI / 2).patch([-0.05, -0.05, -0.02], [0.1, 0, 0], [0, 0.1, 0], 9).pop(); if (on) this.emit([0, -0.012, 0], [0.05, 0, 0], [0, 0, 0.05], g, o.power ?? 60); }); }
  /** Battery light that comes on when the power fails. */
  emergency(x: number, y: number, z: number, yaw: number) { const m = this.m; this.seen(x, y, z, yaw, () => { m.paint(PAINT.white); m.box(0, 0, 0.04, 0.28, 0.1, 0.07, 0.01); for (const s of [-1, 1]) m.at(s * 0.08, -0.02, 0.09, 0, () => { m.paint(PAINT.white); m.ball(0, 0, 0, 0.045, 10); m.paint({ color: 0xffe9cf, glow: 0.8, group: GROUP.emergency }); m.push().turnX(0.5).cyl(0, 0, 0.0, 0.03, 0.03, 0.002, 10).move(0, 0, 0.02).box(0, 0, 0.02, 0.045, 0.045, 0.012).pop(); }); this.emit([0, -0.04, 0.13], [0.09, 0, 0], [0, 0.03, 0.02], GROUP.emergency, 9); }); }
  exit(x: number, y: number, z: number, yaw: number, name: SignName | "exit" = "exit") { const m = this.m; this.seen(x, y, z, yaw, () => { m.paint(PAINT.darkGrey); m.box(0, 0, 0, 0.42, 0.17, 0.03, 0.006); for (const s of [0, Math.PI]) { m.push().turnY(s).move(0, 0, 0.0165); if (name === "exit") { m.paint({ color: 0x35e07a, glow: 0.12, group: GROUP.emergency }); m.patch([-0.2, -0.075, 0], [0.4, 0, 0], [0, 0.15, 0], 9); m.paint({ color: 0xffffff, glow: 0.35, group: GROUP.emergency }); this.runner(); this.emit([0, 0, 0.01], [0.2, 0, 0], [0, 0.075, 0], GROUP.emergency, 0.7); } m.pop(); } }); }
  private runner() { const m = this.m, q = (x: number, y: number, w: number, h: number, a: number) => m.push().move(x, y, 0.001).turnZ(a).patch([-w / 2, -h / 2, 0], [w, 0, 0], [0, h, 0], 9).pop(); q(0.11, 0, 0.06, 0.12, 0); q(-0.02, 0.045, 0.022, 0.022, 0.6); q(-0.03, 0.005, 0.022, 0.06, -0.35); q(-0.005, -0.035, 0.05, 0.014, 0.5); q(-0.055, -0.035, 0.05, 0.014, -0.7); q(-0.01, 0.015, 0.05, 0.012, -0.4); q(-0.13, 0, 0.07, 0.016, 0); q(-0.155, 0.012, 0.035, 0.014, 0.8); q(-0.155, -0.012, 0.035, 0.014, -0.8); }

  /** Framed print on a wall. Local frame of someone looking at it. */
  poster(i: 0 | 1 | 2 | 3 | 4, h = 0.84, frame = true) { const m = this.m, w = h * 180 / 254; if (frame) { m.paint(PAINT.black); m.box(0, 0, 0.012, w + 0.04, h + 0.04, 0.024, 0.003); } this.decal(w, h, LAYER.prints, PRINTS[`poster${i}`], frame ? 0.0255 : 0.004, { rough: frame ? 0.18 : 0.85 }); }
  gear(w: number, h: number, r: Rect, z = 0.002, p: Paint = {}) { this.decal(w, h, LAYER.gear, r, z, { rough: 0.5, ...p }); }
  socket() { this.m.paint(PAINT.white); this.m.box(0, 0, 0.005, 0.14, 0.08, 0.01, 0.003); this.m.paint(PAINT.black); for (const x of [-0.035, 0.035]) for (const [a, b] of [[0, 0.012], [-0.009, -0.006], [0.009, -0.006]]) this.m.box(x + a, b, 0.0105, 0.005, 0.005, 0.001, 0); }
  badge() { this.m.paint(PAINT.black); this.m.box(0, 0, 0.012, 0.08, 0.13, 0.024, 0.006); this.gear(0.07, 0.115, GEAR.badge, 0.025); }
}
