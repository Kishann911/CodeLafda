"use client";
import { useEffect, useState } from "react";
import type { BadgeEntry } from "../game/contract";
import { CAMERAS, roomName } from "../game/map";
import { Button, Sheet } from "./bits";
import { useEngine, useGame } from "./use";

export function Cctv() {
  const e = useEngine(), i = useGame((s) => s.camera), now = useGame((s) => Math.floor(s.snap?.now ?? 0)), dark = useGame((s) => !!s.snap?.sabotages.some((q) => q.kind === "blackout"));
  useEffect(() => { const f = (k: KeyboardEvent) => { const n = Number(k.key) - 1; if (n >= 0 && n < CAMERAS.length) e.selectCamera(n); else if (k.key === "ArrowRight") e.selectCamera((e.state.camera + 1) % CAMERAS.length); else if (k.key === "ArrowLeft") e.selectCamera((e.state.camera + CAMERAS.length - 1) % CAMERAS.length); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [e]);
  return <section className={`cctv${dark ? " lost" : ""}`} role="dialog" aria-modal="true" aria-label="CCTV"><div className="lines" aria-hidden />{dark && <p className="nosignal">No signal</p>}<header><b>{CAMERAS[i].name}</b><time>{e.time(now)}</time></header>
    <footer><div className="cams" role="radiogroup" aria-label="Camera">{CAMERAS.map((c, k) => <button key={c.id} type="button" role="radio" aria-checked={k === i} onClick={() => e.selectCamera(k)}><kbd>{k + 1}</kbd>{c.name}</button>)}</div><p>What you see here counts as evidence at the standup.</p><Button quiet onClick={() => e.close()}>Leave <kbd>Esc</kbd></Button></footer></section>;
}

export function BadgeLog() {
  const e = useEngine(), people = useGame((s) => s.snap?.people ?? []), dark = useGame((s) => !!s.snap?.sabotages.some((q) => q.kind === "blackout")), [log, setLog] = useState<BadgeEntry[] | null>(null), [who, setWho] = useState("");
  useEffect(() => { let on = true; const load = () => void e.session?.badgeLog().then((l) => { if (!on) return; e.memory.badges(l); setLog([...l].sort((a, b) => b.at - a.at)); }); load(); const t = setInterval(load, 1500); return () => { on = false; clearInterval(t); }; }, [e]);
  const list = (log ?? []).filter((b) => !who || b.personId === who);
  return <Sheet title="Door badge log" sub="Doors with a reader write down who opened them. Archways and service shafts do not." className="badges" onClose={() => e.close()}>
    <label className="pick">Show <select value={who} onChange={(ev) => setWho(ev.target.value)}><option value="">everybody</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {dark ? <p className="empty">The readers have no power.</p> : !log ? <p className="empty">Reading</p> : list.length === 0 ? <p className="empty">{who ? "Nothing under that name yet." : "Nobody has used a badge door yet."}</p> : <ol>{list.map((b, i) => { const p = people.find((q) => q.id === b.personId); return <li key={`${b.at}${b.personId}${i}`}><time>{e.time(b.at)}</time><i style={{ background: p?.color }} /><b>{p?.name ?? "Unknown badge"}</b><span>into the {roomName(b.room)}</span></li>; })}</ol>}</Sheet>;
}
