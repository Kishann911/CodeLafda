"use client";
import { useMemo, useRef, useEffect, type ReactNode } from "react";
import { DOORS, FLOOR, roomAt, roomName, ROOMS, STATIONS, type RoomId } from "../game/map";
import { LOCKABLE } from "../game/sim";
import type { SabotageKind } from "../game/contract";
import { Button, Sheet } from "./bits";
import { useEngine, useGame } from "./use";

/** The 14th floor from above, drawn from the same data as the walls. */
export function Plan({ children, className = "", names = true, lit, onRoom, pickable }: { children?: ReactNode; className?: string; names?: boolean; lit?: RoomId; onRoom?: (r: RoomId) => void; pickable?: readonly RoomId[] }) {
  return <svg className={`plan ${className}`} viewBox={`-0.6 -0.6 ${FLOOR.width + 1.2} ${FLOOR.depth + 1.2}`} role={onRoom ? "group" : "img"} aria-label="Plan of the 14th floor">
    {ROOMS.map((r) => { const can = pickable?.includes(r.id); return <g key={r.id} className={`plan-room${r.outdoor ? " out" : ""}${lit === r.id ? " lit" : ""}${can ? " can" : ""}`} {...(can && onRoom ? { role: "button", tabIndex: 0, "aria-label": r.name, onClick: () => onRoom(r.id), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRoom(r.id); } } } : {})}>
      <rect x={r.x0} y={r.z0} width={r.x1 - r.x0} height={r.z1 - r.z0} />{names && <text x={(r.x0 + r.x1) / 2} y={(r.z0 + r.z1) / 2 + 0.35}>{r.name}</text>}</g>; })}
    {DOORS.map((d) => <line key={d.id} className={d.door ? (d.badge ? "plan-door badge" : "plan-door") : "plan-arch"} x1={d.along === "x" ? d.x - d.width / 2 : d.x} x2={d.along === "x" ? d.x + d.width / 2 : d.x} y1={d.along === "z" ? d.z - d.width / 2 : d.z} y2={d.along === "z" ? d.z + d.width / 2 : d.z} />)}
    {children}
  </svg>;
}
/** You are here. Moved directly, ten times a second, without drawing the page again. */
function Here() {
  const e = useEngine(), ref = useRef<SVGGElement>(null);
  useEffect(() => { const put = () => ref.current?.setAttribute("transform", `translate(${e.self.x.toFixed(2)} ${e.self.z.toFixed(2)}) rotate(${((-e.self.yaw * 180) / Math.PI).toFixed(1)})`); put(); const t = setInterval(put, 100); return () => clearInterval(t); }, [e]);
  return <g ref={ref} className="plan-here"><path d="M0 -1.15 L0.72 0.8 L0 0.4 L-0.72 0.8 Z" /></g>;
}
export function MapPanel() {
  const e = useEngine(), snap = useGame((s) => s.snap); if (!snap) return null; const wifi = snap.sabotages.some((q) => q.kind === "wifi"), out = snap.sabotages.flatMap((q) => q.fix ?? []), open = snap.tickets.filter((t) => !t.done), here = roomAt(e.self.x, e.self.z)?.id;
  return <Sheet title="14th floor" sub={here ? `You are in the ${roomName(here)}` : undefined} className="map" onClose={() => e.close()}>
    {wifi ? <p className="empty">The map is on the office wifi, and the office wifi is down.</p> : <>
      <Plan lit={here}>{open.map((t) => { const s = STATIONS.find((q) => q.id === t.stationId)!; return <g key={t.id} className="plan-ticket" transform={`translate(${s.x} ${s.z})`}><circle r="0.62" /><title>{t.title}</title></g>; })}
        {out.map((f) => { const s = STATIONS.find((q) => q.id === f.stationId)!; return <g key={f.stationId} className="plan-fix" transform={`translate(${s.x} ${s.z})`}><circle r="1.3" /><circle r="0.6" /></g>; })}
        {snap.me.role === "mole" && STATIONS.filter((s) => s.kind === "shaft").map((s) => <rect key={s.id} className="plan-shaft" x={s.x - 0.45} y={s.z - 0.45} width="0.9" height="0.9" />)}<Here /></Plan>
      <ul className="legend"><li><i className="k-you" />You</li><li><i className="k-ticket" />Your tickets</li><li><i className="k-badge" />Badge door, logged</li>{out.length > 0 && <li><i className="k-fix" />Fix this now</li>}{snap.me.role === "mole" && <li><i className="k-shaft" />Service shaft</li>}</ul></>}
  </Sheet>;
}

const TOOLS: { kind: SabotageKind; name: string; what: string }[] = [
  { kind: "blackout", name: "Cut the power", what: "Dark until the main breaker is reset. No cameras, no badge log." },
  { kind: "overheat", name: "Stop the cooling", what: "Two people must hold both cooling units together, or the night is lost." },
  { kind: "wifi", name: "Take the wifi down", what: "Nobody sees the map, the tickets or the release bar for a while." },
  { kind: "badcommit", name: "Push a bad commit", what: "Reopens a closed code ticket. Stand at a terminal to do it, and mind the git log." },
  { kind: "doors", name: "Lock the doors", what: "Pick a room on the plan." },
];
export function SabotagePanel() {
  const e = useEngine(), snap = useGame((s) => s.snap); if (!snap) return null; const wait = Math.max(0, Math.ceil((snap.me.sabotageReadyAt ?? 0) - snap.now)), busy = snap.sabotages.length > 0, off = wait > 0 || busy;
  const run = (kind: SabotageKind, room?: RoomId) => { e.send({ type: "sabotage", kind, room }); e.close(); };
  return <Sheet title="Make some trouble" sub={busy ? "One thing at a time. Something is already broken." : wait ? `Ready in ${wait} s` : "Ready"} className="sabotage" onClose={() => e.close()}>
    <ul className="tools">{TOOLS.filter((t) => t.kind !== "doors").map((t) => <li key={t.kind}><button type="button" disabled={off} onClick={() => run(t.kind)}><b>{t.name}</b><span>{t.what}</span></button></li>)}</ul>
    <h3>Lock the doors of a room for {12} seconds</h3><Plan pickable={off ? [] : LOCKABLE} onRoom={(r) => run("doors", r)} /></Sheet>;
}
export function ShaftPanel({ from }: { from: string }) {
  const e = useEngine(), exits = useMemo(() => STATIONS.filter((s) => s.kind === "shaft" && s.id !== from), [from]);
  return <Sheet title="Service shaft" sub="No badge reader in here. Climb out where nobody is looking." className="small" onClose={() => e.close()}><div className="stack">{exits.map((s) => <Button key={s.id} kind="main" onClick={() => { e.send({ type: "shaft", toId: s.id }); e.close(); }}>{roomName(s.room)}</Button>)}</div></Sheet>;
}
