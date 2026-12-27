"use client";
import { createContext, useContext, useRef, useSyncExternalStore } from "react";
import type { Engine } from "../play/engine";
import type { State } from "../play/state";

export const EngineContext = createContext<Engine | null>(null);
export function useEngine(): Engine { const e = useContext(EngineContext); if (!e) throw new Error("The interface needs an engine"); return e; }
const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  return false;
};
/** Reads part of the game's state. The component is drawn again only when that part changes. Lists are compared item by item. */
export function useGame<T>(select: (s: State) => T): T {
  const e = useEngine(), last = useRef<{ state: State; value: T } | null>(null);
  const get = () => { const s = e.store.state, l = last.current; if (l && l.state === s) return l.value; const value = select(s), kept = l && same(l.value, value) ? l.value : value; last.current = { state: s, value: kept }; return kept; };
  return useSyncExternalStore(e.store.subscribe, get, get);
}
