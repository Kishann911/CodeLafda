"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Snapshot } from "../game/contract";
import { roomAt, roomName } from "../game/map";
import { placeAt } from "../play/truth";
import { Button, Card } from "./bits";
import { Plan } from "./Plan";
import { useEngine, useGame } from "./use";

const WHY: Record<NonNullable<Snapshot["winner"]>["why"], [string, string]> = {
  release: ["The release went out.", "Every ticket is closed. The sale opens on time."], "moles-found": ["The mole is out of the building.", "Prod is boring again, which is the nicest thing anybody can say about prod."],
  dawn: ["The sun came up first.", "It is 06:00. The sale opened on a broken site."], outnumbered: ["There is nobody left to stop them.", "The people who could still log in were not the right people."], overheat: ["The servers shut themselves down.", "Nobody held the cooling in time."],
};
export function End() {
  const e = useEngine(), snap = useGame((s) => s.snap), online = useGame((s) => s.online), training = useGame((s) => s.training), [tab, setTab] = useState<"replay" | "lies" | "people">("replay"), lies = useGame((s) => s.lies);
  if (!snap?.winner) return null; const won = snap.winner.side === snap.me.role, [head, line] = WHY[snap.winner.why], host = !online || snap.hostId === snap.selfId, moles = snap.people.filter((p) => p.role === "mole");
  if (training) return <div className="end short"><header><h1>You found the mole.</h1><p>That is the whole game: fix, notice, remember, speak up. In a real night there are more people, five tickets each, and nobody tells you where to look.</p></header><footer><Button kind="main" onClick={() => { e.quit(); e.go("solo"); }}>Set up a real night</Button><Button onClick={() => e.quit()}>Back to the title</Button></footer></div>;
  return <div className="end"><header><p className={won ? "won" : "lost"}>{won ? "You won" : "You lost"}</p><h1>{head}</h1><p>{line} {moles.length === 1 ? `${moles[0].id === snap.selfId ? "You were" : `${moles[0].name} was`} the mole.` : `The moles were ${moles.map((p) => (p.id === snap.selfId ? "you" : p.name)).join(" and ")}.`}</p></header>
    <section><div className="tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === "replay"} onClick={() => setTab("replay")}>What really happened</button><button type="button" role="tab" aria-selected={tab === "lies"} onClick={() => setTab("lies")}>What was not true ({lies.length})</button><button type="button" role="tab" aria-selected={tab === "people"} onClick={() => setTab("people")}>Everybody</button></div>
      {tab === "replay" ? <Replay snap={snap} /> : tab === "lies" ? <Lies snap={snap} /> : <ul className="roster">{snap.people.map((p) => <li key={p.id} className={p.role}><Card p={p} /><b>{p.name}{p.id === snap.selfId ? " (you)" : ""}</b><span>{p.role === "mole" ? "Mole" : "Engineer"}</span><small>{p.status === "fired" ? "fired" : p.status === "lockedOut" ? "locked out" : "stayed to the end"}</small></li>)}</ul>}</section>
    <footer>{host ? <Button kind="main" onClick={() => e.send({ type: "again" })}>{online ? "Back to the lobby together" : "Another night"}</Button> : <p>The host can start another night.</p>}<Button onClick={() => e.quit()}>Leave the office</Button></footer></div>;
}
function Lies({ snap }: { snap: Snapshot }) {
  const e = useEngine(), lies = useGame((s) => s.lies); if (!lies.length) return <p className="empty">Everything said at the standups matches what the building recorded. Or there was no standup.</p>;
  return <ol className="lies">{lies.map(({ line, really, byMole }) => { const p = snap.people.find((q) => q.id === line.speakerId); return <li key={line.id} style={{ "--seat": p?.color } as React.CSSProperties}><b>{p?.id === snap.selfId ? "You" : p?.name}<span>{byMole ? "mole" : "honest mistake"}, {e.time(line.at)}</span></b><q>{line.text}</q><p>Really: {really}.</p></li>; })}</ol>;
}
/** The night again from above, at about thirty times the speed. */
function Replay({ snap }: { snap: Snapshot }) {
  const e = useEngine(), truth = snap.truth, end = useMemo(() => Math.max(1, ...Object.values(truth?.paths ?? {}).map((p) => p[p.length - 1]?.[0] ?? 0), ...(truth?.timeline ?? []).map((t) => t.at)), [truth]), [play, setPlay] = useState(true), [at, setAt] = useState(0), clock = useRef(0), dots = useRef(new Map<string, SVGGElement>()), list = useRef<HTMLOListElement>(null), calm = e.calm;
  useEffect(() => { if (!truth) return; let raf = 0, last = performance.now(), told = -1; const frame = (now: number) => { raf = requestAnimationFrame(frame); const dt = (now - last) / 1000; last = now; if (play) clock.current = Math.min(end, clock.current + dt * Math.max(12, end / 40)); for (const [id, g] of dots.current) { const p = placeAt(truth.paths, id, clock.current); g.setAttribute("transform", p ? `translate(${p.x.toFixed(2)} ${p.z.toFixed(2)})` : "translate(-99 -99)"); } if (Math.abs(clock.current - told) > 0.5) { told = clock.current; setAt(told); if (told >= end) setPlay(false); } }; raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf); }, [truth, end, play]);
  useEffect(() => { if (calm) setPlay(false); }, [calm]); // eslint-disable-line react-hooks/set-state-in-effect -- starts paused for people who asked for less motion
  const past = (truth?.timeline ?? []).filter((t) => t.at <= at).length; useEffect(() => { const el = list.current?.children[past - 1] as HTMLElement | undefined, box = list.current; if (el && box) box.scrollTop = el.offsetTop - box.clientHeight / 2; }, [past]);
  if (!truth) return <p className="empty">The recording is not available.</p>;
  const spot = truth.timeline[past - 1];
  return <div className="replay"><div><Plan>{spot && spot.x !== undefined && spot.z !== undefined && at - spot.at < 14 && <circle className="plan-spot" cx={spot.x} cy={spot.z} r="1.5" />}{snap.people.map((p) => <g key={p.id} ref={(g) => { if (g) dots.current.set(p.id, g); else dots.current.delete(p.id); }} className={p.role === "mole" ? "dot mole" : "dot"}><circle r="0.62" fill={p.color} /><text y="-0.95">{p.name}</text></g>)}</Plan>
      <div className="scrub"><Button quiet onClick={() => { if (!play && clock.current >= end) clock.current = 0; setPlay(!play); }}>{play ? "Pause" : at >= end ? "Play again" : "Play"}</Button><input type="range" aria-label="Time" min={0} max={end} step={1} value={at} onChange={(ev) => { clock.current = Number(ev.target.value); setAt(clock.current); }} /><time>{e.time(at)}</time></div></div>
    <ol className="timeline" ref={list}>{truth.timeline.map((t, i) => <li key={i} className={i < past ? (i === past - 1 ? "now" : "past") : ""}><button type="button" onClick={() => { clock.current = t.at; setAt(t.at); }}><time>{e.time(t.at)}</time><span>{t.text}{t.x !== undefined && t.z !== undefined && !/ in the | the /.test(t.text) ? `, ${roomName(roomAt(t.x, t.z)?.id ?? "lobby")}` : ""}</span></button></li>)}</ol></div>;
}
