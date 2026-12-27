/**
 * Starts the real room server on this computer, connects real clients to it, and checks what has to hold: seats, host
 * rights, reconnecting, bots taking over, cheats, floods, secrets, and one complete match. Nothing is deployed.
 *
 *   npx tsx scripts/check-room.ts            about two minutes
 *   npx tsx scripts/check-room.ts --verbose  with the server's own output
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { connect, createServer, type Server as TcpServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Command, GameEvent, LinkState, Snapshot } from "../game/contract";
import { joinRoom, newRoomCode } from "../game/online";
import { CLOSE, Decoder, type ToClient } from "../game/sim/wire";
import { ScriptedPlayer } from "./player";

const PORT = 1999, PROXY = 1998, SITE = "https://codelafda.example", SPEED = 4;
const verbose = process.argv.includes("--verbose");
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const LOOK = { skin: 1, hair: 1, hairStyle: 1, top: 1, bottom: 1, build: 1, glasses: false };

// Browsers send the address of the site along. Node does not, so add it here.
const NodeSocket = globalThis.WebSocket;
const socketFrom = (origin: string) => class extends NodeSocket {
  constructor(url: string | URL, protocols?: string | string[]) { super(url, { protocols: protocols ?? [], headers: { origin } } as unknown as string[]); }
};
globalThis.WebSocket = socketFrom(SITE);

// ---- results -------------------------------------------------------------------------------------------------------

let failed = 0, passed = 0;
function check(name: string, ok: boolean, detail = ""): boolean {
  if (ok) passed++; else failed++;
  console.log(`${ok ? "  ok  " : " FAIL "} ${name}${detail ? `  (${detail})` : ""}`);
  return ok;
}
async function until(what: () => boolean, ms: number): Promise<boolean> { const end = Date.now() + ms; while (Date.now() < end) { if (what()) return true; await wait(25); } return what(); }

/** One client on a bare socket, so that it can also misbehave. */
class Client {
  snap: Snapshot | undefined; events: GameEvent[] = []; selfId = ""; token: string | undefined; code = 0; reason = ""; bytes = 0; messages = 0; leaks: string[] = [];
  private decoder = new Decoder(); private socket: WebSocket; private logs = new Map<number, (v: unknown[]) => void>(); private asked = 0;
  onSnap?: (s: Snapshot) => void; onEvent?: (e: GameEvent) => void;
  constructor(readonly room: string, readonly name: string, token?: string, hello = true, port = PORT) {
    this.token = token;
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/parties/office/${room.toLowerCase()}`);
    this.socket.addEventListener("open", () => { if (hello) this.raw(JSON.stringify({ t: "hello", name, look: LOOK, ...(token ? { token } : {}) })); });
    this.socket.addEventListener("message", (ev) => this.read(String(ev.data)));
    this.socket.addEventListener("close", (ev) => { this.code = ev.code; this.reason = ev.reason; });
    this.socket.addEventListener("error", () => { this.code ||= 1006; });
  }
  private read(data: string): void {
    this.bytes += data.length; this.messages++;
    const m = JSON.parse(data) as ToClient;
    if (m.t === "welcome") { this.selfId = m.selfId; this.token = m.token; }
    else if (m.t === "e") for (const e of m.e as GameEvent[]) { this.events.push(e); this.onEvent?.(e); }
    else if (m.t === "log") { this.logs.get(m.id)?.(m.entries); this.logs.delete(m.id); }
    else { const s = this.decoder.apply(m.w); if (s) { this.snap = s; this.inspect(s); this.onSnap?.(s); } }
  }
  /** What a cheater would look for in the data. */
  private inspect(s: Snapshot): void {
    if (s.phase === "over" || s.phase === "lobby") return;
    const say = (t: string) => { if (this.leaks.length < 5) this.leaks.push(`${s.phase}: ${t}`); };
    if (s.truth) say("the truth before the end");
    const known = s.me.role === "mole";
    for (const p of s.people) {
      if (p.role && p.id !== s.selfId && p.status !== "fired" && !(known && p.role === "mole")) say(`role of ${p.name}`);
      if (p.hidden && (p.x > -50 || p.stationId)) say(`place of ${p.name}, who is out of sight`);
    }
    if (s.meeting?.votes && s.phase !== "verdict") say("votes before the verdict");
    if (!known && (s.me.revokeReadyAt !== undefined || s.me.sabotageReadyAt !== undefined)) say("mole tools for an engineer");
  }
  raw(data: string | Uint8Array<ArrayBuffer>): void { if (this.socket.readyState === NodeSocket.OPEN) this.socket.send(data); }
  send(c: Command): void { this.raw(JSON.stringify({ t: "c", c })); }
  log(which: "badge" | "git"): Promise<unknown[]> { const id = ++this.asked; return new Promise((r) => { this.logs.set(id, r); this.raw(JSON.stringify({ t: "log", id, which })); setTimeout(() => r(["no answer"]), 2000); }); }
  get me() { return this.snap?.people.find((p) => p.id === this.selfId); }
  person(id: string) { return this.snap?.people.find((p) => p.id === id); }
  ready(ms = 8000): Promise<boolean> { return until(() => !!this.snap || !!this.code, ms); }
  leave(): void { this.socket.close(); }
}

/** A line to the server that can be cut, like a train going into a tunnel. */
class Tunnel {
  private server: TcpServer; private pairs = new Set<[Socket, Socket]>(); open = true;
  constructor() {
    this.server = createServer((a) => {
      if (!this.open) { a.destroy(); return; }
      const b = connect(PORT, "127.0.0.1"), pair: [Socket, Socket] = [a, b], end = () => { a.destroy(); b.destroy(); this.pairs.delete(pair); };
      this.pairs.add(pair); a.pipe(b); b.pipe(a);
      for (const s of pair) { s.on("error", end); s.on("close", end); }
    }).listen(PROXY, "127.0.0.1");
  }
  cut(): void { this.open = false; for (const [a, b] of [...this.pairs]) { a.destroy(); b.destroy(); } }
  close(): void { this.cut(); this.server.close(); }
}

// ---- the checks. Each has its own room, so they run at the same time ------------------------------------------------

async function lobby(): Promise<void> {
  const room = newRoomCode(), a = new Client(room, "Asha"), first = await a.ready();
  const b = new Client(room, "  <b>Bilal</b>\u0000 with a very very long name  "); await b.ready();
  const c = new Client(room, "Asha"); await c.ready();
  await until(() => a.snap?.people.length === 3, 3000);
  check("lobby: three people see each other", first && a.snap?.phase === "lobby" && [a, b, c].every((x) => x.snap?.people.length === 3));
  check("lobby: the first one is the host", [a, b, c].every((x) => x.snap?.hostId === a.selfId));
  const names = a.snap?.people.map((p) => p.name) ?? [];
  check("lobby: names are cleaned and different", names.every((n) => n.length > 0 && n.length <= 18 && !/[<>\u0000]/.test(n)) && new Set(names).size === 3, names.join(" / "));
  b.send({ type: "settings", settings: { seats: 5 } }); b.send({ type: "start" }); b.send({ type: "kick", personId: a.selfId }); await wait(500);
  check("lobby: only the host may change settings, start or kick", a.snap?.phase === "lobby" && a.snap.settings.seats !== 5 && !a.code);
  a.send({ type: "settings", settings: { seats: 6, moles: 1, difficulty: "intern", noCode: true, matchMinutes: 1e9 } });
  await until(() => b.snap?.settings.seats === 6, 2000);
  check("lobby: settings reach everybody and stay in range", b.snap?.settings.seats === 6 && b.snap.settings.noCode && b.snap.settings.matchMinutes < 60, JSON.stringify(b.snap?.settings));
  c.send({ type: "ready", ready: true });
  check("lobby: ready is shown", await until(() => !!a.person(c.selfId)?.ready, 2000));
  a.send({ type: "kick", personId: c.selfId });
  check("lobby: a kicked person is told so", await until(() => c.code === CLOSE.kicked, 2000) && await until(() => b.snap?.people.length === 2, 2000), c.reason);
  a.leave();
  check("lobby: the next person becomes host", await until(() => b.snap?.hostId === b.selfId, 12_000));
  b.leave(); await wait(18_000);
  const d = new Client(room, "Devika", b.token); await d.ready();
  check("lobby: an empty room is forgotten", d.snap?.people.length === 1 && d.selfId !== b.selfId && d.snap.hostId === d.selfId);
  d.leave();
}

async function door(): Promise<void> {
  const health = await fetch(`http://127.0.0.1:${PORT}/health`);
  check("door: the health page answers", health.ok);
  const plain = await fetch(`http://127.0.0.1:${PORT}/parties/office/abcde`);
  check("door: a room does not speak plain HTTP", plain.status === 426 || plain.status === 403, String(plain.status));
  const wrong = new Client("ab1", "X"), odd = new Client("toolongroom", "X"); await wait(1000);
  check("door: a wrong room code is refused", !!wrong.code && !!odd.code && !wrong.snap);
  const Other = socketFrom("https://evil.example"), foreign = new Other(`ws://127.0.0.1:${PORT}/parties/office/abcde`);
  const shut = await new Promise<boolean>((r) => { foreign.addEventListener("open", () => r(false)); foreign.addEventListener("error", () => r(true)); setTimeout(() => r(false), 4000); });
  check("door: another website cannot open rooms when ALLOWED_ORIGINS is set", shut);
  const room = newRoomCode(), all = Array.from({ length: 11 }, (_, i) => new Client(room, `P${i}`));
  await Promise.all(all.map((x) => x.ready())); await wait(800);
  const inside = all.filter((x) => x.snap && !x.code).length;
  check("door: ten people fit, the eleventh is told the room is full", inside === 10 && all.some((x) => x.code === CLOSE.full), `${inside} inside`);
  for (const x of all) x.leave();
}

async function shift(tunnel: Tunnel): Promise<void> {
  const room = newRoomCode(), a = new Client(room, "Asha"); await a.ready();
  const b = new Client(room, "Bilal"), c = new Client(room, "Chitra"); await b.ready(); await c.ready();
  // The game's own online session, through the line that can be cut.
  const states: LinkState[] = []; let own: Snapshot | undefined; const s = joinRoom({ room, name: "Dev", look: LOOK, host: `127.0.0.1:${PROXY}` });
  s.onSnapshot((x) => { own = x; }); s.onLink((l) => states.push(l));
  check("session: joinRoom connects and gets a seat", await until(() => s.link === "open" && !!own, 8000) && own!.people.some((p) => p.id === s.selfId));
  a.send({ type: "settings", settings: { seats: 10, moles: 1, difficulty: "senior", noCode: false } }); await wait(300);
  b.send({ type: "start" }); await wait(400);
  check("start: only the host can start", a.snap?.phase === "lobby");
  b.send({ type: "ready", ready: true }); c.send({ type: "ready", ready: true });
  check("start: the host sees who is ready", await until(() => a.snap!.people.filter((p) => p.ready).length === 2, 2000));
  a.send({ type: "start" }); // the fourth person is not ready, and does not hold up the others
  check("start: bots fill the empty seats", await until(() => a.snap?.phase === "briefing" && a.snap.people.length === 10, 3000) && a.snap!.people.filter((p) => p.bot).length === 6);
  const late = new Client(room, "Late"); await until(() => !!late.code, 3000);
  check("start: a late visitor is refused with a reason", late.code === CLOSE.started, late.reason);
  await until(() => a.snap?.phase === "shift", 9000);

  // A client that lies about its position.
  const start = { x: b.me!.x, z: b.me!.z };
  b.send({ type: "move", x: start.x + 12, z: start.z - 10, yaw: 0, pose: "run" });
  const back = await until(() => b.events.some((e) => e.type === "correction"), 2000), e = b.events.find((q) => q.type === "correction");
  check("cheat: a jump across the office is refused", back && e?.type === "correction" && Math.hypot(e.x - start.x, e.z - start.z) < 1.5 && Math.hypot(b.me!.x - start.x, b.me!.z - start.z) < 1.5);
  // Slightly too fast for a long time: small steps, each of them harmless alone.
  const far = { x: b.me!.x, z: b.me!.z }; let px = far.x; const t0 = Date.now();
  for (let i = 0; i < 30; i++) { px += 0.9 * Math.sign(24 - far.x || 1); b.send({ type: "move", x: px, z: far.z, yaw: 0, pose: "run" }); await wait(66); }
  const secs = (Date.now() - t0) / 1000, moved = Math.hypot(b.me!.x - far.x, b.me!.z - far.z);
  check("cheat: small steps at three times running speed do not add up", moved < 4.2 * SPEED * secs * 1.35 + 1.5, `${moved.toFixed(1)} m in ${secs.toFixed(1)} s`);
  for (const bad of [{ x: NaN, z: 1 }, { x: 1e308, z: -1e308 }, { x: "1", z: null }, {}]) b.raw(JSON.stringify({ t: "c", c: { type: "move", yaw: 0, pose: "walk", ...bad } }));
  const logs = await b.log("badge");
  check("cheat: the badge log is empty when you are not at the desk", Array.isArray(logs) && logs.length === 0);

  // Leaving and coming back to the same seat.
  const was = { id: c.selfId, token: c.token!, tickets: c.snap!.tickets.map((t) => t.id).join(), role: c.snap!.me.role, x: c.me!.x, z: c.me!.z };
  c.leave();
  check("reconnect: others see that somebody is gone", await until(() => a.person(was.id)?.connected === false, 3000));
  const watch = new Set<string>(); const track = () => { const p = a.person(was.id); if (p && !p.hidden) watch.add(`${p.x.toFixed(0)},${p.z.toFixed(0)}`); };
  for (let i = 0; i < 100 && a.snap?.phase === "shift"; i++) { track(); await wait(100); }
  const c2 = new Client(room, "Somebody else", was.token); await c2.ready();
  const there = c2.me!, dist = Math.hypot(there.x - was.x, there.z - was.z);
  check("reconnect: same seat, same name, same role, same tickets", c2.selfId === was.id && there.name === "Chitra" && c2.snap!.me.role === was.role && c2.snap!.tickets.map((t) => t.id).join() === was.tickets);
  check("takeover: a bot walked for them meanwhile", dist > 1.5 || c2.snap!.tickets.some((t) => t.done), `${dist.toFixed(1)} m further`);
  check("reconnect: others see them back", await until(() => a.person(was.id)?.connected === true, 3000));
  const held = { x: c2.me!.x, z: c2.me!.z, phase: c2.snap!.phase }; await wait(1500);
  check("takeover: the bot lets go at once", c2.snap!.phase !== held.phase || Math.hypot(c2.me!.x - held.x, c2.me!.z - held.z) < 0.7, `${Math.hypot(c2.me!.x - held.x, c2.me!.z - held.z).toFixed(2)} m`);
  const c3 = new Client(room, "Tab two", was.token); await c3.ready();
  check("reconnect: a second tab takes the seat over from the first", c3.selfId === was.id && await until(() => c2.code === CLOSE.elsewhere, 2000), c2.reason);
  const thief = new Client(room, "Thief", was.token.slice(0, -1) + (was.token.endsWith("0") ? "1" : "0")); await until(() => !!thief.code, 3000);
  check("reconnect: a wrong token gets nothing", thief.code === CLOSE.started && !thief.snap);

  // The line drops, and the game's own client comes back by itself.
  const seat = s.selfId; tunnel.cut();
  const noticed = await until(() => s.link === "reconnecting", 5000); await wait(1500); tunnel.open = true;
  const returned = await until(() => s.link === "open", 15_000);
  check("session: a lost line comes back by itself, to the same seat", noticed && returned && s.selfId === seat && own!.selfId === seat, states.join(" > "));
  s.close();

  // Garbage, giants and floods.
  const junk = ["", "null", "[]", "{", '"x"', "1e999", '{"t":"c"}', '{"t":"c","c":null}', '{"t":"c","c":{"type":"__proto__"}}', '{"t":"c","c":{"type":"say","text":{"toString":1}}}', '{"t":"c","c":{"type":"say","claim":{"kind":"saw","personId":["a"],"room":{},"at":"x"}}}', '{"t":"log","id":"1","which":7}', '{"t":"hello","name":5,"look":7,"token":{}}', '{"t":"c","c":{"type":"settings","settings":{"seats":"9","moles":-1}}}', '{"t":"c","c":{"type":"vote","targetId":{"a":1}}}', '{"t":"c","c":{"type":"use","stationId":"constructor"}}'];
  for (const j of junk) b.raw(j);
  b.raw(new Uint8Array(200)); b.raw(JSON.stringify({ t: "c", c: { type: "say", text: "x".repeat(20_000) } })); await wait(500);
  const now = a.snap!.now;
  check("abuse: garbage and giant messages change nothing", await until(() => a.snap!.now > now + 0.5, 3000) && !b.code);
  const before = a.messages, t1 = Date.now();
  for (let i = 0; i < 3000 && !b.code; i++) { b.send({ type: "ready", ready: i % 2 === 0 }); if (i % 100 === 0) await wait(5); }
  const thrown = await until(() => b.code === CLOSE.abuse, 4000);
  check("abuse: a flood is cut off, and the others keep their pace", thrown && (a.messages - before) / ((Date.now() - t1) / 1000) < 60, b.reason);
  check("secrets: nothing leaked to anybody", [a, b, c, c2, c3].every((x) => !x.leaks.length), [a, b, c, c2, c3].flatMap((x) => x.leaks).join("; ") || "roles, votes, hidden places, mole tools");
  for (const x of [a, c3]) x.leave();
}

/** Two scripted people and bots play until somebody wins, on the real server at four times the speed. */
async function whole(): Promise<void> {
  const room = newRoomCode(), people = [new Client(room, "Esha")]; await people[0].ready();
  people.push(new Client(room, "Farhan")); await people[1].ready();
  people[0].send({ type: "settings", settings: { seats: 6, moles: 1, difficulty: "intern", matchMinutes: 8 } }); await wait(300);
  const phases: string[] = []; let lines = 0, corrections = 0;
  people.forEach((p, i) => {
    const player = new ScriptedPlayer((c) => p.send(c), 41 + i); let last: number | undefined;
    p.onEvent = (e) => { if (e.type === "correction") corrections++; if (e.type === "line" && !i) lines++; player.event(e); };
    p.onSnap = (s) => { if (!i && phases.at(-1) !== s.phase) phases.push(s.phase); if (s.phase === "lobby" || s.phase === "over") { last = s.now; return; } const dt = s.now - (last ?? s.now); last = s.now; if (dt > 0) player.step(s, dt); };
  });
  people[1].send({ type: "ready", ready: true }); await until(() => !!people[0].person(people[1].selfId)?.ready, 2000); people[0].send({ type: "start" });
  const t0 = Date.now(), done = await until(() => people.every((p) => p.snap?.phase === "over"), 165_000), secs = (Date.now() - t0) / 1000, s = people[0].snap!;
  check("match: played to the end on the real server", done && !!s.winner, s.winner ? `${s.winner.side} won by ${s.winner.why}, ${(s.now / 60).toFixed(1)} match minutes, ${lines} lines spoken` : `still in ${s.phase}`);
  check("match: standup, vote and verdict happened", ["standup", "vote", "verdict"].every((p) => phases.includes(p)) || s.winner?.why === "release" || s.winner?.why === "outnumbered", phases.join(" > "));
  check("match: honest players are not pulled back", corrections <= 6, `${corrections} corrections in ${secs.toFixed(0)} s at ${SPEED} times the speed`);
  check("match: the truth is shown at the end", !!s.truth && Object.keys(s.truth.roles).length === 6 && s.truth.timeline.length > 0);
  check("match: nothing leaked on the way", people.every((p) => !p.leaks.length), people.flatMap((p) => p.leaks).join("; "));
  const rate = people.map((p) => p.bytes / 1024 / secs);
  console.log(`       traffic: ${rate.map((r) => r.toFixed(1)).join(" and ")} kB a second per person, ${(people[0].messages / secs).toFixed(0)} messages a second, ${(people[0].bytes / people[0].messages).toFixed(0)} bytes each`);
  people[0].send({ type: "again" });
  check("match: the host can go back to the lobby for another one", await until(() => people.every((p) => p.snap?.phase === "lobby"), 4000) && people[1].snap!.people.filter((p) => !p.bot).length === 2);
  for (const p of people) p.leave();
}

// ---- run -----------------------------------------------------------------------------------------------------------

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "lafda-room-")); let server: ChildProcess | undefined, tunnel: Tunnel | undefined, out = "";
  const stop = () => { tunnel?.close(); if (server?.pid && server.exitCode === null) { try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); } } };
  for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stop(); process.exit(1); });
  try {
    server = spawn("npx", ["wrangler", "dev", "-c", "party/wrangler.jsonc", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", home, "--var", `ALLOWED_ORIGINS:${SITE}`, "--var", `TEST_SPEED:${SPEED}`, "--show-interactive-dev-session=false"], { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
    const keep = (d: Buffer) => { out += d; if (verbose) process.stdout.write(d); }; server.stdout!.on("data", keep); server.stderr!.on("data", keep);
    let up = false; const t0 = Date.now();
    while (!up && Date.now() - t0 < 60_000 && server.exitCode === null) { try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { await wait(300); } }
    if (!check("server: starts", up, `${((Date.now() - t0) / 1000).toFixed(1)} s`)) { console.log(out.slice(-3000)); return; }
    tunnel = new Tunnel();
    const jobs = { lobby: lobby(), door: door(), shift: shift(tunnel), match: whole() };
    for (const [name, r] of Object.entries(await Promise.allSettled(Object.values(jobs)).then((l) => Object.fromEntries(Object.keys(jobs).map((k, i) => [k, l[i]]))))) if (r.status === "rejected") check(`${name}: ran without an error`, false, String((r.reason as Error)?.stack ?? r.reason));
    const errors = out.split("\n").filter((l) => /\b(error|uncaught|exception)\b/i.test(l) && !/ 4\d\d /.test(l));
    check("server: no errors in its output", !errors.length, errors.slice(0, 3).join(" | "));
  } finally { stop(); await wait(800); if (server?.pid) { try { process.kill(-server.pid, "SIGKILL"); } catch { /* already gone */ } } rmSync(home, { recursive: true, force: true }); }
}
void main().then(() => { console.log(`\n${passed} passed, ${failed} failed.`); process.exit(failed ? 1 : 0); });
