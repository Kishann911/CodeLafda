/** The parts of the game's own client that are plain logic: controls, saved choices, what you remember, and who lied. */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Line, Snapshot } from "../game/contract";
import { DEFAULT_SETTINGS } from "../game/contract";
import { canSee, roomAt, SPAWNS, STATIONS } from "../game/map";
import { ACTIONS, cleanKeys, deadZone, DEFAULT_KEYS, heading, rebind } from "../play/controls";
import { cleanHistory, KEEP, recordOf, totals, type PastMatch } from "../play/history";
import { cleanMatch, cleanPrefs, DEFAULT_PREFS } from "../play/prefs";
import { makeRoom, openView } from "../play/scenes";
import { Memory } from "../play/seen";
import { Track, turn } from "../play/track";
import { check, liesIn, placeAt } from "../play/truth";
import { promptFor } from "../play/work";
import { buildOffice, readModels } from "../world/build/office";

const LOOK = { skin: 0, hair: 0, hairStyle: 0, top: 0, bottom: 0, build: 0, glasses: false };
const person = (id: string, x: number, z: number, more: Partial<Snapshot["people"][number]> = {}): Snapshot["people"][number] => ({ id, name: id, seat: 0, color: "#fff", look: LOOK, bot: false, connected: true, x, z, yaw: 0, pose: "idle", status: "active", ...more });
const snap = (more: Partial<Snapshot> = {}): Snapshot => ({ now: 100, phase: "shift", shifts: [[0, null]], night: 0, selfId: "me", settings: DEFAULT_SETTINGS, people: [person("me", 26, 24)], tickets: [], release: 0, sabotages: [], evidence: [], me: { role: "engineer", status: "active", bellReadyAt: 0, bellsLeft: 1 }, ...more });

describe("controls", () => {
  it("never leaves an action without a key", () => {
    const k = rebind(DEFAULT_KEYS, "use", DEFAULT_KEYS.forward);
    expect(k.use).toBe(DEFAULT_KEYS.forward); expect(k.forward).toBe(DEFAULT_KEYS.use);
    expect(new Set(ACTIONS.map((a) => k[a])).size).toBe(ACTIONS.length);
  });
  it("refuses keys that the browser or the menu needs", () => { expect(rebind(DEFAULT_KEYS, "use", "Escape")).toEqual(DEFAULT_KEYS); });
  it("repairs anything found in storage", () => { for (const v of [null, 3, [], { use: 5 }, { use: "<x>" }]) expect(cleanKeys(v)).toEqual(DEFAULT_KEYS); });
  it("walks no faster diagonally, and not at all with opposite keys", () => {
    const d = heading(new Set(["forward", "right"])); expect(Math.hypot(d.x, d.y)).toBeCloseTo(1); expect(heading(new Set(["left", "right"]))).toEqual({ x: 0, y: 0 });
  });
  it("ignores a stick at rest and reaches full speed at the edge", () => { expect(deadZone(0.1, 0.1)).toEqual({ x: 0, y: 0 }); expect(deadZone(1, 0).x).toBeCloseTo(1); expect(deadZone(0.2, 0).x).toBeLessThan(0.1); });
});

describe("saved choices", () => {
  it("falls back to the defaults for rubbish", () => { for (const v of [null, "x", { master: "loud", fov: NaN, quality: "ultra" }]) expect(cleanPrefs(v)).toEqual(DEFAULT_PREFS); });
  it("keeps numbers inside their limits", () => { const p = cleanPrefs({ master: 9, fov: 10, sensitivity: -1 }); expect([p.master, p.fov, p.sensitivity]).toEqual([1, 60, 0.2]); });
  it("allows two moles only with enough people", () => { expect(cleanMatch({ seats: 6, moles: 2 }).moles).toBe(1); expect(cleanMatch({ seats: 7, moles: 2 }).moles).toBe(2); });
});

describe("past nights", () => {
  const night = (won: boolean, role: "engineer" | "mole"): PastMatch => ({ at: 1, online: false, role, won, why: "dawn", difficulty: "senior", seats: 8, moles: 1, closed: 3, tickets: 5, fired: false });
  it("counts wins for each side and only the tickets that were real", () => {
    expect(totals([night(true, "mole"), night(false, "engineer"), night(true, "engineer")])).toMatchObject({ played: 3, won: 2, asEngineer: [1, 2], asMole: [1, 1], ticketsClosed: 6, streak: 1 });
  });
  it("drops broken entries and keeps the newest", () => { expect(cleanHistory([{}, null, night(true, "mole")])).toHaveLength(1); expect(cleanHistory(Array.from({ length: KEEP + 9 }, () => night(true, "mole")))).toHaveLength(KEEP); });
  it("records nothing before the night is over", () => { expect(recordOf(snap(), false, 1)).toBeUndefined(); expect(recordOf(snap({ phase: "over", winner: { side: "engineer", why: "release" } }), false, 1)?.won).toBe(true); });
});

describe("other people's movement", () => {
  it("turns the short way round", () => { expect(turn(3, -3)).toBeCloseTo(Math.PI * 2 - 6); expect(turn(-3, 3)).toBeCloseTo(6 - Math.PI * 2); });
  it("glides between two positions and waits at the last", () => { const t = new Track(); t.push(1, 0, 0, 0); t.push(1.1, 1, 0, 0); expect(t.at(1.05)!.x).toBeCloseTo(0.5); expect(t.at(9)!.x).toBe(1); });
  it("jumps instead of gliding across the building", () => { const t = new Track(); t.push(1, 0, 0, 0); t.push(1.1, 20, 0, 0); expect(t.at(1.05)!.x).toBe(20); });
});

describe("memory", () => {
  it("joins one stay into one sighting, and keeps only what was seen", () => {
    const m = new Memory(); for (let i = 0; i < 30; i++) m.note(snap({ now: 100 + i / 10, people: [person("me", 26, 24), person("a", 24, 23), person("b", 2, 2)] }), (id) => (id === "a" ? "saw" : undefined));
    expect(m.of()).toHaveLength(1); expect(m.of("a")[0]).toMatchObject({ room: "south", from: 100, how: "saw" }); expect(m.whereabouts()[0].room).toBe("south");
  });
  it("does not remember people who were hidden, or anything outside a shift", () => {
    const m = new Memory(); m.note(snap({ people: [person("me", 26, 24), person("a", 24, 23, { hidden: true })] }), () => "saw"); m.note(snap({ phase: "standup", people: [person("me", 26, 24), person("a", 24, 23)] }), () => "saw"); expect(m.of()).toHaveLength(0);
  });
  it("takes each line of the badge log once", () => { const m = new Memory(), log = [{ at: 5, personId: "a", doorId: "noc-n", room: "noc" as const }]; m.badges(log); m.badges(log); expect(m.of("a")).toHaveLength(1); });
});

describe("the truth afterwards", () => {
  const south: [number, number, number][] = Array.from({ length: 60 }, (_, i) => [i, 24, 23]), server: [number, number, number][] = Array.from({ length: 60 }, (_, i) => [i, 3, 4]);
  const t = { paths: { a: south, b: server }, roles: { a: "engineer" as const, b: "mole" as const, c: "mole" as const }, nameOf: (id: string) => id.toUpperCase() };
  it("finds people between two recorded points", () => { expect(placeAt({ a: [[0, 0, 0], [2, 4, 0]] }, "a", 1)).toEqual({ x: 2, z: 0 }); expect(placeAt({}, "a", 1)).toBeUndefined(); });
  it("tells a lie about a place from a true claim", () => {
    expect(check({ kind: "was-in", room: "south", from: 20, to: 25 }, "a", t)?.false).toBe(false);
    expect(check({ kind: "was-in", room: "pantry", from: 20, to: 25 }, "b", t)).toEqual({ false: true, really: "was in the Server Room" });
    expect(check({ kind: "saw", personId: "b", room: "south", at: 30 }, "a", t)).toMatchObject({ false: true });
  });
  it("does not call an opinion a lie, but does call out two moles who vouch for each other", () => {
    expect(check({ kind: "suspect", personId: "a", why: "gut" }, "b", t)).toBeUndefined(); expect(check({ kind: "vouch", personId: "c", why: "gut" }, "b", t)?.false).toBe(true);
    const lines: Line[] = [{ id: "1", at: 40, speakerId: "b", text: "", claim: { kind: "vouch", personId: "c", why: "gut" } }, { id: "2", at: 41, speakerId: "a", text: "hello" }];
    expect(liesIn(lines, { roles: t.roles, paths: t.paths, timeline: [] }, t.nameOf)).toMatchObject([{ byMole: true }]);
  });
});

describe("what E does", () => {
  const at = (id: string, more: Partial<Snapshot> = {}) => { const s = STATIONS.find((q) => q.id === id)!; return promptFor(snap(more), s.x, s.z, s.yaw); };
  it("offers every station to somebody who stands in front of it", () => { for (const s of STATIONS) { const p = at(s.id, { me: { role: "mole", status: "active", bellReadyAt: 0, bellsLeft: 1, shaftReady: true } }); expect(p?.id, s.id).toBe(s.id); } });
  it("hides the shafts from engineers", () => { const s = STATIONS.find((q) => q.kind === "shaft")!; expect(at(s.id)?.id).not.toBe(s.id); });
  it("says why something cannot be used", () => {
    expect(at("breaker")).toMatchObject({ blocked: "The power is fine" }); expect(at("breaker", { sabotages: [{ kind: "blackout" }] })).toMatchObject({ blocked: undefined });
    expect(at("bell", { me: { role: "engineer", status: "active", bellReadyAt: 0, bellsLeft: 0 } })).toMatchObject({ blocked: "You have used your bell tonight" });
  });
  it("puts a laptop before everything else", () => { expect(promptFor(snap({ evidence: [{ id: "e", victimId: "a", x: 26, z: 24, room: "south", at: 1 }], people: [person("me", 26, 24), person("a", 0, 0)], me: { role: "engineer", status: "active", bellReadyAt: 0, bellsLeft: 1, canReport: "e" } }), 26, 24, 0)).toMatchObject({ kind: "evidence", label: "Report a's locked laptop" }); });
});

describe("cameras", () => {
  it("starts nobody's night in front of a wall", () => {
    for (const s of SPAWNS) { const yaw = openView(s.x, s.z), x = s.x - Math.sin(yaw) * 4, z = s.z - Math.cos(yaw) * 4; expect(roomAt(x, z)?.id, `${s.x},${s.z}`).toBeDefined(); expect(canSee(s.x, s.z, x, z)).toBe(true); expect(roomAt(x, z)!.id).not.toBe("lobby"); }
  });
  it("moves the picture only where a panel covers it", () => { expect(makeRoom("shift", true)).toEqual([0, 0]); expect(makeRoom("standup", true)[1]).toBeGreaterThan(0.2); expect(makeRoom("standup", false)).toEqual([0, 0]); });
});

describe("the baked light", () => {
  it("belongs to the office as it is built now", async () => {
    const unpack = (f: string) => { const b = gunzipSync(readFileSync(`public/world/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
    const office = buildOffice(readModels(unpack("models.bin"))), light = unpack("light.bin"), n = new DataView(light).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(light, 4, n))) as { stamp: string };
    expect(head.stamp, "the office has changed: run npm run bake").toBe(office.stamp);
  });
});
