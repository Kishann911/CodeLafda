/**
 * One match. Owns the truth: it moves the clock, checks every command, runs the bots and decides who may know what.
 * Deterministic for a seed and a list of commands. No browser and no Node imports, so it runs anywhere.
 */
import {
  DEFAULT_SETTINGS, RULES, type ActiveSabotage, type BadgeEntry, type Claim, type Command, type Commit, type Difficulty, type Evidence, type GameEvent, type Line, type Look,
  type Meeting, type PersonView, type Phase, type Pose, type Role, type SabotageKind, type Settings, type Snapshot, type Status, type Ticket,
} from "../contract";
import { CAMERAS, DOORS, doorBox, ROOMS, roomAt, roomName, slide, SPAWNS, STANDUP_SEATS, type Box, type RoomId, type Station } from "../map";
import { Brain } from "./brain";
import { fromStory, shiftSeconds, storyTime } from "./clock";
import { claimText, phrase, Phrases, T, type Teller } from "./lines";
import { solidsNear, straight } from "./nav";
import { parseText, type Question } from "./parse";
import { botNames, cleanLook, cleanName, randomLook, SEAT_COLORS } from "./people";
import { Rng } from "./rng";
import { clearReach, clearSight } from "./sight";
import { Standup } from "./standup";
import { commitHash, COMMIT_WORDS, makeTickets, newPlan, reopen, type TicketPlan } from "./tickets";
import { BALANCE, COOLING, isCorridor, LOCKABLE, STATION, type Body, type Percept, type PublicPerson, type SeenPerson, type World } from "./world";

export interface Joiner { id: string; name: string; look: Look }
export interface MatchOptions { seed: number; settings?: Partial<Settings>; mode: "solo" | "online"; people?: readonly Joiner[] }

interface Person extends Body {
  id: string; name: string; seat: number; role: Role; status: Status; x: number; z: number; yaw: number; room: RoomId; stationId?: string;
  tickets: Ticket[]; bellsLeft: number; revokeReadyAt: number; sabotageReadyAt: number; shaftReadyAt: number;
  look: Look; color: string; bot: boolean; connected: boolean; goneAt: number; ready: boolean;
  pose: Pose; speed: number; usingSince: number;
  /** Whether everybody knows that this person was locked out. */ known: boolean;
  /** Metres this person may still move before the server says no. Fills with time. */ budget: number;
  events: GameEvent[]; brain: Brain; nextLook: number; nextThink: number; sayAt: number; askAt: number;
  doors: Map<string, boolean>; seenEvidence: Set<string>; path: [number, number, number][];
}

const POSES: ReadonlySet<string> = new Set(["idle", "walk", "run", "type", "use", "sit", "talk"]);
const ROOM_IDS: ReadonlySet<string> = new Set(ROOMS.map((r) => r.id));
const KINDS: ReadonlySet<string> = new Set(["blackout", "overheat", "doors", "badcommit", "wifi"]);
const REAL_DOORS = DOORS.filter((d) => d.door).map((d) => ({ d, box: doorBox(d) }));
const AFAR = -99;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 80;
const round = (v: number, k = 1000) => Math.round(v * k) / k;
const turnTo = (from: number, to: number, max: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + Math.max(-max, Math.min(max, d)); };

export function cleanSettings(base: Settings, v: unknown): Settings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, s = { ...base };
  if (num(o.seats)) s.seats = Math.min(10, Math.max(5, Math.round(o.seats)));
  if (o.moles === 1 || o.moles === 2) s.moles = o.moles;
  if (o.difficulty === "intern" || o.difficulty === "senior" || o.difficulty === "staff") s.difficulty = o.difficulty as Difficulty;
  if (num(o.matchMinutes)) s.matchMinutes = Math.min(25, Math.max(6, Math.round(o.matchMinutes)));
  if (typeof o.noCode === "boolean") s.noCode = o.noCode;
  if (o.rolePreference === "mole" || o.rolePreference === "engineer") s.rolePreference = o.rolePreference; else if ("rolePreference" in o) delete s.rolePreference;
  if (s.seats < 7) s.moles = 1; // two moles among six people is over before it starts
  return s;
}
/** A claim from outside, or undefined when it does not have the right shape. */
function cleanClaim(v: unknown, ids: ReadonlySet<string>, now: number): Claim | undefined {
  if (!v || typeof v !== "object") return undefined;
  const c = v as Record<string, unknown>, room = ROOM_IDS.has(c.room as string) ? (c.room as RoomId) : undefined, who = str(c.personId) && ids.has(c.personId) ? c.personId : undefined;
  const t = (x: unknown) => (num(x) ? Math.min(now, Math.max(0, x)) : undefined);
  const from = t(c.from), to = t(c.to), at = t(c.at);
  switch (c.kind) {
    case "was-in": return room && from !== undefined && to !== undefined ? { kind: "was-in", room, from: Math.min(from, to), to: Math.max(from, to) } : undefined;
    case "with": return room && who && from !== undefined && to !== undefined ? { kind: "with", personId: who, room, from: Math.min(from, to), to: Math.max(from, to) } : undefined;
    case "saw": return room && who && at !== undefined ? { kind: "saw", personId: who, room, at } : undefined;
    case "suspect": { const why = c.why; return who && (why === "near-evidence" || why === "used-shaft" || why === "contradiction" || why === "alone" || why === "gut") ? { kind: "suspect", personId: who, why } : undefined; }
    case "vouch": { const why = c.why; return who && (why === "together" || why === "fixed-outage" || why === "gut") ? { kind: "vouch", personId: who, why } : undefined; }
    case "nothing": return { kind: "nothing" };
    default: return undefined;
  }
}
const cleanText = (v: unknown): string => (typeof v === "string" ? v.replace(/[\p{C}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "");

export class Match {
  now = 0; phase: Phase = "lobby"; phaseEndsAt: number | undefined;
  settings: Settings; hostId: string | undefined; paused = false;
  readonly mode: "solo" | "online"; readonly seed: number;
  winner: Snapshot["winner"];
  /** People the host removed. The room server reads this and closes their connection. */
  readonly kicked: string[] = [];

  private rng: Rng; private people: Person[] = []; private byId = new Map<string, Person>(); private brains = new Map<string, Brain>();
  private shifts: [number, number | null][] = []; private plan: TicketPlan = newPlan();
  private sabotages: ActiveSabotage[] = []; private jointSince: number | undefined; private lightsBackAt = 0;
  private evidence: Evidence[] = []; private newVictims: string[] = [];
  private badges: BadgeEntry[] = []; private commits: Commit[] = [];
  private bellReadyAt = 0; private frozenRelease = 0;
  private meeting: Meeting | undefined; private standup: Standup | undefined; private votes = new Map<string, string | null>(); private voteAt = new Map<string, number>(); private readyToVote = new Set<string>();
  private openDoors = new Set<string>(); private shutBoxes: Box[] = []; private lockedBoxes: Box[] = [];
  private timeline: NonNullable<Snapshot["truth"]>["timeline"] = []; private truth: Snapshot["truth"];
  private phrases: Phrases; private lineCount = 0; private nextPath = 0;
  private teller: Teller = { name: (id) => this.byId.get(id)?.name ?? "somebody", time: (at) => storyTime(at, this.shifts, this.settings.matchMinutes) };

  constructor(o: MatchOptions) {
    this.seed = o.seed; this.mode = o.mode; this.rng = new Rng(o.seed);
    this.settings = cleanSettings(DEFAULT_SETTINGS, o.settings);
    this.phrases = new Phrases(this.rng.fork());
    for (const p of o.people ?? []) this.join(p);
  }

  // ---- people ----------------------------------------------------------------------------------------------------

  /** A human takes a seat in the lobby. False when the room is full or the match has begun. */
  join(j: Joiner): boolean {
    if (this.phase !== "lobby" || this.byId.has(j.id) || this.people.length >= 10) return false;
    // Two people with one name would make every accusation a guess.
    const base = cleanName(j.name), used = new Set(this.people.map((p) => p.name.toLowerCase()));
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 14)} ${i}`;
    this.add(j.id, name, cleanLook(j.look), false);
    this.settings = cleanSettings(this.settings, { seats: Math.max(this.settings.seats, this.people.length) });
    this.hostId ??= j.id;
    return true;
  }
  has(id: string) { return this.byId.has(id); }
  humans(): string[] { return this.people.filter((p) => !p.bot).map((p) => p.id); }

  private add(id: string, name: string, look: Look, bot: boolean): Person {
    const taken = new Set(this.people.map((p) => p.seat)), seat = [...Array(10).keys()].find((i) => !taken.has(i))!, at = SPAWNS[seat];
    const p = {
      id, name, look, bot, seat, color: SEAT_COLORS[seat], role: "engineer", status: "active", x: at.x, z: at.z, yaw: at.yaw, room: "lobby", pose: "idle", speed: 0, usingSince: 0,
      tickets: [], bellsLeft: RULES.bellsEach, revokeReadyAt: 0, sabotageReadyAt: 0, shaftReadyAt: 0, connected: true, goneAt: Infinity, ready: false, known: false, budget: 1, events: [],
      nextLook: this.rng.range(0, 0.25), nextThink: this.rng.range(0, 0.25), sayAt: 0, askAt: 0, doors: new Map(), seenEvidence: new Set(), path: [],
    } as unknown as Person;
    p.brain = new Brain(p, this.worldFor(p), this.rng.fork());
    this.people.push(p); this.byId.set(id, p); this.brains.set(id, p.brain);
    return p;
  }
  private remove(id: string): void {
    this.people = this.people.filter((p) => p.id !== id); this.byId.delete(id); this.brains.delete(id);
    if (this.hostId === id) this.hostId = this.nextHost();
  }
  private nextHost(): string | undefined { return (this.people.find((p) => !p.bot && p.connected) ?? this.people.find((p) => !p.bot))?.id; }

  /** Online: a connection opened or closed. After a short wait a bot takes over the body, and hands it back later. */
  setConnected(id: string, on: boolean): void {
    const p = this.byId.get(id);
    if (!p || p.bot) return;
    p.connected = on; p.goneAt = on ? Infinity : this.now;
    if (on) { p.brain.rest(); if (p.stationId) this.leave(p); this.correct(p); if (!this.hostId || !this.byId.get(this.hostId)?.connected) this.hostId = id; }
  }
  /** Whether the bot brain is at the wheel. */
  private drives(p: Person): boolean { return p.bot || (!p.connected && this.now - p.goneAt > 6); }
  private get active(): Person[] { return this.people.filter((p) => p.status === "active"); }

  /** The view of the world a bot gets. Everything here is either public or the bot's own. */
  private worldFor(p: Person): World {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the getters below need both
    const m = this;
    return {
      get now() { return m.now; }, get phase() { return m.phase; }, get night() { return m.night; }, get settings() { return m.settings; }, get bellReadyAt() { return m.bellReadyAt; },
      get release() { return m.shownRelease; }, get sabotages() { return m.sabotages; }, get locked() { return m.lockedBoxes; },
      get fellows() { return p.role === "mole" ? m.people.filter((q) => q.role === "mole" && q !== p).map((q) => q.id) : []; },
      people: (): PublicPerson[] => m.people.map((q) => ({ id: q.id, name: q.name, seat: q.seat, status: m.statusFor(p, q) })),
      nameOf: (id) => m.teller.name(id), storyTime: (at) => m.teller.time(at),
      act: (c) => m.command(p.id, c), badgeLog: () => m.badgeLog(p.id), gitLog: () => m.gitLog(p.id),
    };
  }
  /** What `viewer` may know about somebody's status. A lock-out is a secret until the laptop is found. */
  private statusFor(viewer: Person, q: Person): Status {
    if (q.status !== "lockedOut" || q.known || q === viewer || viewer.status !== "active" || viewer.role === "mole" || this.phase === "over") return q.status;
    return "active";
  }

  // ---- phases ----------------------------------------------------------------------------------------------------

  get night(): number { return Math.min(1, shiftSeconds(this.now, this.shifts) / (this.settings.matchMinutes * 60)); }
  get release(): number {
    let all = 0, done = 0;
    for (const p of this.people) if (p.role === "engineer") for (const t of p.tickets) { all++; if (t.done) done++; }
    return all ? done / all : 0;
  }
  private get shownRelease(): number { return this.sabotages.some((s) => s.kind === "wifi") ? this.frozenRelease : this.release; }

  private setPhase(phase: Phase, seconds?: number): void {
    this.phase = phase; this.phaseEndsAt = seconds === undefined ? undefined : this.now + seconds;
    for (const p of this.people) this.send(p, { type: "phase", phase });
  }

  start(): void {
    if (this.phase !== "lobby") return;
    const free = this.settings.seats - this.people.length;
    for (const name of botNames(this.rng, this.people.map((p) => p.name), Math.max(0, free))) this.add(`b${this.rng.int(1e9).toString(36)}`, name, randomLook(this.rng), true);
    // Roles
    const want = this.mode === "solo" ? this.settings.rolePreference : undefined, human = this.people.find((p) => !p.bot);
    let pool = this.rng.shuffle(this.people);
    if (want && human) { pool = pool.filter((p) => p !== human); if (want === "mole") pool.unshift(human); else pool.push(human); }
    pool.slice(0, this.settings.moles).forEach((p) => { p.role = "mole"; });
    for (const p of this.people) {
      p.brain = new Brain(p, this.worldFor(p), this.rng.fork()); this.brains.set(p.id, p.brain); // difficulty may have changed in the lobby
      p.tickets = makeTickets(this.rng, this.plan, this.settings); p.ready = false;
      const at = SPAWNS[p.seat]; this.place(p, at.x, at.z, at.yaw);
    }
    this.setPhase("briefing", RULES.briefingSeconds);
  }

  private beginShift(): void {
    this.setPhase("shift");
    this.shifts.push([this.now, null]);
    this.bellReadyAt = this.now + RULES.bellCooldown;
    const first = this.shifts.length === 1;
    for (const p of this.people) {
      if (p.role === "mole") { p.revokeReadyAt = this.now + this.revokeWait * (first ? 0.9 : 0.75); p.sabotageReadyAt = this.now + (first ? 20 : 14); }
      p.budget = 1.5; p.brain.begin();
    }
  }
  private get revokeWait(): number { const s = this.settings; return RULES.revokeCooldown * ((s.moles > 1 ? BALANCE.twoMoles : BALANCE.oneMole)[s.seats] ?? 1) * (s.moles > 1 ? BALANCE.levelTwoMoles : BALANCE.level)[s.difficulty]; }
  private endShift(): void { const s = this.shifts[this.shifts.length - 1]; if (s && s[1] === null) s[1] = this.now; }

  private beginStandup(caller: Person, reason: "evidence" | "bell", e?: Evidence): void {
    this.endShift();
    for (const s of this.sabotages.slice()) this.endSabotage(s);
    const victims = this.newVictims.slice();
    if (e) victims.sort((a, b) => Number(b === e.victimId) - Number(a === e.victimId));
    for (const id of victims) { const v = this.byId.get(id); if (v) v.known = true; }
    this.newVictims = []; this.evidence = []; this.openDoors.clear();
    for (const p of this.people) {
      p.brain.rest(); p.speed = 0; p.pose = "idle"; p.stationId = undefined; p.seenEvidence.clear(); p.doors.clear();
      if (p.status === "active") { const s = STANDUP_SEATS[p.seat]; this.place(p, s.x, s.z, s.yaw); }
    }
    this.votes.clear(); this.readyToVote.clear();
    this.setPhase("standup", RULES.standupSeconds);
    this.meeting = { reason, callerId: caller.id, evidenceRoom: e?.room, evidenceAt: e ? round(e.at, 10) : undefined, victimIds: victims, endsAt: this.phaseEndsAt!, lines: [], voted: [], readyIds: [] };
    this.log(e ? `${caller.name} found ${this.teller.name(e.victimId)}'s laptop in the ${roomName(e.room)}` : `${caller.name} rang the standup bell`, caller);
    const since = this.shifts[this.shifts.length - 1]?.[0] ?? 0;
    this.standup = new Standup(
      { active: this.active.map((p) => p.id), brains: this.brains, drives: (id) => { const p = this.byId.get(id); return !!p && this.drives(p); }, speak: (id, s) => this.speak(id, s.text, s.claim, s.toId, s.claim ? [s.claim] : []) },
      this.phrases, this.teller, this.rng.fork(), { room: e?.room, at: e ? e.at : Math.max(since, this.now - 25), since, victims }, caller.id, reason === "bell", this.now, (id) => this.teller.name(id),
    );
  }

  private speak(id: string, text: string, claim: Claim | undefined, toId: string | undefined, claims: readonly Claim[]): void {
    if (!this.meeting || this.meeting.lines.length > 400) return;
    const line: Line = { id: `l${++this.lineCount}`, at: round(this.now, 100), speakerId: id, text, ...(claim ? { claim } : {}), ...(toId ? { toId } : {}) };
    this.meeting.lines.push(line);
    for (const p of this.people) this.send(p, { type: "line", line });
    this.standup?.hear(id, claims, this.now);
  }

  private beginVote(): void {
    if (!this.meeting) return;
    this.setPhase("vote", RULES.voteSeconds);
    this.meeting.endsAt = this.phaseEndsAt!;
    this.voteAt.clear();
    for (const p of this.active) this.voteAt.set(p.id, this.now + this.rng.range(2.5, 11));
  }
  private castFor(p: Person): void {
    const ids = this.active.map((q) => q.id);
    if (p.role === "mole") { this.votes.set(p.id, p.brain.moleBallot(ids)); return; }
    // One more loss would end it. That can be counted from what everybody knows.
    const fired = this.people.filter((q) => q.status === "fired" && q.role === "mole").length, moles = this.settings.moles - fired;
    this.votes.set(p.id, p.brain.opinion.ballot(ids, ids.length - 1 <= moles * 2));
  }
  private endVote(): void {
    const m = this.meeting!, count = new Map<string, number>();
    let skips = 0;
    for (const p of this.active) { const v = this.votes.get(p.id); if (v === undefined) continue; if (v === null) skips++; else count.set(v, (count.get(v) ?? 0) + 1); }
    const order = [...count].sort((a, b) => b[1] - a[1]), top = order[0];
    const out = top && top[1] > skips && top[1] > (order[1]?.[1] ?? 0) ? this.byId.get(top[0]) : undefined;
    m.votes = Object.fromEntries(this.active.map((p) => [p.id, this.votes.get(p.id) ?? null]));
    m.voted = this.active.map((p) => p.id);
    m.firedId = out?.id ?? null;
    if (out) {
      m.firedRole = out.role; out.status = "fired"; out.known = true;
      this.log(`${out.name} was escorted to the lift. ${out.role === "mole" ? "They were the mole" : "They were an engineer"}`, out);
      for (const p of this.people) p.brain.opinion.learn(out.id, out.role === "mole", m.votes, this.now);
    } else this.log("The standup ended without a decision");
    this.standup = undefined;
    this.setPhase("verdict", RULES.verdictSeconds);
    m.endsAt = this.phaseEndsAt!;
  }

  private checkEnd(): boolean {
    if (this.winner) return true;
    const moles = this.active.filter((p) => p.role === "mole").length, engineers = this.active.length - moles;
    if (moles === 0) this.finish("engineer", "moles-found");
    else if (this.release >= 1) this.finish("engineer", "release");
    else if (moles >= engineers) this.finish("mole", "outnumbered");
    else if (this.phase === "shift" && this.night >= 1) this.finish("mole", "dawn");
    return !!this.winner;
  }
  private finish(side: Role, why: NonNullable<Snapshot["winner"]>["why"]): void {
    this.winner = { side, why };
    this.endShift();
    this.log({ release: "The release went out before sunrise", "moles-found": "Every mole was found", dawn: "The sale opened and prod was still down", outnumbered: "Nobody was left to stop it", overheat: "The server room overheated" }[why]);
    for (const p of this.people) { p.brain.rest(); p.stationId = undefined; p.pose = "idle"; }
    this.sabotages = []; this.lockedBoxes = []; this.standup = undefined; this.meeting = undefined;
    this.truth = { roles: Object.fromEntries(this.people.map((p) => [p.id, p.role])), timeline: this.timeline, paths: Object.fromEntries(this.people.map((p) => [p.id, p.path])) };
    this.setPhase("over");
  }
  private log(text: string, p?: Person): void { this.timeline.push({ at: round(this.now, 10), text, ...(p ? { personId: p.id, x: round(p.x, 100), z: round(p.z, 100) } : {}) }); }

  // ---- the clock -------------------------------------------------------------------------------------------------

  tick(dt: number): void {
    if (this.paused || !num(dt) || dt <= 0) return;
    // A browser tab that slept must not teleport everybody.
    for (let left = Math.min(dt, 1); left > 1e-6; left -= 0.1) this.step(Math.min(0.1, left));
  }

  private step(dt: number): void {
    this.now += dt;
    const over = this.phaseEndsAt !== undefined && this.now >= this.phaseEndsAt;
    switch (this.phase) {
      case "lobby": for (const p of this.people.slice()) if (!p.connected && this.now - p.goneAt > 20) this.remove(p.id); return;
      case "briefing": if (over) this.beginShift(); return;
      case "standup": {
        this.standup?.tick(this.now, this.phaseEndsAt!);
        const humans = this.active.filter((p) => !this.drives(p));
        const early = humans.length ? humans.every((p) => this.readyToVote.has(p.id)) : this.standup?.quiet(this.now);
        if (over || early) this.beginVote();
        return;
      }
      case "vote":
        for (const p of this.active) if (this.drives(p) && !this.votes.has(p.id) && this.now >= (this.voteAt.get(p.id) ?? 0)) { this.castFor(p); this.meeting!.voted.push(p.id); }
        if (over || this.active.every((p) => this.votes.has(p.id))) this.endVote();
        return;
      case "verdict": if (over) { this.meeting = undefined; if (!this.checkEnd()) this.beginShift(); } return;
      case "over": return;
    }
    // The shift
    this.updateDoors();
    for (const p of this.people) {
      p.budget = Math.min(5, p.budget + RULES.run * 1.25 * dt);
      if (this.now >= p.nextLook) { p.nextLook = this.now + 0.25; p.brain.perceive(this.perceptOf(p)); }
      if (!this.drives(p)) continue;
      if (this.now >= p.nextThink) { p.nextThink = this.now + 0.25; p.brain.think(); if (this.phase !== "shift") return; }
      this.walk(p, dt);
    }
    if (this.now >= this.nextPath) {
      this.nextPath = this.now + 1;
      for (const p of this.people) { const l = p.path[p.path.length - 1]; if (!l || Math.abs(l[1] - p.x) + Math.abs(l[2] - p.z) > 0.3) p.path.push([round(this.now, 10), round(p.x, 10), round(p.z, 10)]); }
    }
    this.updateSabotages();
    if (this.phase === "shift") this.checkEnd();
  }

  // ---- bodies ----------------------------------------------------------------------------------------------------

  private place(p: Person, x: number, z: number, yaw: number): void {
    p.x = x; p.z = z; p.yaw = yaw; p.room = roomAt(x, z)?.id ?? p.room; p.budget = 1;
    if (!p.bot) this.correct(p);
  }
  private correct(p: Person): void { if (!p.bot) this.send(p, { type: "correction", x: round(p.x), z: round(p.z) }); }

  private setPos(p: Person, x: number, z: number): void {
    p.x = x; p.z = z;
    const r = roomAt(x, z)?.id;
    if (!r || r === p.room) return;
    const was = p.room; p.room = r;
    if (p.status !== "active" || isCorridor(r) || this.sabotages.some((s) => s.kind === "blackout")) return;
    if (!DOORS.some((d) => d.badge && ((d.a === was && d.b === r) || (d.b === was && d.a === r)))) return;
    // Standing in the doorway is one entry, not ten.
    for (let i = this.badges.length - 1; i >= 0 && this.badges[i].at > this.now - 4; i--) if (this.badges[i].personId === p.id && this.badges[i].room === r) return;
    this.badges.push({ at: round(this.now, 10), room: r, personId: p.id });
  }

  private walk(p: Person, dt: number): void {
    const b = p.brain, r = b.route;
    let vx = 0, vz = 0, want = 0;
    if (r && r.i < r.path.length) {
      const last = r.i === r.path.length - 1, t = r.path[r.i], dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      // Cut the corner only when the next stretch is already free from here, or the wall is in the way.
      if (d < 0.06 || (!last && d < 0.3 && straight(p.x, p.z, r.path[r.i + 1].x, r.path[r.i + 1].z))) { r.i++; if (last) p.speed = 0; }
      else {
        want = r.run ? RULES.run * 0.97 : RULES.walk * b.traits.pace;
        const ahead = Math.atan2(-dx, -dz);
        let off = Math.abs(ahead - p.yaw) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
        if (off > 1.2) want *= 0.45;
        if (last && d < 0.7) want = Math.min(want, 0.8 + d * 2.4);
        p.speed += Math.max(-10 * dt, Math.min(7 * dt, want - p.speed));
        const step = Math.min(p.speed * dt, d);
        vx = (dx / d) * step; vz = (dz / d) * step;
        p.yaw = turnTo(p.yaw, ahead, 7.5 * dt);
        // Keep left and leave some room, like people do in a corridor.
        for (const q of this.people) {
          if (q === p || q.status !== p.status) continue;
          const ox = p.x - q.x, oz = p.z - q.z, near = Math.hypot(ox, oz);
          if (near > 0.95 || (last && d < 0.5)) continue;
          const push = (0.95 - near) * 1.7 * dt, ux = near > 0.01 ? ox / near : 1, uz = near > 0.01 ? oz / near : 0;
          const facing = -(ox * dx + oz * dz) > 0 ? 1 : 0; // they are ahead of me
          vx += ux * push + (dz / d) * push * facing; vz += uz * push - (dx / d) * push * facing;
        }
        p.pose = r.run ? "run" : "walk";
      }
    }
    if (!r || r.i >= r.path.length) {
      p.speed = 0; p.pose = b.stance;
      const look = b.look;
      if (look !== undefined) p.yaw = turnTo(p.yaw, look, 5 * dt);
    }
    if (vx || vz) {
      let q = slide(p.x, p.z, vx, vz, solidsNear(p.x, p.z));
      if (this.lockedBoxes.length) q = slide(p.x, p.z, q.x - p.x, q.z - p.z, [...solidsNear(p.x, p.z), ...this.lockedBoxes]);
      this.setPos(p, q.x, q.z);
      this.keepStation(p);
    }
  }
  /** Walking away from a desk means leaving it. */
  private keepStation(p: Person): void { if (!p.stationId) return; const s = STATION.get(p.stationId)!; if (Math.hypot(s.x - p.x, s.z - p.z) > RULES.reach + 0.4) this.leave(p); }
  private leave(p: Person): void {
    p.stationId = undefined;
    for (const s of this.sabotages) for (const f of s.fix ?? []) if (f.heldBy === p.id) { f.heldBy = undefined; this.jointSince = undefined; }
  }

  private updateDoors(): void {
    this.shutBoxes = [];
    for (const { d, box } of REAL_DOORS) {
      const locked = this.lockedBoxes.includes(box);
      const open = !locked && this.people.some((p) => p.status === "active" && Math.abs(p.x - d.x) < 1.3 && Math.abs(p.z - d.z) < 1.3);
      if (!open) this.shutBoxes.push(box);
      if (open) this.openDoors.add(d.id); else this.openDoors.delete(d.id);
      for (const p of this.people) {
        if (p.bot || (p.doors.get(d.id) ?? false) === open || Math.hypot(p.x - d.x, p.z - d.z) > 15) continue;
        p.doors.set(d.id, open); this.send(p, { type: "door", doorId: d.id, open });
      }
    }
  }

  /** What a person takes in at one glance: range, facing, walls, closed doors, darkness, and a little luck at the edges. */
  private perceptOf(p: Person): Percept {
    const dark = this.sabotages.some((s) => s.kind === "blackout"), range = dark ? RULES.blackoutSight : RULES.sight, desk = p.pose === "type" || p.pose === "use";
    const half = p.brain.wary ? Math.PI : desk ? 0.95 : 1.3, people: SeenPerson[] = [], evidence: Evidence[] = [];
    if (p.status !== "active") return { people, evidence };
    const sees = (x: number, z: number, d: number) => {
      if (d > range) return false;
      if (d > 2) { let off = Math.abs(Math.atan2(-(x - p.x), -(z - p.z)) - p.yaw) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off; if (off > half) return false; }
      return clearSight(p.x, p.z, x, z, this.shutBoxes);
    };
    const cams = p.stationId === "cctv" && !dark;
    for (const q of this.people) {
      if (q === p || q.status !== "active") continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      const direct = sees(q.x, q.z, d) && (d < 6 || this.rng.chance(p.brain.skill.attention));
      if (direct || (cams && this.onCamera(q))) people.push({ id: q.id, x: q.x, z: q.z, room: q.room, pose: q.pose, stationId: q.stationId, distance: direct ? d : 99 });
    }
    for (const e of this.evidence) if (sees(e.x, e.z, Math.hypot(e.x - p.x, e.z - p.z) * 1.3)) evidence.push(e);
    return { people, evidence };
  }
  private onCamera(q: Person): boolean {
    return CAMERAS.some((c) => {
      let off = Math.abs(Math.atan2(-(q.x - c.x), -(q.z - c.z)) - c.yaw) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
      return off < 0.85 && Math.hypot(q.x - c.x, q.z - c.z) < 46 && clearSight(c.x, c.z, q.x, q.z);
    });
  }

  // ---- sabotage --------------------------------------------------------------------------------------------------

  private startSabotage(s: ActiveSabotage): void {
    this.sabotages.push(s);
    if (s.kind === "blackout") { this.lightsBackAt = this.now + 75; for (const p of this.people) p.brain.dark(true); }
    if (s.kind === "wifi") this.frozenRelease = this.release;
    if (s.kind === "doors") this.lockedBoxes = REAL_DOORS.filter(({ d }) => d.a === s.room || d.b === s.room).map(({ box }) => box);
    for (const p of this.people) this.send(p, { type: "sabotage", kind: s.kind, ...(s.room ? { room: s.room } : {}) });
  }
  private endSabotage(s: ActiveSabotage): void {
    this.sabotages = this.sabotages.filter((q) => q !== s); this.jointSince = undefined;
    if (s.kind === "doors") this.lockedBoxes = [];
    if (s.kind === "blackout") for (const p of this.people) p.brain.dark(false);
    for (const p of this.people) this.send(p, { type: "sabotage-over", kind: s.kind });
  }
  private updateSabotages(): void {
    for (const s of this.sabotages.slice()) {
      if (s.kind === "blackout" && this.now >= this.lightsBackAt) { this.log("The emergency circuit brought the lights back"); this.endSabotage(s); }
      else if ((s.kind === "doors" || s.kind === "wifi") && this.now >= (s.endsAt ?? 0)) this.endSabotage(s);
      else if (s.kind === "overheat") {
        if (s.fix!.every((f) => f.heldBy)) {
          this.jointSince ??= this.now;
          if (this.now - this.jointSince >= 3) { this.log(`${s.fix!.map((f) => this.teller.name(f.heldBy!)).join(" and ")} cooled the server room`); this.endSabotage(s); }
        } else this.jointSince = undefined;
        if (this.now >= s.endsAt! && this.sabotages.includes(s)) { this.finish("mole", "overheat"); return; }
      }
    }
  }

  // ---- commands --------------------------------------------------------------------------------------------------

  /** Anything a client sends ends up here. Returns whether it was accepted. Never throws, whatever it is given. */
  command(id: string, raw: Command | unknown): boolean {
    const p = this.byId.get(id);
    if (!p || !raw || typeof raw !== "object") return false;
    const c = raw as Record<string, unknown>, shift = this.phase === "shift" && !this.paused, active = p.status === "active";
    switch (c.type) {
      case "move": return this.onMove(p, c);
      case "use": {
        const s = str(c.stationId) ? STATION.get(c.stationId) : undefined;
        if (!shift || !s || s.kind === "shaft" || !this.at(p, s)) return false;
        if (p.stationId !== s.id) { this.leave(p); p.stationId = s.id; p.usingSince = this.now; }
        if (!p.bot && active) for (const q of this.people) if (q !== p && q.status === "active" && q.stationId === s.id && this.drives(q)) q.brain.yieldDesk();
        return true;
      }
      case "leave": this.leave(p); return true;
      case "solve": return shift && this.onSolve(p, c);
      case "hold": {
        const heat = this.sabotages.find((s) => s.kind === "overheat"), f = heat?.fix?.find((q) => q.stationId === c.stationId), s = COOLING.find((q) => q.id === c.stationId);
        if (!shift || !heat || !f || !s || !active) return false;
        if (c.on === false) { if (f.heldBy === p.id) { f.heldBy = undefined; this.jointSince = undefined; } return true; }
        if (c.on !== true || !this.at(p, s) || (f.heldBy && f.heldBy !== p.id)) return false;
        if (p.stationId !== s.id) { this.leave(p); p.stationId = s.id; p.usingSince = this.now; }
        f.heldBy = p.id; return true;
      }
      case "fix": {
        const dark = this.sabotages.find((s) => s.kind === "blackout"), s = STATION.get("breaker")!;
        if (!shift || !dark || c.stationId !== "breaker" || !active || !this.at(p, s)) return false;
        this.log(`${p.name} brought the lights back`, p); this.endSabotage(dark); return true;
      }
      case "report": {
        const e = this.evidence.find((q) => q.id === c.evidenceId);
        if (!shift || !active || !e || !this.near(p, e.x, e.z) || !clearReach(p.x, p.z, e.x, e.z)) return false;
        this.beginStandup(p, "evidence", e); return true;
      }
      case "bell": {
        const s = STATION.get("bell")!;
        if (!shift || !active || p.bellsLeft <= 0 || !this.at(p, s)) return false;
        if (this.now < this.bellReadyAt) return this.refuse(p, "The bell is not ready yet. Give it a few seconds.");
        if (this.sabotages.some((q) => q.kind === "overheat")) return this.refuse(p, "Not now. The server room is overheating.");
        p.bellsLeft--; this.beginStandup(p, "bell"); return true;
      }
      case "revoke": return shift && this.onRevoke(p, c);
      case "sabotage": return shift && this.onSabotage(p, c);
      case "shaft": return shift && this.onShaft(p, c);
      case "say": return this.onSay(p, c);
      case "ask": return this.onAsk(p, c);
      case "vote": {
        if (this.phase !== "vote" || !active || this.votes.has(p.id) || !(c.targetId === null || (str(c.targetId) && this.byId.get(c.targetId)?.status === "active"))) return false;
        this.votes.set(p.id, c.targetId as string | null); this.meeting!.voted.push(p.id); return true;
      }
      case "ready":
        if (typeof c.ready !== "boolean") return false;
        if (this.phase === "lobby") { p.ready = c.ready; return true; }
        if (this.phase === "standup" && active) { if (c.ready) this.readyToVote.add(p.id); else this.readyToVote.delete(p.id); this.meeting!.readyIds = [...this.readyToVote]; return true; }
        return false;
      case "settings": {
        if (this.phase !== "lobby" || p.id !== this.hostId) return false;
        const s = cleanSettings(this.settings, c.settings);
        this.settings = { ...s, seats: Math.max(s.seats, this.people.length) }; if (this.mode === "online") delete this.settings.rolePreference;
        return true;
      }
      case "start":
        // The host sees who is not ready and may start anyway: one person who walked off must not hold up nine others.
        if (this.phase !== "lobby" || p.id !== this.hostId) return false;
        this.start(); return true;
      case "kick": {
        const q = str(c.personId) ? this.byId.get(c.personId) : undefined;
        if (this.phase !== "lobby" || p.id !== this.hostId || !q || q === p) return false;
        this.remove(q.id); this.kicked.push(q.id); return true;
      }
      case "again": if (this.phase !== "over" || (this.mode === "online" && p.id !== this.hostId)) return false; this.reset(); return true;
      case "pause": if (this.mode !== "solo" || typeof c.paused !== "boolean") return false; this.paused = c.paused; return true;
      default: return false;
    }
  }
  private refuse(p: Person, text: string): false { this.send(p, { type: "notice", text }); return false; }
  /** Close enough to use a station, and on the right side of the wall. */
  private at(p: Person, s: Station): boolean { return this.near(p, s.x, s.z) && (p.room === s.room || clearReach(p.x, p.z, s.x, s.z)); }
  private near(p: Person, x: number, z: number, reach: number = RULES.reach): boolean { return Math.hypot(p.x - x, p.z - z) <= reach + 0.3; }

  private onMove(p: Person, c: Record<string, unknown>): boolean {
    if (!num(c.x) || !num(c.z) || !num(c.yaw) || this.drives(p) || this.paused) return false;
    const pose = POSES.has(c.pose as string) ? (c.pose as Pose) : "idle";
    if (this.phase !== "shift") { if (this.phase === "standup" || this.phase === "vote" || this.phase === "lobby") { p.yaw = c.yaw % (Math.PI * 2); if (this.phase !== "lobby") p.pose = pose === "talk" || pose === "sit" ? pose : "idle"; } return false; }
    p.yaw = c.yaw % (Math.PI * 2);
    p.pose = p.stationId ? pose : pose === "type" || pose === "use" ? "idle" : pose;
    const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    if (d > p.budget + 0.05) { this.correct(p); return false; }
    const near = d < 0.9 ? solidsNear(p.x, p.z) : undefined, locked = this.lockedBoxes;
    const q = slide(p.x, p.z, dx, dz, locked.length ? [...(near ?? solidsNear(p.x, p.z)), ...locked] : near);
    const miss = Math.hypot(q.x - c.x, q.z - c.z);
    p.budget -= Math.hypot(q.x - p.x, q.z - p.z);
    if (miss > 0.35 && locked.length) { const d2 = REAL_DOORS.find(({ d: e, box }) => locked.includes(box) && Math.hypot(e.x - q.x, e.z - q.z) < 1.3); if (d2) this.send(p, { type: "door", doorId: d2.d.id, open: false, denied: true }); }
    this.setPos(p, q.x, q.z); this.keepStation(p);
    if (miss > 0.35) { this.correct(p); return false; }
    return true;
  }

  private onSolve(p: Person, c: Record<string, unknown>): boolean {
    const t = p.tickets.find((q) => q.id === c.ticketId), s = t && STATION.get(t.stationId);
    if (!t || !s || t.done || p.stationId !== s.id || !this.at(p, s)) return false;
    // Nobody types that fast.
    if (this.now - p.usingSince < (t.kind === "terminal" && !this.settings.noCode ? 4 : 1.5)) return this.refuse(p, "That was too quick to be true. Try again.");
    t.done = true;
    this.send(p, { type: "ticket-done", ticketId: t.id, mine: true });
    // A mole only pretends. The release bar does not move and git log shows nothing, for anybody who pays attention.
    if (p.role !== "engineer") return true;
    if (t.kind === "terminal") this.commits.push({ at: round(this.now, 10), hash: commitHash(this.rng), message: `fix: ${t.title.toLowerCase()}`, stationId: s.id, authorId: p.id });
    if (!this.sabotages.some((q) => q.kind === "wifi")) for (const q of this.people) if (q !== p) this.send(q, { type: "ticket-done", ticketId: t.id, mine: false });
    this.log(`${p.name} closed "${t.title}"`, p);
    this.checkEnd();
    return true;
  }

  private revokeTarget(p: Person): Person | undefined {
    let best: Person | undefined, bd = RULES.revokeReach + 0.25;
    for (const q of this.people) {
      if (q === p || q.status !== "active" || q.role === "mole") continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd && clearReach(p.x, p.z, q.x, q.z, this.shutBoxes)) { bd = d; best = q; }
    }
    return best;
  }
  private onRevoke(p: Person, c: Record<string, unknown>): boolean {
    const v = str(c.targetId) ? this.byId.get(c.targetId) : undefined;
    if (p.role !== "mole" || p.status !== "active" || !v || v === p || v.role === "mole" || v.status !== "active" || this.now < p.revokeReadyAt) return false;
    if (Math.hypot(v.x - p.x, v.z - p.z) > RULES.revokeReach + 0.35 || !clearReach(p.x, p.z, v.x, v.z, this.shutBoxes)) return false;
    p.revokeReadyAt = this.now + this.revokeWait;
    this.leave(v); v.status = "lockedOut"; v.brain.rest(); v.pose = "idle"; this.newVictims.push(v.id);
    this.evidence.push({ id: `e${this.rng.int(1e9).toString(36)}`, victimId: v.id, x: round(v.x), z: round(v.z), room: v.room, at: round(this.now, 10) });
    this.log(`${p.name} revoked ${v.name}'s access`, p);
    this.send(v, { type: "revoked", victimId: v.id, byMe: false });
    for (const q of this.people) if (q.role === "mole") this.send(q, { type: "revoked", victimId: v.id, byMe: q === p });
    for (const q of this.people) if (q !== p && q !== v && this.watching(q, p.x, p.z) && this.catches(q, p)) q.brain.witness("revoke", p.id, p.room);
    this.checkEnd();
    return true;
  }
  /** Looking that way is not the same as noticing. From across the room it takes some attention. */
  private catches(q: Person, p: Person): boolean { return Math.hypot(q.x - p.x, q.z - p.z) < 5 || this.rng.chance(q.brain.skill.attention * 0.8); }
  /** Whether somebody is looking at a spot at this moment. */
  private watching(q: Person, x: number, z: number): boolean {
    if (q.status !== "active") return false;
    const d = Math.hypot(q.x - x, q.z - z);
    if (d > (this.sabotages.some((s) => s.kind === "blackout") ? RULES.blackoutSight : RULES.sight)) return false;
    if (d > 2) { let off = Math.abs(Math.atan2(-(x - q.x), -(z - q.z)) - q.yaw) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off; if (off > 1.3) return false; }
    return clearSight(q.x, q.z, x, z, this.shutBoxes);
  }

  private onSabotage(p: Person, c: Record<string, unknown>): boolean {
    const kind = c.kind as SabotageKind;
    if (p.role !== "mole" || p.status !== "active" || !KINDS.has(kind) || this.now < p.sabotageReadyAt) return false;
    if (this.sabotages.length) return this.refuse(p, "One disaster at a time.");
    if (kind === "badcommit") {
      const desk = p.stationId ? STATION.get(p.stationId) : undefined;
      if (desk?.kind !== "terminal" || !this.at(p, desk)) return this.refuse(p, "Sit down at a terminal first.");
      const closed = this.people.filter((q) => q.role === "engineer").flatMap((q) => q.tickets.filter((t) => t.done && t.kind === "terminal").map((t) => ({ q, t })));
      if (!closed.length) return this.refuse(p, "No code ticket has been closed yet, so there is nothing to break.");
      const { q, t } = closed.find((o) => o.t.id === c.commitTicketId) ?? this.rng.pick(closed);
      reopen(this.rng, this.plan, t, this.settings.difficulty);
      this.commits.push({ at: round(this.now, 10), hash: commitHash(this.rng), message: this.rng.pick(COMMIT_WORDS), stationId: desk.id });
      this.log(`${p.name} pushed a bad commit from the ${desk.name}`, p);
      for (const o of this.people) this.send(o, { type: "sabotage", kind });
      if (!q.bot) this.send(q, { type: "notice", text: `An unsigned commit broke your fix. "${t.title}" is open again.` });
    } else {
      const room = kind === "doors" ? (c.room as RoomId) : undefined;
      if (kind === "doors" && (!room || !LOCKABLE.includes(room))) return this.refuse(p, "That room has an open archway. Its doors cannot be locked.");
      const names: Record<string, string> = { blackout: "cut the power", overheat: "stopped the cooling", wifi: "took the wifi down", doors: `locked the doors of the ${room ? roomName(room) : ""}` };
      this.log(`${p.name} ${names[kind]}`, p);
      this.startSabotage({
        kind, ...(room ? { room } : {}),
        ...(kind === "overheat" ? { endsAt: this.now + RULES.overheatSeconds, fix: COOLING.map((s) => ({ stationId: s.id })) } : kind === "doors" ? { endsAt: this.now + RULES.doorSeconds } : kind === "wifi" ? { endsAt: this.now + RULES.wifiSeconds } : { fix: [{ stationId: "breaker" }] }),
      });
    }
    // The moles share one set of tools.
    for (const q of this.people) if (q.role === "mole") q.sabotageReadyAt = this.now + RULES.sabotageCooldown;
    return true;
  }

  private onShaft(p: Person, c: Record<string, unknown>): boolean {
    const to = str(c.toId) ? STATION.get(c.toId) : undefined, from = [...STATION.values()].find((s) => s.kind === "shaft" && this.at(p, s));
    if (p.role !== "mole" || p.status !== "active" || !from || to?.kind !== "shaft" || to === from || this.now < p.shaftReadyAt) return false;
    const seenBy = new Set(this.people.filter((q) => q !== p && this.watching(q, p.x, p.z)));
    this.leave(p); p.shaftReadyAt = this.now + 4;
    p.x = to.x; p.z = to.z; p.yaw = to.yaw + Math.PI; p.room = to.room; p.budget = 1; this.correct(p);
    for (const q of this.people) if (q !== p && this.watching(q, p.x, p.z)) seenBy.add(q);
    this.log(`${p.name} used the service shaft to the ${roomName(to.room)}`, p);
    const e: GameEvent = { type: "shaft", personId: p.id, fromId: from.id, toId: to.id };
    this.send(p, e);
    for (const q of seenBy) { this.send(q, e); if (this.catches(q, p) || Math.hypot(q.x - from.x, q.z - from.z) < 5) q.brain.witness("shaft", p.id, to.room); }
    for (const q of this.people) if (q.status !== "active" && !q.bot) this.send(q, e);
    return true;
  }

  private onSay(p: Person, c: Record<string, unknown>): boolean {
    if (this.now < p.sayAt) return false;
    let text = cleanText(c.text);
    const ids = new Set(this.people.map((q) => q.id)), claim = cleanClaim(c.claim, ids, this.now);
    if (!text && !claim) return false;
    p.sayAt = this.now + (this.drives(p) ? 0 : 0.7);
    const talking = this.phase === "standup" || this.phase === "vote";
    if (talking && p.status === "active" && this.meeting) {
      const spoken = claim ? { claims: [claim], asks: [] } : this.understand(p, text);
      if (!text) text = claimText(this.phrases, this.teller, claim!);
      const first = spoken.claims[0], ask = spoken.asks[0];
      this.speak(p.id, text, first, ask?.personId, spoken.claims);
      for (const a of spoken.asks) this.standup?.ask(p.id, a.personId, a.question, a.about);
      return true;
    }
    if (!text) return false;
    const remote = p.status !== "active" && this.phase !== "over" && this.phase !== "lobby";
    for (const q of this.people) {
      if (q.bot) continue;
      const hears = remote ? q.status !== "active" : this.phase !== "shift" || q === p || q.status !== "active" || (Math.hypot(q.x - p.x, q.z - p.z) < 7 && clearReach(p.x, p.z, q.x, q.z));
      if (hears) this.send(q, { type: "chat", fromId: p.id, text, remote });
    }
    return true;
  }
  private understand(p: Person, text: string) {
    const at = this.meeting?.evidenceAt ?? Math.max(this.shifts[this.shifts.length - 1]?.[0] ?? 0, this.now - 30);
    return parseText(text, { selfId: p.id, people: this.people.filter((q) => q.status === "active" || q.known), from: Math.max(0, at - 8), to: at + 8, at: (m) => fromStory(m, this.shifts, this.settings.matchMinutes) });
  }
  private onAsk(p: Person, c: Record<string, unknown>): boolean {
    const q = str(c.personId) ? this.byId.get(c.personId) : undefined, about = str(c.about) ? this.byId.get(c.about) : undefined, what = c.question as Question;
    if ((this.phase !== "standup" && this.phase !== "vote") || p.status !== "active" || !q || q === p || q.status !== "active" || this.now < p.askAt || !["where", "who", "suspect", "explain"].includes(what)) return false;
    p.askAt = this.now + 1;
    const f = this.standup?.focus, list = what === "where" ? T.askWhere : what === "who" ? T.askWho : undefined;
    const text = list ? phrase(this.phrases, this.teller, list, { p: q.id, room: f?.room, t: f?.at }) : what === "suspect" ? (about ? `${q.name}, what do you think about ${about.name}?` : `${q.name}, who do you suspect?`) : `${q.name}, can you explain that?`;
    this.speak(p.id, text, undefined, q.id, []);
    this.standup?.ask(p.id, q.id, what, about?.id);
    return true;
  }

  /** Back to the lobby with the same people, for another round. */
  private reset(): void {
    const humans = this.people.filter((p) => !p.bot && p.connected).map((p) => ({ id: p.id, name: p.name, look: p.look }));
    this.people = []; this.byId.clear(); this.brains.clear(); this.shifts = []; this.plan = newPlan(); this.sabotages = []; this.lockedBoxes = []; this.evidence = []; this.newVictims = [];
    this.badges = []; this.commits = []; this.meeting = undefined; this.standup = undefined; this.votes.clear(); this.timeline = []; this.truth = undefined; this.winner = undefined;
    const host = this.hostId;
    this.setPhase("lobby");
    for (const h of humans) this.join(h);
    if (host && this.byId.has(host)) this.hostId = host;
    for (const p of this.people) this.send(p, { type: "phase", phase: "lobby" });
    if (this.mode === "solo") this.start();
  }

  // ---- what each person may know ---------------------------------------------------------------------------------

  private send(p: Person, e: GameEvent): void { if (p.bot) return; p.events.push(e); if (p.events.length > 300) p.events.splice(0, p.events.length - 300); }
  drainEventsFor(id: string): GameEvent[] { const p = this.byId.get(id); if (!p || !p.events.length) return []; const e = p.events; p.events = []; return e; }

  /** Only at the desk in the control room, and only while the readers have power. */
  badgeLog(id: string): BadgeEntry[] { const p = this.byId.get(id); return p && p.stationId === "badgelog" && p.status === "active" && !this.sabotages.some((s) => s.kind === "blackout") ? this.badges.slice() : []; }
  gitLog(id: string): Commit[] { const p = this.byId.get(id); return p?.stationId && STATION.get(p.stationId)?.kind === "terminal" ? this.commits.slice() : []; }

  private canDraw(p: Person, q: Person): boolean {
    if (p === q || this.phase !== "shift") return true;
    if (p.status !== "active") return true;
    if (q.status !== "active") return false;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    if (d < 6) return true; // near enough to hear footsteps through a wall
    if (p.stationId === "cctv" && this.onCamera(q)) return true;
    // A little generous around corners, so that nobody pops into view.
    const ox = (-dz / d) * 0.9, oz = (dx / d) * 0.9;
    return clearSight(p.x, p.z, q.x, q.z) || clearSight(p.x, p.z, q.x + ox, q.z + oz) || clearSight(p.x, p.z, q.x - ox, q.z - oz);
  }

  snapshotFor(id: string): Snapshot | undefined {
    const p = this.byId.get(id);
    if (!p) return undefined;
    const over = this.phase === "over", remote = p.status !== "active", mole = p.role === "mole", shift = this.phase === "shift";
    const people: PersonView[] = this.people.map((q) => {
      const draw = this.canDraw(p, q), status = this.statusFor(p, q);
      const v: PersonView = { id: q.id, name: q.name, seat: q.seat, look: q.look, color: q.color, bot: q.bot, connected: q.connected, x: draw ? round(q.x) : AFAR, z: draw ? round(q.z) : AFAR, yaw: draw ? round(q.yaw) : 0, pose: draw ? q.pose : "idle", status };
      if (!draw) v.hidden = true;
      if (draw && q.stationId) v.stationId = q.stationId;
      // Roles: your own, your fellow moles, people the vote has unmasked, and everybody's at the end.
      if (this.phase !== "lobby" && (over || q === p || (mole && q.role === "mole") || q.status === "fired")) v.role = q.role;
      if (this.phase === "lobby") v.ready = q.ready;
      return v;
    });
    const evidence = shift ? this.evidence.filter((e) => {
      if (remote || p.seenEvidence.has(e.id)) return true;
      const d = Math.hypot(e.x - p.x, e.z - p.z), dark = this.sabotages.some((s) => s.kind === "blackout");
      if (d > (dark ? RULES.blackoutSight + 1 : 30) || !clearSight(p.x, p.z, e.x, e.z)) return false;
      p.seenEvidence.add(e.id); return true;
    }) : [];
    const me: Snapshot["me"] = { role: p.role, status: p.status, bellReadyAt: round(this.bellReadyAt, 10), bellsLeft: p.bellsLeft };
    if (mole && !remote) {
      me.revokeReadyAt = round(p.revokeReadyAt, 10); me.sabotageReadyAt = round(p.sabotageReadyAt, 10);
      if (shift) { const t = this.revokeTarget(p); if (t) me.revokeTargetId = t.id; me.shaftReady = this.now >= p.shaftReadyAt && [...STATION.values()].some((s) => s.kind === "shaft" && this.at(p, s)); }
    }
    if (shift && !remote) { const e = evidence.find((q) => this.near(p, q.x, q.z, RULES.reach - 0.1) && clearReach(p.x, p.z, q.x, q.z)); if (e) me.canReport = e.id; }
    const s: Snapshot = {
      now: round(this.now), phase: this.phase, night: round(this.night, 10000), shifts: this.shifts.map(([a, b]) => [a, b]), selfId: id, settings: { ...this.settings }, people, tickets: p.tickets.map((t) => ({ ...t })),
      release: round(this.shownRelease, 10000), sabotages: this.sabotages.map((q) => ({ ...q, ...(q.fix ? { fix: q.fix.map((f) => ({ ...f })) } : {}) })), evidence, me,
    };
    if (this.phaseEndsAt !== undefined) s.phaseEndsAt = round(this.phaseEndsAt, 100);
    if (this.hostId) s.hostId = this.hostId;
    if (this.paused) s.paused = true;
    if (this.meeting) s.meeting = { ...this.meeting, lines: this.meeting.lines.slice(), voted: this.meeting.voted.slice() };
    if (this.winner) s.winner = this.winner;
    if (over && this.truth) s.truth = this.truth;
    return s;
  }

  // ---- for the simulation report ---------------------------------------------------------------------------------

  /** The unfiltered state, for tests and the simulation script. Never send this to a client. */
  inspect() { return { people: this.people, sabotages: this.sabotages, evidence: this.evidence, badges: this.badges, commits: this.commits, timeline: this.timeline, votes: this.votes, meeting: this.meeting, openDoors: this.openDoors, shifts: this.shifts }; }
}
