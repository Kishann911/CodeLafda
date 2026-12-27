"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Engine } from "../play/engine";
import { BadgeLog, Cctv } from "./Watch";
import { End } from "./End";
import { Briefing, ChatPanel, Hud, LockedOut, Menu, Notices, PhonePanel, Prompt } from "./Hud";
import { BootJob, BreakerJob, CoolingJob, DialJob, LogsJob, PatchJob } from "./Jobs";
import { Options } from "./Options";
import { MapPanel, SabotagePanel, ShaftPanel } from "./Plan";
import { Standup, Verdict } from "./Standup";
import { Connecting, Guide, Lobby, Online, Past, SoloSetup, Title, useDeepLink } from "./Title";
import { EngineContext, useEngine, useGame } from "./use";

const Terminal = dynamic(() => import("./Terminal"), { ssr: false, loading: () => <section className="terminal"><p className="empty">Waking the monitor</p></section> });

export default function Game({ code }: { code?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => { if (!canvas.current) return; const e = new Engine(canvas.current); setEngine(e); void e.start(); if (new URLSearchParams(location.search).has("test")) (window as unknown as { lafda?: Engine }).lafda = e; return () => { e.dispose(); setEngine(null); }; }, []);
  return <div className="game"><canvas ref={canvas} aria-label="The office, seen through your eyes" />{engine && <EngineContext.Provider value={engine}><Interface code={code} /></EngineContext.Provider>}</div>;
}
function Interface({ code }: { code?: string }) {
  const e = useEngine(), overlay = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), loading = useGame((s) => s.loading), what = useGame((s) => s.what), failed = useGame((s) => s.failed), screen = useGame((s) => s.screen), big = useGame((s) => s.prefs.bigText), motion = useGame((s) => s.prefs.motion), [slow, setSlow] = useState(false); useDeepLink(code);
  useEffect(() => { e.attach(overlay.current, prompt.current); return () => e.attach(null, null); }, [e]); useEffect(() => { document.documentElement.dataset.text = big ? "large" : ""; document.documentElement.dataset.motion = motion; }, [big, motion]); useEffect(() => { const t = setTimeout(() => setSlow(true), 9000); return () => clearTimeout(t); }, []);
  return <>{screen !== "match" && <div className={`shade ${screen}`} aria-hidden />}<div className="overlay" ref={overlay} aria-hidden /><div className="prompt" ref={prompt} role="status"><Prompt /></div>
    {failed ? <div className="veil solid"><section className="problem" role="alert"><h1>The office is closed</h1><p>{failed}</p><button type="button" className="btn btn-main" onClick={() => location.reload()}>Try again</button></section></div> : loading < 1 ? <div className="loading" role="status"><h1>CodeLafda</h1><p>{what || "Opening the office"}</p><i><b style={{ transform: `scaleX(${loading})` }} /></i>{slow && <small>The first visit downloads about 9 MB. After that it is quick.</small>}</div>
      : screen === "title" ? <Title /> : screen === "solo" ? <SoloSetup /> : screen === "online" ? <Online code={code} /> : screen === "past" ? <Past /> : screen === "guide" ? <Guide /> : screen === "options" ? <main className="setup"><Options onClose={() => e.go("title")} /></main> : <Match />}</>;
}
function Match() {
  const phase = useGame((s) => s.snap?.phase), panel = useGame((s) => s.panel), menu = useGame((s) => s.menu), link = useGame((s) => s.link), online = useGame((s) => s.online), [options, setOptions] = useState(false);
  if (!phase || (online && link === "closed")) return <Connecting />;
  const s = panel?.kind === "station" ? panel.station : undefined, t = panel?.kind === "station" ? panel.ticket : undefined;
  return <>{link === "reconnecting" && <p className="relink" role="alert">Connection lost. Getting you back to your seat.</p>}
    {phase === "lobby" && <Lobby />}{phase === "briefing" && <Briefing />}{phase === "shift" && <Hud />}{(phase === "standup" || phase === "vote") && <Standup />}{phase === "verdict" && <Verdict />}{phase === "over" && <End />}
    {s && phase === "shift" && (s.kind === "terminal" ? <Terminal key={`${s.id}${t?.challengeId ?? ""}`} station={s} ticket={t} /> : s.kind === "patch" && t ? <PatchJob key={t.id} ticket={t} /> : s.kind === "rackboot" && t ? <BootJob key={t.id} ticket={t} station={s} /> : s.kind === "logs" && t ? <LogsJob key={t.id} ticket={t} /> : s.kind === "dial" && t ? <DialJob key={t.id} ticket={t} station={s} /> : s.kind === "breaker" ? <BreakerJob /> : s.kind === "cooling" ? <CoolingJob station={s} /> : s.kind === "cctv" ? <Cctv /> : s.kind === "badgelog" ? <BadgeLog /> : s.kind === "shaft" ? <ShaftPanel from={s.id} /> : null)}
    {panel?.kind === "map" && <MapPanel />}{panel?.kind === "phone" && <PhonePanel />}{panel?.kind === "sabotage" && <SabotagePanel />}{panel?.kind === "chat" && <ChatPanel />}<LockedOut />{menu && !options && <Menu onOptions={() => setOptions(true)} />}{menu && options && <div className="veil"><Options onClose={() => setOptions(false)} /></div>}<Notices /></>;
}
