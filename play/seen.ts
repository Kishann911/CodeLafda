/** What you really saw this shift. At a standup you can only present sightings from here, from the badge log you read, and from the cameras you watched. */
import type { BadgeEntry, Snapshot } from "../game/contract";
import { roomAt, type RoomId } from "../game/map";

export interface Sighting { personId: string; room: RoomId; from: number; to: number; how: "saw" | "badge" | "camera" }
export interface Stay { room: RoomId; from: number; to: number }

export class Memory {
  readonly sightings: Sighting[] = []; readonly stays: Stay[] = [];
  clear() { this.sightings.length = 0; this.stays.length = 0; }
  /** Called with every snapshot during a shift. `seen` says whether that person was in view just now. */
  note(s: Snapshot, seen: (id: string) => "saw" | "camera" | undefined) {
    if (s.phase !== "shift") return; const self = s.people.find((p) => p.id === s.selfId), mine = self && roomAt(self.x, self.z)?.id;
    if (mine) { const l = this.stays[this.stays.length - 1]; if (l && l.room === mine && s.now - l.to < 2) l.to = s.now; else this.stays.push({ room: mine, from: s.now, to: s.now }); }
    for (const p of s.people) { if (p.id === s.selfId || p.hidden) continue; const how = seen(p.id), room = roomAt(p.x, p.z)?.id; if (how && room) this.add({ personId: p.id, room, from: s.now, to: s.now, how }); }
  }
  add(n: Sighting) { for (let i = this.sightings.length - 1; i >= 0; i--) { const o = this.sightings[i]; if (o.personId !== n.personId || o.how !== n.how) continue; if (o.room === n.room && n.from - o.to < 5) { o.to = Math.max(o.to, n.to); return; } break; } this.sightings.push({ ...n }); if (this.sightings.length > 240) this.sightings.splice(0, 40); }
  badges(list: readonly BadgeEntry[]) { for (const b of list) if (!this.sightings.some((o) => o.how === "badge" && o.personId === b.personId && Math.abs(o.from - b.at) < 0.5)) this.sightings.push({ personId: b.personId, room: b.room, from: b.at, to: b.at, how: "badge" }); }
  /** Newest first. Very short glimpses in corridors say little, so they come last. */
  of(personId?: string): Sighting[] { return this.sightings.filter((o) => !personId || o.personId === personId).sort((a, b) => b.to - a.to); }
  /** The rooms you were in long enough to mention, newest first. */
  whereabouts(): Stay[] { return this.stays.filter((o) => o.to - o.from > 2.5).sort((a, b) => b.to - a.to); }
}
