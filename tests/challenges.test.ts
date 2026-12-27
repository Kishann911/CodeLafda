import { describe, expect, it } from "vitest";
import { CHALLENGES, withLine } from "../game/challenges";
import { runWith } from "../game/challenges/run";
import type { Difficulty } from "../game/contract";
import { inNode } from "./node-cell";

const run = (c: (typeof CHALLENGES)[number], code: string) => runWith(inNode, c, code);

describe("the challenge list", () => {
  it("has at least ten for every difficulty and no repeated ids", () => {
    for (const d of ["intern", "senior", "staff"] as Difficulty[]) expect(CHALLENGES.filter((c) => c.difficulty === d).length).toBeGreaterThanOrEqual(10);
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
  });
  it.each(CHALLENGES.map((c) => [c.id, c] as const))("%s is complete and short enough", (_, c) => {
    expect(c.starter.split("\n").length).toBeLessThanOrEqual(25);
    expect(c.starter.split("\n").length).toBeGreaterThanOrEqual(3);
    expect(c.starter).toContain(c.entry);
    expect(c.tests.some((t) => t.hidden)).toBe(true);
    expect(c.tests.filter((t) => !t.hidden).length).toBeGreaterThanOrEqual(2);
    expect(new Set(c.noCode.options).size).toBe(3);
    expect(c.noCode.options.map((o) => o.trim())).toEqual(c.noCode.options);
    expect(c.starter.split("\n")[c.noCode.line].trim()).not.toBe(c.noCode.options[0]);
    // The hint must not give the whole answer away.
    expect(c.hint).not.toContain(c.noCode.options[0]);
  });
});

describe("every challenge is honest", () => {
  it.concurrent.each(CHALLENGES.map((c) => [c.id, c] as const))("%s", async (_, c) => {
    const [solution, starter, right, wrong1, wrong2] = await Promise.all([c.solution, c.starter, ...c.noCode.options.map((o) => withLine(c, o))].map((code) => run(c, code)));
    expect(solution, "solution").toMatchObject({ ok: true });
    expect(solution.error).toBeUndefined();
    expect(right, "the right option").toMatchObject({ ok: true });
    expect(starter.ok, "the starter must fail").toBe(false);
    expect(wrong1.ok, `wrong option: ${c.noCode.options[1]}`).toBe(false);
    expect(wrong2.ok, `wrong option: ${c.noCode.options[2]}`).toBe(false);
    // The failure has to show in a test that the player can see, or they would be guessing.
    expect(starter.results.some((r) => !r.ok && !r.hidden), "a visible test fails for the starter").toBe(true);
  }, 20000);
});
