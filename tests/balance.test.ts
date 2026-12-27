import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Difficulty, type GameEvent, type Snapshot } from "../game/contract";
import { startSolo } from "../game/session";
import { play, type Who } from "../scripts/simulate";

const batch = (difficulty: Difficulty, who: Who, n: number) => Array.from({ length: n }, (_, i) => play(9000 + i * 13, { difficulty, who, seats: [5, 6, 8, 10][i % 4], moles: i % 8 === 7 ? 2 : 1 }));

/** Wide limits on purpose: `npm run simulate` measures the balance, this only notices when it breaks. */
describe("the balance", () => {
  it.each(["intern", "senior", "staff"] as Difficulty[])("gives both sides a chance at %s", (d) => {
    const all = batch(d, "bots", 72), wins = all.filter((r) => r.winner === "engineer").length / all.length;
    expect(all.flatMap((r) => r.problems)).toEqual([]);
    expect(wins).toBeGreaterThan(0.35); expect(wins).toBeLessThan(0.78);
    const minutes = all.reduce((a, r) => a + r.seconds, 0) / all.length / 60;
    expect(minutes).toBeGreaterThan(4); expect(minutes).toBeLessThan(20);
    expect(all.reduce((a, r) => a + r.ms, 0) / all.reduce((a, r) => a + r.ticks, 0)).toBeLessThan(0.5);
  }, 60_000);

  it.each(["engineer", "mole"] as const)("lets a human %s win and lose", (who) => {
    const all = batch("senior", who, 24), wins = all.filter((r) => r.winner === who).length;
    expect(all.flatMap((r) => r.problems)).toEqual([]);
    expect(wins).toBeGreaterThan(3); expect(wins).toBeLessThan(24);
  }, 60_000);
});

describe("a solo session", () => {
  it("starts, reports, pauses and closes", async () => {
    const s = startSolo({ name: "Me", look: { skin: 0, hair: 0, hairStyle: 0, top: 0, bottom: 0, build: 0, glasses: false }, settings: { ...DEFAULT_SETTINGS, rolePreference: "mole" }, seed: 4 });
    const snaps: Snapshot[] = [], events: GameEvent[] = [], links: string[] = [];
    s.onSnapshot((x) => snaps.push(x)); s.onEvent((e) => events.push(e)); s.onLink((l) => links.push(l));
    expect(snaps[0].phase).toBe("briefing"); expect(snaps[0].me.role).toBe("mole"); expect(snaps[0].people).toHaveLength(8);
    await new Promise((r) => setTimeout(r, 700));
    expect(snaps.at(-1)!.now).toBeGreaterThan(0.3);
    s.send({ type: "pause", paused: true });
    const at = snaps.at(-1)!.now; expect(snaps.at(-1)!.paused).toBe(true);
    await new Promise((r) => setTimeout(r, 400));
    expect(snaps.at(-1)!.now).toBe(at);
    expect(await s.badgeLog()).toEqual([]);
    s.close(); const n = snaps.length;
    await new Promise((r) => setTimeout(r, 200));
    expect(snaps.length).toBe(n); expect(links).toEqual(["open", "closed"]); expect(s.link).toBe("closed");
  });
});
