/** What one person remembers: where they were themselves, and whom they saw where. Filled only from what they perceived. */
import type { RoomId } from "../map";
import type { SeenPerson } from "./world";

export interface Stay { room: RoomId; from: number; to: number }
export interface Sighting { who: string; room: RoomId; from: number; to: number; x: number; z: number; stationId?: string }

export class Memory {
  stays: Stay[] = [];
  private seen = new Map<string, Sighting[]>();
  constructor(private span: number) {}

  setSpan(s: number) { this.span = s; }

  stay(room: RoomId, now: number): void {
    const last = this.stays[this.stays.length - 1];
    if (last && last.room === room && now - last.to < 3) last.to = now;
    else { if (last && now - last.to < 3) last.to = now; this.stays.push({ room, from: now, to: now }); }
  }

  see(p: SeenPerson, now: number): void {
    let list = this.seen.get(p.id);
    if (!list) this.seen.set(p.id, (list = []));
    const last = list[list.length - 1];
    if (last && last.room === p.room && now - last.to < 3) {
      last.to = now; last.x = p.x; last.z = p.z;
      if (p.stationId) last.stationId = p.stationId;
    } else list.push({ who: p.id, room: p.room, from: now, to: now, x: p.x, z: p.z, stationId: p.stationId });
  }

  forget(now: number): void {
    const old = now - this.span;
    // Your own evening is easier to remember than other people's.
    while (this.stays.length > 1 && this.stays[0].to < old - 120) this.stays.shift();
    for (const list of this.seen.values()) while (list.length && list[0].to < old) list.shift();
  }

  /** Where I was at a moment. */
  mine(at: number): Stay | undefined {
    let best: Stay | undefined, gap = 6;
    for (const s of this.stays) { const g = at < s.from ? s.from - at : at > s.to ? at - s.to : 0; if (g < gap || (g === 0 && gap === 0)) { gap = g; best = s; } }
    return best;
  }
  of(who: string): readonly Sighting[] { return this.seen.get(who) ?? []; }
  last(who: string): Sighting | undefined { const l = this.seen.get(who); return l?.[l.length - 1]; }
  /** Sightings of somebody that touch a stretch of time. */
  during(who: string, from: number, to: number): Sighting[] { return this.of(who).filter((s) => s.to >= from && s.from <= to); }
  everyone(): string[] { return [...this.seen.keys()]; }
}

/** Seconds that two stretches share. Negative when they are apart. */
export const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
/** Seconds between a moment and a stretch, 0 when it is inside. */
export const away = (at: number, from: number, to: number) => (at < from ? from - at : at > to ? at - to : 0);
