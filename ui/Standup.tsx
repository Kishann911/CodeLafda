"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Claim, Line, PersonView, Snapshot } from "../game/contract";
import { inOrOn, roomName, ROOMS, type RoomId } from "../game/map";
import type { Sighting } from "../play/seen";
import { Button, Card } from "./bits";
import { Coach } from "./Hud";
import { useEngine, useGame } from "./use";

function useLeft(end?: number) { const now = useGame((s) => Math.floor((s.snap?.now ?? 0) * 2) / 2); return end === undefined ? undefined : Math.max(0, Math.ceil(end - now)); }
const HOW: Record<Sighting["how"], string> = { saw: "with your own eyes", badge: "in the badge log", camera: "on camera" };

export function Standup() {
  const snap = useGame((s) => s.snap), left = useLeft(snap?.phaseEndsAt); const guided = useGame((s) => !!s.training); if (!snap?.meeting) return null; const m = snap.meeting, caller = snap.people.find((p) => p.id === m.callerId), victims = m.victimIds.map((id) => snap.people.find((p) => p.id === id)?.name).filter(Boolean);
  const why = m.reason === "evidence" ? `${caller?.id === snap.selfId ? "You" : caller?.name} found ${victims[0] ?? "a"}'s laptop ${m.evidenceRoom ? `${inOrOn(m.evidenceRoom)} the ${roomName(m.evidenceRoom)}` : "in the office"}` : `${caller?.id === snap.selfId ? "You" : caller?.name} rang the bell`;
  return <div className={`standup${guided ? " guided" : ""}`}><header className="agenda">{guided && <Coach />}<div className="topic"><h1>Standup</h1><p>{why}{victims.length > 1 ? `. Also locked out: ${victims.slice(1).join(", ")}` : ""}</p></div><Clock left={left} /></header><Transcript lines={m.lines} snap={snap} />{snap.phase === "vote" ? <Vote snap={snap} /> : <Speak snap={snap} />}</div>;
}
function Clock({ left }: { left?: number }) { return left === undefined ? null : <time className={`left${left <= 10 ? " soon" : ""}`} role="timer">{left}<small>s</small></time>; }

function Transcript({ lines, snap }: { lines: Line[]; snap: Snapshot }) {
  const ref = useRef<HTMLOListElement>(null); useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [lines.length]);
  return <ol className="transcript" ref={ref} aria-live="polite" aria-label="What has been said">{lines.length === 0 && <li className="wait">Everybody is finding their place.</li>}{lines.map((l, i) => { const p = snap.people.find((q) => q.id === l.speakerId), to = l.toId && snap.people.find((q) => q.id === l.toId); return <li key={l.id} className={i === lines.length - 1 ? "now" : ""} style={{ "--seat": p?.color } as React.CSSProperties}><b>{p?.id === snap.selfId ? "You" : p?.name}{to ? <span> to {to.id === snap.selfId ? "you" : to.name}</span> : null}</b><p>{l.text}</p></li>; })}</ol>;
}

type Tab = "seen" | "where" | "ask" | "name";
function Speak({ snap }: { snap: Snapshot }) {
  const e = useEngine(), [tab, setTab] = useState<Tab>("seen"), [text, setText] = useState(""), out = snap.me.status !== "active", ready = snap.meeting?.readyIds?.includes(snap.selfId) ?? false;
  const say = (claim?: Claim, words?: string) => e.send({ type: "say", ...(claim ? { claim } : {}), ...(words ? { text: words } : {}) });
  if (out) return <aside className="speak"><p className="empty">You are remote. You can listen, but nobody in the room can hear you.</p></aside>;
  return <aside className="speak"><div className="tabs" role="tablist">{([["seen", "I saw"], ["where", "I was"], ["ask", "Ask"], ["name", "Suspect or vouch"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); e.cue("tick"); }}>{l}</button>)}</div>
    <div className="tab">{tab === "seen" ? <Seen say={say} snap={snap} /> : tab === "where" ? <Where say={say} snap={snap} /> : tab === "ask" ? <Ask snap={snap} /> : <Name say={say} snap={snap} />}</div>
    <form onSubmit={(ev) => { ev.preventDefault(); if (text.trim()) { say(undefined, text.trim().slice(0, 160)); setText(""); } }}><label className="sr" htmlFor="say">Say something</label><input id="say" value={text} maxLength={160} onChange={(ev) => setText(ev.target.value)} placeholder="Or type it in your own words" autoComplete="off" /><Button type="submit" disabled={!text.trim()}>Say it</Button></form>
    <Button kind="main" disabled={ready} onClick={() => e.send({ type: "ready", ready: true })}>{ready ? "Waiting for the others" : "I am ready to vote"}</Button></aside>;
}
type Say = (c?: Claim, t?: string) => void;
function Seen({ say, snap }: { say: Say; snap: Snapshot }) {
  const e = useEngine(), [used, setUsed] = useState<number[]>([]), list = useMemo(() => e.memory.of().filter((s) => snap.people.find((p) => p.id === s.personId)?.status === "active").slice(0, 40), [e, snap.people]);
  if (!list.length) return <p className="empty">You did not see anybody this shift. That happens when the tickets are interesting.</p>;
  return <ul className="facts">{list.map((s, i) => { const p = snap.people.find((q) => q.id === s.personId)!, at = (s.from + s.to) / 2; return <li key={i}><button type="button" disabled={used.includes(i)} onClick={() => { setUsed([...used, i]); say({ kind: "saw", personId: s.personId, room: s.room, at }); }}><i style={{ background: p.color }} /><span><b>{p.name}</b> {inOrOn(s.room)} the {roomName(s.room)}<small>{e.time(s.from)}{e.time(s.to) !== e.time(s.from) ? ` to ${e.time(s.to)}` : ""}, {HOW[s.how]}</small></span></button></li>; })}</ul>;
}
function Where({ say, snap }: { say: Say; snap: Snapshot }) {
  const e = useEngine(), [stays] = useState(() => e.memory.whereabouts().slice(0, 14)), [room, setRoom] = useState<RoomId>("floor"), [ago, setAgo] = useState(20), shift = snap.shifts[snap.shifts.length - 1], end = shift?.[1] ?? snap.now, from = Math.max(shift?.[0] ?? 0, end - ago - 8), to = Math.max(from + 1, end - ago + 8), near = [5, 20, 40, 70, 110].filter((a) => end - a > (shift?.[0] ?? 0) || a === 5);
  return <><ul className="facts">{stays.map((s, i) => <li key={i}><button type="button" onClick={() => say({ kind: "was-in", room: s.room, from: s.from, to: s.to })}><span>{inOrOn(s.room) === "on" ? "On" : "In"} the <b>{roomName(s.room)}</b><small>{e.time(s.from)}{e.time(s.to) !== e.time(s.from) ? ` to ${e.time(s.to)}` : ""}, which is true</small></span></button></li>)}</ul>
    <fieldset className="lie"><legend>Or say something else</legend><label>I was in the <select value={room} onChange={(ev) => setRoom(ev.target.value as RoomId)}>{ROOMS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>around <select value={ago} onChange={(ev) => setAgo(Number(ev.target.value))}>{near.map((a) => <option key={a} value={a}>{e.time(end - a)}</option>)}</select></label><Button onClick={() => say({ kind: "was-in", room, from, to })}>Say it</Button></fieldset></>;
}
const others = (snap: Snapshot): PersonView[] => snap.people.filter((p) => p.status === "active" && p.id !== snap.selfId);
function People({ snap, value, onChange }: { snap: Snapshot; value: string | null; onChange: (id: string) => void }) { return <div className="who" role="radiogroup" aria-label="Who">{others(snap).map((p) => <button key={p.id} type="button" role="radio" aria-checked={value === p.id} onClick={() => onChange(p.id)}><Card p={p} size="s" />{p.name}</button>)}</div>; }
function Ask({ snap }: { snap: Snapshot }) {
  const e = useEngine(), [who, setWho] = useState<string | null>(null), name = snap.people.find((p) => p.id === who)?.name, go = (question: "where" | "who" | "suspect" | "explain") => { if (who) e.send({ type: "ask", personId: who, question }); };
  return <><People snap={snap} value={who} onChange={setWho} /><div className="stack">{([["where", "Where were you?"], ["who", "Who did you see?"], ["suspect", "Who do you suspect?"], ["explain", "Explain yourself."]] as const).map(([k, l]) => <Button key={k} disabled={!who} onClick={() => go(k)}>{who ? `${name}, ${l[0].toLowerCase()}${l.slice(1)}` : l}</Button>)}</div></>;
}
function Name({ snap, say }: { snap: Snapshot; say: Say }) {
  const [who, setWho] = useState<string | null>(null);
  return <><People snap={snap} value={who} onChange={setWho} /><div className="two"><div className="stack"><h3>Suspect</h3>{([["near-evidence", "They were near the laptop"], ["contradiction", "Their story does not add up"], ["used-shaft", "They came out of a shaft"], ["alone", "They are always alone"], ["gut", "Just a feeling"]] as const).map(([why, l]) => <Button key={why} disabled={!who} onClick={() => who && say({ kind: "suspect", personId: who, why })}>{l}</Button>)}</div>
    <div className="stack"><h3>Vouch</h3>{([["together", "We were together"], ["fixed-outage", "They fixed the outage"], ["gut", "I trust them"]] as const).map(([why, l]) => <Button key={why} disabled={!who} onClick={() => who && say({ kind: "vouch", personId: who, why })}>{l}</Button>)}</div></div></>;
}

function Vote({ snap }: { snap: Snapshot }) {
  const e = useEngine(), [mine, setMine] = useState<string | null | undefined>(undefined), voted = snap.meeting!.voted, can = snap.me.status === "active" && !voted.includes(snap.selfId) && mine === undefined, cast = (id: string | null) => { setMine(id); e.cue("vote"); e.send({ type: "vote", targetId: id }); }, active = snap.people.filter((p) => p.status === "active");
  return <aside className="vote"><h2>{can ? "Who goes to the lift?" : snap.me.status !== "active" ? "They are voting" : "Your vote is in"}</h2><p>{voted.length} of {active.length} have voted. The most votes loses their badge. A tie sends nobody.</p>
    <div className="ballot">{active.map((p) => <button key={p.id} type="button" disabled={!can || p.id === snap.selfId} aria-pressed={mine === p.id} onClick={() => cast(p.id)}><Card p={p} /><b>{p.name}{p.id === snap.selfId ? " (you)" : ""}</b><small>{voted.includes(p.id) ? "voted" : " "}</small></button>)}</div>
    <Button disabled={!can} onClick={() => cast(null)}>{mine === null ? "You skipped" : "Skip, not enough proof"}</Button></aside>;
}

export function Verdict() {
  const snap = useGame((s) => s.snap), at = useGame((s) => s.verdictAt), [shown, setShown] = useState(false), e = useEngine(), m = snap?.meeting, fired = m?.firedId ? snap?.people.find((p) => p.id === m.firedId) : undefined;
  useEffect(() => { const t = setTimeout(() => { setShown(true); e.cue(fired ? "reveal" : "notice"); }, fired ? 5900 : 700), l = fired ? setTimeout(() => e.cue("lift"), 4400) : undefined; return () => { clearTimeout(t); clearTimeout(l); }; }, [at, e, fired]);
  if (!snap || !m) return null; const votes = Object.entries(m.votes ?? {}), mole = m.firedRole === "mole", left = snap.settings.moles - (mole ? 1 : 0);
  return <div className="verdict"><ul className="tally">{votes.map(([from, to]) => { const a = snap.people.find((p) => p.id === from), b = to ? snap.people.find((p) => p.id === to) : null; return <li key={from}><i style={{ background: a?.color }} />{a?.name}<span>{b ? b.name : "skipped"}</span></li>; })}</ul>
    <div className={`reveal${shown ? " on" : ""}`} aria-live="assertive">{shown && (fired ? <><h1>{fired.id === snap.selfId ? "You were" : `${fired.name} was`}{mole ? " the mole" : " not the mole"}.</h1><p>{mole ? (left > 0 ? "One more is still on the floor." : "The badge has been deactivated.") : "An honest engineer is going home. The mole is not."}</p></> : <><h1>Nobody was fired.</h1><p>Not enough votes for anybody. Back to work.</p></>)}</div></div>;
}
