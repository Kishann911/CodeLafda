"use client";
import { autocompletionOff, editorSetup } from "./editor";
import { EditorView } from "@codemirror/view";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { challengeById, withLine } from "../game/challenges";
import { runChallenge } from "../game/challenges/run";
import type { Challenge, Commit, RunResult, Ticket } from "../game/contract";
import { STATIONS, type Station } from "../game/map";
import { shuffleOptions } from "../play/puzzles";
import { Button } from "./bits";
import { markLine } from "./editor";
import { useEngine, useGame } from "./use";

/** Unfinished work stays on the desk when you walk away. */
const drafts = new Map<string, string>();

export default function Terminal({ station, ticket }: { station: Station; ticket?: Ticket }) {
  const e = useEngine(), challenge = challengeById(ticket?.challengeId), noCode = useGame((s) => !!s.snap?.settings.noCode), [tab, setTab] = useState<"code" | "log">(challenge ? "code" : "log");
  return <section role="dialog" aria-modal="true" aria-label={station.name} className="terminal">
    <header><div className="tabs" role="tablist">{challenge && <button type="button" role="tab" aria-selected={tab === "code"} onClick={() => setTab("code")}>{challenge.file}</button>}<button type="button" role="tab" aria-selected={tab === "log"} onClick={() => setTab("log")}>Git log</button></div><span className="host">{station.name}</span><Button quiet className="close" onClick={() => e.close()}>Leave <kbd>Esc</kbd></Button></header>
    {challenge && ticket && <div hidden={tab !== "code"} className="pane">{noCode ? <Pick c={challenge} ticket={ticket} /> : <Code c={challenge} ticket={ticket} />}</div>}
    {tab === "log" && <GitLog />}
  </section>;
}

function useClosing(ticket: Ticket) {
  const e = useEngine(), opened = useRef(0), done = useGame((s) => !!s.snap?.tickets.find((t) => t.id === ticket.id)?.done); useEffect(() => { opened.current = performance.now(); }, []);
  // The match refuses an answer that comes faster than anybody could read the code
  const send = useCallback((code: string | undefined, least: number) => { const wait = Math.max(0, least - (performance.now() - opened.current)); setTimeout(() => e.solve(ticket, code), wait + 60); }, [e, ticket]);
  return { done, send };
}

function Code({ c, ticket }: { c: Challenge; ticket: Ticket }) {
  const e = useEngine(), host = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null), [result, setResult] = useState<RunResult | null>(null), [running, setRunning] = useState(false), [hint, setHint] = useState(false), { done, send } = useClosing(ticket), busy = useRef(false), key = `${ticket.id}:${c.id}`;
  const run = useCallback(async () => { const v = view.current; if (!v || busy.current) return; busy.current = true; setRunning(true); const code = v.state.doc.toString(); try { const r = await runChallenge(c, code); setResult(r); markLine(v, r.error?.line, r.error?.message); e.cue(r.ok ? "good" : "bad"); if (r.ok) send(code, 4100); } finally { busy.current = false; setRunning(false); } }, [c, e, send]);
  const latest = useRef(run); useEffect(() => { latest.current = run; }, [run]);
  useEffect(() => {
    if (!host.current) return; const v = new EditorView({ parent: host.current, doc: drafts.get(key) ?? c.starter, extensions: [editorSetup(() => void latest.current(), () => e.close(), () => e.cue("key")), autocompletionOff, EditorView.updateListener.of((u) => { if (u.docChanged) drafts.set(key, u.state.doc.toString()); })] }); view.current = v; v.focus();
    return () => { v.destroy(); view.current = null; };
  }, [c, e, key]);
  const reset = () => { const v = view.current; if (!v) return; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: c.starter } }); markLine(v); setResult(null); v.focus(); };
  const bad = result?.results.filter((r) => !r.ok).length ?? 0;
  return <><div className="story"><h2>{c.title}</h2><p>{c.story}</p>{hint && <p className="hint">{c.hint}</p>}</div>
    <div className="editor" ref={host} aria-label="Code editor" />
    <div className="run"><Button kind="main" onClick={() => void run()} disabled={running || done}>{done ? "Merged" : running ? "Running" : "Run the tests"} {!done && <kbd>{typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl"} Enter</kbd>}</Button><Button onClick={() => setHint(!hint)}>{hint ? "Hide the hint" : "Hint"}</Button><Button onClick={reset}>Start over</Button><span role="status">{done ? "Ticket closed." : result ? (result.ok ? "All green. Merging." : result.error && !result.results.some((r) => r.ok) ? "It did not run." : `${bad} of ${result.results.length} failing`) : ""}</span></div>
    <Tests result={result} c={c} /></>;
}
function Tests({ result, c }: { result: RunResult | null; c: Challenge }) {
  if (!result) return <ul className="tests">{c.tests.filter((t) => !t.hidden).map((t) => <li key={t.label} className="todo"><i aria-hidden />{t.label}</li>)}</ul>;
  return <ul className="tests" aria-live="polite">{result.error && <li className="broke"><b>{result.error.line ? `Line ${result.error.line}: ` : ""}{result.error.message}</b></li>}
    {result.results.map((t) => <li key={t.label} className={t.ok ? "ok" : "no"}><i aria-hidden /><span>{t.label}<span className="sr">{t.ok ? " passed" : " failed"}</span></span>{!t.ok && !t.hidden && <dl><dt>expected</dt><dd>{t.expected}</dd><dt>got</dt><dd>{t.got}</dd></dl>}{!t.ok && t.hidden && <em>A hidden case. Think about the edges.</em>}</li>)}
    {result.logs.length > 0 && <li className="logs"><pre>{result.logs.join("\n")}</pre></li>}</ul>;
}

/** For people who do not write code: find the broken line, then choose what it should say. */
function Pick({ c, ticket }: { c: Challenge; ticket: Ticket }) {
  const e = useEngine(), lines = useMemo(() => c.starter.split("\n"), [c]), options = useMemo(() => shuffleOptions(c.noCode.options, ticket.seed), [c, ticket]), [line, setLine] = useState<number | null>(null), [wrong, setWrong] = useState<number[]>([]), [choice, setChoice] = useState<number | null>(null), [checking, setChecking] = useState(false), { done, send } = useClosing(ticket), found = line === c.noCode.line;
  const pickLine = (i: number) => { if (done || found) return; if (i === c.noCode.line) { e.cue("good"); setLine(i); } else { e.cue("bad"); setWrong((w) => [...w, i]); } };
  const pickFix = async (i: number) => { setChoice(i); setChecking(true); const r = await runChallenge(c, withLine(c, options.list[i])); setChecking(false); if (r.ok) { e.cue("good"); send(undefined, 1600); } else e.cue("bad"); };
  const right = choice === options.right;
  return <><div className="story"><h2>{c.title}</h2><p>{c.story}</p><p className="ask">{done ? "Merged." : !found ? "Which line is broken? Pick it." : right ? "That is it. Merging." : "Now choose what it should say."}</p></div>
    <ol className="source">{lines.map((l, i) => <li key={i}><button type="button" disabled={!l.trim() || wrong.includes(i) || found} className={wrong.includes(i) ? "wrong" : found && i === line ? "found" : ""} onClick={() => pickLine(i)}><code>{found && right && i === line ? withLine(c, options.list[choice]).split("\n")[i] : l || " "}</code></button></li>)}</ol>
    {found && <div className="fixes" role="group" aria-label="Fixes">{options.list.map((o, i) => <button key={i} type="button" disabled={checking || done || right} className={choice === i ? (right ? "yes" : checking ? "" : "no") : ""} onClick={() => void pickFix(i)}><code>{o}</code></button>)}</div>}
    {choice !== null && !checking && <p className="why" role="status">{right ? c.noCode.why : "The tests still fail with that one."}</p>}</>;
}

function GitLog() {
  const e = useEngine(), [log, setLog] = useState<Commit[] | null>(null), people = useGame((s) => s.snap?.people ?? []);
  useEffect(() => { let on = true; const load = () => void e.session?.gitLog().then((l) => { if (on) setLog([...l].sort((a, b) => b.at - a.at)); }); load(); const t = setInterval(load, 2000); return () => { on = false; clearInterval(t); }; }, [e]);
  if (!log) return <div className="pane"><p className="empty">Fetching</p></div>;
  return <div className="pane gitlog"><p className="lead">Every closed code ticket leaves a signed commit. A commit without a name was pushed by somebody who did not want to leave one, but the desk it came from is recorded.</p>{log.length === 0 ? <p className="empty">Nothing has been merged tonight.</p> : <ol>{log.map((c) => { const by = people.find((p) => p.id === c.authorId); return <li key={c.hash + c.at} className={c.authorId ? "" : "unsigned"}><code>{c.hash}</code><span><b>{c.message}</b><small>{by ? by.name : c.authorId ? "Someone" : "No author"}, from the {STATIONS.find((s) => s.id === c.stationId)?.name ?? c.stationId}</small></span><time>{e.time(c.at)}</time></li>; })}</ol>}</div>;
}
