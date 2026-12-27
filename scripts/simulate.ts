/**
 * Plays many matches in Node, as fast as it can, and reports how the game behaves.
 *
 *   npm run simulate                        a quick look, about a minute
 *   npm run simulate -- --matches 60        more matches for every setting, for tuning
 *   npm run simulate -- --only staff        one difficulty
 *   npm run simulate -- --who engineer      a scripted human engineer (or mole) through the public commands
 *
 * The work is split over three processes by seed. Exit code 1 when an invariant broke or a match did not end.
 */
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { RULES, type Difficulty, type Role } from "../game/contract";
import { FLOOR, SOLIDS } from "../game/map";
import { Match } from "../game/sim/match";
import { Encoder } from "../game/sim/wire";
import { BALANCE, SKILL } from "../game/sim/world";
import { ScriptedPlayer } from "./player";

export type Who = "bots" | Role;
export interface Setup { difficulty: Difficulty; seats: number; moles: 1 | 2; who: Who; minutes?: number }
export interface Result {
  winner?: Role; why?: string; seconds: number; shift: number; release: number; standups: number; bells: number; fired: number; firedMoles: number; votes: number; goodVotes: number;
  revokes: number; seen: number; stuck: number; ticks: number; ms: number; worstMs: number; problems: string[]; lines: number; night: number;
}
const DT = RULES.tick, look = { skin: 0, hair: 0, hairStyle: 0, top: 0, bottom: 0, build: 0, glasses: false };

/** One match from start to end, watched for things that must never happen. */
export function play(seed: number, o: Setup): Result {
  const human = o.who !== "bots", problems: string[] = [];
  const m = new Match({ seed, mode: human ? "solo" : "online", settings: { seats: o.seats, moles: o.moles, difficulty: o.difficulty, ...(o.minutes ? { matchMinutes: o.minutes } : {}), ...(human ? { rolePreference: o.who as Role } : {}) }, people: human ? [{ id: "me", name: "Tester", look }] : [] });
  const player = human ? new ScriptedPlayer((c) => { m.command("me", c); }, seed + 7) : undefined;
  const r: Result = { seconds: 0, shift: 0, release: 0, standups: 0, bells: 0, fired: 0, firedMoles: 0, votes: 0, goodVotes: 0, revokes: 0, seen: 0, stuck: 0, ticks: 0, ms: 0, worstMs: 0, problems, lines: 0, night: 0 };
  const bad = (text: string) => { if (problems.length < 8) problems.push(`seed ${seed} at ${m.now.toFixed(0)} s: ${text}`); };
  let phase = m.phase, lastLine = -9, linesRead = 0, counted = false;
  try {
    m.start();
    while (m.phase !== "over" && m.now < 5400) {
      const t0 = performance.now();
      m.tick(DT);
      const ms = performance.now() - t0;
      r.ticks++; r.ms += ms; if (ms > r.worstMs) r.worstMs = ms;
      if (player) {
        for (const e of m.drainEventsFor("me")) player.event(e);
        const s = m.snapshotFor("me")!;
        player.step(s, DT);
        if (r.ticks % 12 === 0 && s.phase !== "over") for (const p of s.people) if (p.role === "mole" && p.id !== "me" && s.me.role === "engineer" && p.status !== "fired") bad(`the snapshot gave away that ${p.name} is a mole`);
      }
      const w = m.inspect();
      if (m.phase !== phase) {
        phase = m.phase; counted = false;
        if (phase === "standup") { r.standups++; if (w.meeting!.reason === "bell") r.bells++; linesRead = 0; lastLine = -9; }
      }
      if (w.meeting && w.meeting.lines.length > linesRead) for (const l of w.meeting.lines.slice(linesRead)) {
        linesRead++; r.lines++;
        if (l.speakerId === "me") { lastLine = -9; continue; }
        if (l.at - lastLine < 2.15) bad(`two lines within ${(l.at - lastLine).toFixed(2)} s`);
        if (/\{\w+\}|undefined|NaN|  /.test(l.text) || l.text.length > 170) bad(`odd line: ${l.text}`);
        lastLine = l.at;
      }
      if (phase === "verdict" && !counted) {
        counted = true;
        const role = new Map(w.people.map((p) => [p.id, p.role]));
        if (w.meeting!.firedId) { r.fired++; if (w.meeting!.firedRole === "mole") r.firedMoles++; }
        for (const [id, v] of Object.entries(w.meeting!.votes!)) if (role.get(id) === "engineer" && v) { r.votes++; if (role.get(v) === "mole") r.goodVotes++; }
      }
      if (phase === "shift" && r.ticks % 6 === 0) for (const p of w.people) {
        if (!(p.x > 0.2 && p.z > 0.2 && p.x < FLOOR.width - 0.2 && p.z < FLOOR.depth - 0.2)) bad(`${p.name} left the building at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        else if (SOLIDS.some((b) => p.x > b.x0 - 0.12 && p.x < b.x1 + 0.12 && p.z > b.z0 - 0.12 && p.z < b.z1 + 0.12)) bad(`${p.name} is inside furniture at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
      }
    }
  } catch (e) { bad(`exception ${(e as Error).stack?.split("\n").slice(0, 4).join(" | ")}`); }
  const w = m.inspect();
  r.winner = m.winner?.side; r.why = m.winner?.why; r.seconds = m.now; r.release = m.release; r.night = m.night;
  r.shift = w.shifts.reduce((a, [f, t]) => a + (t ?? m.now) - f, 0);
  r.revokes = w.timeline.filter((e) => e.text.includes("revoked")).length;
  r.stuck = Math.max(...w.people.filter((p) => p.id !== "me").map((p) => p.brain.worstStuck));
  if (!m.winner) bad("the match never ended");
  if (r.stuck > 4) bad(`a bot stood still for ${r.stuck.toFixed(1)} s while it wanted to walk`);
  return r;
}

const SETS: [number, 1 | 2][] = [[5, 1], [6, 1], [8, 1], [8, 2], [10, 1], [10, 2]];
const LEVELS: Difficulty[] = ["intern", "senior", "staff"];
interface Job { setups: { o: Setup; seeds: number[] }[]; set: string[] }
/** For tuning: --set staff.recall=0.6,cooldown.8=1.1,twoMoles=1.5 */
function applySettings(list: readonly string[]): void {
  for (const item of list) {
    const [path, value] = item.split("="), [a, b] = path.split("."), root = (a in SKILL ? SKILL : BALANCE) as unknown as Record<string, Record<string, number>>;
    if (b) root[a][b] = Number(value); else (root as unknown as Record<string, number>)[a] = Number(value);
  }
}

function report(all: { o: Setup; r: Result }[]): boolean {
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), pct = (a: number, b: number) => `${b ? Math.round((a / b) * 100) : 0}%`;
  const row = (name: string, l: Result[]) => {
    const n = l.length, won = l.filter((r) => r.winner === "engineer").length, why = (w: string) => pct(l.filter((r) => r.why === w).length, n);
    const mins = l.map((r) => r.seconds / 60).sort((a, b) => a - b);
    return { setting: name, matches: n, "engineers win": pct(won, n), release: why("release"), found: why("moles-found"), dawn: why("dawn"), few: why("outnumbered"), heat: why("overheat"), minutes: `${mean(mins).toFixed(1)} (${mins[0]?.toFixed(0)}-${mins[n - 1]?.toFixed(0)})`, "bar at end": pct(mean(l.map((r) => r.release)), 1), standups: mean(l.map((r) => r.standups)).toFixed(1), bells: mean(l.map((r) => r.bells)).toFixed(1), "right firings": pct(l.reduce((a, r) => a + r.firedMoles, 0), l.reduce((a, r) => a + r.fired, 0)), "right votes": pct(l.reduce((a, r) => a + r.goodVotes, 0), l.reduce((a, r) => a + r.votes, 0)), revokes: mean(l.map((r) => r.revokes)).toFixed(1), "worst stuck": `${Math.max(...l.map((r) => r.stuck)).toFixed(1)} s` };
  };
  const rows = [];
  for (const who of ["bots", "engineer", "mole"] as Who[]) for (const d of LEVELS) {
    const own = all.filter((x) => x.o.who === who && x.o.difficulty === d);
    if (!own.length) continue;
    for (const [seats, moles] of SETS) { const l = own.filter((x) => x.o.seats === seats && x.o.moles === moles).map((x) => x.r); if (l.length) rows.push(row(`${who === "bots" ? "" : `human ${who}, `}${d} ${seats}/${moles}`, l)); }
    rows.push(row(`${who === "bots" ? "" : `human ${who}, `}${d} ALL`, own.map((x) => x.r)));
  }
  console.table(Object.fromEntries(rows.map(({ setting, ...rest }) => [setting, rest])));
  const l = all.map((x) => x.r), ticks = l.reduce((a, r) => a + r.ticks, 0);
  console.log(`${l.length} matches, ${ticks} ticks, ${(l.reduce((a, r) => a + r.ms, 0) / ticks).toFixed(3)} ms per tick on average, slowest single tick ${Math.max(...l.map((r) => r.worstMs)).toFixed(1)} ms`);
  const problems = l.flatMap((r) => r.problems);
  console.log(problems.length ? `${problems.length} PROBLEMS\n  ${problems.slice(0, 25).join("\n  ")}` : "No exceptions, no broken rules, every match ended.");
  return !problems.length;
}

/** What ten connected people cost: the tick, ten snapshots and ten encoded messages. */
export function measureTen(): { tick: number; publish: number; bytes: number } {
  const m = new Match({ seed: 11, mode: "online", settings: { seats: 10, moles: 2 }, people: Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, look })) });
  m.start();
  for (let i = 0; i < 10; i++) m.setConnected(`p${i}`, false); // bots walk, and we still build what each person would be sent
  const enc = Array.from({ length: 10 }, () => new Encoder());
  let tick = 0, publish = 0, bytes = 0, n = 0;
  for (let i = 0; i < 12 * 240 && m.phase !== "over"; i++) {
    const a = performance.now(); m.tick(DT); const b = performance.now();
    enc.forEach((e, j) => { m.drainEventsFor(`p${j}`); bytes += JSON.stringify(e.encode(m.snapshotFor(`p${j}`)!)).length; });
    const c = performance.now();
    if (i > 240) { tick += b - a; publish += c - b; n++; } else bytes = 0;
  }
  return { tick: tick / n, publish: publish / n, bytes: bytes / n / 10 };
}

function main(): void {
  if (process.send) {
    process.on("message", (job: Job) => {
      applySettings(job.set);
      for (const { o, seeds } of job.setups) for (const seed of seeds) process.send!({ o, r: play(seed, o) });
      process.send!("done", () => process.exit(0));
    });
    return;
  }
  const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const matches = Number(arg("matches") ?? 12), only = arg("only"), who = arg("who") as Who | undefined, base = Number(arg("seed") ?? 1000), procs = Math.min(3, Number(arg("procs") ?? 3)), sets = arg("seats") ? SETS.filter(([s]) => String(s) === arg("seats")) : SETS;
  const setups: Setup[] = [], set = arg("set")?.split(",") ?? [];
  for (const w of who ? [who] : (["bots", "engineer", "mole"] as Who[])) for (const difficulty of LEVELS) for (const [seats, moles] of sets) {
    if (only && only !== difficulty) continue;
    // The scripted human plays the usual table sizes only.
    if (!who && w !== "bots" && !(seats === 8 || seats === 6)) continue;
    setups.push({ difficulty, seats, moles, who: w });
  }
  const started = Date.now(), all: { o: Setup; r: Result }[] = [];
  let open = procs;
  for (let p = 0; p < procs; p++) {
    const child = fork(fileURLToPath(import.meta.url), [], { execArgv: process.execArgv });
    child.on("message", (x: { o: Setup; r: Result } | "done") => { if (x !== "done") all.push(x); });
    child.on("exit", (code) => {
      if (code) { console.error(`a worker stopped with code ${code}`); process.exitCode = 1; }
      if (--open) return;
      const fine = report(all), ten = measureTen();
      console.log(`Ten connected people: ${ten.tick.toFixed(3)} ms per tick, ${ten.publish.toFixed(3)} ms to build and encode ten snapshots, ${ten.bytes.toFixed(0)} bytes per person per update.`);
      console.log(`Took ${((Date.now() - started) / 1000).toFixed(0)} s.`);
      if (!fine || all.length !== setups.length * matches) process.exitCode = 1;
    });
    child.send({ set, setups: setups.map((o, i) => ({ o, seeds: Array.from({ length: matches }, (_, k) => base + i * 1000 + k).filter((_, k) => k % procs === p) })) } satisfies Job);
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
