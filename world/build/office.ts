/** Puts the whole floor together. Used by the game in the browser and by the light baker in Node. */
import { DOORS, ROOMS, type Door, type RoomId } from "../../game/map";
import type { Emitter, Led, Models, Screen } from "./kit";
import { Mesh, type MeshData } from "./mesh";
import { furnish } from "./rooms";
import { buildDoor, buildShell, type Chart, type Pane, type ShellData } from "./shell";

export interface Office {
  /** Walls, floors and ceilings, lit by the light map. */
  shell: Record<RoomId, ShellData>;
  /** Everything else that does not move, lit per vertex. */
  props: Record<RoomId, MeshData>;
  charts: Chart[]; panes: Pane[]; emitters: Emitter[]; screens: Screen[]; leds: Led[]; doors: { door: Door; leaf: MeshData; pair: boolean }[];
  /** Changes whenever the vertices change, so that a stale light bake is noticed. */
  stamp: string;
  /** The small models, kept for things that appear during a match. */
  models: Models;
}

export function joinMeshes(a: MeshData, b: MeshData): MeshData {
  const cat = <T extends Float32Array | Int8Array | Uint8Array>(p: T, q: T): T => { const o = new (p.constructor as new (n: number) => T)(p.length + q.length); o.set(p as never); o.set(q as never, p.length); return o; };
  const idx = new Uint32Array(a.idx.length + b.idx.length), n = a.pos.length / 3; idx.set(a.idx); for (let i = 0; i < b.idx.length; i++) idx[a.idx.length + i] = b.idx[i] + n;
  return { pos: cat(a.pos, b.pos), nor: cat(a.nor, b.nor), uv: cat(a.uv, b.uv), col: cat(a.col, b.col), mat: cat(a.mat, b.mat), idx };
}

export function buildOffice(models: Models): Office {
  const emitters: Emitter[] = [], { shell, trim, charts, panes } = buildShell(emitters), kits = furnish(models);
  const props = {} as Record<RoomId, MeshData>, screens: Screen[] = [], leds: Led[] = []; let h = 2166136261;
  for (const r of ROOMS) {
    props[r.id] = joinMeshes(trim[r.id].done(), kits[r.id].m.done()); emitters.push(...kits[r.id].emitters); screens.push(...kits[r.id].screens); leds.push(...kits[r.id].leds);
    for (const p of [props[r.id].pos, shell[r.id].pos]) { h = Math.imul(h ^ p.length, 16777619); for (let i = 0; i < p.length; i += 7) h = Math.imul(h ^ Math.round(p[i] * 500), 16777619); }
  }
  const doors = DOORS.filter((d) => d.door).map((door) => ({ door, leaf: buildDoor(door), pair: door.width > 1.45 }));
  return { shell, props, charts, panes, emitters, screens, leds, doors, stamp: (h >>> 0).toString(16), models };
}

/** Reads `public/world/models.bin` once it has been unpacked. */
export function readModels(b: ArrayBuffer): Models {
  const n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { name: string; layer: number; verts: number; index: number }[]; let at = 4 + n; at += (4 - (at % 4)) % 4;
  const out: Models = {}; const f = (k: number) => { const a = new Float32Array(b, at, k); at += k * 4; return a; };
  for (const h of head) { const pos = f(h.verts * 3), nor = f(h.verts * 3), uv = f(h.verts * 2), idx = new Uint32Array(b, at, h.index); at += h.index * 4; out[h.name] = { pos, nor, uv, idx, layer: MODEL_LAYER + h.layer }; }
  return out;
}
const MODEL_LAYER = 14;
export { Mesh };
