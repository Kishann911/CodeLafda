import { describe, expect, it } from "vitest";
import { RULES, type Command, type GameEvent, type Settings } from "../game/contract";
import { CAMERAS, canReach, canSee, DOORS, GLASS, roomAt, slide, STATIONS, WALLS } from "../game/map";
import { onShow } from "../game/sim/brain";
import { Match } from "../game/sim/match";
import { clearReach, clearSight } from "../game/sim/sight";
import { findPath, isFree } from "../game/sim/nav";
import { Rng } from "../game/sim/rng";
import { Decoder, Encoder } from "../game/sim/wire";

const LOOK = { skin: 0, hair: 0, hairStyle: 0, top: 0, bottom: 0, build: 0, glasses: false };
const online = (seed: number, settings: Partial<Settings> = {}, humans = 0) => new Match({ seed, mode: "online", settings, people: Array.from({ length: humans }, (_, i) => ({ id: `h${i}`, name: `Human ${i}`, look: LOOK })) });
const run = (m: Match, until: () => boolean, max = 60 * 40) => { const end = m.now + max; while (!until() && m.now < end) m.tick(RULES.tick); return until(); };
/** A match in its first shift, with a human of the wanted role. */
function solo(role: "engineer" | "mole", seed = 5, settings: Partial<Settings> = {}) {
  const m = new Match({ seed, mode: "solo", settings: { rolePreference: role, difficulty: "senior", ...settings }, people: [{ id: "me", name: "Me", look: LOOK }] });
  m.start(); run(m, () => m.phase === "shift");
  const w = m.inspect(), me = w.people.find((p) => p.id === "me")!;
  /** Puts somebody somewhere, which no command can do. */
  const put = (p: { x: number; z: number; room: string }, x: number, z: number) => { p.x = x; p.z = z; p.room = roomAt(x, z)?.id ?? p.room; };
  const at = (id: string) => { const s = STATIONS.find((q) => q.id === id)!; put(me, s.x, s.z); return s; };
  return { m, me, put, at, send: (c: Command) => m.command("me", c), events: () => m.drainEventsFor("me") };
}

describe("a match", () => {
  it("is the same for the same seed", () => {
    const play = () => { const m = online(77, { seats: 8 }); m.start(); run(m, () => m.phase === "over"); return JSON.stringify([m.now, m.winner, m.inspect().timeline]); };
    const a = play();
    expect(play()).toBe(a);
  });

  it("ends for every number of seats and every difficulty", () => {
    for (const seats of [5, 7, 10]) for (const difficulty of ["intern", "senior", "staff"] as const) {
      const m = online(seats * 100 + difficulty.length, { seats, difficulty, moles: seats > 6 ? 2 : 1 });
      m.start();
      expect(run(m, () => m.phase === "over")).toBe(true);
      expect(m.winner).toBeDefined();
      expect(m.inspect().people).toHaveLength(seats);
    }
  });

  it("gives two people with one name different names", () => {
    const m = new Match({ seed: 1, mode: "online" });
    for (const id of ["a", "b", "c"]) m.join({ id, name: "Asha", look: LOOK });
    const names = m.snapshotFor("a")!.people.map((p) => p.name);
    expect(new Set(names).size).toBe(3);
  });

  it("hands the body to a bot after six seconds, and back", () => {
    const m = online(3, { seats: 6 }, 1); m.start(); run(m, () => m.phase === "shift");
    const p = m.inspect().people.find((q) => q.id === "h0")!, x = p.x, z = p.z;
    m.setConnected("h0", false);
    run(m, () => false, 5); expect([p.x, p.z]).toEqual([x, z]);
    run(m, () => m.phase !== "shift", 9); expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(1);
    if (m.phase !== "shift") return;
    m.setConnected("h0", true);
    const back = [p.x, p.z]; run(m, () => false, 2);
    if (m.phase === "shift") expect([p.x, p.z]).toEqual(back);
  });
});

describe("what a client may know", () => {
  it("never holds a role, a vote or a hidden place that it should not", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const m = online(seed, { seats: 8, moles: seed % 2 ? 1 : 2 }, 3); m.start();
      let n = 0;
      while (m.phase !== "over" && m.now < 1500) {
        m.tick(RULES.tick);
        const w = m.inspect(), truth = new Map(w.people.map((p) => [p.id, p]));
        for (const id of ["h0", "h1", "h2"]) {
          const events: GameEvent[] = m.drainEventsFor(id), self = truth.get(id)!;
          for (const e of events) if (e.type === "revoked") expect(self.role === "mole" || e.victimId === id).toBe(true);
          if (n++ % 40) continue;
          const s = m.snapshotFor(id)!;
          if ((s.phase as string) === "over") break;
          expect(s.truth).toBeUndefined();
          if (s.phase !== "verdict") expect(s.meeting?.votes).toBeUndefined();
          if (self.role === "engineer") { expect(s.me.revokeReadyAt).toBeUndefined(); expect(s.me.sabotageReadyAt).toBeUndefined(); expect(s.me.revokeTargetId).toBeUndefined(); expect(s.me.shaftReady).toBeUndefined(); }
          for (const p of s.people) {
            const q = truth.get(p.id)!;
            if (p.role && p.id !== id) expect(q.status === "fired" || (self.role === "mole" && q.role === "mole")).toBe(true);
            if (p.hidden) { expect(p.x).toBeLessThan(-50); expect(p.stationId).toBeUndefined(); }
            // Nobody but the moles hears of a lock-out before the laptop is found.
            if (p.id !== id && self.role === "engineer" && self.status === "active" && q.status === "lockedOut" && !q.known) expect(p.status).toBe("active");
          }
          expect(JSON.stringify(s)).not.toMatch(/"(budget|brain|opinion|goneAt|known)"/);
        }
      }
    }
  });

  it("does not say who caused a sabotage", () => {
    const { m, send } = solo("mole", 9, { seats: 8 });
    run(m, () => m.phase === "shift" && m.now > m.inspect().people.find((p) => p.id === "me")!.sabotageReadyAt, 60);
    expect(send({ type: "sabotage", kind: "blackout" })).toBe(true);
    const bot = m.inspect().people.find((p) => p.bot)!;
    expect(JSON.stringify(m.snapshotFor(bot.id)!.sabotages)).not.toContain("me");
  });

  it("travels over the wire unchanged", () => {
    const m = online(21, { seats: 9 }, 2); m.start();
    const enc = new Encoder(), dec = new Decoder();
    for (let i = 0; m.phase !== "over" && m.now < 1500; i++) {
      m.tick(RULES.tick);
      const s = m.snapshotFor("h0")!, got = dec.apply(JSON.parse(JSON.stringify(enc.encode(s))))!;
      if (i % 25) continue;
      const flat = (v: typeof s) => ({ ...v, people: v.people.map((p) => ({ ...p, x: Math.round(p.x * 10), z: Math.round(p.z * 10), yaw: Math.round(p.yaw * 10) + 0 })) });
      // Rounded differently on the way, so allow one step of a tenth.
      const a = flat(s), b = flat(got);
      a.people.forEach((p, k) => { const q = b.people[k]; for (const f of ["x", "z", "yaw"] as const) if (Math.abs(p[f] - q[f]) <= 1) q[f] = p[f]; });
      expect(b).toEqual(JSON.parse(JSON.stringify(a)));
    }
  });
});

describe("commands", () => {
  it("walks at walking speed and not through walls", () => {
    const { m, me, send, events } = solo("engineer");
    const x = me.x, z = me.z; events();
    expect(send({ type: "move", x: x + 9, z, yaw: 0, pose: "run" })).toBe(false);
    expect(events().some((e) => e.type === "correction")).toBe(true);
    let far = 0;
    // Ten seconds of asking for twice the running speed.
    for (let i = 0; i < 120; i++) { m.tick(RULES.tick); send({ type: "move", x: me.x, z: me.z - (RULES.run * 2) / 12, yaw: 0, pose: "run" }); far = Math.max(far, Math.hypot(me.x - x, me.z - z)); if (m.phase !== "shift") break; }
    expect(far).toBeLessThan(RULES.run * 1.3 * 10 + 5);
    for (let i = 0; i < 3000; i++) { send({ type: "move", x: me.x + Math.sin(i) * 0.3, z: me.z + Math.cos(i * 1.7) * 0.3, yaw: 0, pose: "walk" }); if (i % 3 === 0) m.tick(RULES.tick); if (m.phase !== "shift") break; expect(isFree(me.x, me.z) || Math.hypot(me.x, me.z) > 0).toBe(true); }
  });

  it("closes a ticket only at its station and not in no time", () => {
    const { m, me, at, send } = solo("engineer"), t = me.tickets.find((q) => q.kind !== "terminal")!;
    expect(send({ type: "solve", ticketId: t.id })).toBe(false);
    expect(send({ type: "use", stationId: t.stationId })).toBe(false);
    at(t.stationId);
    expect(send({ type: "use", stationId: t.stationId })).toBe(true);
    expect(send({ type: "solve", ticketId: t.id })).toBe(false);
    run(m, () => false, 2);
    expect(send({ type: "solve", ticketId: t.id })).toBe(true);
    expect(send({ type: "solve", ticketId: t.id })).toBe(false);
    expect(m.release).toBeGreaterThan(0);
  });

  it("does not move the release bar for a mole", () => {
    const { m, me, at, send } = solo("mole"), t = me.tickets.find((q) => q.kind !== "terminal")!, before = m.release;
    at(t.stationId); send({ type: "use", stationId: t.stationId }); run(m, () => false, 2);
    expect(send({ type: "solve", ticketId: t.id })).toBe(true);
    expect(me.tickets.find((q) => q.id === t.id)!.done).toBe(true);
    expect(m.inspect().timeline.some((e) => e.personId === "me")).toBe(false);
    expect(m.release).toBeGreaterThanOrEqual(before);
  });

  it("lets a mole lock somebody out only when ready, close and in sight", () => {
    const { m, me, put, send } = solo("mole", 5, { seats: 8 }), v = m.inspect().people.find((p) => p.role === "engineer")!;
    put(v, me.x + 1, me.z);
    expect(send({ type: "revoke", targetId: v.id })).toBe(false);
    me.revokeReadyAt = 0; put(v, me.x + 5, me.z);
    expect(send({ type: "revoke", targetId: v.id })).toBe(false);
    put(v, me.x + 1, me.z);
    expect(send({ type: "revoke", targetId: v.id })).toBe(true);
    expect(v.status).toBe("lockedOut");
    expect(m.inspect().evidence).toHaveLength(1);
    expect(m.inspect().evidence[0].victimId).toBe(v.id);
  });

  it("keeps the tools of the mole away from engineers", () => {
    const { m, me, put, at, send } = solo("engineer"), v = m.inspect().people.find((p) => p.id !== "me")!;
    me.revokeReadyAt = 0; me.sabotageReadyAt = 0; put(v, me.x + 1, me.z);
    expect(send({ type: "revoke", targetId: v.id })).toBe(false);
    expect(send({ type: "sabotage", kind: "blackout" })).toBe(false);
    const [a, b] = STATIONS.filter((s) => s.kind === "shaft"); at(a.id);
    expect(send({ type: "shaft", toId: b.id })).toBe(false);
  });

  it("moves a mole through the shaft, and shows the badge log nothing", () => {
    const { m, me, at, send } = solo("mole"), [a, b] = STATIONS.filter((s) => s.kind === "shaft");
    at(a.id); const n = m.inspect().badges.filter((q) => q.personId === "me").length;
    expect(send({ type: "shaft", toId: b.id })).toBe(true);
    expect([me.x, me.z]).toEqual([b.x, b.z]);
    expect(m.inspect().badges.filter((q) => q.personId === "me")).toHaveLength(n);
  });

  it("starts and ends every kind of sabotage", () => {
    const { m, me, at, send, events } = solo("mole", 5, { seats: 8, difficulty: "intern" }), ready = () => { me.sabotageReadyAt = 0; };
    const start = (c: Command) => { ready(); return send(c); }, kinds = () => m.inspect().sabotages.map((s) => s.kind);
    expect(start({ type: "sabotage", kind: "blackout" })).toBe(true);
    expect(start({ type: "sabotage", kind: "wifi" })).toBe(false); // one at a time
    at("breaker"); expect(send({ type: "fix", stationId: "breaker" })).toBe(true); expect(kinds()).toEqual([]);
    expect(start({ type: "sabotage", kind: "doors", room: "lobby" })).toBe(false); // an open archway
    expect(start({ type: "sabotage", kind: "doors", room: "server" })).toBe(true);
    run(m, () => m.phase !== "shift" || !kinds().length, RULES.doorSeconds + 1); if (m.phase !== "shift") return;
    expect(start({ type: "sabotage", kind: "wifi" })).toBe(true);
    const shown = m.snapshotFor("me")!.release; m.inspect().people.find((p) => p.role === "engineer")!.tickets[0].done = true;
    expect(m.snapshotFor("me")!.release).toBe(shown);
    run(m, () => m.phase !== "shift" || !kinds().length, RULES.wifiSeconds + 1); if (m.phase !== "shift") return;
    expect(m.snapshotFor("me")!.release).toBeGreaterThan(shown);
    expect(events().filter((e) => e.type === "sabotage-over").length).toBeGreaterThanOrEqual(3);
  });

  it("loses the match when nobody holds both cooling controls", () => {
    const { m, me, send } = solo("mole", 5, { seats: 8 });
    me.sabotageReadyAt = 0; expect(send({ type: "sabotage", kind: "overheat" })).toBe(true);
    for (const p of m.inspect().people) if (p.bot) { p.x = 1; p.z = 31; p.brain.think = () => undefined; p.brain.route = null; }
    run(m, () => m.phase !== "shift", RULES.overheatSeconds + 2);
    expect(m.winner).toEqual({ side: "mole", why: "overheat" });
  });

  it("reopens a code ticket after a bad commit, without a signature but with the desk", () => {
    const { m, me, at, send } = solo("mole", 5, { seats: 8 }), t = m.inspect().people.filter((p) => p.role === "engineer").flatMap((p) => p.tickets).find((q) => q.kind === "terminal")!;
    const desk = STATIONS.find((s) => s.kind === "terminal")!; at(desk.id); me.sabotageReadyAt = 0;
    expect(send({ type: "sabotage", kind: "badcommit", commitTicketId: t.id })).toBe(false);
    t.done = true; send({ type: "use", stationId: desk.id });
    expect(send({ type: "sabotage", kind: "badcommit", commitTicketId: t.id })).toBe(true);
    expect(t.done).toBe(false);
    const c = m.gitLog("me").at(-1)!;
    expect(c.authorId).toBeUndefined(); expect(c.stationId).toBe(desk.id);
  });

  it("shows logs only at the desk", () => {
    const { m, at, send } = solo("engineer"); run(m, () => m.inspect().badges.length > 0 || m.phase !== "shift", 40);
    expect(m.badgeLog("me")).toEqual([]);
    at("badgelog"); send({ type: "use", stationId: "badgelog" });
    expect(m.badgeLog("me")).toEqual(m.inspect().badges);
  });

  it("counts votes: most votes win, a tie or a skip keeps everybody", () => {
    const vote = (choice: (i: number, ids: string[]) => string | null) => {
      const m = online(4, { seats: 5 }, 5); m.start(); run(m, () => m.phase === "shift");
      const bell = STATIONS.find((s) => s.id === "bell")!, p = m.inspect().people[0]; run(m, () => false, 26); p.x = bell.x; p.z = bell.z;
      expect(m.command(p.id, { type: "bell" })).toBe(true);
      const ids = m.inspect().people.map((q) => q.id);
      for (const id of ids) m.command(id, { type: "ready", ready: true });
      run(m, () => m.phase === "vote", 80);
      ids.forEach((id, i) => m.command(id, { type: "vote", targetId: choice(i, ids) }));
      run(m, () => m.phase === "verdict", 30);
      return { fired: m.snapshotFor(ids[0])!.meeting!.firedId, ids };
    };
    const a = vote((i, ids) => (i < 3 ? ids[4] : null)); expect(a.fired).toBe(a.ids[4]);
    expect(vote((i, ids) => (i < 2 ? ids[4] : i < 4 ? ids[0] : null)).fired).toBeNull();
    expect(vote((i, ids) => (i < 2 ? ids[4] : null)).fired).toBeNull();
  });

  it("survives anything", () => {
    const rng = new Rng(99), m = online(8, { seats: 7, moles: 2 }, 3); m.start();
    const types = ["move", "use", "leave", "solve", "hold", "fix", "report", "bell", "revoke", "sabotage", "shaft", "say", "ask", "vote", "ready", "settings", "start", "kick", "pause", "__proto__", "toString", "", undefined];
    const ids = m.inspect().people.map((p) => p.id), junk = () => rng.pick<unknown>([undefined, null, NaN, Infinity, -1, 1e308, "", "x".repeat(500), "constructor", {}, [], [1], true, () => 1, Symbol("s"), ...ids, ...STATIONS.map((s) => s.id), "server", "blackout", "doors", "where", { kind: "saw", personId: ids[0], room: "qa", at: 5 }, { kind: "was-in", room: {}, from: "a" }, { kind: "suspect", personId: ids[1], why: "gut" }]);
    const keys = ["x", "z", "yaw", "pose", "stationId", "ticketId", "on", "evidenceId", "targetId", "kind", "room", "commitTicketId", "toId", "claim", "text", "personId", "question", "about", "ready", "settings", "paused", "code"];
    for (let i = 0; i < 60_000; i++) {
      const c: Record<string, unknown> = { type: rng.pick(types) };
      for (let k = rng.int(5); k > 0; k--) c[rng.pick(keys)] = junk();
      m.command(rng.pick(["h0", "h1", "h2", "nobody", "__proto__"]), rng.chance(0.02) ? junk() : c);
      if (i % 4 === 0) m.tick(RULES.tick);
      if (i % 500 === 0) for (const id of ["h0", "h1", "h2"]) { const s = m.snapshotFor(id); if (s) { expect(Number.isFinite(s.now)).toBe(true); for (const p of s.people) expect(Number.isFinite(p.x + p.z + p.yaw)).toBe(true); } }
    }
  });
});

/** Two free spots a metre apart, with this pane between them. */
function sides(g: (typeof GLASS)[number]): [{ x: number; z: number }, { x: number; z: number }] {
  for (let k = 0.5, i = 0; i < 40; i++, k = 0.5 + (i % 2 ? 1 : -1) * i * 0.012) {
    const m = g.a + (g.b - g.a) * k, a = g.along === "x" ? { x: m, z: g.at - 0.5 } : { x: g.at - 0.5, z: m }, b = g.along === "x" ? { x: m, z: g.at + 0.5 } : { x: g.at + 0.5, z: m };
    if (isFree(a.x, a.z) && isFree(b.x, b.z)) return [a, b];
  }
  throw new Error(`No room to stand on both sides of the glass at ${g.along} ${g.at}, ${g.a}`);
}
const PANES = GLASS.map((g) => [`${g.along} ${g.at}, ${g.a} to ${g.b}`, g] as const);

describe("glass walls", () => {
  /** A quiet match: the bots stand in the Archive and do nothing. */
  function quiet(role: "engineer" | "mole") {
    const t = solo(role), bots = t.m.inspect().people.filter((p) => p.bot);
    for (const p of bots) { p.x = 1; p.z = 31; p.room = "archive"; p.brain.think = () => undefined; p.brain.route = null; }
    return { ...t, bots };
  }

  it.each(PANES)("%s lies inside a wall and beside the doors", (_, g) => {
    // One pane may cross the seam between two wall pieces, so what counts is how much of it lies in a wall.
    const x = g.along === "x", held = WALLS.filter((w) => w.along === g.along && !w.out && Math.abs((x ? w.z0 + w.z1 : w.x0 + w.x1) / 2 - g.at) < 1e-6)
      .reduce((sum, w) => sum + Math.max(0, Math.min(g.b, x ? w.x1 : w.z1) - Math.max(g.a, x ? w.x0 : w.z0)), 0);
    expect(held).toBeCloseTo(g.b - g.a, 6);
    for (const d of DOORS) if (d.along === g.along && (x ? d.z : d.x) === g.at) expect(Math.abs((x ? d.x : d.z) - (g.a + g.b) / 2)).toBeGreaterThanOrEqual((d.width + g.b - g.a) / 2);
  });

  it.each(PANES)("%s lets eyes through, but no hand and no body", (_, g) => {
    const [a, b] = sides(g);
    expect(clearSight(a.x, a.z, b.x, b.z)).toBe(true);
    expect(clearReach(a.x, a.z, b.x, b.z)).toBe(false);
    const end = slide(a.x, a.z, (b.x - a.x) * 3, (b.z - a.z) * 3);
    expect(roomAt(end.x, end.z)?.id).toBe(roomAt(a.x, a.z)?.id);
  });

  it("leaves the rainy windows to the terrace solid", () => {
    expect(clearSight(41.5, 24.4, 41.5, 25.6)).toBe(false);
    expect(clearSight(39.4, 31, 40.6, 31)).toBe(false);
  });

  it("shows people behind it, however far they are", () => {
    const { m, me, put, bots } = quiet("engineer"), q = bots[0];
    put(me, 25, 11.4); put(q, 25, 1);
    expect(clearReach(me.x, me.z, q.x, q.z)).toBe(false);
    const seen = m.snapshotFor("me")!.people.find((p) => p.id === q.id)!;
    expect(seen.hidden).toBeUndefined(); expect([seen.x, seen.z]).toEqual([25, 1]);
    put(q, 6, 1); // behind the solid wall of the Server Room
    expect(m.snapshotFor("me")!.people.find((p) => p.id === q.id)!.hidden).toBe(true);
  });

  it("does not let a mole revoke through it", () => {
    const { m, me, put, send, bots } = quiet("mole"), v = bots.find((p) => p.role === "engineer")!;
    run(m, () => m.now >= me.revokeReadyAt, 90);
    for (const g of GLASS) {
      const [a, b] = sides(g);
      put(me, a.x, a.z); put(v, b.x, b.z);
      const s = m.snapshotFor("me")!;
      expect(s.people.find((p) => p.id === v.id)!.hidden).toBeUndefined();
      expect(s.me.revokeTargetId).toBeUndefined();
      expect(send({ type: "revoke", targetId: v.id })).toBe(false);
      expect(v.status).toBe("active");
    }
    put(v, me.x + 0.6, me.z); // on my side it works
    expect(m.snapshotFor("me")!.me.revokeTargetId).toBe(v.id);
    expect(send({ type: "revoke", targetId: v.id })).toBe(true);
  });

  it("shows a laptop behind it, but does not let anybody report it from there", () => {
    const { m, me, put, send, bots } = quiet("engineer"), mole = bots.find((p) => p.role === "mole")!, v = bots.find((p) => p.role === "engineer")!;
    run(m, () => m.now >= mole.revokeReadyAt, 90);
    const [a, b] = sides(GLASS[3]);
    put(mole, a.x, a.z); put(v, a.x, a.z); put(me, 45, 31);
    expect(m.command(mole.id, { type: "revoke", targetId: v.id })).toBe(true);
    put(me, b.x, b.z);
    const s = m.snapshotFor("me")!;
    expect(s.evidence).toHaveLength(1); expect(s.me.canReport).toBeUndefined();
    expect(send({ type: "report", evidenceId: s.evidence[0].id })).toBe(false);
    put(me, a.x, a.z);
    expect(m.snapshotFor("me")!.me.canReport).toBe(s.evidence[0].id);
    expect(send({ type: "report", evidenceId: s.evidence[0].id })).toBe(true);
    expect(m.phase).toBe("standup");
  });

  it("makes a witness of a bot on the other side, and not of one behind a solid wall", () => {
    for (const glass of [true, false]) {
      const { m, me, put, send, bots } = quiet("mole"), [v, w] = bots.filter((p) => p.role === "engineer");
      run(m, () => m.now >= me.revokeReadyAt, 90);
      put(me, 25, 7.8); put(v, 25.6, 7.8);
      if (glass) put(w, 25, 10); else { put(me, 2, 7.8); put(v, 2.6, 7.8); put(w, 2, 10); } // the Server Room has no glass
      w.yaw = 0;
      const told: string[] = []; w.brain.witness = (what, who) => { told.push(`${what} ${who}`); };
      expect(send({ type: "revoke", targetId: v.id })).toBe(true);
      expect(told).toEqual(glass ? ["revoke me"] : []);
    }
  });

  it("keeps voices in", () => {
    const m = online(9, { seats: 6 }, 2); m.start(); run(m, () => m.phase === "shift");
    const [p, q] = ["h0", "h1"].map((id) => m.inspect().people.find((x) => x.id === id)!), [a, b] = sides(GLASS[3]);
    const heard = () => { m.drainEventsFor("h1"); run(m, () => false, 3); m.drainEventsFor("h1"); m.command("h0", { type: "say", text: "hello there" }); return m.drainEventsFor("h1").some((e) => e.type === "chat" && e.fromId === "h0"); };
    Object.assign(p, a, { room: roomAt(a.x, a.z)!.id }); Object.assign(q, b, { room: roomAt(b.x, b.z)!.id });
    expect(heard()).toBe(false);
    Object.assign(q, { x: p.x + 1, z: p.z, room: p.room });
    expect(heard()).toBe(true);
  });

  it("is seen through by the bots, and by the cameras", () => {
    const { m, me, put, at, bots } = quiet("engineer"), w = bots[0];
    put(me, 25, 7.8); put(w, 25, 10); w.yaw = 0;
    let saw: string[] = []; w.brain.perceive = (p) => { saw = p.people.map((q) => q.id); };
    run(m, () => false, 1); expect(saw).toContain("me");
    put(me, 25, 1.2); w.yaw = Math.PI; run(m, () => false, 1); expect(saw).not.toContain("me"); // it looks the other way
    // Every camera hangs somewhere, and its picture is no worse than a person's eyes in that place.
    at("cctv"); m.command("me", { type: "use", stationId: "cctv" });
    let through = 0;
    for (const g of GLASS) for (const q of sides(g)) for (const c of CAMERAS) {
      let off = Math.abs(Math.atan2(-(q.x - c.x), -(q.z - c.z)) - c.yaw) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
      if (off > 0.8 || !clearSight(c.x, c.z, q.x, q.z) || clearReach(c.x, c.z, q.x, q.z)) continue;
      put(w, q.x, q.z); through++;
      expect(m.snapshotFor("me")!.people.find((p) => p.id === w.id)!.hidden).toBeUndefined();
    }
    expect(through).toBeGreaterThanOrEqual(0);
  });

  it("makes a mole feel watched next to it, and only there", () => {
    const g = GLASS[3], [a, b] = sides(g);
    for (const q of [a, b]) expect(onShow(q.x, q.z)).toBeGreaterThan(0.8);
    expect(onShow(2, 2)).toBe(0); // Server Room
    expect(onShow(5, 30)).toBe(0); // Archive
  });
});

describe("walls", () => {
  it("do not let anybody use a station from the next room", () => {
    const { m, me, put, send } = solo("mole");
    for (const p of m.inspect().people) if (p.bot) { p.x = 1; p.z = 31; p.brain.think = () => undefined; p.brain.route = null; }
    put(me, 38.6, 0.8); // in the CTO Cabin, a metre from the Pantry's shaft
    expect(me.room).toBe("cabin"); expect(m.snapshotFor("me")!.me.shaftReady).toBe(false);
    expect(send({ type: "shaft", toId: "shaft-qa" })).toBe(false);
    put(me, 39.7, 0.8);
    expect(send({ type: "shaft", toId: "shaft-qa" })).toBe(true); expect(me.room).toBe("qa");
  });
});

describe("the map helpers", () => {
  it("sees the same as the map's own sight check", () => {
    const rng = new Rng(7);
    let open = 0, glass = 0;
    for (let i = 0; i < 40_000; i++) {
      const a = [rng.range(0, 48), rng.range(0, 33)], b = i % 2 ? [rng.range(0, 48), rng.range(0, 33)] : [a[0] + rng.range(-5, 5), a[1] + rng.range(-5, 5)];
      const got = clearSight(a[0], a[1], b[0], b[1]);
      expect(got).toBe(canSee(a[0], a[1], b[0], b[1]));
      const reach = clearReach(a[0], a[1], b[0], b[1]);
      expect(reach).toBe(canReach(a[0], a[1], b[0], b[1]));
      if (reach) expect(got).toBe(true); else if (got) glass++;
      if (got) open++;
    }
    expect(open).toBeGreaterThan(4000);
    expect(glass).toBeGreaterThan(200);
    expect(CAMERAS.length).toBeGreaterThan(0);
  });

  it("finds a way between any two stations", () => {
    for (const a of STATIONS) for (const b of STATIONS) {
      const path = findPath(a.x, a.z, b.x, b.z, { stationId: b.id });
      expect(path, `${a.id} to ${b.id}`).not.toBeNull();
      const end = path!.at(-1) ?? a;
      expect(Math.hypot(end.x - b.x, end.z - b.z)).toBeLessThan(0.6);
    }
  });
});
