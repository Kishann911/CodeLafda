/**
 * Builds the script that runs inside the worker: a prelude that removes the network and storage, the player's code at a
 * known line, and the tests. Plain text, so that the same script runs in a browser worker and in a Node worker under test.
 */
import type { Challenge } from "../contract";

/** Everything a worker offers that could reach outside. Gone before the player's code starts. */
const FORBIDDEN = [
  "fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource", "importScripts", "indexedDB", "caches", "cookieStore", "localStorage", "sessionStorage", "BroadcastChannel", "Worker", "SharedWorker",
  "Notification", "navigator", "FileReader", "FileReaderSync", "webkitRequestFileSystem", "webkitRequestFileSystemSync", "webkitResolveLocalFileSystemURL", "MessageChannel", "MessagePort", "close", "require", "process", "module", "exports",
];

/* Runs inside the worker. Written as a function only to have it type checked and highlighted; its text is what is used. */
const PRELUDE = `
const __send = self.postMessage.bind(self);
for (const __n of ${JSON.stringify(FORBIDDEN)}) {
  for (let __o = self; __o; __o = Object.getPrototypeOf(__o)) if (Object.prototype.hasOwnProperty.call(__o, __n)) { try { delete __o[__n]; } catch {} }
  try { Object.defineProperty(self, __n, { value: undefined, writable: false, configurable: false }); } catch {}
}
const __show = (v, d) => {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "bigint") return v + "n";
  if (typeof v === "number") return Object.is(v, -0) ? "0" : String(v);
  if (typeof v === "function") return "function " + (v.name || "(no name)");
  if (typeof v !== "object") return String(v);
  if (d > 4) return "…";
  if (v instanceof Date) return isNaN(v) ? "an invalid date" : v.toISOString();
  if (v instanceof Error) return v.name + ": " + v.message;
  if (typeof v.then === "function") return "a promise";
  if (Array.isArray(v)) return "[" + v.slice(0, 40).map((x) => __show(x, d + 1)).join(", ") + (v.length > 40 ? ", …" : "") + "]";
  if (v instanceof Map) return "Map(" + v.size + ") " + __show([...v.entries()], d + 1);
  if (v instanceof Set) return "Set(" + v.size + ") " + __show([...v], d + 1);
  const k = Object.keys(v);
  return k.length ? "{ " + k.slice(0, 30).map((x) => (/^[A-Za-z_$][\\w$]*$/.test(x) ? x : JSON.stringify(x)) + ": " + __show(v[x], d + 1)).join(", ") + (k.length > 30 ? ", …" : "") + " }" : "{}";
};
const __cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const __same = (a, b, d) => {
  if (a === b || (a !== a && b !== b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || d > 40) return false;
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && Array.from(a).every((x, i) => __same(x, b[i], d + 1));
  if (a instanceof Map || b instanceof Map) return a instanceof Map && b instanceof Map && __same([...a], [...b], d + 1);
  if (a instanceof Set || b instanceof Set) return a instanceof Set && b instanceof Set && __same([...a], [...b], d + 1);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!__same(a[k], b[k], d + 1)) return false;
  return true;
};
let __lines = 0;
const __console = {};
for (const __k of ["log", "info", "warn", "error", "debug", "table", "dir", "trace"]) __console[__k] = (...a) => { if (++__lines <= 100) __send({ t: "log", text: __cut(a.map((x) => (typeof x === "string" ? x : __show(x, 0))).join(" "), 500) }); };
for (const __k of ["group", "groupEnd", "time", "timeEnd", "assert", "count", "clear"]) __console[__k] = () => {};
const __fail = (e) => ({ message: __cut(e instanceof Error ? e.name + ": " + e.message : "Thrown: " + __show(e, 0), 300), stack: e instanceof Error ? String(e.stack || "") : "" });
self.addEventListener && self.addEventListener("unhandledrejection", (e) => { e.preventDefault && e.preventDefault(); __send({ t: "loose", error: __fail(e.reason) }); });
`;

export interface Script { source: string; /** Lines before the player's first line. */ offset: number; lines: number }

export function buildScript(c: Pick<Challenge, "entry" | "tests">, code: string): Script {
  const head = `${PRELUDE}const __make = function (console, self, globalThis, postMessage, onmessage, addEventListener) { "use strict";\n`;
  const lines = code.split("\n").length;
  const tests = JSON.stringify(c.tests.map((t) => ({ args: t.args, expect: t.expect })));
  const tail = `
;return typeof ${c.entry} === "undefined" ? undefined : ${c.entry}; };
(async () => {
  __send({ t: "go" });
  let __f;
  try { __f = __make(__console); } catch (e) { __send({ t: "fatal", error: __fail(e) }); return; }
  if (typeof __f !== "function") { __send({ t: "fatal", error: { message: ${JSON.stringify(`There is no function called ${c.entry} any more. Keep its name.`)}, stack: "" } }); return; }
  const __tests = ${tests.replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ")};
  const __t0 = performance.now();
  for (let i = 0; i < __tests.length; i++) {
    __send({ t: "test", i });
    try {
      const got = await __f(...__tests[i].args);
      __send({ t: "result", i, ok: __same(got, __tests[i].expect, 0), got: __cut(__show(got, 0), 240) });
    } catch (e) { __send({ t: "result", i, ok: false, got: "", error: __fail(e) }); }
  }
  __send({ t: "done", ms: performance.now() - __t0 });
})();`;
  return { source: head + code + tail, offset: head.split("\n").length - 1, lines };
}

/** The player's line in a stack trace from the worker, 1-based, or undefined when the trace never enters their code. */
export function lineFrom(stack: string, s: Script): number | undefined {
  // The address may hold a port, as in blob:http://localhost:3000/1f-2a:78:12, so the line is the last number but one.
  for (const m of stack.matchAll(/(?:blob:[^\s)]*?|\[worker eval\]|eval-code):(\d+):\d+(?=[\s),]|$)/g)) { const n = Number(m[1]) - s.offset; if (n >= 1 && n <= s.lines) return n; }
  return undefined;
}
export const show = (v: unknown): string => {
  if (v === undefined) return "undefined";
  if (Array.isArray(v)) return `[${v.map(show).join(", ")}]`;
  if (v && typeof v === "object") { const k = Object.keys(v); return k.length ? `{ ${k.map((x) => `${/^[A-Za-z_$][\w$]*$/.test(x) ? x : JSON.stringify(x)}: ${show((v as Record<string, unknown>)[x])}`).join(", ")} }` : "{}"; }
  return JSON.stringify(v);
};
