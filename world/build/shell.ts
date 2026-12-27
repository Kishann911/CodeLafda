/** Floors, walls, ceilings, windows and door frames. These carry a baked light map; everything else is lit per vertex. */
import { DOORS, FLOOR, GLASS, roomAt, ROOMS, WALLS, type Door, type RoomId } from "../../game/map";
import { GROUP, LAYER, Mesh, type MeshData, type Paint, rng } from "./mesh";
import type { Emitter, Vec } from "./kit";
import { PAINT } from "./kit";

export const H = 3.5; // underside of the concrete slab
export const HEAD = { door: 2.2, arch: 2.65 } as const;
export const SKYLIGHT = { x0: 14.5, x1: 29.5, z0: 15.6, z1: 18.4 } as const;

/** A rectangle of the light map and where each of its texels lies in the world. */
export interface Chart { room: RoomId; o: Vec; u: Vec; v: Vec; n: Vec; px: number; py: number; w: number; h: number }
export const ATLAS = { w: 1024, h: 768 } as const;
export interface ShellData extends MeshData { lm: Float32Array }
/** A pane of glass. `window` looks outside through the rain, `clear` looks into the next room. */
export interface Pane { room: RoomId; o: Vec; u: Vec; v: Vec; kind: "window" | "clear" | "skylight"; other?: RoomId }

const plaster = (color: number): Paint => ({ layer: LAYER.plaster, color, rough: 0.82, scale: 2.4 });
interface Style { floor: Paint; tiles?: (x: number, z: number, r: () => number) => number; ceil: Paint; top: number; walls: { to: number; paint: Paint }[]; skirt?: Paint }
const slab: Paint = { layer: LAYER.slab, color: 0x8d8c88, rough: 0.9, scale: 3 }, white: Paint = { layer: LAYER.plaster, color: 0xe6e4de, rough: 0.9, scale: 1.2 };
const dark: Paint = { layer: LAYER.slab, color: 0x4a4b4e, rough: 0.92, scale: 3 };
const two = (low: number, high: number, at = 1.1) => [{ to: at, paint: plaster(low) }, { to: at + 0.03, paint: { color: 0x2a2c2e, rough: 0.5 } }, { to: H, paint: plaster(high) }];

export const STYLE: Record<RoomId, Style> = {
  server: { floor: { layer: LAYER.raised, color: 0xb9c0c6, scale: 1.2 }, ceil: white, top: 3.1, walls: [{ to: H, paint: plaster(0xa9b6c0) }] },
  noc: { floor: { layer: LAYER.carpet, color: 0x2c3442, scale: 1 }, tiles: (x, _z, r) => (r() < 0.12 ? 0x39465c : 0x2b3340 + (r() < 0.5 ? 0x030303 : 0)), ceil: dark, top: 3.3, walls: [{ to: H, paint: { layer: LAYER.fabric, color: 0x39414e, rough: 0.95, scale: 0.8 } }] },
  standup: { floor: { layer: LAYER.carpet, color: 0x6e6a62, scale: 1 }, tiles: (_x, z, r) => (Math.abs(z - 4.4) < 2.6 && r() < 0.9 ? 0x7d6a4c : r() < 0.14 ? 0xb07a2c : 0x625f5a), ceil: white, top: 3.2, walls: [{ to: H, paint: plaster(0xe5ddcd) }] },
  cabin: { floor: { layer: LAYER.planks, color: 0x8a6448, rough: 0.5, scale: 1.6 }, ceil: white, top: 3, walls: [{ to: H, paint: plaster(0x4d5a55) }] },
  pantry: { floor: { layer: LAYER.terrazzo, color: 0xf2ece0, scale: 1.6 }, ceil: white, top: 3.1, walls: two(0x2f7f78, 0xf0e8d8, 1.25) },
  north: { floor: { layer: LAYER.concrete, color: 0x9a9b9a, rough: 0.35, scale: 2.4 }, ceil: slab, top: H, walls: two(0x3d6b73, 0xe2ddd2) },
  power: { floor: { layer: LAYER.concrete, color: 0x77756f, scale: 2.4 }, ceil: slab, top: H, walls: two(0x6d705f, 0xb5b2a4, 1.4) },
  floor: { floor: { layer: LAYER.carpet, color: 0x4b525a, scale: 1 }, tiles: (x, z, r) => { const lane = z < 13.2 || z > 20.8; const wave = Math.sin(x * 0.45) * 0.8 + 13.4; if (lane && Math.abs(z - (z < 17 ? wave - 0.6 : 34.2 - wave)) < 0.4) return 0xc07a34; const q = r(); return q < 0.1 ? 0x6b7680 : q < 0.16 ? 0x2f7f78 : q < 0.55 ? 0x474e57 : 0x4e565f; }, ceil: slab, top: H, walls: [{ to: H, paint: plaster(0xe4dfd4) }] },
  qa: { floor: { layer: LAYER.terrazzo, color: 0xdfe4e6, scale: 1.8 }, ceil: white, top: 3.1, walls: [{ to: H, paint: plaster(0xe9ebea) }] },
  south: { floor: { layer: LAYER.concrete, color: 0x9a9b9a, rough: 0.35, scale: 2.4 }, ceil: slab, top: H, walls: two(0xb0763a, 0xe2ddd2) },
  archive: { floor: { layer: LAYER.concrete, color: 0x6d6a66, scale: 2 }, ceil: slab, top: 3.3, walls: two(0x7d7a62, 0xc9c2a8, 1.3) },
  lounge: { floor: { layer: LAYER.planks, color: 0xc59a70, rough: 0.5, scale: 1.8 }, ceil: dark, top: H, walls: [{ to: H, paint: { layer: LAYER.brick, color: 0xffffff, rough: 0.9, scale: 1.5 } }] },
  lobby: { floor: { layer: LAYER.terrazzo, color: 0xd9cfc0, scale: 1.8 }, ceil: white, top: 3.2, walls: [{ to: H, paint: { layer: LAYER.oak, color: 0x8a5f40, rough: 0.42, scale: 1.3 } }] },
  studio: { floor: { layer: LAYER.planks, color: 0xd9b88e, rough: 0.55, scale: 1.8 }, ceil: white, top: 3.3, walls: [{ to: H, paint: plaster(0xe9e2d6) }] },
  terrace: { floor: { layer: LAYER.planks, color: 0x6f5a49, rough: 0.35, scale: 1.4 }, ceil: slab, top: H, walls: [{ to: H, paint: { layer: LAYER.slab, color: 0x8f8d88, rough: 0.85, scale: 3 } }] },
};
/** Feature walls: a different finish on one side of a room. */
const FEATURE: { room: RoomId; side: "n" | "s" | "e" | "w"; paint: Paint }[] = [
  { room: "standup", side: "e", paint: plaster(0xc88a35) }, { room: "cabin", side: "w", paint: { layer: LAYER.oak, color: 0x6e4a32, rough: 0.4, scale: 1.2 } }, { room: "cabin", side: "e", paint: { layer: LAYER.oak, color: 0x6e4a32, rough: 0.4, scale: 1.2 } },
  { room: "studio", side: "w", paint: plaster(0xd9674f) }, { room: "qa", side: "s", paint: plaster(0x4a7bb0) }, { room: "floor", side: "w", paint: { layer: LAYER.brick, color: 0xffffff, rough: 0.9, scale: 1.5 } }, { room: "floor", side: "e", paint: plaster(0x2f6a70) },
  { room: "lounge", side: "e", paint: plaster(0x29474c) }, { room: "lobby", side: "e", paint: plaster(0xe6ddce) }, { room: "lobby", side: "w", paint: plaster(0xe6ddce) }, { room: "pantry", side: "n", paint: { layer: LAYER.tiles, color: 0xffffff, rough: 0.2, scale: 1.5 } },
];

interface Opening { along: "x" | "z"; at: number; a: number; b: number; sill: number; head: number; kind: "window" | "clear" }
const win = (along: "x" | "z", at: number, a: number, b: number, sill: number, head: number): Opening => ({ along, at, a, b, sill, head, kind: "window" });
export const OPENINGS: readonly Opening[] = [
  win("x", 0, 19.5, 30.5, 0.45, 2.95), win("x", 0, 31.5, 38.5, 0.45, 2.8), win("z", 48, 2.2, 8.4, 0.95, 2.75), win("z", 48, 9.4, 11.6, 0.15, 3), win("z", 48, 22.4, 24.6, 0.15, 3), win("z", 0, 9.4, 11.6, 0.15, 3), win("z", 0, 22.4, 24.6, 0.15, 3),
  win("x", 33, 11, 19.8, 0.95, 2.9), win("x", 33, 30.5, 32.7, 0.6, 2.95), win("x", 33, 37.3, 39.5, 0.6, 2.95),
  win("z", 40, 25.5, 27.9, 0.6, 2.9), win("z", 40, 30.1, 32.5, 0.6, 2.9), win("x", 25, 40.5, 42.8, 0.6, 2.9), win("x", 25, 45.2, 47.4, 0.6, 2.9),
  // Inner walls you can see through. The rules use the same list, so what you see is what a witness sees.
  ...GLASS.map((g): Opening => ({ ...g, sill: 0.12, head: 2.75, kind: "clear" })),
];
/** True where the outer edge of the terrace runs: a low wall with a glass rail instead of a full wall. */
const isParapet = (along: "x" | "z", at: number, mid: number) => (along === "z" && at === 48 && mid > 25) || (along === "x" && at === 33 && mid > 40);
export const outdoors = (id?: RoomId) => id === "terrace";

export function buildShell(emitters: Emitter[]) {
  const mesh = Object.fromEntries(ROOMS.map((r) => [r.id, new Mesh()])) as Record<RoomId, Mesh>, lm = Object.fromEntries(ROOMS.map((r) => [r.id, [] as number[]])) as Record<RoomId, number[]>;
  const trim = Object.fromEntries(ROOMS.map((r) => [r.id, new Mesh()])) as Record<RoomId, Mesh>, charts: Chart[] = [], panes: Pane[] = [];

  // Simple shelf packer
  let sx = 1, sy = 1, sh = 0;
  const chart = (room: RoomId, o: Vec, u: Vec, v: Vec, density: number): Chart => {
    const lu = Math.hypot(...u), lv = Math.hypot(...v), w = Math.max(2, Math.ceil(lu * density)), h = Math.max(2, Math.ceil(lv * density));
    const n: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    const c: Chart = { room, o, u, v, n: [n[0] / l, n[1] / l, n[2] / l], px: 0, py: 0, w, h }; charts.push(c); return c;
  };
  const faces: { c: Chart; room: RoomId; o: Vec; u: Vec; v: Vec; paint: Paint; uv: [number, number, number, number] }[] = [];
  const put = (c: Chart, o: Vec, u: Vec, v: Vec, paint: Paint, uv: [number, number, number, number]) => faces.push({ c, room: c.room, o, u, v, paint, uv });

  // ---- floors and ceilings
  for (const room of ROOMS) {
    const st = STYLE[room.id], W = room.x1 - room.x0, D = room.z1 - room.z0;
    const f = chart(room.id, [room.x0, 0, room.z1], [W, 0, 0], [0, 0, -D], 12), r = rng(room.x0 * 31 + room.z0 * 7 + 5);
    const quad = (c: Chart, y: number, x0: number, z0: number, x1: number, z1: number, paint: Paint) => {
      const k = paint.scale ?? 1;
      if (y === 0) put(c, [x0, 0, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], paint, [x0 / k, -z1 / k, x1 / k, -z0 / k]);
      else put(c, [x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], paint, [x0 / k, z0 / k, x1 / k, z1 / k]);
    };
    if (st.tiles) for (let x = room.x0; x < room.x1; x += 0.5) for (let z = room.z0; z < room.z1; z += 0.5) quad(f, 0, x, z, x + 0.5, z + 0.5, { ...st.floor, color: st.tiles(x + 0.25, z + 0.25, r) });
    else if (room.id === "north" || room.id === "south") {
      const c = room.id === "north" ? 0x3d6b73 : 0xb0763a, z = room.id === "north" ? 9.55 : 24.3;
      quad(f, 0, room.x0, room.z0, room.x1, z, st.floor); quad(f, 0, room.x0, z, room.x1, z + 0.14, { ...st.floor, color: c }); quad(f, 0, room.x0, z + 0.14, room.x1, room.z1, st.floor);
    } else if (room.id === "power") { quad(f, 0, 0, 12, 1.6, 22, st.floor); quad(f, 0, 1.6, 12, 1.75, 22, { ...st.floor, color: 0xd8a92a }); quad(f, 0, 1.75, 12, 8, 22, st.floor); }
    else quad(f, 0, room.x0, room.z0, room.x1, room.z1, st.floor);
    if (room.outdoor) continue;
    const c = chart(room.id, [room.x0, st.top, room.z0], [W, 0, 0], [0, 0, D], 5);
    if (room.id === "floor") {
      const s = SKYLIGHT; quad(c, H, room.x0, room.z0, room.x1, s.z0, st.ceil); quad(c, H, room.x0, s.z1, room.x1, room.z1, st.ceil); quad(c, H, room.x0, s.z0, s.x0, s.z1, st.ceil); quad(c, H, s.x1, s.z0, room.x1, s.z1, st.ceil);
      const rise = 0.55, p = plaster(0xeceae4), W2 = s.x1 - s.x0, D2 = s.z1 - s.z0;
      for (const [o, u] of [[[s.x0, H, s.z0], [W2, 0, 0]], [[s.x1, H, s.z1], [-W2, 0, 0]], [[s.x0, H, s.z1], [0, 0, -D2]], [[s.x1, H, s.z0], [0, 0, D2]]] as [Vec, Vec][]) { const q = chart("floor", o, u, [0, rise, 0], 6); put(q, o, u, [0, rise, 0], p, [0, 0, 1, 0.3]); }
      const m = trim.floor; m.paint(PAINT.black);
      for (let i = 0; i <= 10; i++) m.box(s.x0 + (i * W2) / 10, H + rise - 0.03, (s.z0 + s.z1) / 2, 0.05, 0.07, D2, 0.004);
      m.box((s.x0 + s.x1) / 2, H + rise - 0.03, (s.z0 + s.z1) / 2, W2, 0.09, 0.05, 0.004);
      panes.push({ room: "floor", o: [s.x0, H + rise, s.z0], u: [W2, 0, 0], v: [0, 0, D2], kind: "skylight" });
      emitters.push({ at: [(s.x0 + s.x1) / 2, H + rise - 0.01, (s.z0 + s.z1) / 2], u: [W2 / 2, 0, 0], v: [0, 0, D2 / 2], group: GROUP.sky, power: 1.5 });
    } else quad(c, st.top, room.x0, room.z0, room.x1, room.z1, st.ceil);
  }

  // ---- walls
  const finish = (room: RoomId, n: Vec): { to: number; paint: Paint }[] => { const side = n[2] > 0.5 ? "n" : n[2] < -0.5 ? "s" : n[0] > 0.5 ? "w" : "e", f = FEATURE.find((q) => q.room === room && q.side === side); return f ? [{ to: H, paint: f.paint }] : STYLE[room].walls; };
  /** One side of a stretch of wall between two heights, with the openings left out. */
  const side = (o: Vec, dir: Vec, L: number, y0: number, y1: number, n: Vec, room: RoomId, holes: { a: number; b: number; sill: number; head: number }[]) => {
    const c = chart(room, [o[0], y0, o[2]], [dir[0] * L, 0, dir[2] * L], [0, y1 - y0, 0], 8), bands = finish(room, n), from = dir[0] ? o[0] * dir[0] : o[2] * dir[2];
    const piece = (a: number, b: number, lo: number, hi: number) => {
      if (b - a < 0.005) return; let y = lo;
      for (const band of bands) { const top = Math.min(hi, band.to); if (top - y < 0.004) continue; const k = band.paint.scale ?? 1; put(c, [o[0] + dir[0] * a, y, o[2] + dir[2] * a], [dir[0] * (b - a), 0, dir[2] * (b - a)], [0, top - y, 0], band.paint, [(from + a) / k, y / k, (from + b) / k, top / k]); y = top; if (y >= hi - 0.004) break; }
    };
    let at = 0; for (const h of [...holes].sort((p, q) => p.a - q.a)) { piece(at, h.a, y0, y1); piece(h.a, h.b, y0, h.sill); piece(h.a, h.b, h.head, y1); at = h.b; } piece(at, L, y0, y1);
  };
  const both = (along: "x" | "z", at: number, a: number, b: number, y0: number, y1: number) => {
    const t = FLOOR.wall / 2, mid = (a + b) / 2, L = b - a;
    const holes = y0 === 0 ? OPENINGS.filter((q) => q.along === along && q.at === at && q.b > a + 0.01 && q.a < b - 0.01).map((q) => ({ ...q, a: Math.max(q.a, a), b: Math.min(q.b, b) })) : []; // a window may span several pieces of wall
    for (const s of [1, -1]) {
      const room = along === "x" ? roomAt(mid, at + s * 0.3) : roomAt(at + s * 0.3, mid); if (!room) continue;
      const flip = along === "x" ? s < 0 : s > 0, dir: Vec = along === "x" ? [flip ? -1 : 1, 0, 0] : [0, 0, flip ? -1 : 1], n: Vec = along === "x" ? [0, 0, s] : [s, 0, 0], o: Vec = along === "x" ? [flip ? b : a, 0, at + s * t] : [at + s * t, 0, flip ? b : a];
      side(o, dir, L, y0, y1, n, room.id, holes.map((h) => ({ a: flip ? b - h.b : h.a - a, b: flip ? b - h.a : h.b - a, sill: h.sill, head: h.head })));
    }
  };
  for (const w of WALLS) {
    const at = w.along === "x" ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2, a = w.along === "x" ? w.x0 : w.z0, b = w.along === "x" ? w.x1 : w.z1;
    if (w.out && isParapet(w.along, at, (a + b) / 2)) {
      both(w.along, at, a, b, 0, 0.55); const m = trim.terrace, L = b - a, x = w.along === "x" ? (a + b) / 2 : at, z = w.along === "x" ? at : (a + b) / 2;
      m.at(x, 0, z, w.along === "x" ? 0 : Math.PI / 2, () => { m.paint({ layer: LAYER.slab, color: 0x9a9893, rough: 0.8, scale: 3 }); m.block(0, 0.55, 0, L + 0.2, 0.05, 0.3, 0.01, 0.6); m.paint(PAINT.steel); for (let i = 0; i <= Math.round(L / 1.6); i++) m.block(-L / 2 + i * (L / Math.round(L / 1.6)), 0.6, 0, 0.04, 0.6, 0.04, 0.004); m.push().move(0, 1.22, 0).turnZ(Math.PI / 2).cyl(0, -L / 2, 0, 0.025, 0.025, L, 10).pop(); });
      continue;
    }
    both(w.along, at, a, b, 0, H);
  }
  // Above the doors, and the linings of the openings
  for (const d of DOORS) {
    const at = d.along === "x" ? d.z : d.x, c = d.along === "x" ? d.x : d.z, top = d.door ? HEAD.door : HEAD.arch; both(d.along, at, c - d.width / 2, c + d.width / 2, top, H);
    const room = outdoors(d.a) ? d.b : d.a, m = trim[room];
    m.at(d.x, 0, d.z, d.along === "x" ? 0 : Math.PI / 2, () => {
      const w = d.width / 2, t = d.door ? 0.045 : 0.03, deep = FLOOR.wall + (d.door ? 0.05 : 0.02); m.paint(d.door ? PAINT.blackMetal : { layer: LAYER.oak, color: 0xd8bc96, rough: 0.5, scale: 1.2 });
      for (const s of [-1, 1]) m.block(s * (w - t / 2), 0, 0, t, top, deep, 0.004, 0.5); m.box(0, top - t / 2, 0, d.width, t, deep, 0.004, 0.5);
      if (d.door) { m.paint(PAINT.steel); m.block(0, 0, 0, d.width - 2 * t, 0.006, 0.16, 0.002); }
    });
  }

  // ---- glass and its frames
  for (const q of OPENINGS) {
    const mid = (q.a + q.b) / 2, L = q.b - q.a, hh = q.head - q.sill, ra = q.along === "x" ? roomAt(mid, q.at - 0.3) : roomAt(q.at - 0.3, mid), rb = q.along === "x" ? roomAt(mid, q.at + 0.3) : roomAt(q.at + 0.3, mid);
    const inner = (ra && !outdoors(ra.id) ? ra : rb)!, m = trim[inner.id], n = Math.max(1, Math.round(L / (q.kind === "window" ? 1.5 : 1.15)));
    m.at(q.along === "x" ? mid : q.at, 0, q.along === "x" ? q.at : mid, q.along === "x" ? 0 : Math.PI / 2, () => {
      const deep = q.kind === "window" ? 0.12 : 0.07; m.paint(PAINT.blackMetal);
      for (let i = 0; i <= n; i++) m.block(-L / 2 + (i * L) / n, q.sill, 0, i % n ? 0.035 : 0.05, hh, deep, 0.004);
      m.box(0, q.sill + 0.02, 0, L, 0.05, deep, 0.004); m.box(0, q.head - 0.02, 0, L, 0.05, deep, 0.004); if (q.kind === "clear") m.box(0, 2.1, 0, L, 0.03, deep, 0.004);
      // The lining of the hole through the wall
      m.paint({ color: 0xd9d6cf, rough: 0.6 }); m.box(0, q.sill - 0.012, 0, L, 0.024, FLOOR.wall + (q.kind === "window" ? 0.1 : 0.01), 0.004, 0.4); m.box(0, q.head + 0.006, 0, L, 0.012, FLOOR.wall, 0.002, 0.4); for (const s of [-1, 1]) m.block(s * (L / 2 + 0.004), q.sill, 0, 0.012, hh, FLOOR.wall, 0.002, 0.4);
    });
    for (const s of [1, -1]) {
      const room = s > 0 ? rb : ra, other = s > 0 ? ra : rb; if (!room) continue;
      const flip = q.along === "x" ? s < 0 : s > 0, z = q.at + s * 0.006, o: Vec = q.along === "x" ? [flip ? q.b : q.a, q.sill, z] : [z, q.sill, flip ? q.b : q.a], u: Vec = q.along === "x" ? [flip ? -L : L, 0, 0] : [0, 0, flip ? -L : L];
      const outside = q.kind === "window" && !outdoors(room.id); panes.push({ room: room.id, o, u, v: [0, hh, 0], kind: outside ? "window" : q.kind === "clear" ? "clear" : "window", other: other?.id });
      if (outside) emitters.push({ at: [o[0] + u[0] / 2, q.sill + hh / 2, o[2] + u[2] / 2], u: [u[0] / 2, 0, u[2] / 2], v: [0, hh / 2, 0], group: GROUP.sky, power: 1 });
    }
  }
  // Skirting boards along solid walls
  for (const w of WALLS) for (const s of [1, -1]) {
    const at = w.along === "x" ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2, a = w.along === "x" ? w.x0 : w.z0, b = w.along === "x" ? w.x1 : w.z1, room = w.along === "x" ? roomAt((a + b) / 2, at + s * 0.3) : roomAt(at + s * 0.3, (a + b) / 2);
    if (!room || room.outdoor) continue; const m = trim[room.id]; m.paint(room.id === "lobby" || room.id === "cabin" ? PAINT.walnut : { color: 0x3a3c3f, rough: 0.6 });
    m.at(w.along === "x" ? (a + b) / 2 : at + s * 0.106, 0, w.along === "x" ? at + s * 0.106 : (a + b) / 2, w.along === "x" ? 0 : Math.PI / 2, () => m.block(0, 0, 0, b - a, 0.09, 0.014, 0.003, 0.6));
  }

  // ---- place the charts, then write the vertices
  for (const c of [...charts].sort((p, q) => q.h - p.h)) { if (sx + c.w + 2 > ATLAS.w) { sx = 1; sy += sh + 2; sh = 0; } c.px = sx; c.py = sy; sx += c.w + 2; sh = Math.max(sh, c.h); }
  if (sy + sh + 1 > ATLAS.h) throw new Error(`The light map does not fit: ${sy + sh} rows`);
  for (const f of faces) {
    const m = mesh[f.room], start = m.count, c = f.c, uu = c.u[0] ** 2 + c.u[1] ** 2 + c.u[2] ** 2, vv = c.v[0] ** 2 + c.v[1] ** 2 + c.v[2] ** 2; m.paint(f.paint).patch(f.o, f.u, f.v, 1e9, f.uv);
    for (let i = start; i < m.count; i++) { const j = i - start, a = j % 2, b = j >> 1, p = [0, 1, 2].map((k) => f.o[k] + f.u[k] * a + f.v[k] * b - c.o[k]); lm[f.room].push((c.px + ((p[0] * c.u[0] + p[1] * c.u[1] + p[2] * c.u[2]) / uu) * c.w) / ATLAS.w, (c.py + ((p[0] * c.v[0] + p[1] * c.v[1] + p[2] * c.v[2]) / vv) * c.h) / ATLAS.h); }
  }
  const shell = Object.fromEntries(ROOMS.map((r) => [r.id, { ...mesh[r.id].done(), lm: new Float32Array(lm[r.id]) }])) as Record<RoomId, ShellData>;
  return { shell, trim, charts, panes };
}

/** A door leaf in its own frame: hinge edge at x = 0, closed along +x, standing on y = 0. */
export function buildDoor(d: Door): MeshData {
  const m = new Mesh(), w = d.width > 1.45 ? d.width / 2 - 0.05 : d.width - 0.1, h = HEAD.door - 0.055, room = d.a === "north" || d.a === "south" ? d.b : d.a;
  const wood = room === "standup" || room === "studio" || room === "cabin" || room === "archive", metal = room === "server" || room === "noc" || room === "power";
  m.paint(metal ? { layer: LAYER.metal, color: room === "server" ? 0x3b5568 : room === "power" ? 0x8a7a2c : 0x30343a, rough: 0.5, metal: 0.4 } : wood ? { layer: LAYER.oak, color: room === "archive" ? 0x9a8a6c : 0xb98a5e, rough: 0.5, scale: 1.2 } : { color: 0x3c6a72, rough: 0.55 });
  const slit = 0.12, sx = w - 0.2, y0 = 1.05, y1 = 1.85; // a narrow window near the handle
  m.block((sx - slit / 2) / 2, 0.008, 0, sx - slit / 2, h, 0.045, 0.003, 0.4); m.block((sx + slit / 2 + w) / 2, 0.008, 0, w - sx - slit / 2, h, 0.045, 0.003, 0.4); m.block(sx, 0.008, 0, slit, y0, 0.045, 0.002, 0.4); m.block(sx, y1, 0, slit, h - y1, 0.045, 0.002, 0.4);
  m.paint({ color: 0xbfd0d6, rough: 0.2, glow: 0.012, group: GROUP.tubes }); m.block(sx, y0, 0, slit, y1 - y0, 0.012, 0.001);
  m.paint(PAINT.steel); for (const s of [-1, 1]) { m.push().move(w - 0.07, 1.02, s * 0.035); m.box(0, 0, 0, 0.022, 0.16, 0.022, 0.006); m.push().turnZ(Math.PI / 2).cyl(0.03, -0.01, s * 0.02, 0.01, 0.01, 0.12, 8).pop(); m.pop(); m.box(w / 2, 0.12, s * 0.0235, w - 0.06, 0.2, 0.002, 0.001); }
  return m.done();
}
