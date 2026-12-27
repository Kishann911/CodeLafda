/** The game on this side of the wire: movement, camera, people, doors, sound, and what the interface shows. No React in here. */
import * as THREE from "three";
import type { Command, GameEvent, PersonView, Session, Snapshot, Ticket } from "../game/contract";
import { RULES } from "../game/contract";
import { canSee, DOORS, doorBox, roomAt, roomName, slide, SOLIDS, STATIONS, type Box, type RoomId, type Station } from "../game/map";
import { SEAT_COLORS } from "../game/sim";
import { storyTime } from "../game/sim/clock";
import { joinRoom, startSolo } from "../game/session";
import { Sound, Voices, type Cue } from "../sound/engine";
import { Stage } from "../world/stage";
import type { Action } from "./controls";
import { loadHistory, recordOf, saveMatch } from "./history";
import { Input } from "./input";
import { cleanPrefs, loadPrefs, NOBODY, savePrefs, type Prefs } from "./prefs";
import { atStation, briefingPose, dressPose, DRESSING, endPose, endStand, lobbyPose, makeRoom, mixPose, openView, present, seatOf, shotAt, smooth, speakFor, tableClose, tableWide, throughCamera, TITLE, TITLE_PEOPLE, VERDICT_CUT, verdictCrowd, verdictPose, verdictWalk, type Pose, type Stand } from "./scenes";
import { Memory } from "./seen";
import { Store, type Caption, type Panel, type Screen } from "./state";
import { Track, turn } from "./track";
import { startTraining } from "./training";
import { liesIn } from "./truth";
import { holdOf, promptFor, STATION } from "./work";

const EYE = 1.6, TITLE_LOOKS = [
  { skin: 1, hair: 0, hairStyle: 4, top: 4, bottom: 0, build: 0, glasses: false }, { skin: 2, hair: 1, hairStyle: 1, top: 1, bottom: 1, build: 1, glasses: true }, { skin: 3, hair: 0, hairStyle: 7, top: 7, bottom: 3, build: 0, glasses: false },
  { skin: 4, hair: 0, hairStyle: 5, top: 2, bottom: 1, build: 1, glasses: true }, { skin: 1, hair: 2, hairStyle: 2, top: 3, bottom: 2, build: 2, glasses: false }, { skin: 2, hair: 4, hairStyle: 3, top: 6, bottom: 1, build: 1, glasses: true },
];
const alarmText: Record<string, string> = { blackout: "The power is out", overheat: "The server room is overheating", doors: "Doors locked", badcommit: "Somebody pushed a bad commit", wifi: "The office wifi is down" };

export class Engine {
  readonly store: Store; readonly sound = new Sound(); readonly voices = new Voices(); readonly memory = new Memory(); stage: Stage | null = null; session: Session | null = null; input: Input;
  readonly self = { x: 26, z: 27, yaw: 0, pitch: 0, vx: 0, vz: 0, walked: 0, stride: 0, speed: 0 }; private pose: Pose = TITLE[0].from; private blend = { from: TITLE[0].from, t: 1, time: 1 }; private sceneKey = ""; private sceneT = 0; private titleShot = 0;
  private tracks = new Map<string, Track>(); private speaking = new Map<string, number>(); private speaker: { id: string; since: number; until: number } | null = null; private raf = 0; private last = 0; private clock = 0; private sentAt = 0; private sent = { x: 0, z: 0, yaw: 0, pose: "" }; private off: (() => void)[] = []; private uid = 1; private clunk = 0; private typeAt = new Map<string, number>(); private revokeT = 0; private hadStruck = 0; private frozen = false; private overlay: HTMLElement | null = null; private tags = new Map<string, HTMLElement>(); private promptEl: HTMLElement | null = null; private gone = false; private lineIds = new Set<string>(); private walk: { x: number; z: number; yaw: number } | null = null; private night = 0; private frame = 0; private v = new THREE.Vector3(); private wideUntil = 0;
  /** Milliseconds between frames, newest last, for the performance check. */ readonly frames: number[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    const prefs = loadPrefs(); this.store = new Store({ loading: 0, what: "Opening the office", screen: "title", prefs, snap: null, link: "closed", online: false, panel: null, menu: false, locked: false, touch: typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches, pad: false, prompt: null, toasts: [], captions: [], training: null, revoking: null, lockedOut: false, torch: false, camera: 0, verdictAt: 0, lines: [], lies: [], past: loadHistory(), recorded: false });
    this.input = new Input(canvas, () => this.prefs, { action: (a) => this.act(a), escape: () => this.escape(), lock: (on) => { const was = this.store.state.locked; this.store.set({ locked: on }); if (was && !on && this.free && !this.store.state.menu && document.hasFocus()) this.setMenu(true); }, pad: () => this.store.set({ pad: true }) });
  }
  get state() { return this.store.state; } get prefs() { return this.store.state.prefs; } get snap() { return this.store.state.snap; }
  get calm() { const m = this.prefs.motion; return m === "less" || (m === "auto" && typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  /** Walking around with nothing open. */
  get free() { const s = this.snap; return this.state.screen === "match" && !!s && s.phase === "shift" && !s.paused && !this.state.panel && !this.state.menu && !this.state.lockedOut; }

  async start(): Promise<void> {
    try {
      const stage = new Stage(this.canvas, { quality: this.prefs.quality, calm: () => this.calm }); this.stage = stage; stage.onLost = () => this.store.set({ failed: "The graphics card dropped the picture. Reload the page to continue." });
      this.resize(); window.addEventListener("resize", this.resize); this.off.push(() => window.removeEventListener("resize", this.resize));
      await stage.load((loading, what) => { if (!this.gone) this.store.set({ loading: Math.min(0.99, loading), what }); }); if (this.gone) return;
      stage.write(5, new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })); stage.write(2, "14"); stage.write(3, "500"); stage.write(4, "Something went wrong again"); ["Open Floor", "North Corridor", "South Corridor", "Server Room"].forEach((t, i) => stage.write(6 + i, t)); stage.write(10, "RELEASE 4.0 READY"); stage.write(11, "SALE OPENS AT 06:00"); stage.write(12, "SCORE 004040"); this.boards(null);
      this.applySound(); this.last = performance.now(); this.loop(this.last); this.store.set({ loading: 1, what: "" });
    } catch (e) { console.error(e); this.store.set({ failed: this.stage || document.createElement("canvas").getContext("webgl2") ? `The office could not be loaded. ${e instanceof Error ? e.message : ""}` : "This browser has no WebGL 2, which the office needs. A current Chrome, Edge, Firefox or Safari will work, with hardware acceleration switched on." }); }
  }
  dispose(): void { this.gone = true; cancelAnimationFrame(this.raf); this.leaveMatch(); for (const f of this.off) f(); this.input.dispose(); this.sound.dispose(); this.voices.dispose(); this.stage?.dispose(); this.stage = null; this.overlay = null; }
  private resize = () => { this.stage?.resize(this.canvas.clientWidth || innerWidth, this.canvas.clientHeight || innerHeight); };
  /** Where the prompt and the name tags live. They follow things in the world, so they are moved here and not by React. */
  attach(overlay: HTMLElement | null, prompt: HTMLElement | null): void { this.overlay = overlay; this.promptEl = prompt; this.tags.clear(); }

  // ---- choices ----------------------------------------------------------------------------------------------------
  setPrefs(p: Partial<Prefs>): void { const next = cleanPrefs({ ...this.prefs, ...p }); this.store.set({ prefs: next }); savePrefs(next); this.applySound(); }
  private applySound() { this.sound.setVolume(this.prefs); }
  wake(): void { this.sound.wake(); this.applySound(); }
  cue(c: Cue): void { this.sound.cue(c); }
  go(screen: Screen): void { this.store.set({ screen }); this.cue("click"); }

  solo(): void { const p = this.prefs; this.begin(startSolo({ name: p.name || NOBODY, look: p.look, settings: p.settings }), false); }
  train(): void { const p = this.prefs; this.begin(startTraining({ name: p.name || NOBODY, look: p.look, onStep: (training) => this.store.set({ training }), onDone: () => { this.setPrefs({ trained: true }); } }), false); }
  join(room: string, host: string): void { const p = this.prefs; this.begin(joinRoom({ room, name: p.name || NOBODY, look: p.look, host }), true, room); }
  private begin(s: Session, online: boolean, room?: string): void {
    this.leaveMatch(); this.wake(); this.session = s; this.memory.clear(); this.lineIds.clear(); this.night = 0;
    this.store.set({ screen: "match", online, room, snap: null, link: s.link, linkWhy: undefined, panel: null, menu: false, lines: [], lies: [], toasts: [], captions: [], recorded: false, lockedOut: false, revoking: null, training: null });
    this.off.push(s.onLink((link, linkWhy) => { if (this.session === s) this.store.set({ link, linkWhy }); }), s.onEvent((e) => { if (this.session === s) this.event(e); }), s.onSnapshot((n) => { if (this.session === s) this.take(n); }));
  }
  /** Back to the title. */
  quit(): void { this.leaveMatch(); if (location.pathname !== "/") history.replaceState(null, "", `/${location.search}`); this.store.set({ screen: "title", snap: null, panel: null, menu: false, training: null, room: undefined }); this.boards(null); }
  private leaveMatch(): void { const s = this.session; this.session = null; s?.close(); this.input.unlock(); this.input.release(); this.voices.stop(); this.speaker = null; this.tracks.clear(); this.speaking.clear(); this.typeAt.clear(); this.stage?.props?.laptops([]); if (this.stage) { this.stage.self = null; this.stage.mood.set({ blackout: 0, overheat: 0, wifi: 0 }); if (this.stage.props) this.stage.props.shut = -1; for (const id of [...this.stage.crowd?.people.keys() ?? []]) this.stage.crowd.remove(id); for (const d of this.stage.doors.values()) d.locked = false; } for (const t of this.tags.values()) t.remove(); this.tags.clear(); this.sound.hush(false); }
  send(c: Command): void { this.session?.send(c); }

  toast(text: string, tone: "plain" | "good" | "bad" = "plain"): void { const id = this.uid++; this.store.set({ toasts: [...this.state.toasts.slice(-2), { id, text, tone }] }); setTimeout(() => this.store.set({ toasts: this.state.toasts.filter((t) => t.id !== id) }), 5200); }
  private caption(c: Omit<Caption, "id">): void { const id = this.uid++; this.store.set({ captions: [...this.state.captions.slice(-2), { ...c, id }] }); setTimeout(() => this.store.set({ captions: this.state.captions.filter((q) => q.id !== id) }), speakFor(c.text) * 1000 + 1600); }

  // ---- panels -----------------------------------------------------------------------------------------------------
  open(panel: Panel): void { if (this.state.panel) this.close(false); if (panel.kind === "station") { this.send({ type: "use", stationId: panel.station.id }); this.walk = { x: panel.station.x, z: panel.station.z, yaw: panel.station.yaw }; } this.input.release(); this.input.unlock(); this.store.set({ panel, camera: 0 }); this.cue(panel.kind === "station" ? "open" : "paper"); }
  close(back = true): void { const p = this.state.panel; if (!p) return; if (p.kind === "station") { this.send({ type: "leave" }); this.walk = null; this.self.yaw = p.station.yaw; this.self.pitch = -0.05; } this.store.set({ panel: null }); this.cue("close"); if (back && this.free) this.input.lock(); }
  setMenu(on: boolean): void { if (this.state.screen !== "match" || this.state.menu === on) return; if (on) { this.input.release(); this.input.unlock(); } this.store.set({ menu: on }); if (this.session?.kind === "solo" && this.snap?.phase !== "over") this.send({ type: "pause", paused: on }); this.sound.hush(on); if (!on && this.free) this.input.lock(); }
  escape(): void { if (this.state.screen !== "match") { if (this.state.screen !== "title") this.go("title"); return; } if (this.state.panel) this.close(); else if (this.snap && this.snap.phase !== "over") this.setMenu(!this.state.menu); }
  solve(t: Ticket, code?: string): void { this.send({ type: "solve", ticketId: t.id, code }); }
  selectCamera(i: number): void { this.store.set({ camera: i }); this.stage?.adapt(); this.cue("switch"); }

  private act(a: Action): void {
    const s = this.snap; if (!s || this.state.menu) return; const p = this.state.panel;
    if (p) { if ((a === "map" && p.kind === "map") || (a === "phone" && p.kind === "phone") || (a === "sabotage" && p.kind === "sabotage")) this.close(); return; }
    if (a === "map" && (s.phase === "shift" || s.phase === "standup" || s.phase === "vote")) return this.open({ kind: "map" });
    if (!this.free) return;
    if (a === "use") this.use(); else if (a === "torch") { this.store.set({ torch: !this.state.torch }); this.cue("click"); } else if (a === "phone") this.open({ kind: "phone" }); else if (a === "chat") this.open({ kind: "chat" });
    else if (a === "sabotage" && s.me.role === "mole" && s.me.status === "active") this.open({ kind: "sabotage" }); else if (a === "revoke") this.revoke();
  }
  /** What E does. Also called by the on-screen button. */
  use(): void {
    const p = this.state.prompt, s = this.snap; if (!p || !s) return; if (p.blocked) { this.toast(p.blocked); this.cue("bad"); return; }
    if (p.kind === "evidence") { this.send({ type: "report", evidenceId: p.id }); return; }
    if (p.station.kind === "bell") { this.cue("bell"); this.send({ type: "bell" }); return; }
    this.open({ kind: "station", station: p.station, ticket: s.tickets.find((t) => t.stationId === p.station.id && !t.done) });
  }
  revoke(): void {
    const s = this.snap; if (!s || s.me.role !== "mole" || s.me.status !== "active" || this.state.revoking || !this.free) return; const wait = Math.ceil((s.me.revokeReadyAt ?? 0) - s.now); if (wait > 0) { this.toast(`Your admin token is ready in ${wait} s`); return; }
    const q = s.people.find((p) => p.id === s.me.revokeTargetId); if (!q) { this.toast("Nobody within reach"); return; } this.revokeT = 0; this.store.set({ revoking: { id: q.id, name: q.name } }); this.cue("revoke");
  }
  private finishRevoke(dt: number): void { const r = this.state.revoking; if (!r) return; this.revokeT += dt; const s = this.snap; if (!s || s.phase !== "shift") { this.store.set({ revoking: null }); return; } if (s.me.revokeTargetId !== r.id && this.revokeT > 0.15) { this.toast(`${r.name} moved out of reach`); this.store.set({ revoking: null }); return; } if (this.revokeT >= 0.95) { this.send({ type: "revoke", targetId: r.id }); this.store.set({ revoking: null }); } }

  // ---- from the match ---------------------------------------------------------------------------------------------
  private take(s: Snapshot): void {
    const before = this.snap, t = performance.now() / 1000, me = s.people.find((p) => p.id === s.selfId); const fresh = !before || before.selfId !== s.selfId;
    if (me && (fresh || (before.phase !== s.phase && s.phase === "shift"))) this.placeSelf(me.x, me.z, before?.phase === "briefing" ? openView(me.x, me.z) : fresh ? me.yaw : me.yaw + Math.PI);
    if (fresh || (before.phase === "over" && s.phase !== "over")) { this.memory.clear(); this.lineIds.clear(); this.store.set({ lines: [], lies: [], recorded: false, lockedOut: false }); }
    for (const p of s.people) { if (p.id === s.selfId) continue; let k = this.tracks.get(p.id); if (!k) this.tracks.set(p.id, (k = new Track())); if (p.hidden) k.cut(); else k.push(t, p.x, p.z, p.yaw); } for (const id of [...this.tracks.keys()]) if (!s.people.some((p) => p.id === id)) this.tracks.delete(id);
    if (s.meeting) for (const l of s.meeting.lines) this.keepLine(l);
    this.memory.note(s, (id) => this.sees(s, id)); this.frozen = s.sabotages.some((q) => q.kind === "wifi"); this.stage?.props.laptops(s.evidence); if (!before || before.release !== s.release || Math.floor(before.now) !== Math.floor(s.now) || before.phase !== s.phase) this.boards(s);
    const patch: Parameters<Store["set"]>[0] = { snap: s }, p = this.state.panel;
    if (before && before.phase !== s.phase) this.phase(s, before, patch);
    if (p && p.kind === "station" && s.phase !== "shift") patch.panel = null; else if (p?.kind === "station" && p.station.kind === "breaker" && !s.sabotages.some((q) => q.kind === "blackout")) patch.panel = null; else if (p?.kind === "station" && p.station.kind === "cooling" && !s.sabotages.some((q) => q.kind === "overheat")) patch.panel = null; else if (p && (p.kind === "sabotage" || (p.kind === "station" && p.station.kind === "shaft")) && s.me.status !== "active") patch.panel = null;
    if (patch.panel === null) this.walk = null; this.store.set(patch); if (patch.panel === null && this.free) this.input.lock();
    if (s.phase === "over" && s.truth && !this.state.recorded) this.finish(s);
  }
  private phase(s: Snapshot, before: Snapshot, patch: Parameters<Store["set"]>[0]): void {
    this.speaker = null; this.speaking.clear(); if (s.phase !== "shift") { this.input.release(); this.input.unlock(); patch.revoking = null; patch.lockedOut = false; } if (s.phase !== "standup") this.voices.stop();
    if (s.phase === "standup") { this.cue("bell"); patch.panel = null; this.wideUntil = 3.2; } if (s.phase === "verdict") { patch.verdictAt = performance.now(); patch.panel = null; } if (s.phase === "shift") { patch.panel = null; if (before.phase === "briefing") this.memory.clear(); setTimeout(() => { if (this.free) this.input.lock(); }, 60); }
    if (s.phase === "over") { patch.panel = null; patch.menu = false; this.sound.hush(false); this.cue(s.winner?.side === s.me.role ? "win" : "lose"); }
  }
  private finish(s: Snapshot): void { const name = (id: string) => s.people.find((p) => p.id === id)?.name ?? "Someone"; const r = recordOf(s, this.session?.kind === "online", Date.now()), training = !!this.state.training; this.store.set({ recorded: true, lies: liesIn(this.state.lines, s.truth!, name), past: r && !training ? saveMatch(r) : this.state.past }); }
  private keepLine(l: import("../game/contract").Line): void { if (this.lineIds.has(l.id)) return; this.lineIds.add(l.id); this.store.set({ lines: [...this.state.lines, l] }); }
  private event(e: GameEvent): void {
    const s = this.snap, who = (id: string) => s?.people.find((p) => p.id === id); switch (e.type) {
      case "correction": this.placeSelf(e.x, e.z); break;
      case "notice": this.toast(e.text); break;
      case "ticket-done": if (e.mine) { this.cue("done"); this.toast("Ticket closed", "good"); if (this.state.panel?.kind === "station") setTimeout(() => { if (this.state.panel?.kind === "station") this.close(); }, 900); } break;
      case "revoked": if (e.byMe) { this.toast(`${who(e.victimId)?.name ?? "They"} can no longer log in`, "good"); this.sound.strain(0.2); } else if (e.victimId === s?.selfId) { this.cue("revoked"); this.input.unlock(); this.walk = null; this.store.set({ lockedOut: true, panel: null }); } break;
      case "sabotage": this.store.set({ lastSabotage: e.kind }); this.cue(({ blackout: "power-off", overheat: "alarm", wifi: "wifi-off", doors: "lock", badcommit: "commit" } as const)[e.kind]); this.toast(e.kind === "doors" && e.room ? `${roomName(e.room)}: doors locked` : alarmText[e.kind], "bad"); if (e.kind === "blackout") this.store.set({ torch: true }); if (e.kind === "doors" && e.room) for (const d of DOORS) if (d.door && (d.a === e.room || d.b === e.room)) this.sound.bolt(d.x, d.z); break;
      case "sabotage-over": this.cue(({ blackout: "power-on", overheat: "good", wifi: "wifi-on", doors: "unlock", badcommit: "tick" } as const)[e.kind]); if (e.kind === "blackout") { this.toast("The lights are back", "good"); this.store.set({ torch: false }); } else if (e.kind === "overheat") this.toast("The servers are cooling down", "good"); else if (e.kind === "wifi") this.toast("Wifi is back", "good"); break;
      case "door": if (e.denied) { const d = DOORS.find((q) => q.id === e.doorId); if (d) { this.sound.denied(d.x, d.z); const v = this.stage?.doors.get(d.id); if (v) v.jolt = 1; } } break;
      case "shaft": if (e.personId === s?.selfId) { this.cue("shaft"); this.placeSelf(...this.shaftOut(e.toId)); } else { this.sound.bolt(STATION.get(e.fromId)!.x, STATION.get(e.fromId)!.z); this.toast(`${who(e.personId)?.name ?? "Someone"} came out of a service shaft`, "bad"); } this.tracks.get(e.personId)?.cut(); break;
      case "line": { this.keepLine(e.line); const p = who(e.line.speakerId); if (p) { this.talk(p.id, e.line.text); if (this.prefs.voices && !this.prefs.mute && s?.phase === "standup") this.voices.say(e.line.text, p.seat, this.prefs.master * this.prefs.effects); } break; }
      case "chat": { const p = who(e.fromId); if (p) { this.talk(p.id, e.text); this.caption({ name: p.name, color: p.color, text: e.text, remote: e.remote }); if (p.id !== s?.selfId) this.cue("chat"); } break; }
      case "phase": break;
    }
  }
  private shaftOut(id: string): [number, number, number] { const s = STATION.get(id)!; return [s.x, s.z, s.yaw + Math.PI]; }
  private talk(id: string, text: string): void { const for_ = speakFor(text); this.speaking.set(id, this.clock + for_); if (this.speaker?.id !== id) this.speaker = { id, since: this.clock, until: this.clock + for_ + 1.4 }; else this.speaker.until = this.clock + for_ + 1.4; }
  private placeSelf(x: number, z: number, yaw?: number): void { const s = this.self; s.x = x; s.z = z; s.vx = s.vz = 0; if (yaw !== undefined) { s.yaw = yaw; s.pitch = 0; } this.walk = null; this.stage?.adapt(); }
  private boards(s: Snapshot | null): void { const g = this.stage; if (!g) return; g.write(0, s ? storyTime(s.now, s.shifts, s.settings.matchMinutes) : "02:47"); g.write(1, `${Math.round((s?.release ?? 0) * 100)}%`); g.shared.uRelease.value = s?.release ?? 0; }
  /** Whether you see somebody now, with your own eyes or on a camera. */
  private sees(s: Snapshot, id: string): "saw" | "camera" | undefined {
    const p = s.people.find((q) => q.id === id), g = this.stage; if (!p || !g || p.hidden) return undefined; const panel = this.state.panel; if (panel?.kind === "station" && panel.station.kind === "cctv") { const c = throughCamera(this.state.camera); return this.inView(g, p, c.x, c.z, c.yaw, 0.75, 18) ? "camera" : undefined; }
    return this.inView(g, p, this.self.x, this.self.z, this.self.yaw, 0.85, s.sabotages.some((q) => q.kind === "blackout") ? RULES.blackoutSight + (this.state.torch ? 3 : 0) : RULES.sight) ? "saw" : undefined;
  }
  private inView(g: Stage, p: PersonView, x: number, z: number, yaw: number, half: number, range: number): boolean { const d = Math.hypot(p.x - x, p.z - z); if (d > range) return false; if (d > 1 && Math.abs(turn(yaw, Math.atan2(x - p.x, z - p.z))) > half) return false; const room = roomAt(p.x, p.z)?.id; return !!room && g.visible.includes(room); }

  // ---- every frame ------------------------------------------------------------------------------------------------
  private loop = (now: number): void => { if (this.gone) return; this.raf = requestAnimationFrame(this.loop); if (document.hidden) { this.last = now; return; } const ms = now - this.last; this.last = now; if (ms > 0) { this.frames.push(ms); if (this.frames.length > 1200) this.frames.splice(0, 300); } this.tick(Math.min(0.1, Math.max(0, ms / 1000))); };
  tick(dt: number): void {
    const g = this.stage, s = this.snap; if (!g?.loaded || !g.props) return; this.clock += dt; this.frame++; const look = this.input.takeLook(dt); this.input.walking = this.free;
    if (this.free) { this.self.yaw += look.x; this.self.pitch = Math.max(-1.35, Math.min(1.35, this.self.pitch + look.y)); } if (s) this.step(dt, s); this.finishRevoke(dt);
    this.stagePeople(dt, s); this.moveCamera(dt, s); this.light(dt, s);
    const near: { x: number; z: number; v: number }[] = []; for (const p of g.crowd.people.values()) if (!p.hidden && p.show > 0) near.push({ x: p.doing.x, z: p.doing.z, v: p.body.speed });
    g.moveDoors(dt, (d) => { let best = 9; for (const p of near) { const q = Math.hypot(p.x - d.x, p.z - d.z) - Math.min(0.5, p.v * 0.13); if (q < best) best = q; } return best; }, (d, opening) => { if (d.locked) return; this.sound.door(d.door.x, d.door.z, opening, !!d.door.badge && !(s?.sabotages.some((q) => q.kind === "blackout"))); });
    g.props.update(); g.crowd.update(dt, g.camera.position); for (const p of g.props.places) { const b = g.blobs; if (b.count < 48) { b.at.setXYZW(b.count, p.x, 0.012, p.z, 0.6); b.turn.setXYZW(b.count, 0.5, 0.42, 0, 0); b.count++; } } this.feet(s); g.render(dt); this.overlays(s);
    const m = g.mood; this.sound.update(dt, { x: this.pose.x, z: this.pose.z, yaw: this.pose.yaw, night: m.night, blackout: m.outage.blackout, overheat: m.outage.overheat, wifi: m.outage.wifi, flash: m.struck !== this.hadStruck }); this.hadStruck = m.struck;
  }
  private light(dt: number, s: Snapshot | null): void {
    const g = this.stage!, on = (k: string) => (s?.sabotages.some((q) => q.kind === k) ? 1 : 0), locked = s?.sabotages.find((q) => q.kind === "doors")?.room; let night = s?.night ?? 0.02; if (s?.phase === "over" && s.winner) night = s.winner.side === "engineer" ? 1 : Math.max(night, 0.3); this.night += Math.max(-1, Math.min(1, night - this.night)) * Math.min(1, dt * (s?.phase === "over" ? 0.8 : 1.5)); g.mood.night = this.night; g.mood.set({ blackout: on("blackout"), overheat: on("overheat"), wifi: on("wifi") });
    for (const d of g.doors.values()) d.locked = !!locked && (d.door.a === locked || d.door.b === locked);
    const T = g.shared.uTorchPos.value as THREE.Vector4, lit = !!s && this.state.torch && s.phase === "shift" && this.state.panel?.kind !== "station"; if (lit) { const c = g.camera; c.updateMatrixWorld(); const e = c.matrixWorld.elements; T.set(c.position.x + e[0] * 0.2, c.position.y - 0.22, c.position.z + e[2] * 0.2, 1); (g.shared.uTorchDir.value as THREE.Vector3).set(-e[8] - e[0] * 0.05, -e[9] + 0.03, -e[10] - e[2] * 0.05).normalize(); } else T.w = 0;
  }
  private step(dt: number, s: Snapshot): void {
    const me = this.self, m = this.input.move, on = this.free && !this.state.revoking, v = m.run ? RULES.run : RULES.walk, sin = Math.sin(me.yaw), cos = Math.cos(me.yaw), tx = on ? (m.x * cos - m.y * sin) * v : 0, tz = on ? (-m.x * sin - m.y * cos) * v : 0, k = Math.min(1, dt * 11); me.vx += (tx - me.vx) * k; me.vz += (tz - me.vz) * k; if (Math.hypot(me.vx, me.vz) < 0.02) me.vx = me.vz = 0;
    if (s.phase === "shift" && !s.paused) {
      const ox = me.x, oz = me.z; if (this.walk) { const w = this.walk, q = Math.min(1, dt * 9); me.x += (w.x - me.x) * q; me.z += (w.z - me.z) * q; me.yaw += turn(me.yaw, w.yaw) * q; me.vx = me.vz = 0; }
      else if (me.vx || me.vz) { const locked = s.sabotages.find((q) => q.kind === "doors")?.room, shut: Box[] = locked ? DOORS.filter((d) => d.door && (d.a === locked || d.b === locked)).map(doorBox) : [], q = slide(me.x, me.z, me.vx * dt, me.vz * dt, shut.length ? [...SOLIDS, ...shut] : SOLIDS); me.x = q.x; me.z = q.z; if (shut.length) for (const d of this.stage!.doors.values()) if (d.locked && this.clock > this.clunk && Math.hypot(d.door.x - me.x, d.door.z - me.z) < 0.75 && Math.hypot(tx, tz) > 1) { d.jolt = 1; this.clunk = this.clock + 1.1; this.sound.denied(d.door.x, d.door.z); } }
      const went = Math.hypot(me.x - ox, me.z - oz); me.speed = went / Math.max(dt, 1e-3); if (!this.walk) { me.walked += went; me.stride += went; const long = me.speed > 3.4 ? 1.32 : 0.78; if (me.stride > long && me.speed > 0.5) { me.stride = 0; this.sound.step(me.x, me.z, me.speed > 3.4 ? 1 : 0.35, true); } }
      const panel = this.state.panel, pose = panel?.kind === "station" ? (panel.station.kind === "terminal" || panel.station.kind === "cctv" ? "type" : "use") : me.speed > 3 ? "run" : me.speed > 0.3 ? "walk" : "idle", now = this.clock, moved = Math.hypot(me.x - this.sent.x, me.z - this.sent.z) > 0.004 || Math.abs(turn(me.yaw, this.sent.yaw)) > 0.01 || pose !== this.sent.pose; if ((moved && now - this.sentAt > 1 / 14) || now - this.sentAt > 1) { this.sentAt = now; this.sent = { x: me.x, z: me.z, yaw: me.yaw, pose }; this.send({ type: "move", x: me.x, z: me.z, yaw: me.yaw, pose }); }
      const next = promptFor(s, me.x, me.z, me.yaw), old = this.state.prompt; if (!this.free) { if (old) this.store.set({ prompt: null }); } else if (next?.id !== old?.id || next?.label !== old?.label || next?.blocked !== old?.blocked || next?.detail !== old?.detail) this.store.set({ prompt: next ?? null });
    } else { me.speed = 0; if (this.state.prompt) this.store.set({ prompt: null }); }
  }
  /** Puts everybody where they belong in this frame: by the snapshots, or by the scene being shown. */
  private stagePeople(dt: number, s: Snapshot | null): void {
    const g = this.stage!, C = g.crowd, t = performance.now() / 1000 - 0.14, put = (id: string, o: Stand) => { const p = C.get(id); if (!p) return; p.hidden = false; p.show = 1; p.dim = 1; Object.assign(p.doing, { x: o.x, z: o.z, yaw: o.yaw, posture: o.posture, handY: o.handY ?? 1, reach: o.reach ?? 0.4, talk: o.talk ?? 0, raise: 0, lookX: o.look?.[0], lookY: o.look?.[1], lookZ: o.look?.[2] }); };
    const dressing = !s && (this.state.screen === "solo" || this.state.screen === "online"); if (dressing) { C.add("you", this.prefs.look, SEAT_COLORS[0]); { const c = this.stage!.camera.position; put("you", { ...DRESSING, yaw: -0.25 + (this.calm ? 0 : Math.sin(this.clock * 0.3) * 0.45), posture: "stand", look: [c.x, 1.5, c.z] }); }; } else if (!s) C.remove("you");
    const gone = (id: string) => { const p = C.get(id); if (p) { p.hidden = true; p.show = 0; } };
    if (!s) { g.self = null; if (!C.people.has("t0")) TITLE_LOOKS.forEach((l, i) => C.add(`t${i}`, l, SEAT_COLORS[i])); TITLE_PEOPLE.forEach((p, i) => put(`t${i}`, p)); g.props.shut = -1; return; }
    for (const id of [...C.people.keys()]) if (!s.people.some((p) => p.id === id)) C.remove(id); for (const p of s.people) C.add(p.id, p.look, p.color);
    const talking = (id: string) => ((this.speaking.get(id) ?? 0) > this.clock ? 1 : 0), first = s.phase === "shift"; g.self = first ? s.selfId : null; g.props.shut = -1;
    if (s.phase === "verdict" && s.meeting?.firedId) { const fired = s.meeting.firedId, T = this.sceneT; if (T > VERDICT_CUT) g.props.shut = Math.max(0, (T - VERDICT_CUT - 0.9) / 1.7); const w = verdictWalk(T); let i = 0; for (const p of s.people) { if (p.id === fired) put(p.id, w); else if (p.status === "active") put(p.id, { ...verdictCrowd(i++), look: [w.x, 1.5, w.z] }); else gone(p.id); } return; }
    if (s.phase === "over" && s.winner) { const side = s.winner.side; let i = 0; for (const p of s.people) { const o = (p.role === "mole") === (side === "mole") ? endStand(side, i) : undefined; if (o) { put(p.id, o); i++; } else gone(p.id); } return; }
    for (const p of s.people) {
      const c = C.get(p.id)!, mine = p.id === s.selfId; if (first && mine) { const h = holdOf({ pose: this.state.panel?.kind === "station" ? "use" : "idle", stationId: this.state.panel?.kind === "station" ? this.state.panel.station.id : undefined }, s.phase); Object.assign(c.doing, { x: this.self.x, z: this.self.z, yaw: this.self.yaw, ...h, talk: talking(p.id), lookX: undefined }); c.hidden = p.status !== "active"; continue; }
      if (p.hidden) { c.hidden = true; continue; } const was = c.hidden, q = this.tracks.get(p.id)?.at(t) ?? p, h = holdOf(p, s.phase); c.hidden = false; c.dim = p.status === "active" ? 1 : 0.55; Object.assign(c.doing, { x: q.x, z: q.z, yaw: q.yaw, ...h, talk: talking(p.id), raise: s.phase === "vote" && s.meeting?.voted.includes(p.id) ? 1 : 0, lookX: undefined, lookY: undefined, lookZ: undefined }); if (was) { c.body.jump(q.x, q.z, q.yaw); if (!first) c.show = 1; }
      // Eyes: at whoever is speaking, or at you when you come close
      const sp = this.speaker && this.speaker.id !== p.id && this.clock < this.speaker.until ? C.get(this.speaker.id) : undefined; if (sp && !sp.hidden && Math.hypot(sp.doing.x - q.x, sp.doing.z - q.z) < 9) { c.doing.lookX = sp.doing.x; c.doing.lookY = 1.52; c.doing.lookZ = sp.doing.z; } else if (s.phase === "standup" || s.phase === "vote") { c.doing.lookX = 25 + (s.phase === "vote" ? 0 : Math.sin(this.clock * 0.4 + p.seat) * 0.8); c.doing.lookY = 1.1; c.doing.lookZ = 4.4; } else if (first) { const d = Math.hypot(this.self.x - q.x, this.self.z - q.z); if (d < 3.4 && s.me.status === "active" && Math.sin(this.clock * 0.6 + p.seat * 1.9) > -0.35) { c.doing.lookX = this.self.x; c.doing.lookY = EYE; c.doing.lookZ = this.self.z; } }
    } void dt;
  }
  private feet(s: Snapshot | null): void { const C = this.stage!.crowd; for (const p of C.people.values()) { if (p.hidden || p.id === s?.selfId) continue; if (p.body.step >= 0 && p.body.speed > 0.4) this.sound.step(p.doing.x, p.doing.z, p.body.speed > 3 ? 1 : 0.35, false); if (p.doing.posture === "sitdesk" || p.doing.posture === "desk") { const at = this.typeAt.get(p.id) ?? this.clock + Math.random(); if (this.clock > at) { this.sound.type(p.doing.x, p.doing.z); this.typeAt.set(p.id, this.clock + 0.5 + Math.random() * 1.6); } else this.typeAt.set(p.id, at); } } }

  /** The picture for somebody's ID card. */
  photo(p: { look: PersonView["look"]; color: string }): string { return this.stage?.photo(p.look, p.color) ?? ""; }

  private goal(dt: number, s: Snapshot | null): { key: string; pose: Pose; cut?: boolean } {
    if (!s && (this.state.screen === "solo" || this.state.screen === "online")) return { key: "dress", pose: dressPose(this.stage!.camera.aspect < 1), cut: true };
    if (!s) { const shot = TITLE[this.titleShot % TITLE.length]; if (this.state.screen === "title" && this.sceneT > shot.seconds && !this.calm) { this.titleShot++; this.sceneT = 0; } return { key: `title${this.titleShot}`, pose: shotAt(TITLE[this.titleShot % TITLE.length], this.calm ? 0 : this.sceneT), cut: true }; }
    const T = this.calm ? 0 : this.sceneT, panel = this.state.panel;
    switch (s.phase) {
      case "lobby": return { key: "lobby", pose: lobbyPose(T), cut: true };
      case "briefing": return { key: "briefing", pose: briefingPose(this.calm ? 7 : this.sceneT), cut: true };
      case "standup": case "vote": { const sp = this.speaker; if (s.phase === "standup" && sp && this.clock < sp.until && this.clock - sp.since > 0.12 && this.sceneTotal > this.wideUntil) return { key: `close:${sp.id}`, pose: tableClose(seatOf(s, sp.id), this.calm ? 0 : this.clock - sp.since), cut: true }; return { key: "table", pose: tableWide(this.calm ? 0 : this.clock), cut: true }; }
      case "verdict": if (s.meeting?.firedId) return { key: this.sceneT < VERDICT_CUT ? "verdict-a" : "verdict-b", pose: verdictPose(this.sceneT, verdictWalk(this.sceneT)), cut: true }; return { key: "table", pose: tableWide(T), cut: true };
      case "over": return { key: "over", pose: endPose(s.winner?.side ?? "engineer", this.calm ? 14 : this.sceneT), cut: true };
    }
    if (panel?.kind === "station") { if (panel.station.kind === "cctv") return { key: `cam${this.state.camera}`, pose: throughCamera(this.state.camera), cut: true }; const q = this.stage!.screenAt(panel.station.id); return { key: `at:${panel.station.id}`, pose: atStation(panel.station, EYE, q ? { x: q.at[0], y: q.at[1], z: q.at[2] } : undefined) }; }
    const me = this.self, bob = this.prefs.bob && !this.calm ? Math.min(1, me.speed / 2.2) : 0, w = (me.walked / (me.speed > 3.4 ? 2.64 : 1.56)) * Math.PI * 2, r = this.state.revoking ? smooth(this.revokeT / 0.5) : 0; void dt;
    return { key: "walk", pose: { x: me.x + Math.cos(me.yaw) * Math.sin(w) * 0.012 * bob, y: EYE - Math.abs(Math.cos(w)) * 0.034 * bob + 0.017 * bob, z: me.z - Math.sin(me.yaw) * Math.sin(w) * 0.012 * bob, yaw: me.yaw, pitch: me.pitch, fov: this.prefs.fov + (me.speed > 3.6 && !this.calm ? 3 : 0) - r * 14 } };
  }
  private sceneTotal = 0; private lastPhase = ""; private aside: [number, number] = [0, 0];
  private moveCamera(dt: number, s: Snapshot | null): void {
    const g = this.stage!, phase = s?.phase ?? "title"; this.sceneT += dt; this.sceneTotal += dt; if (phase !== this.lastPhase) { this.lastPhase = phase; this.sceneT = 0; this.sceneTotal = 0; } const q = this.goal(dt, s); if (q.key !== this.sceneKey) { const soft = !q.cut && (this.sceneKey === "walk" || this.sceneKey.startsWith("at:")) && !this.calm; this.blend = { from: this.pose, t: 0, time: soft ? 0.5 : 0 }; this.sceneKey = q.key; if (!soft) { this.cutTo(q.pose); } }
    this.blend.t = Math.min(1, this.blend.time ? this.blend.t + dt / this.blend.time : 1); this.pose = this.blend.t >= 1 ? q.pose : mixPose(this.blend.from, q.pose, smooth(this.blend.t)); const c = g.camera, p = this.pose, tall = c.aspect < 1 && this.sceneKey !== "walk" ? Math.min(1.5, 1 + (1 - c.aspect) * 0.75) : 1; c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch, p.yaw, 0, "YXZ"); const fov = Math.min(88, p.fov * tall); if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    const [sx, sy] = makeRoom(phase, c.aspect < 1); if (sx !== this.aside[0] || sy !== this.aside[1]) { this.aside = [sx, sy]; if (sx || sy) c.setViewOffset(1000, 1000, sx * 1000, sy * 1000, 1000, 1000); else c.clearViewOffset(); }
  }
  private cutTo(p: Pose): void { this.stage!.camera.position.set(p.x, p.y, p.z); this.stage!.adapt(); }

  /** Prompt and names, drawn as ordinary page elements that follow points in the world. */
  private overlays(s: Snapshot | null): void {
    const g = this.stage!, c = g.camera, w = this.canvas.clientWidth, h = this.canvas.clientHeight, at = (x: number, y: number, z: number) => { const v = this.v.set(x, y, z).project(c); return v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 ? [(v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h] : null; };
    const p = this.state.prompt, el = this.promptEl; if (el) { const q = p && this.free ? at(p.x, p.y + 0.12, p.z) : null; const x = q ? Math.max(120, Math.min(w - 120, q[0])) : 0, y = q ? Math.max(90, Math.min(h * (w < h ? 0.5 : 0.72), q[1])) : 0; el.style.opacity = q ? "1" : "0"; if (q) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; }
    const o = this.overlay; if (!o) return; const show = s && (s.phase === "shift" || s.phase === "lobby" || s.phase === "standup" || s.phase === "vote") && this.state.panel?.kind !== "station" && !this.state.menu, used = new Set<string>(), covered = w >= h ? Infinity : s?.phase === "vote" ? 0 : s?.phase === "standup" ? h * 0.32 : Infinity; // on a phone the transcript starts there
    if (show) for (const q of s.people) { const b = g.crowd.get(q.id); if (!b || b.hidden || (q.id === s.selfId && s.phase === "shift")) continue; const d = Math.hypot(b.doing.x - c.position.x, b.doing.z - c.position.z), far = s.phase === "shift" ? 5.5 : 9; if (d > far || !g.visible.includes(b.group.userData.room as RoomId)) continue; if (s.phase === "shift" && this.hiddenByWall(b.doing.x, b.doing.z)) continue; const y = at(b.doing.x, b.height + 0.16, b.doing.z); if (!y || y[1] > covered) continue; used.add(q.id); let e = this.tags.get(q.id); if (!e) { e = document.createElement("div"); e.className = "tag"; o.appendChild(e); this.tags.set(q.id, e); } const text = q.id === s.selfId ? `${q.name} (you)` : q.name, fellow = s.me.role === "mole" && q.role === "mole" && s.phase !== "lobby"; if (e.textContent !== text) e.textContent = text; e.style.setProperty("--seat", q.color); e.dataset.mole = fellow ? "yes" : ""; e.dataset.remote = q.status !== "active" ? "yes" : ""; e.style.opacity = String(Math.min(1, (far - d) / 1.2)); e.style.transform = `translate(${y[0].toFixed(1)}px, ${y[1].toFixed(1)}px) translate(-50%, -100%)`; }
    for (const [id, e] of this.tags) if (!used.has(id)) { e.remove(); this.tags.delete(id); }
  }
  private hiddenByWall(x: number, z: number): boolean { return !canSee(this.self.x, this.self.z, x, z); }

  /** Rooms where the mole can lock the doors, stations for the map, and small helpers the panels use. */
  stationsWithWork(): Station[] { const s = this.snap; return s ? STATIONS.filter((q) => s.tickets.some((t) => !t.done && t.stationId === q.id)) : []; }
  time(at: number): string { const s = this.snap; return s ? storyTime(at, s.shifts, s.settings.matchMinutes) : "02:47"; }
  hold(stationId: string, on: boolean): void { this.send({ type: "hold", stationId, on }); }
  get frozenRelease() { return this.frozen; }
  activePeople() { return this.snap ? present(this.snap) : []; }
  frameReport() { const f = [...this.frames].sort((a, b) => a - b), at = (q: number) => f[Math.floor((f.length - 1) * q)] ?? 0; return { n: f.length, median: at(0.5), p95: at(0.95), worst: at(1), ...this.stage?.stats, scale: this.stage?.scale }; }
}
