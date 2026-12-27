"use client";
import { useEffect, useMemo, useState } from "react";
import type { Look, Settings } from "../game/contract";
import { LOOK_RANGE } from "../game/sim";
import { cleanRoomCode, hasSeat, newRoomCode, ROOM_CODE } from "../game/session";
import { clearHistory, totals } from "../play/history";
import { cleanMatch, NOBODY } from "../play/prefs";
import { Button, Choice, Sheet, Toggle } from "./bits";
import { useEngine, useGame } from "./use";

/** Address of the room server, without a protocol. Solo play never needs it. */
export const ROOM_HOST = process.env.NEXT_PUBLIC_ROOM_HOST || (process.env.NODE_ENV === "development" ? "localhost:1999" : "");

export function Title() {
  const e = useEngine(), past = useGame((s) => s.past), trained = useGame((s) => s.prefs.trained), t = useMemo(() => totals(past), [past]);
  const rows: { name: string; note: string; go: () => void }[] = [
    { name: "Start a night", note: "Alone, with a team of bots who lie, remember and vote", go: () => e.go("solo") }, { name: "Play with friends", note: "Up to ten people, by room code", go: () => e.go("online") },
    { name: "First night", note: trained ? "The 90 second walk-through, again" : "New here? 90 seconds, inside the office", go: () => e.train() }, { name: "Past nights", note: t.played ? `${t.won} of ${t.played} won on this device` : "Nothing yet", go: () => e.go("past") }, { name: "How it works", note: "The rules on one page", go: () => e.go("guide") }, { name: "Settings", note: "Sound, picture, controls", go: () => e.go("options") },
  ];
  return <main className="title"><header><h1>CodeLafda</h1><p>It is 02:47 in Bengaluru. Prod is down, the sale opens at sunrise, and somebody on this floor is breaking it on purpose.</p></header>
    <nav aria-label="Main menu"><ul className="directory">{rows.map((r, i) => <li key={r.name}><button type="button" className={i === 0 ? "first" : ""} onClick={() => { e.wake(); r.go(); }} onMouseEnter={() => e.cue("tick")}><b>{r.name}</b><span>{r.note}</span></button></li>)}</ul></nav></main>;
}

const PARTS: { key: keyof typeof LOOK_RANGE; label: string }[] = [{ key: "hairStyle", label: "Hair" }, { key: "hair", label: "Hair colour" }, { key: "skin", label: "Skin" }, { key: "top", label: "Shirt" }, { key: "bottom", label: "Trousers" }, { key: "build", label: "Build" }];
function Wardrobe() {
  const e = useEngine(), p = useGame((s) => s.prefs), [name, setName] = useState(p.name), set = (look: Partial<Look>) => { e.setPrefs({ look: { ...p.look, ...look } }); e.cue("paper"); };
  return <div className="wardrobe"><label className="field"><span className="label">Name on your badge</span><input value={name} maxLength={16} placeholder={NOBODY} autoComplete="nickname" onChange={(ev) => { setName(ev.target.value); e.setPrefs({ name: ev.target.value }); }} onBlur={() => setName(p.name)} /></label>
    <ul>{PARTS.map(({ key, label }) => { const n = LOOK_RANGE[key], v = p.look[key] as number; return <li key={key}><span>{label}</span><button type="button" aria-label={`Previous ${label.toLowerCase()}`} onClick={() => set({ [key]: (v + n - 1) % n })}>&lsaquo;</button><output>{v + 1} of {n}</output><button type="button" aria-label={`Next ${label.toLowerCase()}`} onClick={() => set({ [key]: (v + 1) % n })}>&rsaquo;</button></li>; })}</ul>
    <div className="row"><Toggle label="Glasses" value={p.look.glasses} onChange={(glasses) => set({ glasses })} /><Button onClick={() => set({ skin: Math.floor(Math.random() * 6), hair: Math.floor(Math.random() * 5), hairStyle: Math.floor(Math.random() * 8), top: Math.floor(Math.random() * 10), bottom: Math.floor(Math.random() * 5), build: Math.floor(Math.random() * 3), glasses: Math.random() < 0.4 })}>Surprise me</Button></div></div>;
}
export function MatchForm({ value, onChange, solo }: { value: Settings; onChange: (s: Settings) => void; solo?: boolean }) {
  const set = (p: Partial<Settings>) => onChange(cleanMatch({ ...value, ...p }));
  return <div className="form"><Choice label="Difficulty" value={value.difficulty} onChange={(difficulty) => set({ difficulty })} options={[{ value: "intern", label: "Intern", note: "Short bugs. Bots forget things and lie badly." }, { value: "senior", label: "Senior", note: "Real bugs. Bots compare stories." }, { value: "staff", label: "Staff", note: "Nasty bugs. Bots read the logs, and so does the mole." }]} />
    <Choice label="Code tickets" value={value.noCode ? "pick" : "write"} onChange={(v) => set({ noCode: v === "pick" })} options={[{ value: "write", label: "Write the fix", note: "Real JavaScript, run against real tests." }, { value: "pick", label: "Find the broken line", note: "Read the code and choose the fix. No typing." }]} />
    {solo && <Choice label="Your side" value={value.rolePreference ?? "any"} onChange={(v) => onChange(cleanMatch({ ...value, rolePreference: v === "any" ? undefined : v }))} options={[{ value: "any", label: "Surprise me" }, { value: "engineer", label: "Engineer" }, { value: "mole", label: "Mole" }]} />}
    <Choice label="People on the floor" value={value.seats} onChange={(seats) => set({ seats })} options={[5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: String(n) }))} /><Choice label="Moles" value={value.moles} onChange={(moles) => set({ moles })} options={[{ value: 1, label: "One" }, { value: 2, label: "Two", disabled: value.seats < 7, note: "They know each other." }]} />
    <Choice label="The night lasts" value={value.matchMinutes} onChange={(matchMinutes) => set({ matchMinutes })} options={[8, 12, 16].map((n) => ({ value: n, label: `${n} minutes` }))} /></div>;
}
export function SoloSetup() {
  const e = useEngine(), settings = useGame((s) => s.prefs.settings);
  return <main className="setup"><Sheet title="Start a night" sub="No account and no internet needed once the page has loaded." onClose={() => e.go("title")} closeLabel="Back"><div className="columns"><Wardrobe /><MatchForm solo value={settings} onChange={(s) => e.setPrefs({ settings: s })} /></div><footer><Button kind="main" className="wide" onClick={() => e.solo()}>Badge in</Button></footer></Sheet></main>;
}
export function Online({ code }: { code?: string }) {
  const e = useEngine(), [room, setRoom] = useState(code ?? ""), clean = cleanRoomCode(room), ok = ROOM_CODE.test(clean), join = (c: string) => { history.replaceState(null, "", `/room/${c}`); e.join(c, ROOM_HOST); };
  return <main className="setup"><Sheet title="Play with friends" sub="Bots fill the empty seats, and take over if somebody drops out." onClose={() => { if (location.pathname !== "/") history.replaceState(null, "", "/"); e.go("title"); }} closeLabel="Back">{ROOM_HOST ? <div className="columns"><Wardrobe /><div className="form"><form className="join" onSubmit={(ev) => { ev.preventDefault(); if (ok) join(clean); }}><label htmlFor="code">Room code</label><div><input id="code" value={room} onChange={(ev) => setRoom(ev.target.value.toUpperCase())} placeholder="Five letters" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} /><Button kind="main" type="submit" disabled={!ok}>Join</Button></div></form><p className="or">or</p><Button className="wide" onClick={() => join(newRoomCode())}>Open a new room</Button><p className="note">You get a code and a link to send to the others. Rooms close when everybody has left.</p></div></div>
    : <div className="offline"><p>This copy of CodeLafda has no room server, so playing together is switched off. Everything else works: a night alone against the bots is the full game.</p><p className="note">Running your own copy? The README explains how to deploy the free room server and set <code>NEXT_PUBLIC_ROOM_HOST</code>.</p><Button kind="main" onClick={() => e.go("solo")}>Start a night alone</Button></div>}</Sheet></main>;
}
export function Lobby() {
  const e = useEngine(), snap = useGame((s) => s.snap), room = useGame((s) => s.room), [copied, setCopied] = useState(false); if (!snap) return null; const host = snap.hostId === snap.selfId, me = snap.people.find((p) => p.id === snap.selfId), humans = snap.people.filter((p) => !p.bot), waiting = humans.filter((p) => !p.ready && p.id !== snap.hostId), url = typeof location !== "undefined" ? `${location.origin}/room/${room}` : "";
  return <main className="setup lobby"><Sheet title={`Room ${room}`} sub="Everybody waits by the lifts until the host starts the night." onClose={() => { history.replaceState(null, "", "/"); e.quit(); }} closeLabel="Leave"><div className="share"><code>{url}</code><Button onClick={() => { navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }, () => e.toast("Copying was not allowed. Select the link instead.")); }}>{copied ? "Copied" : "Copy the link"}</Button></div>
    <ul className="team wide">{humans.map((p) => <li key={p.id}><i style={{ background: p.color }} /><span>{p.name}{p.id === snap.selfId ? " (you)" : ""}</span><small>{p.id === snap.hostId ? "host" : p.ready ? "ready" : p.connected ? "not ready" : "disconnected"}</small>{host && p.id !== snap.selfId && <Button kind="text" onClick={() => e.send({ type: "kick", personId: p.id })}>Remove</Button>}</li>)}<li className="bots">{snap.settings.seats - humans.length > 0 ? `${snap.settings.seats - humans.length} bots will fill the other seats` : "Every seat is taken by a person"}</li></ul>
    {host ? <><MatchForm value={snap.settings} onChange={(settings) => e.send({ type: "settings", settings })} /><footer><Button kind="main" className="wide" onClick={() => e.send({ type: "start" })}>{waiting.length ? `Start without waiting for ${waiting.length === 1 ? waiting[0].name : `${waiting.length} people`}` : "Start the night"}</Button></footer></> : <footer><Button kind="main" className="wide" onClick={() => e.send({ type: "ready", ready: !me?.ready })}>{me?.ready ? "Not ready after all" : "I am ready"}</Button><p className="note">{snap.settings.seats} people, {snap.settings.moles === 1 ? "one mole" : "two moles"}, {snap.settings.difficulty}, {snap.settings.matchMinutes} minutes, {snap.settings.noCode ? "no typing" : "real code"}.</p></footer>}</Sheet></main>;
}
export function Connecting() {
  const e = useEngine(), link = useGame((s) => s.link), why = useGame((s) => s.linkWhy), room = useGame((s) => s.room), leave = () => { history.replaceState(null, "", "/"); e.quit(); };
  return <div className="veil"><Sheet title={link === "closed" ? "The room closed the door" : `Looking for room ${room}`} sub={why ?? (link === "closed" ? "The connection has ended." : "One moment.")} className="small"><div className="stack">{link === "closed" && <Button kind="main" onClick={() => { leave(); e.go("solo"); }}>Play alone instead</Button>}<Button onClick={leave}>{link === "closed" ? "Back to the title" : "Cancel"}</Button></div></Sheet></div>;
}

const DAY = (at: number) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const HOW: Record<string, string> = { release: "the release went out", "moles-found": "every mole was fired", dawn: "the sun came up", outnumbered: "the moles took over", overheat: "the servers overheated" };
export function Past() {
  const e = useEngine(), past = useGame((s) => s.past), t = totals(past), [sure, setSure] = useState(false);
  return <main className="setup"><Sheet title="Past nights" sub="Kept on this device only." onClose={() => e.go("title")} closeLabel="Back">{!past.length ? <div className="empty"><p>You have not finished a night yet.</p><Button kind="main" onClick={() => e.go("solo")}>Start one</Button></div> : <><dl className="totals"><div><dt>Won</dt><dd>{t.won}<small> of {t.played}</small></dd></div><div><dt>As engineer</dt><dd>{t.asEngineer[0]}<small> of {t.asEngineer[1]}</small></dd></div><div><dt>As mole</dt><dd>{t.asMole[0]}<small> of {t.asMole[1]}</small></dd></div><div><dt>Tickets closed</dt><dd>{t.ticketsClosed}</dd></div></dl>
    <ol className="nights">{[...past].reverse().map((m) => <li key={m.at} className={m.won ? "won" : "lost"}><b>{m.won ? "Won" : "Lost"}</b><span>as {m.role === "mole" ? "the mole" : "an engineer"}: {HOW[m.why]}<small>{m.seats} people, {m.difficulty}{m.online ? ", online" : ""}{m.fired ? ", you were fired" : ""}</small></span><time>{DAY(m.at)}</time></li>)}</ol><Button kind={sure ? "danger" : "text"} onClick={() => { if (!sure) { setSure(true); return; } clearHistory(); e.store.set({ past: [] }); setSure(false); }}>{sure ? "Really forget all of it" : "Forget these nights"}</Button></>}</Sheet></main>;
}
export function Guide() {
  const e = useEngine();
  return <main className="setup"><Sheet title="How it works" onClose={() => e.go("title")} closeLabel="Back"><div className="guide">
    <section><h3>If you are an engineer</h3><p>Walk to your tickets and close them. Some are real code with real tests, others are jobs for your hands. When every ticket on the floor is closed, the release goes out and you win. You also win by voting out every mole.</p></section>
    <section><h3>If you are the mole</h3><p>Make it to sunrise. Revoke people&rsquo;s access when nobody is looking, cut the power, stop the cooling, push a bad commit, use the service shafts. Then look people in the eye and explain where you were.</p></section>
    <section><h3>The building remembers</h3><p>Badge doors write down who opened them. Merged code leaves a signed commit, and a bad commit leaves the desk it came from. Four cameras show the floor live in the Control Room. Bots remember who they saw. A lie can be checked.</p></section>
    <section><h3>Standups</h3><p>Reporting a locked laptop or ringing the bell brings everybody to the table. Say where you were, put what you saw on the table, ask people, then vote. The person with the most votes goes to the lift.</p></section>
    <section><h3>If you are locked out</h3><p>You keep working remotely. Your tickets still count, but nobody in the office can see or hear you.</p></section></div><footer><Button kind="main" onClick={() => e.train()}>Try it, 90 seconds</Button><Button onClick={() => e.go("solo")}>Start a night</Button></footer></Sheet></main>;
}
/** Opened by a room link: straight back to the seat after a reload, otherwise to the form with the code filled in. */
export function useDeepLink(code?: string) { const e = useEngine(), ready = useGame((s) => s.loading >= 1); useEffect(() => { if (!code || !ready) return; if (ROOM_HOST && hasSeat(ROOM_HOST, code)) e.join(code, ROOM_HOST); else e.store.set({ screen: "online" }); }, [code, e, ready]); }
