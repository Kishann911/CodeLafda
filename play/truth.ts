/** After the match: compares what was said at the standups with what really happened. */
import type { Claim, Line, Role, Snapshot } from "../game/contract";
import { inOrOn, roomAt, roomName, type RoomId } from "../game/map";

type Paths = NonNullable<Snapshot["truth"]>["paths"];
/** Where somebody was at a moment. Paths hold a point for each time they moved. */
export function placeAt(paths: Paths, id: string, at: number): { x: number; z: number } | undefined {
  const p = paths[id]; if (!p?.length || at < p[0][0] - 1.5) return undefined;
  let lo = 0, hi = p.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (p[m][0] <= at) lo = m; else hi = m - 1; }
  const a = p[lo], b = p[lo + 1]; if (b && b[0] - a[0] < 2.5 && at > a[0]) { const k = (at - a[0]) / (b[0] - a[0]); return { x: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k }; }
  return { x: a[1], z: a[2] };
}
const roomOf = (paths: Paths, id: string, at: number) => { const p = placeAt(paths, id, at); return p && roomAt(p.x, p.z)?.id; };
/** Rooms somebody was in between two times, most of the time first. */
export function roomsBetween(paths: Paths, id: string, from: number, to: number): RoomId[] {
  const n = new Map<RoomId, number>(); for (let t = from; t <= to; t++) { const r = roomOf(paths, id, t); if (r) n.set(r, (n.get(r) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).map(([r]) => r);
}
/** A claim about a place counts as true when they were there at any time within this many seconds. People round their times. */
export const SLACK = 8;
export type Verdict = { false: true; really: string } | { false: false } | undefined;
export function check(c: Claim | undefined, speakerId: string, t: { paths: Paths; roles: Record<string, Role>; nameOf: (id: string) => string }): Verdict {
  if (!c) return undefined; const wasIn = (id: string, room: RoomId, a: number, b: number) => roomsBetween(t.paths, id, a - SLACK, b + SLACK).includes(room), said = (id: string, a: number, b: number) => { const r = roomsBetween(t.paths, id, a, b)[0]; return r ? `${inOrOn(r)} the ${roomName(r)}` : "somewhere else"; };
  switch (c.kind) {
    case "was-in": return wasIn(speakerId, c.room, c.from, c.to) ? { false: false } : { false: true, really: `was ${said(speakerId, c.from, c.to)}` };
    case "saw": return wasIn(c.personId, c.room, c.at, c.at) ? { false: false } : { false: true, really: `${t.nameOf(c.personId)} was ${said(c.personId, c.at - 1, c.at + 1)}` };
    case "with": { if (wasIn(speakerId, c.room, c.from, c.to) && wasIn(c.personId, c.room, c.from, c.to)) return { false: false }; return { false: true, really: `was ${said(speakerId, c.from, c.to)}, ${t.nameOf(c.personId)} was ${said(c.personId, c.from, c.to)}` }; }
    case "vouch": return t.roles[speakerId] === "mole" && t.roles[c.personId] === "mole" ? { false: true, really: `${t.nameOf(c.personId)} was a mole too` } : undefined;
    default: return undefined; // an opinion is not a lie
  }
}
export interface Lie { line: Line; really: string; byMole: boolean }
/** Everything said that the building itself disagrees with. */
export function liesIn(lines: readonly Line[], truth: NonNullable<Snapshot["truth"]>, nameOf: (id: string) => string): Lie[] {
  return lines.flatMap((line) => { const v = check(line.claim, line.speakerId, { paths: truth.paths, roles: truth.roles, nameOf }); return v?.false ? [{ line, really: v.really, byMole: truth.roles[line.speakerId] === "mole" }] : []; });
}
