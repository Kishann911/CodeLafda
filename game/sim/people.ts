import type { Look } from "../contract";
import type { Rng } from "./rng";

/** How many choices each part of a `Look` has. The client's wardrobe wraps with a modulo, so extra choices are safe. */
export const LOOK_RANGE = { skin: 6, hair: 5, hairStyle: 8, top: 10, bottom: 5, build: 3 } as const;

/** Badge lanyard colours, one per seat. Chosen to stay apart from each other for people with colour-blindness too. */
export const SEAT_COLORS = ["#e4572e", "#2e86ab", "#f3a712", "#57a773", "#a8577e", "#7fd1d9", "#c9d15a", "#f2a7b5", "#6b6fc7", "#d9d4c7"] as const;

const NAMES = [
  "Meera", "Arjun", "Farhan", "Lakshmi", "Gurpreet", "Joseph", "Tenzin", "Ishita", "Kabir", "Nandini", "Rohan", "Zoya",
  "Devika", "Vikram", "Harini", "Bilal", "Oindrila", "Siddharth", "Pallavi", "Yusuf", "Anjali", "Karthik", "Chetan", "Urvashi",
];

export function randomLook(rng: Rng): Look {
  return {
    skin: rng.int(LOOK_RANGE.skin), hair: rng.int(LOOK_RANGE.hair), hairStyle: rng.int(LOOK_RANGE.hairStyle),
    top: rng.int(LOOK_RANGE.top), bottom: rng.int(LOOK_RANGE.bottom), build: rng.int(LOOK_RANGE.build), glasses: rng.chance(0.35),
  };
}

/** Anything a client sends as a look becomes a valid one. */
export function cleanLook(v: unknown): Look {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (k: keyof typeof LOOK_RANGE) => { const x = Number(o[k]); return Number.isFinite(x) ? ((Math.floor(x) % LOOK_RANGE[k]) + LOOK_RANGE[k]) % LOOK_RANGE[k] : 0; };
  return { skin: n("skin"), hair: n("hair"), hairStyle: n("hairStyle"), top: n("top"), bottom: n("bottom"), build: n("build"), glasses: o.glasses === true };
}

export function cleanName(v: unknown, fallback = "Guest"): string {
  if (typeof v !== "string") return fallback;
  const s = v.replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
  return s || fallback;
}

/** Bot names that do not start like a name already in the room, so that typed names are easy to tell apart. */
export function botNames(rng: Rng, taken: readonly string[], count: number): string[] {
  const used = new Set(taken.map((n) => n.slice(0, 2).toLowerCase())), out: string[] = [];
  for (const n of rng.shuffle(NAMES)) {
    if (out.length === count) break;
    const k = n.slice(0, 2).toLowerCase();
    if (used.has(k)) continue;
    used.add(k); out.push(n);
  }
  return out;
}
