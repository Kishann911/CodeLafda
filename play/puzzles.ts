/** The hands-on tickets. Each is made from the ticket's seed, so it is the same after a reload, and each knows when it is solved. */
import { rng } from "../world/build/mesh";

const shuffle = <T,>(r: () => number, a: readonly T[]): T[] => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
/** Seeds that are close together must still give different puzzles. */
const from = (seed: number) => { const r = rng((Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1) >>> 0) || 1); r(); r(); return r; };

// ---- patching: five cables, a printed list says which port each belongs in, one port is dead
export interface Patch { cables: { name: string; color: string }[]; ports: { label: string; dead: boolean }[]; /** Port number for each cable. */ goal: number[] }
const CABLES = [["uplink", "#e4572e"], ["db-1", "#2e86ab"], ["db-2", "#7fd1d9"], ["cache", "#f3a712"], ["queue", "#57a773"], ["search", "#a8577e"], ["cctv", "#d9d4c7"], ["wifi", "#c9d15a"]] as const;
export function makePatch(seed: number): Patch {
  const r = from(seed), cables = shuffle(r, CABLES).slice(0, 5).map(([name, color]) => ({ name, color })), dead = Math.floor(r() * 8), free = shuffle(r, [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => i !== dead));
  return { cables, ports: Array.from({ length: 8 }, (_, i) => ({ label: String(i + 1), dead: i === dead })), goal: cables.map((_, i) => free[i]) };
}
export const patchDone = (p: Patch, plugged: readonly (number | null)[]) => p.goal.every((g, i) => plugged[i] === g);

// ---- restarting: services that need each other, switched on in an order that works
export interface Boot { services: { id: string; name: string; needs: string[] }[] }
const SERVICES: readonly (readonly [string, string])[] = [["power", "Rack power"], ["net", "Network"], ["db", "Database"], ["replica", "Replica"], ["cache", "Cache"], ["queue", "Queue"], ["api", "API"], ["web", "Web"]];
const GENSET: readonly (readonly [string, string])[] = [["fuel", "Fuel valve"], ["pump", "Fuel pump"], ["cool", "Coolant loop"], ["glow", "Glow plugs"], ["start", "Starter"], ["sync", "Phase sync"], ["load", "Load switch"]];
export function makeBoot(seed: number, generator = false): Boot {
  const r = from(seed), all = generator ? GENSET : SERVICES, keep = all.filter((_, i) => i === 0 || i === all.length - 1), rest = shuffle(r, all.slice(1, -1)).slice(0, 4), order = all.filter((a) => keep.includes(a) || rest.includes(a));
  // Everything needs one or two things that come before it, so there is always an order, and never only by luck
  const services = order.map(([id, name], i) => { if (!i) return { id, name, needs: [] as string[] }; const first = order[Math.max(0, i - 1 - Math.floor(r() * 2))][0], needs = new Set<string>([first]); if (i > 2 && r() < 0.55) needs.add(order[Math.floor(r() * i)][0]); return { id, name, needs: [...needs] }; });
  return { services: shuffle(r, services) };
}
/** Whether a service may be switched on now. */
export const canBoot = (b: Boot, on: ReadonlySet<string>, id: string) => b.services.find((s) => s.id === id)?.needs.every((n) => on.has(n)) ?? false;

// ---- logs: follow one request to the line where it first went wrong
export interface LogLine { time: string; service: string; request: string; level: "info" | "warn" | "error"; text: string }
export interface Logs { request: string; lines: LogLine[]; answer: number; why: string }
const FLOW: [service: string, ok: string, bad: string, why: string][] = [
  ["gateway", "POST /checkout accepted", "tls handshake failed with upstream", "The gateway could not talk to the next service."],
  ["auth", "session verified", "token expired 3 h in the future", "The clock on the auth server is wrong."],
  ["cart", "cart loaded, 4 items", "quantity is NaN for sku 5512", "Somebody ordered NaN pressure cookers."],
  ["pricing", "coupon SUNRISE applied", "discount 140% is more than the price", "The coupon would have paid the customer."],
  ["inventory", "stock reserved", "lock wait timeout after 50000 ms", "Two carts fought over the last mixer grinder."],
  ["payments", "charge authorised", "bank answered 502 twice", "The bank is also having a night."],
  ["orders", "order row written", "duplicate key order_id", "The order was written twice."],
  ["notify", "sms queued", "queue is full, dropping message", "Nobody drained the SMS queue."],
];
const CHATTER = ["retrying in 200 ms", "cache miss", "slow query 812 ms", "gc pause 41 ms", "pool at 92%"];
export function makeLogs(seed: number): Logs {
  const r = from(seed), hex = () => Math.floor(r() * 0xffff).toString(16).padStart(4, "0"), ids: string[] = []; while (ids.length < 7) { const h = hex(); if (!ids.includes(h)) ids.push(h); }
  const request = ids[0], broken = 2 + Math.floor(r() * (FLOW.length - 3)); let ms = (2 * 3600 + 51 * 60 + Math.floor(r() * 400)) * 1000; const flows = ids.map((id, k) => ({ id, at: 0, stop: k === 0 ? broken : r() < 0.45 ? 1 + Math.floor(r() * (FLOW.length - 1)) : 99, tail: k === 0 ? 2 : 1 })), lines: LogLine[] = []; let answer = -1;
  const stamp = () => { ms += 3 + Math.floor(r() * 90); const s = Math.floor(ms / 1000), p = (n: number, w = 2) => String(n).padStart(w, "0"); return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}.${p(ms % 1000, 3)}`; };
  while (flows.some((f) => f.at < 98)) {
    const f = pick(r, flows.filter((q) => q.at < 98)), [service, ok, bad] = FLOW[Math.min(f.at, FLOW.length - 1)];
    if (f.at > f.stop) { if (f.tail-- <= 0) { f.at = 99; continue; } lines.push({ time: stamp(), service: "gateway", request: f.id, level: "error", text: f.tail ? "upstream returned 500" : "sent 500 to the customer" }); continue; } // what follows a failure is noise
    if (f.at >= FLOW.length) { f.at = 99; continue; }
    if (r() < 0.13) lines.push({ time: stamp(), service, request: f.id, level: "warn", text: pick(r, CHATTER) });
    if (f.at === f.stop) { if (f.id === request) answer = lines.length; lines.push({ time: stamp(), service, request: f.id, level: "error", text: bad }); } else lines.push({ time: stamp(), service, request: f.id, level: "info", text: ok });
    f.at++;
  }
  return { request, lines, answer, why: FLOW[broken][3] };
}

// ---- dials: keep a needle that will not sit still inside a band
export interface Dial { start: number; band: number; seconds: number; drift: (t: number) => number }
export function makeDial(seed: number): Dial {
  const r = from(seed), a = 0.1 + r() * 0.08, b = 0.05 + r() * 0.04, p = r() * 6, q = r() * 6, w = 0.55 + r() * 0.35;
  return { start: r() < 0.5 ? 0.12 + r() * 0.12 : 0.76 + r() * 0.12, band: 0.075, seconds: 6, drift: (t) => a * Math.sin(w * t + p) + b * Math.sin(w * 2.7 * t + q) - a * Math.sin(p) - b * Math.sin(q) };
}
/** One step of a dial: the needle follows the knob plus the drift, and time in the band adds up. Outside it, it drains. */
export function dialStep(d: Dial, s: { knob: number; needle: number; held: number; t: number }, dt: number): { knob: number; needle: number; held: number; t: number; inside: boolean } {
  const t = s.t + dt, want = Math.min(1, Math.max(0, s.knob + d.drift(t))), needle = s.needle + (want - s.needle) * Math.min(1, dt * 5), inside = Math.abs(needle - 0.5) <= d.band;
  return { knob: s.knob, needle, held: Math.min(d.seconds, Math.max(0, s.held + (inside ? dt : -dt * 0.8))), t, inside };
}

// ---- the breaker panel: reset what has tripped, then the main lever
export function makeBreaker(seed: number): { tripped: number[]; labels: string[] } { const r = from(seed); return { tripped: shuffle(r, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 3).sort(), labels: ["Servers", "Control", "Pantry", "Floor west", "Floor east", "QA", "Corridors", "South rooms"] }; }

/** Three replacement lines in a random but repeatable order. `right` is where the good one ended up. */
export function shuffleOptions(options: readonly [string, string, string], seed: number): { list: string[]; right: number } { const r = from(seed), list = shuffle(r, options); return { list, right: list.indexOf(options[0]) }; }
