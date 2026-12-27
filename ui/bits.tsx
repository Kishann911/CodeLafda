"use client";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { PersonView } from "../game/contract";
import { keyName, type Action } from "../play/controls";
import { useEngine, useGame } from "./use";

export function Button({ kind = "plain", className = "", quiet, onClick, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "plain" | "main" | "danger" | "text"; quiet?: boolean }) {
  const e = useEngine();
  return <button type="button" className={`btn btn-${kind} ${className}`} onClick={(ev) => { e.wake(); if (!quiet) e.cue("click"); onClick?.(ev); }} {...p} />;
}
export function Key({ action }: { action: Action }) { const code = useGame((s) => s.prefs.keys[action]); return <kbd>{keyName(code)}</kbd>; }
/** Text in which [words in brackets] become the key that does it. */
export function WithKeys({ text }: { text: string }) {
  const touch = useGame((s) => s.touch), parts = text.split(/\[(\w+)\]/g);
  return <>{parts.map((p, i) => (i % 2 ? (touch ? <b key={i}>{({ use: "Use", run: "Run" } as Record<string, string>)[p] ?? p}</b> : <Key key={i} action={p as Action} />) : <span key={i}>{p}</span>))}</>;
}
export function Slider({ label, value, min = 0, max = 1, step = 0.05, show, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; show?: (v: number) => string; onChange: (v: number) => void }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><div className="slider"><input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} /><output htmlFor={id}>{show ? show(value) : `${Math.round(value * 100)}%`}</output></div></div>;
}
export function Toggle({ label, note, value, onChange }: { label: string; note?: string; value: boolean; onChange: (v: boolean) => void }) {
  const e = useEngine();
  return <button type="button" role="switch" aria-checked={value} className="toggle" onClick={() => { e.cue("switch"); onChange(!value); }}><span><b>{label}</b>{note && <small>{note}</small>}</span><i aria-hidden /></button>;
}
export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string; note?: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  const e = useEngine(), id = useId(), note = options.find((o) => o.value === value)?.note;
  return <div className="field" role="radiogroup" aria-labelledby={id}><span id={id} className="label">{label}</span><div className="choice">{options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} disabled={o.disabled} onClick={() => { e.cue("click"); onChange(o.value); }}>{o.label}</button>)}</div>{note && <p className="note">{note}</p>}</div>;
}
/** The card on somebody's lanyard: their photo and their colour. */
export function Card({ p, size = "m", children }: { p: Pick<PersonView, "name" | "look" | "color">; size?: "s" | "m" | "l"; children?: ReactNode }) {
  const e = useEngine(), src = e.photo(p);
  // eslint-disable-next-line @next/next/no-img-element -- a picture made a moment ago on this device, there is nothing to optimise
  return <span className={`card card-${size}`} style={{ "--seat": p.color } as React.CSSProperties}>{src ? <img src={src} alt="" width={144} height={176} /> : <span className="card-blank" aria-hidden>{p.name[0]}</span>}{children}</span>;
}
/** A panel in front of the world. Focus moves in when it opens and stays inside. */
export function Sheet({ title, sub, children, className = "", onClose, closeLabel = "Close", side }: { title: string; sub?: ReactNode; children: ReactNode; className?: string; onClose?: () => void; closeLabel?: string; side?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), id = useId();
  useEffect(() => {
    const el = ref.current; if (!el) return; const before = document.activeElement as HTMLElement | null; if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const trap = (ev: KeyboardEvent) => {
      if (ev.key !== "Tab") return; const all = [...el.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select, textarea, a[href], [tabindex='0'], [contenteditable=true]")].filter((q) => q.offsetParent !== null); if (!all.length) return;
      const first = all[0], last = all[all.length - 1], at = document.activeElement; if (at && el.contains(at) && (at as HTMLElement).isContentEditable) return;
      if (ev.shiftKey && (at === first || at === el)) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus(); }
    };
    el.addEventListener("keydown", trap); return () => { el.removeEventListener("keydown", trap); if (before && document.contains(before)) before.focus({ preventScroll: true }); };
  }, []);
  return <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={`sheet ${className}`}><header className="sheet-head"><div><h2 id={id}>{title}</h2>{sub && <p>{sub}</p>}</div>{side}{onClose && <Button quiet className="close" onClick={onClose} aria-label={closeLabel}>{closeLabel} <kbd>Esc</kbd></Button>}</header>{children}</div>;
}
