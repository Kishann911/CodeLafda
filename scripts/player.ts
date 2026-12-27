/**
 * A scripted person who plays through the public door only: it reads `Snapshot`s and sends `Command`s, like the game's own
 * client. It knows no more than what is on the screen. Used by the simulation report and by the room server check.
 */
import type { Claim, Command, GameEvent, Snapshot } from "../game/contract";
import { RULES } from "../game/contract";
import { doorBox, DOORS, roomAt, slide, SOLIDS, STATIONS, type RoomId } from "../game/map";
import { findPath, nearestFree, walkTo, type Point } from "../game/sim/nav";
import { Rng } from "../game/sim/rng";

export interface PlayerSkill {
  /** Seconds for a code ticket and for a hands-on one. */ code: [number, number]; hands: [number, number];
  /** Whether they compare stories and vote on evidence. */ thinks: boolean;
}
export const COMPETENT: PlayerSkill = { code: [45, 90], hands: [12, 25], thinks: true };

interface Task { x: number; z: number; yaw: number; stationId?: string; run: boolean; stay: number; act?: Command[]; done?: Command[]; ticketId?: string; name: string }
const station = (id: string) => STATIONS.find((s) => s.id === id)!;
const CORRIDORS: ReadonlySet<RoomId> = new Set(["north", "south"]);

export class ScriptedPlayer {
  x = 0; z = 0; yaw = 0;
  private s: Snapshot | undefined; private rng: Rng; private task: Task | null = null; private path: Point[] = []; private arrived: number | undefined;
  private lastMove = 0; private seen = new Map<string, { room: RoomId; at: number }[]>(); private mine: { room: RoomId; at: number }[] = [];
  private suspicion = new Map<string, number>(); private spoke = 0; private voted = false; private meetingKey = ""; private linesRead = 0; private lastPhase = "";
  private crime: { room: RoomId; at: number } | undefined; private voteAt = 0; private pause = 0;

  constructor(private send: (c: Command) => void, seed: number, private skill: PlayerSkill = COMPETENT) { this.rng = new Rng(seed); }

  event(e: GameEvent): void {
    if (e.type === "correction") { this.x = e.x; this.z = e.z; this.path = []; this.arrived = undefined; if (this.task) this.route(); }
    if (e.type === "shaft" && this.s && e.personId !== this.s.selfId) this.add(e.personId, 95);
    if (e.type === "phase" && e.phase === "shift") { this.task = null; this.path = []; }
  }
  private add(id: string, w: number) { this.suspicion.set(id, (this.suspicion.get(id) ?? 0) + w); }

  /** Called for each snapshot. `dt` is the time since the last one. */
  step(s: Snapshot, dt: number): void {
    const first = !this.s;
    this.s = s;
    if (first) { const me = s.people.find((p) => p.id === s.selfId)!; this.x = me.x; this.z = me.z; }
    if (s.phase !== this.lastPhase) { this.lastPhase = s.phase; if (s.phase === "standup") { this.voted = false; this.voteAt = 0; this.spoke = 0; this.linesRead = 0; this.task = null; this.path = []; } }
    if (s.phase === "shift") this.shift(s, dt);
    else if (s.phase === "standup" || s.phase === "vote") this.standup(s);
  }

  // ---- the shift -------------------------------------------------------------------------------------------------

  private shift(s: Snapshot, dt: number): void {
    const room = roomAt(this.x, this.z)?.id;
    if (room) { const l = this.mine[this.mine.length - 1]; if (!l || l.room !== room || s.now - l.at > 1) this.mine.push({ room, at: s.now }); }
    const visible = s.people.filter((p) => p.id !== s.selfId && p.status === "active" && !p.hidden);
    for (const p of visible) { const r = roomAt(p.x, p.z)?.id; if (!r) continue; const l = this.seen.get(p.id) ?? []; if (!l.length || s.now - l[l.length - 1].at > 1 || l[l.length - 1].room !== r) l.push({ room: r, at: s.now }); this.seen.set(p.id, l); }
    if (s.me.status === "active") {
      if (s.me.role === "engineer") this.duty(s); else this.scheme(s, visible);
      if (this.s?.phase !== "shift") return;
    }
    if (!this.task && s.now >= this.pause) this.next(s);
    this.walk(s, dt);
  }

  private go(t: Task): void { this.task = t; this.arrived = undefined; this.route(); }
  private at(id: string, o: Partial<Task> & { name: string }): Task { const q = station(id); return { x: q.x, z: q.z, yaw: q.yaw, stationId: id, run: false, stay: 1, ...o }; }
  private route(): void {
    const t = this.task!, doors = this.s?.sabotages.find((q) => q.kind === "doors")?.room;
    const locked = doors ? DOORS.filter((d) => d.door && (d.a === doors || d.b === doors)).map(doorBox) : [];
    this.path = findPath(this.x, this.z, t.x, t.z, { stationId: t.stationId, locked }) ?? [];
  }

  private duty(s: Snapshot): void {
    if (s.me.canReport) { this.send({ type: "report", evidenceId: s.me.canReport }); return; }
    const e = s.evidence[0];
    if (e && this.task?.name !== "report") { this.go({ name: "report", x: e.x, z: e.z, yaw: 0, run: true, stay: 0.2 }); return; }
    const heat = s.sabotages.find((q) => q.kind === "overheat"), dark = s.sabotages.some((q) => q.kind === "blackout");
    if (heat?.fix) {
      const open = heat.fix.filter((f) => !f.heldBy || f.heldBy === s.selfId);
      if (open.length && this.task?.name !== "cool") { const f = open.sort((a, b) => walkTo(a.stationId, this.x, this.z) - walkTo(b.stationId, this.x, this.z))[0]; this.go(this.at(f.stationId, { name: "cool", run: true, stay: 60, act: [{ type: "hold", stationId: f.stationId, on: true }] })); }
    } else if (this.task?.name === "cool") this.task = null;
    if (dark && this.task?.name !== "breaker" && walkTo("breaker", this.x, this.z) < 30) this.go(this.at("breaker", { name: "breaker", run: true, stay: 0.5, done: [{ type: "fix", stationId: "breaker" }] }));
    else if (!dark && this.task?.name === "breaker") this.task = null;
    // Sure of somebody: ring the bell.
    const top = [...this.suspicion].filter(([id]) => s.people.find((p) => p.id === id)?.status === "active").sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 80 && s.me.bellsLeft > 0 && s.now > s.me.bellReadyAt && !heat && this.task?.name !== "bell") this.go(this.at("bell", { name: "bell", run: true, stay: 0.1, done: [{ type: "bell" }] }));
  }

  private next(s: Snapshot): void {
    const open = s.tickets.filter((t) => !t.done), fake = s.me.role === "mole";
    if (open.length) {
      const t = open.sort((a, b) => walkTo(a.stationId, this.x, this.z) - walkTo(b.stationId, this.x, this.z))[0];
      const [a, b] = t.kind === "terminal" ? this.skill.code : this.skill.hands;
      this.go(this.at(t.stationId, { name: "ticket", ticketId: t.id, stay: this.rng.range(a, b) * (fake ? 0.5 : 1), done: [{ type: "solve", ticketId: t.id }] }));
      return;
    }
    const q = this.rng.pick(STATIONS.filter((x) => x.kind !== "shaft")), p = nearestFree(q.x + this.rng.range(-1, 1), q.z + this.rng.range(-1, 1));
    this.go({ name: "wander", x: p.x, z: p.z, yaw: q.yaw, run: false, stay: this.rng.range(3, 8) });
  }

  private scheme(s: Snapshot, visible: Snapshot["people"]): void {
    const others = visible.filter((p) => p.role !== "mole" && Math.hypot(p.x - this.x, p.z - this.z) < 18), ready = s.now >= (s.me.revokeReadyAt ?? 0);
    if (ready && s.me.revokeTargetId && others.filter((p) => p.id !== s.me.revokeTargetId).length === 0) {
      this.crime = { room: roomAt(this.x, this.z)?.id ?? "floor", at: s.now };
      this.send({ type: "revoke", targetId: s.me.revokeTargetId });
      const away = STATIONS.filter((q) => q.kind === "terminal" && q.room !== this.crime!.room).sort((a, b) => walkTo(a.id, this.x, this.z) - walkTo(b.id, this.x, this.z));
      this.go(this.at(away[Math.min(2, away.length - 1)].id, { name: "alibi", stay: this.rng.range(8, 15) }));
      return;
    }
    if (ready && others.length === 1 && this.task?.name !== "alibi") { const t = others[0]; if (!this.task || this.task.name !== "hunt" || Math.hypot(this.task.x - t.x, this.task.z - t.z) > 0.8) this.go({ name: "hunt", x: t.x, z: t.z, yaw: 0, run: false, stay: 0.3 }); return; }
    if (this.task?.name === "hunt" && others.length !== 1) this.task = null;
    if (ready && !others.length && (!this.task || this.task.name === "ticket" || this.task.name === "wander") && this.arrived === undefined && this.rng.chance(0.02)) {
      // Nobody around: go where people work alone.
      const q = this.rng.pick(STATIONS.filter((x) => ["patch", "logs", "dial", "rackboot"].includes(x.kind)));
      this.go(this.at(q.id, { name: "prowl", stay: this.rng.range(4, 9) }));
    }
    if (s.now >= (s.me.sabotageReadyAt ?? 0) && !s.sabotages.length && this.rng.chance(0.01)) this.send({ type: "sabotage", kind: s.release > 0.45 && this.rng.chance(0.6) ? "overheat" : this.rng.chance(0.6) ? "blackout" : "wifi" });
  }

  private walk(s: Snapshot, dt: number): void {
    const t = this.task;
    if (!t) return;
    const me = s.people.find((p) => p.id === s.selfId)!;
    if (this.path.length) {
      let left = (t.run ? RULES.run : RULES.walk) * dt;
      const locked = s.sabotages.find((q) => q.kind === "doors")?.room, boxes = locked ? [...SOLIDS, ...DOORS.filter((d) => d.door && (d.a === locked || d.b === locked)).map(doorBox)] : SOLIDS;
      while (left > 0 && this.path.length) {
        const q = this.path[0], d = Math.hypot(q.x - this.x, q.z - this.z);
        if (d < 0.05) { this.path.shift(); continue; }
        const m = Math.min(left, d), to = slide(this.x, this.z, ((q.x - this.x) / d) * m, ((q.z - this.z) / d) * m, boxes);
        this.yaw = Math.atan2(-(q.x - this.x), -(q.z - this.z));
        const got = Math.hypot(to.x - this.x, to.z - this.z);
        this.x = to.x; this.z = to.z; left -= m;
        if (got < m * 0.3) { this.route(); break; }
      }
      if (s.now - this.lastMove >= 1 / 15) { this.lastMove = s.now; this.send({ type: "move", x: this.x, z: this.z, yaw: this.yaw, pose: t.run ? "run" : "walk" }); }
      return;
    }
    if (Math.hypot(t.x - this.x, t.z - this.z) > 0.4) { this.route(); if (!this.path.length) { this.task = null; this.pause = s.now + 1; } return; }
    if (this.arrived === undefined) {
      this.arrived = s.now; this.yaw = t.yaw;
      this.send({ type: "move", x: this.x, z: this.z, yaw: this.yaw, pose: "use" });
      if (t.stationId) this.send({ type: "use", stationId: t.stationId });
      for (const c of t.act ?? []) this.send(c);
      return;
    }
    if (me.stationId === undefined && t.act && s.now - this.arrived > 1) for (const c of t.act) this.send(c);
    if (s.now - this.arrived < t.stay) return;
    for (const c of t.done ?? []) this.send(c);
    if (t.stationId) this.send({ type: "leave" });
    this.task = null; this.arrived = undefined; this.pause = s.now + this.rng.range(0.3, 1.5);
  }

  // ---- the standup -----------------------------------------------------------------------------------------------

  private roomOf(list: { room: RoomId; at: number }[] | undefined, at: number, slack = 3): RoomId | undefined {
    let best: RoomId | undefined, gap = slack;
    for (const q of list ?? []) { const g = Math.abs(q.at - at); if (g <= gap) { gap = g; best = q.room; } }
    return best;
  }

  private standup(s: Snapshot): void {
    const m = s.meeting;
    if (!m || s.me.status !== "active") return;
    const key = `${m.callerId}:${m.victimIds.join()}`, at = m.evidenceAt ?? s.now - 30;
    if (key !== this.meetingKey) {
      this.meetingKey = key;
      for (const [id, v] of this.suspicion) this.suspicion.set(id, v >= 60 ? v : v * 0.5);
      // Whom did I see near it, and whom far away from it?
      if (m.evidenceRoom) for (const [id, list] of this.seen) {
        const r = this.roomOf(list, at, 8), exact = this.roomOf(list, at, 2.5);
        if (exact && exact !== m.evidenceRoom && !CORRIDORS.has(exact)) this.add(id, -25); else if (r === m.evidenceRoom) this.add(id, 34);
      }
    }
    for (const l of m.lines.slice(this.linesRead)) if (l.speakerId !== s.selfId && l.claim && this.skill.thinks) this.judge(l.speakerId, l.claim, at, m.evidenceRoom, s);
    this.linesRead = m.lines.length;
    const alive = s.people.filter((p) => p.status === "active" && p.id !== s.selfId && p.role !== "mole"), start = (s.phaseEndsAt ?? 0) - RULES.standupSeconds;
    const top = alive.map((p) => ({ id: p.id, w: this.suspicion.get(p.id) ?? 0 })).sort((a, b) => b.w - a.w)[0];
    if (s.phase === "standup") {
      const t = s.now - start;
      if (this.spoke === 0 && t > 5) {
        this.spoke++;
        const lying = this.crime && Math.abs(this.crime.at - at) < 4;
        const room = lying ? (this.crime!.room === "floor" ? "lounge" : "floor") : this.roomOf(this.mine, at, 6);
        if (room) this.send({ type: "say", claim: { kind: "was-in", room, from: Math.max(0, at - 4), to: at + 4 } });
      } else if (this.spoke === 1 && t > 14) {
        this.spoke++;
        if (m.evidenceRoom) for (const [id, list] of this.seen) if (this.roomOf(list, at, 6) === m.evidenceRoom && alive.some((p) => p.id === id)) { this.send({ type: "say", claim: { kind: "saw", personId: id, room: m.evidenceRoom, at } }); break; }
      } else if (this.spoke === 2 && t > 40) {
        this.spoke++;
        if (top && top.w > 26) this.send({ type: "say", claim: { kind: "suspect", personId: top.id, why: top.w > 80 ? "used-shaft" : "contradiction" } });
      } else if (this.spoke === 3 && t > 55) { this.spoke++; this.send({ type: "ready", ready: true }); }
      return;
    }
    this.voteAt ||= s.now + this.rng.range(4, 10);
    if (!this.voted && s.now > this.voteAt) {
      this.voted = true;
      const few = alive.length <= 3, need = few ? 12 : 26;
      this.send({ type: "vote", targetId: top && (top.w >= need || (s.me.role === "mole" && top.w > 5)) ? top.id : null });
    }
  }

  private judge(by: string, c: Claim, at: number, room: RoomId | undefined, s: Snapshot): void {
    const near = (r: RoomId) => DOORS.some((d) => (d.a === r && d.b === room) || (d.b === r && d.a === room));
    if (c.kind === "was-in" || c.kind === "with") {
      const mid = Math.min(Math.max(at, c.from), c.to), saw = this.roomOf(this.seen.get(by), mid, 2);
      if (saw && saw !== c.room && !DOORS.some((d) => (d.a === saw && d.b === c.room) || (d.b === saw && d.a === c.room))) this.add(by, 40);
      else if (saw === c.room) this.add(by, -10);
      else if (this.roomOf(this.mine, mid, 2) === c.room && c.room !== "floor" && !CORRIDORS.has(c.room)) this.add(by, 18);
    } else if (c.kind === "saw") {
      if (c.personId === s.selfId) { if (this.roomOf(this.mine, c.at, 5) !== c.room) this.add(by, 40); }
      else if (Math.abs(c.at - at) < 12 && c.room === room) this.add(c.personId, 16); else if (Math.abs(c.at - at) < 6 && room && c.room !== room && !near(c.room)) this.add(c.personId, -12);
    } else if (c.kind === "suspect" && c.personId !== s.selfId) this.add(c.personId, { "near-evidence": 6, "used-shaft": 30, contradiction: 10, alone: 2, gut: 1.5 }[c.why]);
    else if (c.kind === "vouch") this.add(c.personId, -5);
  }
}
