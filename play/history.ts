/** The player's own past matches, kept on this device. Nothing is made up and nothing is sent anywhere. */
import type { Difficulty, Role, Snapshot } from "../game/contract";

export interface PastMatch { at: number; online: boolean; role: Role; won: boolean; why: NonNullable<Snapshot["winner"]>["why"]; difficulty: Difficulty; seats: number; moles: number; closed: number; tickets: number; fired: boolean }
export const KEEP = 60;
const WHY = ["release", "moles-found", "dawn", "outnumbered", "overheat"], KEY = "lafda:history:1";

export function cleanHistory(v: unknown): PastMatch[] {
  if (!Array.isArray(v)) return [];
  return v.filter((m): m is PastMatch => !!m && typeof m === "object" && typeof m.at === "number" && (m.role === "engineer" || m.role === "mole") && typeof m.won === "boolean" && WHY.includes(m.why) && typeof m.closed === "number" && typeof m.tickets === "number").slice(-KEEP);
}
export function recordOf(s: Snapshot, online: boolean, at: number): PastMatch | undefined {
  if (s.phase !== "over" || !s.winner) return undefined;
  return { at, online, role: s.me.role, won: s.winner.side === s.me.role, why: s.winner.why, difficulty: s.settings.difficulty, seats: s.settings.seats, moles: s.settings.moles, closed: s.tickets.filter((t) => t.done).length, tickets: s.tickets.length, fired: s.me.status === "fired" };
}
export interface Totals { played: number; won: number; asEngineer: [won: number, played: number]; asMole: [won: number, played: number]; ticketsClosed: number; streak: number }
export function totals(h: readonly PastMatch[]): Totals {
  const of = (r: Role): [number, number] => { const m = h.filter((x) => x.role === r); return [m.filter((x) => x.won).length, m.length]; };
  let streak = 0; for (let i = h.length - 1; i >= 0 && h[i].won; i--) streak++;
  return { played: h.length, won: h.filter((x) => x.won).length, asEngineer: of("engineer"), asMole: of("mole"), ticketsClosed: h.reduce((n, x) => n + (x.role === "engineer" ? x.closed : 0), 0), streak };
}
export function loadHistory(): PastMatch[] { try { return cleanHistory(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { return []; } }
export function saveMatch(m: PastMatch): PastMatch[] { const h = [...loadHistory(), m].slice(-KEEP); try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* private mode */ } return h; }
export function clearHistory(): void { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
