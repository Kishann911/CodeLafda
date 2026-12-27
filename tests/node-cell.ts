import { Worker } from "node:worker_threads";
import type { Spawn } from "../game/challenges/run";

/** The same script as in the browser, inside a Node worker. The shim stays on the first line, so line numbers match. */
const SHIM = `globalThis.self = globalThis; globalThis.postMessage = ((p) => (m) => p.postMessage(m))(require("node:worker_threads").parentPort); `;
export const inNode: Spawn = (source, on) => {
  const w = new Worker(SHIM + source, { eval: true });
  w.on("message", on.message);
  w.on("error", (e: Error) => { const m = /\[worker eval\]:(\d+)/.exec(e.stack ?? ""); on.crash(`${e.name}: ${e.message}`, m ? Number(m[1]) : undefined); });
  return { kill() { w.removeAllListeners(); w.on("error", () => {}); void w.terminate(); } };
};
