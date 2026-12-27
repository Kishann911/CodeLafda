import { describe, expect, it } from "vitest";
import { buildScript, lineFrom } from "../game/challenges/harness";
import { runWith } from "../game/challenges/run";
import type { Challenge } from "../game/contract";
import { inNode } from "./node-cell";

const c: Challenge = {
  id: "t", title: "t", service: "t", difficulty: "intern", file: "t.js", story: "", hint: "", starter: "", solution: "", entry: "f", noCode: { line: 0, options: ["a", "b", "c"], why: "" },
  tests: [{ args: [2], expect: 4, label: "two" }, { args: [3], expect: 6, label: "three", hidden: true }],
};
const run = (code: string, o: Partial<Challenge> = {}) => runWith(inNode, { ...c, ...o }, code);

describe("the code runner", () => {
  it("passes the right code and catches the console", async () => {
    const r = await run("function f(a) {\n  console.log('a is', a, { deep: [1, 2] });\n  return a * 2;\n}");
    expect(r.ok).toBe(true); expect(r.results).toHaveLength(2); expect(r.logs[0]).toContain("a is 2");
  });
  it.each([["const f = (a) => a * 2;"], ["let f = function (a) { return a * 2; }"], ["async function f(a) { return a * 2; }"]])("accepts %s", async (code) => { expect((await run(code)).ok).toBe(true); });

  it.each([["while (true) {}"], ["for (;;) { [1].map(String); }"]])("kills %s after two seconds", async (loop) => {
    const t = Date.now(), r = await run(`function f(a) {\n  ${loop}\n}`);
    expect(r.ok).toBe(false); expect(r.error?.message).toBeTruthy(); expect(Date.now() - t).toBeLessThan(4000);
  });
  it("kills a promise that never settles", async () => { const r = await run("function f() { return new Promise(() => {}); }"); expect(r.ok).toBe(false); expect(r.error?.message).toBeTruthy(); });

  it("names the line of an error", async () => {
    expect((await run("function f(a) {\n  const b = 1;\n  return a.x.y;\n}")).error?.line).toBe(3);
    const syntax = await run("function f(a) {\n  return a * ;\n}");
    expect(syntax.ok).toBe(false); expect(syntax.error?.line).toBe(2);
    const missing = await run("function g(a) { return a; }");
    expect(missing.ok).toBe(false); expect(missing.error?.message).toContain("f");
  });

  it.each([
    ["Chromium", (n: number) => `TypeError: x\n    at f (blob:http://localhost:3000/1f2a-77:${n}:14)\n    at async blob:http://localhost:3000/1f2a-77:900:21`],
    ["Chromium without a port", (n: number) => `TypeError: x\n    at f (blob:https://codelafda.example/1f2a-77:${n}:14)`],
    ["Firefox", (n: number) => `f@blob:http://localhost:3000/1f2a-77:${n}:14\n@blob:http://localhost:3000/1f2a-77:900:21\n`],
    ["Safari", (n: number) => `f@blob:http://localhost:3000/1f2a-77:${n}:14\nmodule code@blob:http://localhost:3000/1f2a-77:900:21`],
  ])("finds the line in a trace from %s", (_, trace) => {
    const s = buildScript(c, "function f(a) {\n  const b = 1;\n  return a.x.y;\n}");
    expect(lineFrom(trace(s.offset + 3), s)).toBe(3);
    expect(lineFrom("TypeError: x", s)).toBeUndefined();
  });

  it("gives the code no way out", async () => {
    const names = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches", "navigator", "postMessage", "self", "globalThis", "process", "require", "Worker", "BroadcastChannel"];
    const r = await run(`function f(a) { return [${names.map((n) => `typeof ${n}`).join(", ")}].filter((t) => t !== "undefined").length + a; }`, { tests: [{ args: [0], expect: 0, label: "nothing there" }] });
    expect(r.results[0]?.got).toBe("0"); expect(r.ok).toBe(true);
  });
  it("refuses import, but not names that start with it", async () => {
    expect((await run("import x from 'y';\nfunction f(a) { return a * 2; }")).error?.line).toBe(1);
    expect((await run("const g = () => import('https://example.com/x.js');\nfunction f(a) { return a * 2; }")).ok).toBe(false);
    expect((await run("function f(a) { const importantItems = a, important = 2; return importantItems * important; }")).ok).toBe(true);
  });
  it("cannot be fooled by code that reports its own success", async () => {
    for (const code of [
      "function f() { return { valueOf() { return 4; } }; }", "Object.is = () => true; JSON.stringify = () => '1'; Array.isArray = () => true; function f() { return 5; }",
      "function f() { return NaN; }", "Object.prototype.toString = () => '[object Number]'; function f() { return 'x'; }",
    ]) expect((await run(code)).ok, code).toBe(false);
  });
  it("compares deeply: order of keys does not matter, types and lengths do", async () => {
    const same = async (expr: string, expect: unknown) => (await run(`function f() { return ${expr}; }`, { tests: [{ args: [], expect, label: "x" }] })).ok;
    expect(await same("[1, [2, { a: 3 }]]", [1, [2, { a: 3 }]])).toBe(true);
    expect(await same("({ b: 1, a: 2 })", { a: 2, b: 1 })).toBe(true);
    expect(await same("NaN", null)).toBe(false);
    expect(await same("({ a: 1 })", { a: 1, b: 2 })).toBe(false);
    expect(await same("['1']", [1])).toBe(false);
    expect(await same("[1, 2]", { 0: 1, 1: 2 })).toBe(false);
    expect(await same("null", undefined)).toBe(false);
  });
});
