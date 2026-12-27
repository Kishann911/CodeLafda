/** What the player has chosen, kept on this device only. */
import type { Look, Settings } from "../game/contract";
import { DEFAULT_SETTINGS } from "../game/contract";
import { cleanLook, cleanName } from "../game/sim";
import { cleanKeys, DEFAULT_KEYS, type Keys } from "./controls";

/** Used when the badge is left empty. Others say it out loud, so it has to be a name. */
export const NOBODY = "Dev";

export interface Prefs {
  name: string; look: Look;
  master: number; ambience: number; effects: number; mute: boolean; voices: boolean;
  sensitivity: number; invertY: boolean; bob: boolean; fov: number;
  quality: "auto" | "low" | "medium" | "high"; motion: "auto" | "less" | "full"; bigText: boolean;
  keys: Keys; settings: Settings; trained: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  name: "", look: { skin: 1, hair: 0, hairStyle: 0, top: 1, bottom: 0, build: 0, glasses: false },
  master: 0.8, ambience: 0.8, effects: 0.9, mute: false, voices: true,
  sensitivity: 1, invertY: false, bob: true, fov: 72,
  quality: "auto", motion: "auto", bigText: false,
  keys: DEFAULT_KEYS, settings: DEFAULT_SETTINGS, trained: false,
};

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const one = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);

/** Turns anything found in storage into valid settings for a match. */
export function cleanMatch(v: unknown): Settings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, d = DEFAULT_SETTINGS;
  const seats = Math.round(num(o.seats, 5, 10, d.seats));
  const role = o.rolePreference === "engineer" || o.rolePreference === "mole" ? o.rolePreference : undefined;
  return {
    seats, moles: o.moles === 2 && seats >= 7 ? 2 : 1, difficulty: one(o.difficulty, ["intern", "senior", "staff"], d.difficulty),
    matchMinutes: Math.round(num(o.matchMinutes, 6, 20, d.matchMinutes)), noCode: bool(o.noCode, d.noCode), ...(role ? { rolePreference: role } : {}),
  };
}

export function cleanPrefs(v: unknown): Prefs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, d = DEFAULT_PREFS;
  return {
    name: typeof o.name === "string" && o.name.trim() ? cleanName(o.name, "") : "", look: o.look ? cleanLook(o.look) : d.look,
    master: num(o.master, 0, 1, d.master), ambience: num(o.ambience, 0, 1, d.ambience), effects: num(o.effects, 0, 1, d.effects), mute: bool(o.mute, d.mute), voices: bool(o.voices, d.voices),
    sensitivity: num(o.sensitivity, 0.2, 3, d.sensitivity), invertY: bool(o.invertY, d.invertY), bob: bool(o.bob, d.bob), fov: num(o.fov, 60, 95, d.fov),
    quality: one(o.quality, ["auto", "low", "medium", "high"], d.quality), motion: one(o.motion, ["auto", "less", "full"], d.motion), bigText: bool(o.bigText, d.bigText),
    keys: cleanKeys(o.keys), settings: cleanMatch(o.settings), trained: bool(o.trained, d.trained),
  };
}

const KEY = "lafda:prefs:1";
export function loadPrefs(): Prefs { try { return cleanPrefs(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return cleanPrefs(null); } }
export function savePrefs(p: Prefs): void { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: the choice lasts for this visit */ } }
