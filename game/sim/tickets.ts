import { CHALLENGES } from "../challenges";
import type { Challenge, Difficulty, Settings, Ticket, TicketKind } from "../contract";
import { RULES } from "../contract";
import { STATIONS, type Station, type StationKind } from "../map";
import type { Rng } from "./rng";

/** Titles for the hands-on jobs, by station. Written the way a tired person would write a ticket at 3 am. */
const TITLES: Record<string, readonly string[]> = {
  "patch-server": ["Re-patch the core switch", "Move the uplink off the dead port"],
  "patch-qa": ["Reconnect the test phones", "Re-cable the device hub"],
  "patch-archive": ["Label and re-patch the old panel", "Bring the legacy line back up"],
  "boot-server": ["Restart the database rack in order", "Bring the replicas back, primary first"],
  "boot-power": ["Start the backup generator", "Cycle the generator controls"],
  "logs-noc": ["Find the failing line on the log wall", "Trace the 502s on the log wall"],
  "logs-lounge": ["Find out why the arcade box is spamming prod", "Read the arcade server's crash log"],
  "logs-qa": ["Find the crash in tonight's build", "Read the crash reports"],
  "dial-power": ["Steady the voltage", "Calm the voltage regulator"],
  "dial-pantry": ["Fix the coffee machine's pressure", "Coffee machine. It is urgent. Trust me."],
  "dial-terrace": ["Re-align the microwave dish", "Point the dish back at the data centre"],
};
const HANDS_ON = STATIONS.filter((s) => s.id in TITLES);
const TERMINALS = STATIONS.filter((s) => s.kind === "terminal");

/** Which desk owns which service, so that a payments bug is fixed at the payments desk when it is free. */
const DESK_OF: [RegExp, string][] = [
  [/pay|upi|wallet|refund|gst|invoice|tax/i, "t-payments"], [/search|catalog/i, "t-search"], [/cart|coupon|offer|checkout/i, "t-cart"],
  [/login|otp|auth|account/i, "t-login"], [/order|deliver|slot|inventory|warehouse/i, "t-orders"], [/notif|push|sms|email/i, "t-push"], [/rank|recommend|review|rating/i, "t-ranking"],
];
const deskFor = (c: Challenge) => DESK_OF.find(([re]) => re.test(c.service))?.[1] ?? "t-infra";

const id = (rng: Rng) => rng.int(0x7fffffff).toString(36).padStart(6, "0");

export interface TicketPlan { usage: Map<string, number>; usedChallenges: Map<string, number> }
export const newPlan = (): TicketPlan => ({ usage: new Map(), usedChallenges: new Map() });

function takeChallenge(rng: Rng, plan: TicketPlan, difficulty: Difficulty, not: readonly string[]): Challenge {
  const pool = CHALLENGES.filter((c) => c.difficulty === difficulty && !not.includes(c.id));
  const list = pool.length ? pool : CHALLENGES;
  const least = Math.min(...list.map((c) => plan.usedChallenges.get(c.id) ?? 0));
  const c = rng.pick(list.filter((q) => (plan.usedChallenges.get(q.id) ?? 0) === least));
  plan.usedChallenges.set(c.id, least + 1);
  return c;
}

function takeStation(rng: Rng, plan: TicketPlan, from: readonly Station[], not: ReadonlySet<string>, prefer?: string): Station {
  const open = from.filter((s) => !not.has(s.id)), list = open.length ? open : from;
  const s = rng.weighted(list, (q) => (q.id === prefer ? 3 : 1) / (1 + (plan.usage.get(q.id) ?? 0) * 2.5)) ?? list[0];
  plan.usage.set(s.id, (plan.usage.get(s.id) ?? 0) + 1);
  return s;
}

/** One person's list: some code, some hands-on, in different places so that everybody has to walk. */
export function makeTickets(rng: Rng, plan: TicketPlan, settings: Settings): Ticket[] {
  const out: Ticket[] = [], stations = new Set<string>(), rooms = new Map<string, number>();
  for (let i = 0; i < RULES.codeTicketsEach; i++) {
    const c = takeChallenge(rng, plan, settings.difficulty, out.map((t) => t.challengeId ?? ""));
    const s = takeStation(rng, plan, TERMINALS, stations, deskFor(c));
    stations.add(s.id); rooms.set(s.room, (rooms.get(s.room) ?? 0) + 1);
    out.push({ id: id(rng), kind: "terminal", stationId: s.id, title: c.title, done: false, challengeId: c.id, seed: rng.int(1e9) });
  }
  for (let i = RULES.codeTicketsEach; i < RULES.ticketsEach; i++) {
    const kinds = new Set<StationKind>(out.map((t) => t.kind));
    const fresh = HANDS_ON.filter((s) => !stations.has(s.id) && !rooms.get(s.room) && !kinds.has(s.kind));
    const s = takeStation(rng, plan, fresh.length ? fresh : HANDS_ON, stations);
    stations.add(s.id); rooms.set(s.room, (rooms.get(s.room) ?? 0) + 1);
    out.push({ id: id(rng), kind: s.kind as TicketKind, stationId: s.id, title: rng.pick(TITLES[s.id]), done: false, seed: rng.int(1e9) });
  }
  return rng.shuffle(out);
}

/** After a bad commit the same desk breaks again, but in a new place: pasting the old answer would be no work at all. */
export function reopen(rng: Rng, plan: TicketPlan, t: Ticket, difficulty: Difficulty): void {
  const c = takeChallenge(rng, plan, difficulty, [t.challengeId ?? ""]);
  t.done = false; t.challengeId = c.id; t.title = c.title; t.seed = rng.int(1e9);
}

export const COMMIT_WORDS = ["fix", "wip", "minor", "temp, will revert", "cleanup", "final fix", "final fix 2", "hotfix pls merge"] as const;
export const commitHash = (rng: Rng) => (rng.int(0xfffffff) + 0x10000000).toString(16).slice(0, 7);
