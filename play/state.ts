/** What the interface can read. The engine replaces it, React listens. */
import type { Line, LinkState, SabotageKind, Snapshot, Ticket } from "../game/contract";
import type { Station } from "../game/map";
import type { PastMatch } from "./history";
import type { Prefs } from "./prefs";
import type { Lie } from "./truth";
import type { Prompt } from "./work";

export type Screen = "title" | "solo" | "online" | "options" | "guide" | "past" | "match";
export type Panel =
  | { kind: "station"; station: Station; ticket?: Ticket }
  | { kind: "map" } | { kind: "phone" } | { kind: "sabotage" } | { kind: "chat" };
export interface Toast { id: number; text: string; tone: "plain" | "good" | "bad" }
export interface Caption { id: number; name: string; color: string; text: string; remote: boolean }
export interface TrainingStep { index: number; count: number; text: string; detail?: string; /** Instead of `text` on a touch screen. */ touch?: string }

export interface State {
  loading: number; what: string; failed?: string; screen: Screen; prefs: Prefs;
  snap: Snapshot | null; link: LinkState; linkWhy?: string; online: boolean; room?: string;
  panel: Panel | null; menu: boolean; locked: boolean; touch: boolean; pad: boolean; prompt: Prompt | null;
  toasts: Toast[]; captions: Caption[]; training: TrainingStep | null;
  /** Mole: name of the person whose access is being revoked, and how far along it is is animated in CSS. */ revoking: { id: string; name: string } | null;
  /** Set for a few seconds after your own access was revoked. */ lockedOut: boolean;
  torch: boolean; camera: number; verdictAt: number; lines: Line[]; lies: Lie[]; lastSabotage?: SabotageKind; past: PastMatch[]; recorded: boolean;
}

export class Store {
  private listeners = new Set<() => void>(); constructor(public state: State) {}
  set(p: Partial<State>): void { let changed = false; for (const k of Object.keys(p) as (keyof State)[]) if (!Object.is(this.state[k], p[k])) { changed = true; break; } if (!changed) return; this.state = { ...this.state, ...p }; for (const f of [...this.listeners]) f(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
}
