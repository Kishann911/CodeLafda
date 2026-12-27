/** How people hold themselves at each station, and where the thing they use is. Heights are in metres. */
import type { PersonView, Snapshot } from "../game/contract";
import { RULES } from "../game/contract";
import { STATIONS, type Station, type StationKind } from "../game/map";
import type { Posture } from "../world/people/rig";
import { turn } from "./track";

/** Desks with a chair, where people sit to type. */
const SEATED = new Set(["t-payments", "t-search", "t-cart", "t-login", "t-orders", "t-push", "t-ranking", "t-infra", "t-noc", "t-cto", "cctv"]);
const HANDS: Record<StationKind, [y: number, reach: number]> = { terminal: [0.74, 0.5], patch: [1.25, 0.42], rackboot: [1.15, 0.42], logs: [1.1, 0.42], dial: [1.2, 0.4], breaker: [1.35, 0.42], cooling: [1.15, 0.42], cctv: [0.76, 0.5], badgelog: [1.3, 0.4], bell: [0.95, 0.42], shaft: [1.2, 0.4] };
/** Height of the thing itself, for the prompt and for the camera. */
const EYE: Record<StationKind, number> = { terminal: 1.12, patch: 1.3, rackboot: 1.25, logs: 1.4, dial: 1.3, breaker: 1.4, cooling: 1.25, cctv: 1.15, badgelog: 1.42, bell: 0.95, shaft: 1.1 };
/** How far in front of the person it is. */
const AWAY: Record<StationKind, number> = { terminal: 0.75, patch: 0.7, rackboot: 0.7, logs: 0.75, dial: 0.7, breaker: 0.7, cooling: 0.7, cctv: 0.75, badgelog: 0.7, bell: 0.55, shaft: 0.6 };

export const STATION: ReadonlyMap<string, Station> = new Map(STATIONS.map((s) => [s.id, s]));
export const target = (s: Station) => ({ x: s.x - Math.sin(s.yaw) * AWAY[s.kind], y: EYE[s.kind], z: s.z - Math.cos(s.yaw) * AWAY[s.kind] });

export interface Hold { posture: Posture; handY: number; reach: number }
export function holdOf(p: Pick<PersonView, "pose" | "stationId">, phase: Snapshot["phase"]): Hold {
  const s = p.stationId ? STATION.get(p.stationId) : undefined;
  if (phase !== "shift" || !s || (p.pose !== "type" && p.pose !== "use" && p.pose !== "sit")) return { posture: p.pose === "sit" ? "sit" : "stand", handY: 1, reach: 0.4 };
  const [handY, reach] = HANDS[s.kind], bench = s.id === "t-qa" || s.id === "t-studio" ? 0.16 : 0;
  return { posture: SEATED.has(s.id) ? "sitdesk" : s.kind === "terminal" ? "desk" : "panel", handY: handY + bench, reach };
}

export type Prompt =
  | { kind: "station"; id: string; station: Station; label: string; detail?: string; x: number; y: number; z: number; blocked?: string }
  | { kind: "evidence"; id: string; label: string; detail?: string; x: number; y: number; z: number; blocked?: string };

const VERB: Record<StationKind, string> = { terminal: "Use", patch: "Patch cables at", rackboot: "Restart", logs: "Search", dial: "Tune", breaker: "Reset", cooling: "Hold", cctv: "Watch", badgelog: "Read", bell: "Ring", shaft: "Open" };

/** What E would do right now: the nearest thing in reach that you are more or less facing. */
export function promptFor(s: Snapshot, x: number, z: number, yaw: number): Prompt | undefined {
  if (s.phase !== "shift") return undefined;
  if (s.me.canReport && s.me.status === "active") {
    const e = s.evidence.find((q) => q.id === s.me.canReport), who = e && s.people.find((p) => p.id === e.victimId);
    if (e) return { kind: "evidence", id: e.id, label: `Report ${who?.name ?? "a"}'s locked laptop`, detail: "Calls everybody to a standup", x: e.x, y: 0.35, z: e.z };
  }
  let best: { s: Station; score: number } | undefined;
  for (const st of STATIONS) {
    if (st.kind === "shaft" && s.me.role !== "mole") continue;
    if ((st.kind === "bell" || st.kind === "shaft") && s.me.status !== "active") continue;
    const d = Math.hypot(st.x - x, st.z - z); if (d > RULES.reach) continue;
    const t = target(st), off = Math.abs(turn(yaw, Math.atan2(x - t.x, z - t.z))); if (off > 1.25 && d > 0.35) continue;
    const score = d + off * 0.5 - (s.tickets.some((q) => !q.done && q.stationId === st.id) ? 0.4 : 0);
    if (!best || score < best.score) best = { s: st, score };
  }
  if (!best) return undefined;
  const st = best.s, ticket = s.tickets.find((q) => q.stationId === st.id && !q.done), out = s.sabotages.map((q) => q.kind), at = target(st);
  const base = { kind: "station" as const, id: st.id, station: st, ...at, label: `${VERB[st.kind]} the ${st.name.replace(/^The /, "")}` };
  if (st.id === "t-cto") base.label = "Use the CTO's computer";
  if (st.kind === "breaker") return { ...base, detail: out.includes("blackout") ? "Brings the lights back" : undefined, blocked: out.includes("blackout") ? undefined : "The power is fine" };
  if (st.kind === "cooling") return { ...base, detail: out.includes("overheat") ? "Both units must be held at the same time" : undefined, blocked: out.includes("overheat") ? undefined : "Cooling is running" };
  if (st.kind === "bell") { const wait = Math.ceil(s.me.bellReadyAt - s.now); return { ...base, label: "Ring the standup bell", detail: "Calls everybody to the table", blocked: out.includes("overheat") ? "Not while the servers are overheating" : s.me.bellsLeft < 1 ? "You have used your bell tonight" : wait > 0 ? `Ready in ${wait} s` : undefined }; }
  if (st.kind === "shaft") return { ...base, label: "Climb into the service shaft", blocked: s.me.shaftReady ? undefined : "Catch your breath first" };
  if (st.kind === "badgelog" || st.kind === "cctv") return { ...base, detail: st.kind === "cctv" ? "Four cameras, live" : "Who opened which door, and when", blocked: out.includes("blackout") ? "No power" : undefined };
  if (st.kind === "terminal") return { ...base, detail: ticket ? ticket.title : "Git log" };
  return { ...base, detail: ticket?.title, blocked: ticket ? undefined : "Nothing of yours to fix here" };
}
