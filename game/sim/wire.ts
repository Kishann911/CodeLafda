/**
 * How a snapshot travels online. Each part is sent only when it has changed for this one person, and positions go as short
 * arrays. A full snapshot is about 4 kB, a typical update is under 500 bytes.
 */
import type { PersonView, Pose, Snapshot } from "../contract";

const POSES: readonly Pose[] = ["idle", "walk", "run", "type", "use", "sit", "talk"];
type Where = [x: number, z: number, yaw: number, pose: number, station: string | 0];
export interface Wire {
  /** The first message after connecting: forget everything before it. */ full?: 1;
  /** Parts of the snapshot that changed. */ set?: Record<string, unknown>;
  /** Parts that are gone. */ gone?: string[];
  /** People without their positions, when anything but a position changed. */ who?: Omit<PersonView, "x" | "z" | "yaw" | "pose" | "stationId" | "hidden">[];
  /** Positions in the order of `who`, only those that changed: [index, ...]. 0 means hidden. */ at?: [number, Where | 0][];
  /** Extra meeting lines since the last message. */ lines?: unknown[];
}

const split = (p: PersonView) => {
  const { x, z, yaw, pose, stationId, hidden, ...who } = p;
  return { who, at: hidden ? (0 as const) : ([Math.round(x * 100) / 100, Math.round(z * 100) / 100, Math.round(yaw * 100) / 100, POSES.indexOf(pose), stationId ?? 0] as Where) };
};

/** One per connection, on the server. */
export class Encoder {
  private last = new Map<string, string>(); private who = ""; private at: string[] = []; private lineCount = 0; private meetingKey = ""; private fresh = true;
  reset(): void { this.last.clear(); this.who = ""; this.at = []; this.lineCount = 0; this.meetingKey = ""; this.fresh = true; }
  encode(s: Snapshot): Wire {
    const w: Wire = {}, set: Record<string, unknown> = {}, now = new Set<string>();
    if (this.fresh) { w.full = 1; this.fresh = false; }
    const { people, meeting, ...rest } = s;
    for (const [k, v] of Object.entries(rest)) {
      now.add(k);
      if (v === undefined) continue;
      const j = JSON.stringify(v);
      if (this.last.get(k) !== j) { this.last.set(k, j); set[k] = v; }
    }
    if (meeting) {
      now.add("meeting");
      const { lines, ...head } = meeting, j = JSON.stringify(head), key = `${meeting.callerId}:${lines[0]?.id ?? ""}`;
      const again = !this.last.has("meeting") || (this.meetingKey !== key && this.lineCount > 0) || lines.length < this.lineCount;
      if (again || this.last.get("meeting") !== j) { this.last.set("meeting", j); set.meeting = again ? meeting : head; }
      if (!again && lines.length > this.lineCount) w.lines = lines.slice(this.lineCount);
      this.lineCount = lines.length; this.meetingKey = key;
    }
    const gone = [...this.last.keys()].filter((k) => !now.has(k));
    for (const k of gone) this.last.delete(k);
    if (gone.includes("meeting")) { this.lineCount = 0; this.meetingKey = ""; }
    if (gone.length) w.gone = gone;
    if (Object.keys(set).length) w.set = set;
    const parts = people.map(split), who = JSON.stringify(parts.map((p) => p.who));
    if (who !== this.who) { this.who = who; this.at = []; w.who = parts.map((p) => p.who); }
    const at: [number, Where | 0][] = [];
    parts.forEach((p, i) => { const j = JSON.stringify(p.at); if (this.at[i] !== j) { this.at[i] = j; at.push([i, p.at]); } });
    if (at.length) w.at = at;
    return w;
  }
}

/** One per connection, in the browser. Undefined until the first full message has arrived. */
export class Decoder {
  private parts: Record<string, unknown> = {}; private people: PersonView[] = []; private ready = false;
  apply(w: Wire): Snapshot | undefined {
    if (w.full) { this.parts = {}; this.people = []; this.ready = true; }
    if (!this.ready) return undefined;
    for (const k of w.gone ?? []) delete this.parts[k];
    for (const [k, v] of Object.entries(w.set ?? {})) {
      if (k === "meeting" && !(v as { lines?: unknown }).lines) this.parts.meeting = { ...(v as object), lines: (this.parts.meeting as { lines?: unknown[] } | undefined)?.lines ?? [] };
      else this.parts[k] = v;
    }
    if (w.lines && this.parts.meeting) { const m = this.parts.meeting as { lines: unknown[] }; this.parts.meeting = { ...m, lines: [...m.lines, ...w.lines] }; }
    if (w.who) this.people = w.who.map((p) => ({ ...p, x: -99, z: -99, yaw: 0, pose: "idle", hidden: true }) as PersonView); // `at` for everybody follows in the same message
    for (const [i, a] of w.at ?? []) {
      const p = this.people[i];
      if (!p) continue;
      const next: PersonView = { ...p };
      delete next.stationId; delete next.hidden;
      if (a === 0) Object.assign(next, { x: -99, z: -99, yaw: 0, pose: "idle", hidden: true });
      else { next.x = a[0]; next.z = a[1]; next.yaw = a[2]; next.pose = POSES[a[3]] ?? "idle"; if (a[4]) next.stationId = a[4]; }
      this.people[i] = next;
    }
    return { ...this.parts, people: this.people.slice() } as unknown as Snapshot;
  }
}

export type ToServer =
  | { t: "hello"; name: string; look: unknown; token?: string }
  | { t: "c"; c: unknown }
  | { t: "log"; id: number; which: "badge" | "git" };
export type ToClient =
  | { t: "welcome"; selfId: string; token: string }
  | { t: "s"; w: Wire }
  | { t: "e"; e: unknown[] }
  | { t: "log"; id: number; entries: unknown[] };

/** Close codes above 4000 mean "do not come back": the reason is shown to the person. */
export const CLOSE = { full: 4001, started: 4002, kicked: 4003, elsewhere: 4004, abuse: 4005, badRoom: 4006, idle: 4007 } as const;

/** Room codes: five letters that cannot be mixed up when read out loud. */
export const ROOM_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const ROOM_CODE = /^[A-HJ-NP-Z]{5}$/;
export const cleanRoomCode = (v: string): string => v.toUpperCase().replace(/[^A-Z]/g, "").replace(/[IO]/g, "").slice(0, 5);
