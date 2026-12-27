/**
 * One bot. It perceives, remembers, picks a goal and walks to it. It knows the world only through `World`, `Body` and
 * `Percept`, and acts only through `World.act`. People who drop out of an online match are taken over by the same brain,
 * which has been quietly remembering what they saw all along.
 */
import type { Claim, Evidence, Pose } from "../contract";
import { GLASS, roomAt, STATIONS, type RoomId, type Station } from "../map";
import { Memory, overlap } from "./memory";
import { findPath, nearestFree, straight, walkTo, type Point } from "./nav";
import { Opinion, TRAITS, type Focus, type Traits } from "./opinion";
import type { Rng } from "./rng";
import { clearReach } from "./sight";
import { T } from "./lines";
import { BADGED, BALANCE, COOLING, isCorridor, LOCKABLE, NEXT_TO, SHAFTS, SKILL, STATION, type Body, type Percept, type SeenPerson, type Skill, type World } from "./world";

type GoalKind = "ticket" | "report" | "bell" | "breaker" | "cool" | "badgelog" | "cctv" | "gitlog" | "hang" | "patrol" | "wait" // everybody
  | "hunt" | "prowl" | "slip" | "commit"; // the mole
interface Goal {
  kind: GoalKind; prio: number; x: number; z: number; yaw?: number;
  stationId?: string; ticketId?: string; targetId?: string; evidenceId?: string; toShaft?: string;
  run?: boolean; pose?: Pose; /** seconds to spend there */ stay: number; since: number; arrived?: number;
}
export interface Route { path: Point[]; i: number; run: boolean }

interface Spot { x: number; z: number; yaw: number; room: RoomId; chat?: boolean }
const PI = Math.PI;
/** Places where people take a minute. Pairs face each other. */
const SPOTS: readonly Spot[] = ([
  [43.3, 1.45, 0, true], [42, 3.95, PI, true], [42, 6.05, 0, true], [45.5, 3.95, PI, true], [45.5, 6.05, 0, true],
  [18, 27.75, PI, true], [18, 31.45, 0, true], [13, 29.7, PI, false], [18.6, 10.9, PI, true], [38.6, 10.75, PI, false],
  [41.4, 30.4, PI * 0.75, true], [43.2, 27.2, -PI / 2, true], [26, 30.4, 0, false], [25, 7.4, 0, false], [33.2, 7.2, 0.5, false], [32, 31.5, PI, false],
] as const).map(([x, z, yaw, chat]) => { const q = nearestFree(x, z); return { x: q.x, z: q.z, yaw, chat, room: roomAt(q.x, q.z)!.id }; });

/** How likely it is that somebody walks in, for a mole choosing a moment. */
const OPEN_ROOM: Partial<Record<RoomId, number>> = { floor: 0.55, north: 0.5, south: 0.5, pantry: 0.35, lounge: 0.3, lobby: 0.45, standup: 0.3 };
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

const PANES = GLASS.flatMap((g) => [0.1, 0.5, 0.9].map((k) => { const m = g.a + (g.b - g.a) * k; return g.along === "x" ? { x: m, z: g.at, nx: 0, nz: 0.2 } : { x: g.at, z: m, nx: 0.2, nz: 0 }; }));
/** How much a spot is on show behind a glass wall: 1 right at the pane, 0 from nine metres on. Anybody on the other side could look in. */
export function onShow(x: number, z: number): number {
  let best = 0;
  for (const p of PANES) {
    const side = (p.nx ? x - p.x : z - p.z) > 0 ? 1 : -1, near = 1 - dist(x, z, p.x, p.z) / 9;
    if (near > best && clearReach(x, z, p.x + p.nx * side, p.z + p.nz * side)) best = near;
  }
  return best;
}

/** What the mole did, kept for building a story later. */
interface Deed { at: number; room: RoomId; what: "revoke" | "shaft" | "commit" }

export class Brain {
  readonly memory: Memory; readonly opinion: Opinion; readonly traits: Traits; readonly skill: Skill;
  route: Route | null = null;
  /** Where to look and how to stand while not walking. */
  face: number | undefined; stance: Pose = "idle";
  private glance = 0; private glanceUntil = 0; private nextGlance = 0;
  private goal: Goal | null = null;
  private percept: Percept = { people: [], evidence: [] };
  private seenEvidence = new Map<string, number>();
  private lastBreak = 0; private avoid = new Map<string, number>();
  private rethink = 0; private blockedSince = 0; private strikes = 0; private plannedWith: World["locked"] = []; private backs = 0;
  private mark = { x: 0, z: 0, at: 0 };
  /** Longest time this bot has gone nowhere while it wanted to walk. Read by the simulation report. */
  worstStuck = 0;
  private darkness: [number, number | null][] = [];
  private lastRead = -999; private lastGit = 0; private chatAt = 0; private sabotageAt = 0; private outageAnswer = new Map<string, boolean>();
  private wantsBell: string | undefined;
  private deeds: Deed[] = []; private story: { room: RoomId; from: number; to: number }[] = [];
  private escapeUntil = 0; private heatAt = 0; private heatDelay = 0;
  /** Looks over the shoulder: a mole with somebody in reach checks all around, as a person would by turning. */
  wary = false;
  /** For the mole: whom I said I would vote for. */
  pledge: string | undefined;

  constructor(private me: Body, private world: World, private rng: Rng) {
    this.skill = SKILL[world.settings.difficulty];
    const kind = rng.pick(["careful", "chatty", "stubborn", "nervous"] as const);
    this.traits = { ...TRAITS[kind], threshold: TRAITS[kind].threshold * this.skill.proof, pace: rng.range(0.92, 1.06) };
    this.memory = new Memory(this.skill.memory);
    this.opinion = new Opinion(me.id, this.traits, this.memory, rng.fork(), this.skill.recall, this.skill.keeps, BALANCE.caution[world.settings.difficulty]);
  }
  get isMole() { return this.me.role === "mole"; }
  get goalKind() { return this.goal?.kind; }
  private get remote() { return this.me.status !== "active"; }

  // ---- senses ----------------------------------------------------------------------------------------------------

  perceive(p: Percept): void {
    const now = this.world.now;
    this.percept = p;
    this.memory.stay(this.me.room, now);
    if (this.remote) return;
    for (const q of p.people) this.memory.see(q, now);
    for (const e of p.evidence) if (!this.seenEvidence.has(e.id)) this.seenEvidence.set(e.id, now);
    if (this.rng.chance(0.02)) this.memory.forget(now);
  }
  /** Something striking happened in front of this person. */
  witness(what: "revoke" | "shaft", who: string, room: RoomId): void {
    if (this.remote || who === this.me.id || this.world.fellows.includes(who)) return;
    const now = this.world.now;
    this.opinion.note({ about: who, kind: what === "revoke" ? "saw-revoke" : "saw-shaft", weight: what === "revoke" ? 130 : 95, at: now, room, when: now });
    if (!this.isMole) this.wantsBell = who;
  }
  /** Lights went out or came back. */
  dark(on: boolean): void {
    const now = this.world.now, last = this.darkness[this.darkness.length - 1];
    if (on) this.darkness.push([now, null]);
    else if (last && last[1] === null) {
      last[1] = now;
      for (const q of this.percept.people) if (q.room === "power" && !this.world.fellows.includes(q.id)) this.opinion.note({ about: q.id, kind: "helped", weight: -5, at: now, room: "power" });
    }
  }
  wasDark = (from: number, to: number): boolean => this.darkness.some(([a, b]) => overlap(a, b ?? this.world.now, from, to) > 1);

  // ---- the shift -------------------------------------------------------------------------------------------------

  /** A new stretch of free play: forget the plan, keep the memory. */
  begin(): void {
    const now = this.world.now;
    this.goal = null; this.route = null; this.wantsBell = undefined; this.escapeUntil = 0; this.blockedSince = 0; this.strikes = 0;
    this.seenEvidence.clear(); this.outageAnswer.clear(); this.avoid.clear();
    this.rethink = now + this.rng.range(0.2, 1.8); this.lastBreak = now + this.rng.range(-20, 30);
    this.sabotageAt = now + this.rng.range(14, 40); this.mark = { x: this.me.x, z: this.me.z, at: now };
  }
  /** Give the body back to a person, or stop for a standup. */
  rest(): void { this.goal = null; this.route = null; this.face = undefined; this.stance = "idle"; }

  think(): void {
    const now = this.world.now;
    this.keepCourse();
    this.watchProgress(now);
    if (!this.remote) { this.notice(now); if (this.isMole) this.scheme(now); }
    else if (this.goal && !["ticket", "patrol", "hang"].includes(this.goal.kind)) this.drop();
    if (!this.goal && now >= this.rethink) this.choose(now);
    if (this.goal) this.pursue(this.goal, now);
    this.lookAround(now);
  }

  private setGoal(g: Omit<Goal, "since">): boolean {
    if (this.goal && this.goal.prio > g.prio) return false;
    if (this.goal && this.goal.kind === g.kind && this.goal.stationId === g.stationId && this.goal.targetId === g.targetId && this.goal.evidenceId === g.evidenceId) return false;
    this.drop();
    this.goal = { ...g, since: this.world.now };
    this.face = undefined; this.stance = "idle";
    this.plan(this.goal);
    return true;
  }
  private drop(): void {
    if (this.goal?.kind === "cool" && this.goal.stationId) this.world.act({ type: "hold", stationId: this.goal.stationId, on: false });
    if (this.me.stationId) this.world.act({ type: "leave" });
    this.goal = null; this.route = null; this.blockedSince = 0; this.stance = "idle"; this.face = undefined;
  }
  private done(pause = 0): void { this.drop(); this.rethink = this.world.now + pause; }

  private plan(g: Goal): void {
    const path = findPath(this.me.x, this.me.z, g.x, g.z, { stationId: g.stationId, locked: this.world.locked });
    if (path) { this.route = { path, i: 0, run: !!g.run }; this.blockedSince = 0; }
    else { this.route = null; if (!this.blockedSince) this.blockedSince = this.world.now; }
    this.mark = { x: this.me.x, z: this.me.z, at: this.world.now }; this.plannedWith = this.world.locked;
  }
  private toStation(s: Station, g: Omit<Goal, "since" | "x" | "z" | "yaw" | "stationId">): boolean { return this.setGoal({ ...g, x: s.x, z: s.z, yaw: s.yaw, stationId: s.id }); }

  /** Somebody pushed me aside, or a door locked in front of me: the way I had in mind is no longer a straight line. */
  private keepCourse(): void {
    const g = this.goal, r = this.route, t = r?.path[r.i];
    if (!g || !r || !t || g.arrived !== undefined) return;
    if (this.world.locked !== this.plannedWith) { if (this.world.locked.length || this.plannedWith.length) { this.plan(g); return; } this.plannedWith = this.world.locked; }
    // Feet slide along a wall by themselves. Only somebody who has really stopped needs another idea.
    if (this.world.now - this.mark.at < 0.4 || straight(this.me.x, this.me.z, t.x, t.z)) return;
    const corner = r.path[r.i - 1], at = this.mark;
    // The corner I have just passed is the surest way back to the line.
    if (corner && this.backs < 1 && dist(this.me.x, this.me.z, corner.x, corner.z) > 0.1 && straight(this.me.x, this.me.z, corner.x, corner.z)) { this.backs++; r.i--; return; }
    this.backs = 0; this.plan(g); this.mark = at;
  }

  /** Notices when the legs are not getting anywhere, and tries something else. */
  private watchProgress(now: number): void {
    if (!this.goal || !this.route || this.goal.arrived !== undefined || (this.goal.kind === "hunt" && this.route.i >= this.route.path.length)) { this.mark = { x: this.me.x, z: this.me.z, at: now }; this.strikes = 0; return; }
    if (dist(this.me.x, this.me.z, this.mark.x, this.mark.z) > 0.4) { this.mark = { x: this.me.x, z: this.me.z, at: now }; this.strikes = 0; return; }
    const still = now - this.mark.at;
    if (still > this.worstStuck) this.worstStuck = still;
    if (still > 1.2 * (this.strikes + 1)) {
      this.strikes++;
      if (this.strikes >= 3) { if (this.goal.stationId) this.avoid.set(this.goal.stationId, now + 12); this.done(0.2); return; }
      const g = this.goal, a = this.rng.range(0, PI * 2), side = nearestFree(this.me.x + Math.cos(a) * 0.8, this.me.z + Math.sin(a) * 0.8), at = this.mark.at;
      const path = findPath(side.x, side.z, g.x, g.z, { stationId: g.stationId, locked: this.world.locked });
      if (path) this.route = { path: [side, ...path], i: 0, run: !!g.run };
      this.mark.at = at;
    }
  }

  private visible(id: string): SeenPerson | undefined { return this.percept.people.find((p) => p.id === id); }
  private taken(stationId: string): boolean {
    const s = STATION.get(stationId)!;
    return this.percept.people.some((p) => p.stationId === stationId || (p.pose !== "walk" && p.pose !== "run" && dist(p.x, p.z, s.x, s.z) < 0.55));
  }

  /** Things that interrupt whatever a person is doing. */
  private notice(now: number): void {
    const mole = this.isMole;
    // A laptop on the floor.
    for (const e of this.percept.evidence) {
      const seen = this.seenEvidence.get(e.id) ?? now;
      if (now - seen < 0.7 || (mole && !this.wouldReport(e, now))) continue;
      this.setGoal({ kind: "report", prio: 90, x: e.x, z: e.z, evidenceId: e.id, run: true, stay: 0 });
      break;
    }
    // Outages, by how close I am and what kind of person I am. Nobody knows who else is going.
    for (const s of this.world.sabotages) {
      if (s.kind === "blackout") {
        const key = `b${Math.floor(now / 14)}`;
        if (!this.outageAnswer.has(key)) {
          const far = walkTo("breaker", this.me.x, this.me.z), eager = mole ? 0.15 : this.traits.kind === "nervous" ? 0.55 : 0.75;
          this.outageAnswer.set(key, this.rng.chance(eager * Math.max(0.12, 1 - far / 48)));
        }
        if (this.outageAnswer.get(key)) this.toStation(STATION.get("breaker")!, { kind: "breaker", prio: 60, run: true, stay: 1.2 });
      }
      if (s.kind === "overheat" && s.fix) {
        const held = s.fix.filter((f) => f.heldBy && f.heldBy !== this.me.id).map((f) => f.stationId), left = (s.endsAt ?? now) - now;
        // Nobody drops everything in the same second.
        if (!this.heatAt || now - this.heatAt > 60) { this.heatAt = now; this.heatDelay = this.rng.range(1, BALANCE.alarm * (this.traits.kind === "nervous" ? 0.6 : 1.4)); }
        if (now - this.heatAt < this.heatDelay) continue;
        if (mole && left > 14 && !this.outageAnswer.get("alibi")) { if (!this.outageAnswer.has("alibi")) this.outageAnswer.set("alibi", this.rng.chance(0.45)); if (!this.outageAnswer.get("alibi")) continue; }
        if (this.goal?.kind === "cool") {
          // Somebody got here first, and the other valve is still open: go there.
          if (held.includes(this.goal.stationId!) && held.length === 1) { const other = COOLING.find((c) => c.id !== held[0])!; this.drop(); this.toStation(other, { kind: "cool", prio: 80, run: true, stay: 99 }); }
          continue;
        }
        if (held.length >= 2) continue;
        const open = COOLING.filter((c) => !held.includes(c.id));
        const pick = open.length === 1 ? open[0] : this.rng.weighted(open, (c) => 1 / (4 + walkTo(c.id, this.me.x, this.me.z)) ** 2)!;
        const far = walkTo(pick.id, this.me.x, this.me.z);
        if (held.length === 1 && far > 30 && left > 25 && !this.rng.chance(0.03)) continue;
        this.toStation(pick, { kind: "cool", prio: 80, run: true, stay: 99 });
        if (this.goalKind === "cool" && now > this.chatAt && this.percept.people.length && this.rng.chance(0.4)) { this.chatAt = now + 20; this.world.act({ type: "say", text: this.rng.pick(T.hot) }); }
      }
    }
    const kind = this.goalKind;
    if (kind === "cool" && !this.world.sabotages.some((s) => s.kind === "overheat")) this.done(this.rng.range(0.3, 1.5));
    if (kind === "breaker" && !this.world.sabotages.some((s) => s.kind === "blackout")) this.done(this.rng.range(0.3, 1.5));
    if (mole) return;
    // I saw something that cannot wait.
    if (this.wantsBell && this.me.bellsLeft > 0 && !this.world.sabotages.some((s) => s.kind === "overheat")) this.toStation(STATION.get("bell")!, { kind: "bell", prio: 70, run: true, stay: 0.2 });
    else if (!this.wantsBell && this.me.bellsLeft > 0 && now > this.world.bellReadyAt && this.traits.kind !== "nervous") {
      const t = this.opinion.top(this.world.people().filter((p) => p.status === "active").map((p) => p.id));
      if (t && t.score > 78 && t.reason && t.reason.weight >= 30) this.wantsBell = t.id;
    }
  }

  private choose(now: number): void {
    if (!this.remote && this.isMole) return this.chooseMole(now);
    const open = this.me.tickets.filter((t) => !t.done);
    if (!this.remote) {
      const dark = this.world.sabotages.some((s) => s.kind === "blackout");
      if (!dark && now - this.lastRead > 110 && this.opinion.heard.length > 0 && this.rng.chance(this.skill.audit * (open.length ? 0.16 : 0.5)) && !this.taken("badgelog")) {
        this.lastRead = now;
        if (this.toStation(STATION.get("badgelog")!, { kind: "badgelog", prio: 20, stay: this.rng.range(5, 9), pose: "use" })) return;
      }
      if (open.length && now - this.lastBreak > 95 && this.rng.chance(0.3)) { this.lastBreak = now; if (this.hang(this.rng.range(7, 15))) return; }
    }
    if (open.length) {
      const pick = this.rng.weighted(open, (t) => {
        if ((this.avoid.get(t.stationId) ?? 0) > now || this.taken(t.stationId)) return 0.002;
        const s = STATION.get(t.stationId)!, far = walkTo(t.stationId, this.me.x, this.me.z);
        // Nobody walks alone into a room with somebody they do not trust.
        const scary = this.percept.people.some((p) => p.room === s.room && this.opinion.score(p.id) > this.traits.threshold * 1.4) ? 0.15 : 1;
        return scary / (6 + far);
      })!;
      const s = STATION.get(pick.stationId)!;
      this.toStation(s, { kind: "ticket", prio: 10, ticketId: pick.id, pose: s.kind === "terminal" ? "type" : "use", stay: this.workTime(s) });
      return;
    }
    // Everything of mine is done: keep an eye on things.
    const r = this.rng.next();
    if (!this.remote && r < 0.18 && !this.taken("cctv") && !this.world.sabotages.some((s) => s.kind === "blackout")) { if (this.toStation(STATION.get("cctv")!, { kind: "cctv", prio: 8, stay: this.rng.range(10, 20), pose: "use" })) return; }
    if (r < 0.5 && this.hang(this.rng.range(8, 18))) return;
    this.patrol();
  }
  /** How long a job takes, close to what a person needs. */
  private workTime(s: Station): number {
    const d = this.world.settings.difficulty, st = this.world.settings, k = st.moles > 1 ? BALANCE.workTwoMoles : BALANCE.work[st.seats] ?? 1;
    if (s.kind === "terminal") return k * (d === "intern" ? this.rng.range(42, 72) : d === "senior" ? this.rng.range(50, 86) : this.rng.range(52, 88));
    return k * this.rng.range(14, 28);
  }
  private hang(stay: number): boolean {
    const free = SPOTS.filter((s) => !this.percept.people.some((p) => dist(p.x, p.z, s.x, s.z) < 0.7));
    const s = this.rng.weighted(free, (q) => (q.chat ? 2 : 1) / (8 + dist(q.x, q.z, this.me.x, this.me.z)));
    return !!s && this.setGoal({ kind: "hang", prio: 5, x: s.x, z: s.z, yaw: s.yaw, stay });
  }
  private patrol(): void {
    const s = this.rng.weighted(STATIONS.filter((q) => q.kind !== "shaft" && q.room !== this.me.room), (q) => 1 / (10 + dist(q.x, q.z, this.me.x, this.me.z)))!;
    const p = nearestFree(s.x + this.rng.range(-1, 1), s.z + this.rng.range(-1, 1));
    this.setGoal({ kind: "patrol", prio: 4, x: p.x, z: p.z, yaw: this.rng.range(-PI, PI), stay: this.rng.range(2, 6) });
  }

  private pursue(g: Goal, now: number): void {
    const d = dist(this.me.x, this.me.z, g.x, g.z);
    if (g.kind === "report") {
      if (d < 1.35 && this.world.act({ type: "report", evidenceId: g.evidenceId! })) { this.done(1); return; }
      if (now - g.since > 25) { this.seenEvidence.set(g.evidenceId!, now + 5); this.done(0.2); return; }
    }
    if (g.kind === "hunt") return this.pounce(g, now);
    if (g.arrived === undefined) {
      if (!this.route) {
        // The way is locked. Stand at the door, try again, or do something else.
        if (this.blockedSince && now - this.blockedSince > 1.2) { this.plan(g); if (!this.route && now - this.blockedSince > 5 && g.prio < 60) { if (g.stationId) this.avoid.set(g.stationId, now + 10); this.done(0.5); } }
        return;
      }
      if (g.stationId && d < 3 && d > 0.3 && this.taken(g.stationId) && g.kind !== "cool") {
        if (g.kind === "breaker") { this.done(2); return; }
        this.avoid.set(g.stationId, now + 14);
        this.done(this.rng.range(0.2, 0.9)); return;
      }
      if (this.route.i < this.route.path.length) return;
      g.arrived = now; this.route = null; this.face = g.yaw;
      this.arrive(g, now);
      return;
    }
    if (g.kind === "cool") return;
    if (g.kind === "bell") {
      if (this.world.act({ type: "bell" })) this.done(1);
      else if (now - g.arrived > 20) { this.wantsBell = undefined; this.done(1); }
      return;
    }
    if (g.kind === "hang") this.smallTalk(now);
    if (now - g.arrived < g.stay) return;
    this.finish(g, now);
  }

  private arrive(g: Goal, now: number): void {
    this.nextGlance = now + this.rng.range(3, 8);
    if (g.kind === "hang" || g.kind === "patrol" || g.kind === "slip") return;
    if (!g.stationId) return;
    if (!this.world.act({ type: "use", stationId: g.stationId })) { this.avoid.set(g.stationId, now + 10); this.done(0.4); return; }
    this.stance = g.pose ?? "use";
    if (g.kind === "cool") this.world.act({ type: "hold", stationId: g.stationId, on: true });
  }

  private finish(g: Goal, now: number): void {
    switch (g.kind) {
      case "ticket": {
        const s = STATION.get(g.stationId!)!;
        if (!this.remote && s.kind === "terminal" && now - this.lastGit > 60 && this.rng.chance(this.skill.audit)) { this.lastGit = now; this.readGit(now); }
        this.world.act({ type: "solve", ticketId: g.ticketId! });
        this.done(this.rng.range(0.4, 2)); return;
      }
      case "breaker": this.world.act({ type: "fix", stationId: "breaker" }); this.done(this.rng.range(0.5, 1.5)); return;
      case "badgelog": {
        const log = this.world.badgeLog();
        const found = this.opinion.study(log, now, this.darkness.map(([a, b]) => [a, b ?? now]));
        const worst = found.sort((a, b) => b.weight - a.weight)[0];
        if (worst && !this.isMole && this.opinion.score(worst.about) > this.traits.threshold * 1.3) this.wantsBell = worst.about;
        this.done(0.6); return;
      }
      case "slip": {
        const to = g.toShaft!;
        // Somebody is looking, perhaps through the glass. Wait a moment, then walk away like anybody else.
        if (this.others().length) { if (now - g.arrived! > 3) this.done(0.3); return; }
        if (this.world.act({ type: "shaft", toId: to })) { this.deeds.push({ at: now, room: STATION.get(to)!.room, what: "shaft" }); this.done(0.3); }
        else this.done(0.5);
        return;
      }
      case "commit":
        if (!this.percept.people.length && this.world.act({ type: "sabotage", kind: "badcommit" })) { this.deeds.push({ at: now, room: this.me.room, what: "commit" }); this.sabotageAt = now + this.rng.range(20, 50); }
        this.done(this.rng.range(1, 4)); return;
      default: this.done(this.rng.range(0.2, 1.4));
    }
  }

  /** The git log names the desk of every unsigned commit. Who did I see sitting there? */
  private readGit(now: number): void {
    for (const c of this.world.gitLog()) {
      if (c.authorId) continue;
      const s = STATION.get(c.stationId);
      if (!s) continue;
      for (const p of this.world.people()) {
        if (p.id === this.me.id || p.status === "fired") continue;
        if (this.memory.during(p.id, c.at - 4, c.at + 4).some((q) => q.stationId === c.stationId || (q.room === s.room && dist(q.x, q.z, s.x, s.z) < 1.2)))
          this.opinion.note({ key: `commit:${c.hash}:${p.id}`, about: p.id, kind: "commit-desk", weight: 58, at: now, room: s.room, when: c.at, by: c.stationId });
      }
    }
  }

  private smallTalk(now: number): void {
    const near = this.percept.people.find((p) => p.distance < 3.2 && p.pose !== "walk" && p.pose !== "run" && clearReach(this.me.x, this.me.z, p.x, p.z));
    if (!near) { this.stance = "idle"; return; }
    this.face = Math.atan2(-(near.x - this.me.x), -(near.z - this.me.z));
    this.stance = "talk";
    if (now > this.chatAt) { this.chatAt = now + this.rng.range(9, 26); if (this.rng.chance(0.35 + this.traits.talk * 0.4)) this.world.act({ type: "say", text: this.rng.pick(T.coffee) }); }
  }

  /** People at a desk look up now and then, and people who stand turn their head. */
  private lookAround(now: number): void {
    if (this.route || this.face === undefined) { this.glance = 0; return; }
    if (now > this.nextGlance) {
      const desk = this.stance === "type" || this.stance === "use";
      this.glance = this.rng.range(0.5, desk ? 1.7 : 1.2) * (this.rng.chance(0.5) ? 1 : -1);
      this.glanceUntil = now + this.rng.range(0.6, 1.5); this.nextGlance = now + this.rng.range(desk ? 6 : 2.5, desk ? 14 : 7) * (this.traits.kind === "nervous" ? 0.6 : 1);
    }
    if (now > this.glanceUntil) this.glance = 0;
  }
  /** The direction to face now, while standing. */
  get look(): number | undefined { return this.face === undefined ? undefined : this.face + this.glance; }

  /** Somebody wants this desk and I am a bot: get up politely. */
  yieldDesk(): void { if (this.goal && this.goal.kind !== "cool") { if (this.goal.stationId) this.avoid.set(this.goal.stationId, this.world.now + 30); this.world.act({ type: "say", text: this.rng.pick(T.yours) }); this.done(0.2); } }

  // ---- the mole --------------------------------------------------------------------------------------------------

  private others(): SeenPerson[] { return this.percept.people.filter((p) => !this.world.fellows.includes(p.id)); }
  /** People who are probably still near, though out of sight at this second. */
  private lurking(now: number): number {
    let n = 0;
    for (const id of this.memory.everyone()) {
      if (this.visible(id) || this.world.fellows.includes(id)) continue;
      const s = this.memory.last(id);
      if (s && now - s.to < 6 && dist(s.x, s.z, this.me.x, this.me.z) < 9) n++;
    }
    return n;
  }

  private scheme(now: number): void {
    const canRevoke = now >= this.me.revokeReadyAt;
    this.wary = this.goal?.kind === "hunt" || this.goal?.kind === "slip" || this.goal?.kind === "commit";
    if (this.goal?.kind !== "hunt" && canRevoke && now > this.escapeUntil && (this.goal?.prio ?? 0) < 60) {
      const prey = this.prey(now);
      if (prey) { this.setGoal({ kind: "hunt", prio: 50, x: prey.x, z: prey.z, targetId: prey.id, stay: 0 }); return; }
    }
    if (now > this.sabotageAt && now >= this.me.sabotageReadyAt && !this.world.sabotages.length && this.goal?.kind !== "hunt") this.trouble(now);
  }

  /** How likely it is that somebody walks in, or looks in through the glass. */
  private exposure(room: RoomId, x: number, z: number, dark: boolean): number { return ((OPEN_ROOM[room] ?? 0.12) + onShow(x, z) * BALANCE.glass) * (dark ? 0.35 : 1); }

  /** How much risk the mole accepts. It grows while nothing happens. */
  private nerve(now: number): number { return 0.32 + Math.min(1, (now - this.me.revokeReadyAt) / (this.skill.patience * 3)) * 0.4 - this.skill.lying * 0.05 - Math.max(0, this.world.settings.seats - 6) * 0.02; }

  private prey(now: number): SeenPerson | undefined {
    const dark = this.world.sabotages.some((s) => s.kind === "blackout"), seen = this.others();
    const nerve = this.nerve(now);
    let best: SeenPerson | undefined, bestRisk = 9;
    for (const t of seen) {
      if (t.distance > (dark ? 4.5 : 8) || !clearReach(this.me.x, this.me.z, t.x, t.z)) continue; // seen through glass, but out of reach
      const watchers = seen.filter((o) => o.id !== t.id && (!dark || dist(o.x, o.z, t.x, t.z) < 4.2)).length;
      if (watchers) continue;
      const busy = t.pose === "type" || t.pose === "use" ? -0.08 : 0;
      // The badge reader would write down that I went in, unless the power is out.
      const logged = BADGED.has(t.room) && !dark ? 0.05 + this.skill.lying * 0.065 : 0;
      const risk = logged + this.exposure(t.room, t.x, t.z, dark) + this.lurking(now) * 0.28 + busy;
      if (risk < nerve && risk < bestRisk) { best = t; bestRisk = risk; }
    }
    return best;
  }

  /** Close in on somebody. Walks like anybody else would, and lets go when the moment has passed. */
  private pounce(g: Goal, now: number): void {
    const t = this.visible(g.targetId!), dark = this.world.sabotages.some((s) => s.kind === "blackout");
    const watchers = this.others().filter((o) => o.id !== g.targetId && (!dark || dist(o.x, o.z, this.me.x, this.me.z) < 4.2)).length;
    if (watchers || (now - g.since > 0.5 && this.lurking(now) * 0.28 + this.exposure(this.me.room, this.me.x, this.me.z, dark) > this.nerve(now) + 0.12) || now - g.since > 14 || (!t && now - (this.memory.last(g.targetId!)?.to ?? 0) > 2.5)) { this.done(0.3); return; }
    if (!t) return;
    if (t.distance < 1.5 && clearReach(this.me.x, this.me.z, t.x, t.z) && now - g.since > (this.skill.lying ? 0.6 : 0.4)) {
      const room = this.me.room;
      if (this.world.act({ type: "revoke", targetId: t.id })) { this.deeds.push({ at: now, room, what: "revoke" }); this.escape(now); }
      else this.done(0.4);
      return;
    }
    if (!this.route || this.route.i >= this.route.path.length || dist(g.x, g.z, t.x, t.z) > 0.8) { g.x = t.x; g.z = t.z; this.plan(g); }
  }

  /** Get away from the laptop, and be seen somewhere ordinary. */
  private escape(now: number): void {
    this.goal = null; this.route = null; this.escapeUntil = now + 14;
    const shaft = SHAFTS.find((s) => s.room === this.me.room);
    if (shaft && !this.others().length && this.rng.chance(0.75)) {
      const to = this.rng.pick(SHAFTS.filter((s) => s.id !== shaft.id));
      if (this.toStation(shaft, { kind: "slip", prio: 55, stay: 0.1, toShaft: to.id })) return;
    }
    // Lock the door behind you, so that it takes longer to be found.
    if (now >= this.me.sabotageReadyAt && LOCKABLE.includes(this.me.room) && this.skill.lying > 0 && this.rng.chance(0.25)) this.sabotageAt = now + 3.5;
    const away = STATIONS.filter((s) => s.kind !== "shaft" && s.kind !== "bell" && s.kind !== "cooling" && s.kind !== "breaker" && s.room !== this.me.room && !this.taken(s.id));
    const s = this.rng.weighted(away, (q) => { const d = walkTo(q.id, this.me.x, this.me.z); return d < 9 ? 0.05 : (q.room === "floor" ? 2 : 1) * (BADGED.has(q.room) ? 0.4 : 1) / (d + 8); })!;
    this.toStation(s, { kind: "prowl", prio: 45, stay: this.rng.range(12, 26), pose: s.kind === "terminal" ? "type" : "use" });
  }

  private wouldReport(e: Evidence, now: number): boolean {
    // Somebody else is about to see it: be the one who found it. Only a practised liar thinks of that.
    if (this.skill.lying < 2 || now - e.at < 4) return false;
    const comes = this.others().some((p) => dist(p.x, p.z, e.x, e.z) < 6);
    return comes && (this.goal?.kind === "report" || this.rng.chance(0.08));
  }

  private trouble(now: number): void {
    const seen = this.others(), ready = now >= this.me.revokeReadyAt - 5, room = this.me.room;
    const late = this.world.release, r = this.rng.next();
    const wait = (a: number, b: number) => { this.sabotageAt = now + this.rng.range(a, b) * (this.skill.lying === 0 ? 1.3 : 1); };
    const last = this.deeds[this.deeds.length - 1];
    if (last && last.what === "revoke" && now - last.at < 20 && last.room !== room && LOCKABLE.includes(last.room) && r < 0.7) {
      if (this.world.act({ type: "sabotage", kind: "doors", room: last.room })) return wait(30, 60);
    }
    if (ready && seen.length >= 2 && r < 0.55) { if (this.world.act({ type: "sabotage", kind: "blackout" })) return wait(35, 70); }
    if (ready && seen.length === 1 && LOCKABLE.includes(room) && !last && r < 0.4) { if (this.world.act({ type: "sabotage", kind: "doors", room })) return wait(30, 60); }
    if (late > 0.3 && r < 0.3 + late * 0.4 && !seen.length) {
      const desks = STATIONS.filter((s) => s.kind === "terminal" && !this.taken(s.id));
      const s = this.rng.weighted(desks, (q) => 1 / (6 + walkTo(q.id, this.me.x, this.me.z)) ** 2)!;
      if ((this.goal?.prio ?? 0) < 40 && this.toStation(s, { kind: "commit", prio: 40, stay: this.rng.range(3, 7), pose: "type" })) return wait(12, 20);
    }
    if (late > 0.35 && r < 0.75) { if (this.world.act({ type: "sabotage", kind: "overheat" })) return wait(45, 85); }
    if (r < 0.9) { if (this.world.act({ type: "sabotage", kind: this.rng.chance(0.6) ? "blackout" : "wifi" })) return wait(35, 70); }
    wait(4, 14);
  }

  private chooseMole(now: number): void {
    const canSoon = now >= this.me.revokeReadyAt - 6, dark = this.world.sabotages.some((s) => s.kind === "blackout");
    // Look for somebody who went off alone, or wait in a quiet room where people have work.
    if (canSoon && this.rng.chance(0.72)) {
      const lone = this.memory.everyone().filter((id) => !this.world.fellows.includes(id)).map((id) => this.memory.last(id)!)
        .filter((s) => s && now - s.to < 35 && !isCorridor(s.room) && this.world.people().some((p) => p.id === s.who && p.status === "active"));
      const target = this.rng.weighted(lone, (s) => (1.05 - (OPEN_ROOM[s.room] ?? 0.1)) / (4 + (now - s.to) + dist(s.x, s.z, this.me.x, this.me.z) / 3));
      const pool = STATIONS.filter((s) => s.kind !== "shaft" && s.kind !== "bell" && s.kind !== "cooling" && s.kind !== "breaker" && !this.taken(s.id) && (this.avoid.get(s.id) ?? 0) < now);
      const s = target && this.rng.chance(0.75) ? pool.filter((q) => q.room === target.room).sort((a, b) => dist(a.x, a.z, target.x, target.z) - dist(b.x, b.z, target.x, target.z))[0]
        : this.rng.weighted(pool.filter((q) => q.room !== this.me.room), (q) => (1.1 - (OPEN_ROOM[q.room] ?? 0.15)) / (10 + walkTo(q.id, this.me.x, this.me.z)));
      if (s && this.toStation(s, { kind: "prowl", prio: 12, stay: this.rng.range(7, 16), pose: s.kind === "terminal" ? "type" : "use" })) return;
    }
    if (!dark && this.rng.chance(0.14) && this.hang(this.rng.range(7, 14))) return;
    // Pretend to work, for as long as real work would take.
    const open = this.me.tickets.filter((t) => !t.done && (this.avoid.get(t.stationId) ?? 0) < now && !this.taken(t.stationId));
    const t = this.rng.weighted(open, (q) => 1 / (6 + walkTo(q.stationId, this.me.x, this.me.z)));
    if (t) { const s = STATION.get(t.stationId)!; this.toStation(s, { kind: "ticket", prio: 10, ticketId: t.id, pose: s.kind === "terminal" ? "type" : "use", stay: this.workTime(s) * (this.skill.lying === 0 ? 0.45 : 0.8) }); return; }
    if (this.rng.chance(0.4) && this.hang(this.rng.range(8, 16))) return;
    this.patrol();
  }

  // ---- the standup -----------------------------------------------------------------------------------------------

  /** Goes over the evening once, before anybody speaks. */
  prepare(f: Focus, ids: readonly string[]): void {
    this.opinion.fade(); this.pledge = undefined;
    this.opinion.recall(f, ids, this.world.settings.moles);
    this.story = [];
    if (!this.isMole) for (const id of ids) this.opinion.mood(id, this.rng.range(-0.5, 1) * this.skill.whim, f.at);
  }

  /** Where I say I was. For an engineer that is where I was. */
  account(f: Focus): Extract<Claim, { kind: "was-in" }> | undefined {
    if (this.isMole && !this.story.length) this.story = this.invent(f);
    const s = this.story.find((q) => f.at >= q.from - 2 && f.at <= q.to + 2) ?? this.memory.mine(f.at);
    if (!s) return undefined;
    return { kind: "was-in", room: s.room, from: Math.max(s.from, f.at - 30), to: Math.max(Math.min(s.to, f.at + 30), Math.max(s.from, f.at - 30) + 2) };
  }

  /** A story for the minutes I cannot explain. The better the liar, the harder it is to check. */
  private invent(f: Focus): { room: RoomId; from: number; to: number }[] {
    const deed = this.deeds.filter((d) => Math.abs(d.at - f.at) < 12 || (!f.room && f.at - d.at < 60 && f.at - d.at > -5)).pop();
    if (!deed) return [];
    // A practised liar commits to as few minutes as possible.
    const span = [14, 9, 5][this.skill.lying], from = deed.at - span, to = deed.at + span;
    const mustNot = new Set<RoomId>([deed.room]);
    if (f.room) mustNot.add(f.room);
    // Somebody saw me there, or has just said so. Then it is better to have been there, like the others.
    const said = this.opinion.heard.filter((h) => h.at > this.world.now - 100).map((h) => h.claim);
    const placed = said.find((c) => (c.kind === "saw" || c.kind === "with") && c.personId === this.me.id && Math.abs((c.kind === "saw" ? c.at : f.at) - f.at) < 12);
    if (placed && "room" in placed && (this.skill.lying > 0 || this.rng.chance(0.5))) return [{ room: placed.room, from, to }];
    const crowd = this.memory.everyone().filter((id) => !this.world.fellows.includes(id) && !f.victims.includes(id) && this.memory.during(id, deed.at - 15, deed.at + 8).some((s) => s.room === deed.room)).length;
    if (deed.what === "revoke" && crowd > 0 && this.rng.chance([0.5, 0.75, 0.95][this.skill.lying])) return [{ room: deed.room, from, to }];
    const taken = (r: RoomId) => r !== "floor" && this.skill.lying > 0 && said.some((c) => (c.kind === "was-in" || c.kind === "with") && c.room === r && overlap(c.from, c.to, from, to) > 0);
    const seenIn = (r: RoomId) => taken(r) || this.memory.everyone().some((id) => !this.world.fellows.includes(id) && this.memory.during(id, from, to).some((s) => s.room === r));
    const all = [...new Set(STATIONS.map((s) => s.room))].filter((r) => !mustNot.has(r));
    let room: RoomId;
    if (this.skill.lying === 0) { const quiet = all.filter((r) => !seenIn(r) && !BADGED.has(r)); room = this.rng.pick(quiet.length && this.rng.chance(0.75) ? quiet : all); }
    else {
      const safe = all.filter((r) => !BADGED.has(r) && !seenIn(r)), list = safe.length ? safe : all.filter((r) => !BADGED.has(r));
      const before = [...this.memory.stays].reverse().find((s) => s.to <= deed.at + 1 && s.room !== deed.room && !isCorridor(s.room));
      const after = this.memory.stays.find((s) => s.from >= deed.at && s.room !== deed.room && !isCorridor(s.room));
      if (this.skill.lying === 2 && before && deed.at - before.to < 40 && !BADGED.has(before.room) && !mustNot.has(before.room) && !seenIn(before.room)) room = before.room;
      else if (after && after.from - deed.at < 20 && !BADGED.has(after.room) && !mustNot.has(after.room) && this.rng.chance(0.6)) room = after.room;
      else room = this.rng.weighted(list, (r) => (r === "floor" ? 3 : NEXT_TO[deed.room].has(r) ? 0.4 : 1)) ?? "floor";
    }
    return [{ room, from, to }];
  }

  /** People I could name as being near the place at the time, the most telling first. */
  sightings(f: Focus, ids: readonly string[]): Extract<Claim, { kind: "saw" }>[] {
    const out: { w: number; c: Extract<Claim, { kind: "saw" }> }[] = [];
    for (const id of ids) {
      if (id === this.me.id || this.world.fellows.includes(id)) continue;
      for (const s of this.memory.during(id, f.at - 25, f.at + 25)) {
        const at = Math.min(Math.max(f.at, s.from), s.to), gap = Math.abs(at - f.at);
        const w = !f.room ? 5 - gap / 10 : s.room === f.room ? 40 - gap : NEXT_TO[f.room].has(s.room) ? 16 - gap / 2 : 4 - gap / 8;
        out.push({ w, c: { kind: "saw", personId: id, room: s.room, at } });
      }
    }
    return out.sort((a, b) => b.w - a.w).filter((x) => x.w > 0).map((x) => x.c);
  }
  /** Somebody who was in the same room as me at the time. */
  company(f: Focus, ids: readonly string[]): { id: string; room: RoomId } | undefined {
    const mine = this.memory.mine(f.at);
    if (!mine || (this.story.length && f.at >= this.story[0].from && f.at <= this.story[0].to)) return undefined;
    for (const id of ids) if (id !== this.me.id && this.memory.during(id, f.at - 3, f.at + 3).some((s) => s.room === mine.room && s.to - s.from > 2)) return { id, room: mine.room };
    return undefined;
  }
  /** For a practised mole: put somebody at the scene who was not there, but who, as far as I know, was alone. */
  frame(f: Focus, ids: readonly string[]): Extract<Claim, { kind: "saw" }> | undefined {
    if (!f.room || this.skill.lying === 0) return undefined;
    const spoken = new Set(this.opinion.heard.filter((h) => h.at > this.world.now - 90 && (h.claim.kind === "with" || h.claim.kind === "was-in")).flatMap((h) => (h.claim.kind === "with" ? [h.by, h.claim.personId] : [])));
    const list = ids.filter((id) => id !== this.me.id && !this.world.fellows.includes(id) && !spoken.has(id) && !this.memory.during(id, f.at - 8, f.at + 8).some((s) => s.room !== f.room && !NEXT_TO[f.room!].has(s.room)));
    if (!list.length) return undefined;
    const id = this.rng.weighted(list, (q) => 10 + Math.max(0, this.opinion.score(q)))!, rooms = this.skill.lying === 2 ? [...NEXT_TO[f.room]] : [f.room, ...NEXT_TO[f.room]];
    return { kind: "saw", personId: id, room: this.rng.pick(rooms), at: Math.max(0, f.at + this.rng.range(-6, 5)) };
  }
  /** For the mole: who is easiest to point at without being caught out. */
  scapegoat(f: Focus, ids: readonly string[]): Extract<Claim, { kind: "suspect" }> | undefined {
    const list = ids.filter((id) => id !== this.me.id && !this.world.fellows.includes(id));
    const near = this.sightings(f, list).find((s) => !!f.room && (s.room === f.room || NEXT_TO[f.room].has(s.room)));
    if (near) return { kind: "suspect", personId: near.personId, why: "near-evidence" };
    const top = this.opinion.top(list);
    if (top && top.score > 8) return { kind: "suspect", personId: top.id, why: "gut" };
    return this.skill.lying < 2 && list.length ? { kind: "suspect", personId: this.rng.pick(list), why: "gut" } : undefined;
  }
  /** The vote of a mole: with the crowd, never for a fellow unless the ship has sailed. */
  moleBallot(ids: readonly string[]): string | null {
    const list = ids.filter((id) => id !== this.me.id && !this.world.fellows.includes(id));
    const t = this.opinion.top(list), fellow = this.world.fellows.find((id) => ids.includes(id) && this.opinion.score(id) > 70);
    if (fellow && this.skill.lying > 0) return fellow;
    // The votes are shown afterwards, so it had better match what I said.
    if (this.pledge && list.includes(this.pledge) && this.rng.chance(0.9)) return this.pledge;
    return t && t.score > 9 ? t.id : this.rng.chance(0.25) && list.length ? this.rng.pick(list) : null;
  }
}
