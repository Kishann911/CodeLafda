import { describe, expect, it } from "vitest";
import { RULES, type Claim } from "../game/contract";
import { Match } from "../game/sim/match";
import { parseText, type ParseContext } from "../game/sim/parse";

const LOOK = { skin: 0, hair: 0, hairStyle: 0, top: 0, bottom: 0, build: 0, glasses: false };
const people = [{ id: "me", name: "Me" }, { id: "a", name: "Asha" }, { id: "g", name: "Gurpreet" }, { id: "t", name: "Tenzin" }];
const ctx: ParseContext = { selfId: "me", people, from: 100, to: 116, at: (min) => (min - 167) * 3.7 };
const claims = (t: string) => parseText(t, ctx).claims;

describe("typed text", () => {
  it.each<[string, Partial<Claim> & { kind: string }]>([
    ["i was in the pantry", { kind: "was-in", room: "pantry" }], ["I was at my desk on the open floor", { kind: "was-in", room: "floor" }], ["server room", { kind: "was-in", room: "server" }],
    ["saw Asha near the server room", { kind: "saw", personId: "a", room: "server" }], ["Gurpeet was in the QA lab", { kind: "saw", personId: "g", room: "qa" }],
    ["me and tenzin were in the lounge", { kind: "with", personId: "t", room: "lounge" }], ["I was with Asha", { kind: "vouch", personId: "a" }],
    ["asha is the mole", { kind: "suspect", personId: "a", why: "gut" }], ["Asha is lying", { kind: "suspect", personId: "a", why: "contradiction" }], ["asha came out of the shaft", { kind: "suspect", personId: "a", why: "used-shaft" }],
    ["Tenzin is safe", { kind: "vouch", personId: "t" }], ["it is not Asha", { kind: "vouch", personId: "a" }], ["i saw nothing", { kind: "nothing" }],
  ])("%s", (text, want) => { expect(claims(text)[0]).toMatchObject(want); });

  it("reads a time", () => { expect(claims("I saw Asha in the archive at 3:20")[0]).toMatchObject({ kind: "saw", at: (200 - 167) * 3.7 }); });
  it("reads questions", () => {
    expect(parseText("Asha, where were you?", ctx).asks).toEqual([{ personId: "a", question: "where" }]);
    expect(parseText("who do you suspect gurpreet?", ctx).asks[0]).toMatchObject({ personId: "g", question: "suspect" });
    expect(parseText("Tenzin did you see anyone?", ctx).asks[0]).toMatchObject({ personId: "t", question: "who" });
  });
  it("makes nothing of noise", () => { for (const t of ["", "   ", "lol", "????", "🙂🙂", "ok", "a".repeat(5000), "the the the"]) expect(claims(t)).toEqual([]); });
});

/** A standup after a real lock-out, with an engineer to talk to. */
function meeting(seed: number) {
  const m = new Match({ seed, mode: "solo", settings: { seats: 8, difficulty: "senior", rolePreference: "engineer" }, people: [{ id: "me", name: "Me", look: LOOK }] });
  m.start();
  while (m.phase !== "standup" && m.phase !== "over" && m.now < 600) m.tick(RULES.tick);
  const w = m.inspect(), bots = w.people.filter((p) => p.bot && p.status === "active" && p.role === "engineer");
  const target = bots[0], judges = bots.slice(1);
  const mean = () => judges.reduce((a, p) => a + p.brain.opinion.score(target.id), 0) / judges.length;
  return { m, target, judges, mean, ok: m.phase === "standup" && w.people.find((p) => p.id === "me")!.status === "active" && judges.length > 1 && !!w.meeting?.evidenceRoom };
}
/** How far one thing said by a human moves the others, on average over many matches. */
function shift(claim: (id: string, m: Match) => Claim, times = 1): number {
  let sum = 0, n = 0;
  for (let seed = 1; seed <= 60 && n < 20; seed++) {
    const s = meeting(seed);
    if (!s.ok) continue;
    const before = s.mean();
    for (let i = 0; i < times; i++) { s.m.command("me", { type: "say", claim: claim(s.target.id, s.m) }); if (i < times - 1) s.m.tick(0.8); }
    if (times === 1) { sum += s.mean() - before; n++; } else { sum += s.mean() - before; n++; }
  }
  return sum / n;
}

describe("what a human says at a standup", () => {
  it("moves opinions in proportion to the evidence", () => {
    const gut = shift((id) => ({ kind: "suspect", personId: id, why: "gut" }));
    const there = shift((id, m) => ({ kind: "saw", personId: id, room: m.inspect().meeting!.evidenceRoom!, at: m.inspect().meeting!.evidenceAt! }));
    const shaft = shift((id) => ({ kind: "suspect", personId: id, why: "used-shaft" }));
    const vouch = shift((id) => ({ kind: "vouch", personId: id, why: "together" }));
    expect(gut).toBeGreaterThan(0.5);
    expect(there).toBeGreaterThan(gut * 1.5);
    expect(shaft).toBeGreaterThan(gut * 2);
    expect(vouch).toBeLessThan(-1);
    // A word alone is never enough for a vote.
    expect(gut).toBeLessThan(10);
  });

  it("does not work better by repeating it", () => {
    const once = shift((id) => ({ kind: "suspect", personId: id, why: "gut" })), often = shift((id) => ({ kind: "suspect", personId: id, why: "gut" }), 5);
    expect(often).toBeLessThan(once + 12);
  });

  it("gets an answer from the one who was asked", () => {
    let asked = 0, answered = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const { m, target, ok } = meeting(seed);
      if (!ok) continue;
      while (m.now < m.phaseEndsAt! - 60) m.tick(RULES.tick);
      if (!m.command("me", { type: "say", text: `${target.name}, where were you?` })) continue;
      asked++;
      const n = m.inspect().meeting!.lines.length, end = m.now + 7;
      while (m.now < end && m.phase === "standup") m.tick(RULES.tick);
      if (m.inspect().meeting?.lines.slice(n).some((l) => l.speakerId === target.id && l.toId === "me" && l.claim)) answered++;
    }
    expect(asked).toBeGreaterThan(8);
    expect(answered / asked).toBeGreaterThan(0.85);
  });
});

describe("the bots at a standup", () => {
  it("speak in turns, in finished sentences, and seldom repeat each other", () => {
    let lines = 0, repeats = 0; const speakers = new Set<string>();
    for (let seed = 1; seed <= 15; seed++) {
      const m = new Match({ seed: seed * 7, mode: "online", settings: { seats: 9 } }); m.start();
      let said = new Set<string>(), last = -9, read = 0;
      while (m.phase !== "over" && m.now < 1500) {
        const was = m.phase; m.tick(RULES.tick);
        if (m.phase === "standup" && was !== "standup") { said = new Set(); last = -9; read = 0; }
        for (const l of m.inspect().meeting?.lines.slice(read) ?? []) {
          read++; lines++; speakers.add(l.speakerId);
          expect(l.at - last).toBeGreaterThanOrEqual(2); last = l.at;
          expect(l.text).toMatch(/^[A-Z0-9"'].*[.?!]$/);
          expect(l.text).not.toMatch(/undefined|NaN|\{|\}/);
          if (said.has(l.text)) repeats++;
          said.add(l.text);
        }
      }
    }
    expect(lines).toBeGreaterThan(200); expect(speakers.size).toBeGreaterThan(30);
    expect(repeats / lines).toBeLessThan(0.03);
  });

  it("never remember what they could not have seen", () => {
    // Everything a bot remembers must match where that person really was at that time.
    const m = new Match({ seed: 31, mode: "online", settings: { seats: 8, difficulty: "staff" } }); m.start();
    const was = new Map<string, { at: number; room: string }[]>();
    while (m.phase !== "over" && m.now < 400) { m.tick(RULES.tick); if (m.phase === "shift") for (const p of m.inspect().people) { const l = was.get(p.id) ?? []; l.push({ at: m.now, room: p.room }); was.set(p.id, l); } }
    let checked = 0;
    for (const p of m.inspect().people) for (const id of p.brain.memory.everyone()) for (const s of p.brain.memory.of(id)) {
      checked++;
      expect(was.get(id)!.some((q) => q.room === s.room && Math.abs(q.at - s.from) < 0.6), `${id} in ${s.room} at ${s.from}`).toBe(true);
    }
    expect(checked).toBeGreaterThan(50);
  });
});
