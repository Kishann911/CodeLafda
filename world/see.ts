/** Works out which rooms can be seen, by looking through one doorway after another. All in the plan view, so it costs next to nothing. */
import { DOORS, GLASS, roomAt, type Door, type RoomId } from "../game/map";

/** Panes of clear glass, treated as doorways that are always open. */
const PANES: Door[] = GLASS.map((g, i) => { const m = (g.a + g.b) / 2, x = g.along === "x" ? m : g.at, z = g.along === "x" ? g.at : m, at = (s: number) => roomAt(g.along === "x" ? x : x + s, g.along === "x" ? z + s : z)!.id; return { id: `glass${i}`, a: at(-0.3), b: at(0.3), x, z, along: g.along, width: g.b - g.a, door: false }; });
const BY_ROOM = new Map<RoomId, Door[]>(); for (const d of [...DOORS, ...PANES]) for (const r of [d.a, d.b]) BY_ROOM.set(r, [...(BY_ROOM.get(r) ?? []), d]);
/**
 * Rooms in view, nearest first. `half` is half the horizontal angle of view and `open` tells whether a door lets light through.
 * The camera looks along `yaw` (0 is north, positive turns left).
 */
export function roomsInView(x: number, z: number, yaw: number, half: number, open: (d: Door) => boolean): RoomId[] {
  const home = roomAt(x, z); if (!home) return []; const found: RoomId[] = [home.id], sin = Math.sin(yaw), cos = Math.cos(yaw);
  const visit = (room: RoomId, lo: number, hi: number, path: RoomId[]) => {
    if (path.length > 6) return;
    for (const d of BY_ROOM.get(room) ?? []) {
      const next = d.a === room ? d.b : d.a; if (path.includes(next) || (d.door && !open(d))) continue;
      const h = d.width / 2, ax = (d.along === "x" ? d.x - h : d.x) - x, az = (d.along === "x" ? d.z : d.z - h) - z, bx = (d.along === "x" ? d.x + h : d.x) - x, bz = (d.along === "x" ? d.z : d.z + h) - z;
      let a = lo, b = hi;
      const gap = d.along === "x" ? Math.abs(az) : Math.abs(ax), beside = d.along === "x" ? ax < 0.4 && bx > -0.4 : az < 0.4 && bz > -0.4;
      if (!(gap < 0.5 && beside)) {
        // Sideways and forward distance of both edges, cut where they pass behind the eye
        let s0 = ax * cos - az * sin, f0 = -ax * sin - az * cos, s1 = bx * cos - bz * sin, f1 = -bx * sin - bz * cos; const near = -0.2 * (half > 1.4 ? 5 : 0) + 0.02;
        if (f0 < near && f1 < near) continue; if (f0 < near) { const t = (near - f0) / (f1 - f0); s0 += (s1 - s0) * t; f0 = near; } else if (f1 < near) { const t = (near - f1) / (f0 - f1); s1 += (s0 - s1) * t; f1 = near; }
        const p = Math.atan2(s0, f0), q = Math.atan2(s1, f1); a = Math.max(lo, Math.min(p, q) - 0.02); b = Math.min(hi, Math.max(p, q) + 0.02); if (a >= b) continue;
      }
      if (!found.includes(next)) found.push(next); visit(next, a, b, [...path, next]);
    }
  };
  visit(home.id, -half, half, [home.id]); return found;
}
