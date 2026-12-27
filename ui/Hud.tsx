"use client";
import { useEffect, useRef, useState } from "react";
import { roomName, STATIONS, type RoomId } from "../game/map";
import type { Snapshot } from "../game/contract";
import { useEngine, useGame } from "./use";
import { Button, Card, Key, Sheet, WithKeys } from "./bits";

const place = (stationId: string): RoomId => STATIONS.find((s) => s.id === stationId)!.room;

export function Hud() {
  const e = useEngine(), snap = useGame((s) => s.snap), touch = useGame((s) => s.touch), panel = useGame((s) => s.panel), locked = useGame((s) => s.locked), menu = useGame((s) => s.menu), training = useGame((s) => s.training), pad = useGame((s) => s.pad); if (!snap) return null;
  const quiet = panel?.kind === "station" || menu, wifi = snap.sabotages.some((q) => q.kind === "wifi"), mole = snap.me.role === "mole", walking = snap.phase === "shift" && !panel && !menu;
  return <div className={`hud${quiet ? " quiet" : ""}${training ? " guided" : ""}`}>
    {!(panel?.kind === "station" && panel.station.kind === "cctv") && <div className="corner tl"><div className="clock"><time>{e.time(snap.now)}</time><div className={`release${wifi ? " lost" : ""}`} role="progressbar" aria-label="Release" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(snap.release * 100)}><span>{wifi ? "No signal" : `Release ${Math.round(snap.release * 100)}%`}</span><i style={{ transform: `scaleX(${snap.release})` }} /></div></div>{training && <Coach />}</div>}
    <Outage snap={snap} />
    {!quiet && <Phone snap={snap} wifi={wifi} />}
    <div className="corner br">{mole && snap.me.status === "active" && !quiet && <MoleTools snap={snap} />}{snap.me.status !== "active" && <p className="remote-note">Remote. Your tickets still count, and nobody in the office can see or hear you.</p>}</div>
    {walking && !touch && !pad && !locked && <p className="look-hint">Click to look around</p>}{walking && <i className="aim" aria-hidden />}
    {walking && touch && <Touch mole={mole && snap.me.status === "active"} />}
  </div>;
}
export function Coach() { const t = useGame((s) => s.training), touch = useGame((s) => s.touch); if (!t) return null; return <div className="coach" role="status"><p><WithKeys text={(touch && t.touch) || t.text} /></p>{t.detail && <small><WithKeys text={t.detail} /></small>}<ol aria-hidden>{Array.from({ length: t.count - 1 }, (_, i) => <li key={i} className={i < t.index ? "done" : i === t.index ? "now" : ""} />)}</ol></div>; }

function Outage({ snap }: { snap: Snapshot }) {
  const s = snap.sabotages.find((q) => q.kind !== "badcommit"); if (!s || snap.phase !== "shift") return null; const left = s.endsAt ? Math.max(0, Math.ceil(s.endsAt - snap.now)) : undefined;
  const what = { blackout: ["Blackout", "Reset the main breaker in the Electrical Room"], overheat: ["Servers overheating", `Hold both cooling units together: ${s.fix?.map((f) => `${roomName(place(f.stationId))}${f.heldBy ? " (held)" : ""}`).join(" and ")}`], doors: ["Doors locked", s.room ? roomName(s.room) : ""], wifi: ["Wifi down", "No map, no tickets, no release bar"], badcommit: ["", ""] }[s.kind];
  return <div className={`outage ${s.kind}`} role="alert"><b>{what[0]}</b><span>{what[1]}</span>{left !== undefined && <time>{left}</time>}</div>;
}
/** Your phone, held low. The list is short on purpose. */
function Phone({ snap, wifi }: { snap: Snapshot; wifi: boolean }) {
  const touch = useGame((s) => s.touch), e = useEngine(), open = snap.tickets.filter((t) => !t.done), done = snap.tickets.length - open.length;
  return <div className="corner bl"><button type="button" className="phone" onClick={() => e.open({ kind: "phone" })} aria-label="Open your phone"><span className="phone-top"><b>{touch ? (snap.me.role === "mole" ? "Cover" : "Tickets") : snap.me.role === "mole" ? "Your cover story" : "Your tickets"}</b><span>{wifi ? "offline" : `${done} of ${snap.tickets.length}`}</span></span>{wifi ? <em>No connection</em> : open.length === 0 ? <em>{snap.me.role === "mole" ? "Look busy." : "All closed. Watch the others."}</em> : <ul>{open.map((t) => <li key={t.id}><span>{t.title}</span><small>{roomName(place(t.stationId))}</small></li>)}</ul>}</button>{!touch && <p className="keys"><Key action="map" /> map <Key action="phone" /> phone <Key action="torch" /> torch <Key action="chat" /> talk</p>}</div>;
}
function MoleTools({ snap }: { snap: Snapshot }) {
  const e = useEngine(), left = (at?: number) => Math.max(0, Math.ceil((at ?? 0) - snap.now)), r = left(snap.me.revokeReadyAt), s = left(snap.me.sabotageReadyAt), target = snap.people.find((p) => p.id === snap.me.revokeTargetId);
  return <div className="mole-tools"><button type="button" className={target && !r ? "hot" : ""} disabled={!!r || !target} onClick={() => e.revoke()}><Key action="revoke" /><span><b>Revoke access</b><small>{r ? `ready in ${r} s` : target ? target.name : "nobody in reach"}</small></span></button><button type="button" disabled={!!s || snap.sabotages.length > 0} onClick={() => e.open({ kind: "sabotage" })}><Key action="sabotage" /><span><b>Sabotage</b><small>{snap.sabotages.length ? "something is already broken" : s ? `ready in ${s} s` : "ready"}</small></span></button></div>;
}

/** Left thumb walks, right thumb looks, and the buttons sit where the right thumb already is. */
function Touch({ mole }: { mole: boolean }) {
  const e = useEngine(), base = useRef<HTMLDivElement>(null), knob = useRef<HTMLElement>(null), id = useRef<number | null>(null), prompt = useGame((s) => s.prompt), torch = useGame((s) => s.torch), [run, setRun] = useState(false);
  const set = (x: number, y: number) => { e.input.thumb(x, -y); if (knob.current) knob.current.style.transform = `translate(${x * 42}px, ${y * 42}px)`; }, move = (ev: React.PointerEvent) => { if (ev.pointerId !== id.current || !base.current) return; const r = base.current.getBoundingClientRect(), x = (ev.clientX - r.left - r.width / 2) / 48, y = (ev.clientY - r.top - r.height / 2) / 48, l = Math.max(1, Math.hypot(x, y)); set(x / l, y / l); }, end = () => { id.current = null; set(0, 0); };
  useEffect(() => () => { e.input.thumb(0, 0); e.input.runBy(false); }, [e]);
  return <><div className="stick" ref={base} onPointerDown={(ev) => { id.current = ev.pointerId; ev.currentTarget.setPointerCapture(ev.pointerId); move(ev); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><i ref={knob} /></div>
    <div className="thumbs"><button type="button" className={`use${prompt && !prompt.blocked ? " hot" : ""}`} disabled={!prompt} onClick={() => e.use()}>Use</button><button type="button" aria-pressed={run} onClick={() => { e.input.runBy(!run); setRun(!run); }}>Run</button><button type="button" aria-pressed={torch} onClick={() => { e.store.set({ torch: !torch }); }}>Torch</button><button type="button" onClick={() => e.open({ kind: "map" })}>Map</button><button type="button" onClick={() => e.open({ kind: "chat" })}>Talk</button>{mole && <button type="button" onClick={() => e.open({ kind: "sabotage" })}>Break</button>}<button type="button" onClick={() => e.setMenu(true)}>Menu</button></div></>;
}

export function PhonePanel() {
  const e = useEngine(), snap = useGame((s) => s.snap); if (!snap) return null; const wifi = snap.sabotages.some((q) => q.kind === "wifi");
  return <Sheet title={e.time(snap.now)} sub={snap.me.role === "mole" ? "You are the mole. These tickets are your cover: nobody checks, until somebody does." : "You are an engineer. Close these, and notice things."} className="phone-panel" onClose={() => e.close()}>
    {wifi ? <p className="empty">No connection. The tickets will be back with the wifi.</p> : <ul className="ticket-list">{snap.tickets.map((t) => { const s = STATIONS.find((q) => q.id === t.stationId)!; return <li key={t.id} className={t.done ? "done" : ""}><i aria-hidden /><span><b>{t.title}</b><small>{s.name}, {roomName(s.room)}</small></span><em>{t.done ? "closed" : t.kind === "terminal" ? "code" : "hands-on"}</em></li>; })}</ul>}
    <h3>On the floor tonight</h3><ul className="team">{snap.people.map((p) => <li key={p.id} className={p.status}><Card p={p} size="s" /><span>{p.name}{p.id === snap.selfId ? " (you)" : ""}</span><small>{p.status === "fired" ? "fired" : p.status === "lockedOut" ? "locked out" : p.role === "mole" && snap.me.role === "mole" ? "mole" : ""}</small></li>)}</ul></Sheet>;
}
const QUICK = ["Follow me", "I was at my desk", "Did you see anyone?", "On my way to the breaker", "Going to the cooling", "Who is in the server room?"];
export function ChatPanel() {
  const e = useEngine(), [text, setText] = useState(""), say = (t: string) => { if (t.trim()) e.send({ type: "say", text: t.trim().slice(0, 160) }); e.close(); }, ref = useRef<HTMLInputElement>(null); useEffect(() => { ref.current?.focus(); }, []);
  return <Sheet title="Say something" sub="People within a few metres hear it." className="small chat" onClose={() => e.close()}><form onSubmit={(ev) => { ev.preventDefault(); say(text); }}><label className="sr" htmlFor="chat">Message</label><input id="chat" ref={ref} value={text} maxLength={160} onChange={(ev) => setText(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Escape") e.close(); }} autoComplete="off" /><Button kind="main" type="submit" disabled={!text.trim()}>Say it</Button></form><div className="quick">{QUICK.map((q) => <Button key={q} onClick={() => say(q)}>{q}</Button>)}</div></Sheet>;
}

export function Prompt() { const p = useGame((s) => s.prompt), touch = useGame((s) => s.touch); return p ? <><b>{!touch && <Key action="use" />}{p.label}</b>{(p.blocked ?? p.detail) && <small>{p.blocked ?? p.detail}</small>}</> : null; }
export function Notices() {
  const toasts = useGame((s) => s.toasts), captions = useGame((s) => s.captions), revoking = useGame((s) => s.revoking), panel = useGame((s) => s.panel);
  return <><div className="toasts" role="status">{toasts.map((t) => <p key={t.id} className={t.tone}>{t.text}</p>)}</div><div className={`captions${panel?.kind === "station" ? " side" : ""}`} aria-live="polite">{captions.map((c) => <p key={c.id} style={{ "--seat": c.color } as React.CSSProperties}><b>{c.name}{c.remote ? " (remote)" : ""}</b> {c.text}</p>)}</div>{revoking && <div className="revoking" role="status"><i /><span>Revoking {revoking.name}&rsquo;s access</span></div>}</>;
}
export function LockedOut() {
  const e = useEngine(), on = useGame((s) => s.lockedOut); if (!on) return null; const go = () => { e.store.set({ lockedOut: false }); if (e.free) e.input.lock(); };
  return <section className="locked-out" role="alertdialog" aria-labelledby="lo"><div><h1 id="lo">Access revoked</h1><p>Your badge stopped working and your laptop locked itself. Somebody with an admin token did that, and they were standing next to you.</p><p>You are remote now. Your tickets still count towards the release. The people in the office cannot see or hear you, so what you know stays with you.</p><Button kind="main" onClick={go} autoFocus>Keep working</Button></div></section>;
}
export function Briefing() {
  const snap = useGame((s) => s.snap); if (!snap) return null; const me = snap.people.find((p) => p.id === snap.selfId); if (!me) return null; const mole = snap.me.role === "mole", fellows = snap.people.filter((p) => p.role === "mole" && p.id !== snap.selfId);
  return <section className={`briefing ${mole ? "mole" : "engineer"}`} aria-live="assertive"><div className="lanyard" style={{ "--seat": me.color } as React.CSSProperties}><i className="strap" aria-hidden /><div className="id"><header>Lafda Labs<span>14th floor</span></header><Card p={me} size="l" /><b>{me.name}</b><em>{mole ? "Mole" : "Engineer"}</em></div></div>
    <div className="brief"><h1>{mole ? "You are the reason prod is down." : "Prod is down. Fix it before sunrise."}</h1><p>{mole ? "Pretend to work. Lock people out when nobody is looking, break things, and have a story ready. If the sun comes up before the release, you win." : `Close your tickets. Notice who is where. ${snap.settings.moles === 1 ? "One person here is" : "Two people here are"} breaking things on purpose, and the building writes down more than they think.`}</p>{fellows.length > 0 && <p>With you: <b>{fellows.map((p) => p.name).join(", ")}</b></p>}</div></section>;
}
export function Menu({ onOptions }: { onOptions: () => void }) {
  const e = useEngine(), online = useGame((s) => s.online), training = useGame((s) => s.training);
  return <div className="veil"><Sheet title={online ? "Menu" : "Paused"} sub={online ? "The others keep playing while this is open." : "The night waits for you."} className="small menu" onClose={() => e.setMenu(false)} closeLabel="Continue"><div className="stack"><Button kind="main" onClick={() => e.setMenu(false)}>Continue</Button><Button onClick={onOptions}>Settings</Button><Button kind="danger" onClick={() => e.quit()}>{training ? "Leave the first night" : online ? "Leave the match" : "Give up this night"}</Button></div></Sheet></div>;
}
