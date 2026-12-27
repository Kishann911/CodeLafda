/** Runs the player's code against the tests of a challenge, in a worker that can reach nothing and is killed if it hangs. */
import type { Challenge, RunResult, TestResult } from "../contract";
import { buildScript, lineFrom, show, type Script } from "./harness";

const LIMIT = 2000, START_LIMIT = 6000;

/** What `runWith` needs from a worker. The tests pass a Node worker, the game a browser one. */
export interface Cell { kill(): void }
export type Spawn = (source: string, on: { message(m: unknown): void; crash(message: string, line?: number): void }) => Cell;
interface Fault { message: string; stack: string }
type Message = { t: "go" } | { t: "test"; i: number } | { t: "log"; text: string } | { t: "result"; i: number; ok: boolean; got: string; error?: Fault } | { t: "fatal" | "loose"; error: Fault } | { t: "done"; ms: number };

const inBrowser: Spawn = (source, on) => {
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" })), w = new Worker(url);
  w.onmessage = (e) => on.message(e.data);
  w.onerror = (e) => { e.preventDefault(); on.crash(e.message || "The code could not be read", e.lineno || undefined); };
  return { kill() { w.onmessage = null; w.onerror = null; w.terminate(); URL.revokeObjectURL(url); } };
};

export const runChallenge = (c: Challenge, code: string): Promise<RunResult> => runWith(inBrowser, c, code);

export function runWith(spawn: Spawn, c: Challenge, code: string): Promise<RunResult> {
  const blank = (): TestResult[] => c.tests.map((t) => ({ label: t.label, ok: false, expected: show(t.expect), got: "not run", ...(t.hidden ? { hidden: true } : {}) }));
  const results = blank(), logs: string[] = [];
  const stop = (message: string, line?: number): RunResult => ({ ok: false, results, error: { message, ...(line ? { line } : {}) }, logs, ms: 0 });
  if (typeof code !== "string" || !code.trim()) return Promise.resolve(stop("There is no code here."));
  if (code.length > 20000) return Promise.resolve(stop("That is a lot of code for one bug. Keep it under 20,000 characters."));
  const outside = code.split("\n").findIndex((l) => /(^|[^\w.$])import(\s*[({"'*]|\s+\w)/.test(l.replace(/\/\/.*$/, "")));
  if (outside >= 0) return Promise.resolve(stop("import is not available here. Everything you need is in this file.", outside + 1));

  return new Promise((resolve) => {
    const script: Script = buildScript(c, code);
    const cell: { it?: Cell } = {}; // filled in below, but a worker may already report before that
    let current = -1, finished = false, first: { message: string; line?: number } | undefined;
    const finish = (r: RunResult) => { if (finished) return; finished = true; clearTimeout(timer); cell.it?.kill(); resolve(r); };
    const late = () => {
      if (current >= 0) results[current].got = "never finished";
      finish(stop("Your code was still running after 2 seconds, so it was stopped. Look for a loop that never ends, or a promise that never resolves."));
    };
    let timer = setTimeout(() => finish(stop("The code runner did not start. Try again.")), START_LIMIT);
    const place = (e: Fault) => ({ message: e.message, line: lineFrom(e.stack, script) });
    cell.it = spawn(script.source, {
      message(raw) {
        if (finished) return;
        const m = raw as Message;
        switch (m?.t) {
          case "go": clearTimeout(timer); timer = setTimeout(late, LIMIT); break;
          case "log": if (logs.length < 100) logs.push(m.text); break;
          case "test": current = m.i; break;
          case "result": {
            const r = results[m.i];
            if (!r) break;
            r.ok = m.ok; r.got = m.got;
            if (m.error) { const p = place(m.error); r.got = `threw ${p.message}`; first ??= p; }
            break;
          }
          case "loose": first ??= place(m.error); break;
          case "fatal": { const p = place(m.error); finish(stop(p.message, p.line)); break; }
          case "done": finish({ ok: results.every((r) => r.ok), results, ...(first ? { error: { message: first.message, ...(first.line ? { line: first.line } : {}) } } : {}), logs, ms: Math.max(0, Math.round(m.ms * 10) / 10) }); break;
        }
      },
      crash(message, line) {
        if (finished) return;
        const text = message.replace(/^Uncaught\s+/, "");
        if (line === undefined) return finish(stop(text));
        const n = line - script.offset;
        // The mistake is reported after the last line when a bracket or a quote was never closed.
        if (n > script.lines) return finish(stop(`${text}. Something is still open: check that every bracket and quote is closed.`, script.lines));
        finish(stop(text, Math.max(1, n)));
      },
    });
    if (finished) cell.it.kill();
  });
}
