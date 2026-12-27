/** Everything you hear. Sources sit in the room, get duller behind walls, and follow the lights: no power, no hum. */
import { canSee, roomAt, type RoomId } from "../game/map";
import { echo, hiss, noise, tone, type Out } from "./synth";

export type Surface = "carpet" | "hard" | "raised" | "wood" | "wet";
export interface Heard { x: number; z: number; yaw: number; night: number; blackout: number; overheat: number; wifi: number; flash: boolean }
export type Cue =
  | "click" | "open" | "close" | "good" | "bad" | "done" | "notice" | "chat" | "plug" | "switch" | "lever" | "paper" | "tick" | "key"
  | "bell" | "vote" | "reveal" | "revoke" | "revoked" | "win" | "lose" | "power-off" | "power-on" | "alarm" | "wifi-off" | "wifi-on" | "lock" | "unlock" | "commit" | "shaft" | "lift";

const FLOORS: Partial<Record<RoomId, Surface>> = { server: "raised", noc: "carpet", floor: "carpet", standup: "carpet", cabin: "wood", lounge: "wood", studio: "wood", terrace: "wet" };
export const surfaceAt = (x: number, z: number): Surface => FLOORS[roomAt(x, z)?.id ?? "lobby"] ?? "hard";
/** How much rain gets through: outside, by a window, or deep inside. */
const RAIN: Partial<Record<RoomId, number>> = { terrace: 1, cabin: 0.42, pantry: 0.42, floor: 0.3, studio: 0.42, qa: 0.36, lounge: 0.3, standup: 0.36, archive: 0.24, noc: 0.16, lobby: 0.16, power: 0.12, north: 0.14, south: 0.14, server: 0.05 };

export class Sound {
  private ctx: AudioContext | null = null; private master!: GainNode; private amb!: GainNode; private fx!: GainNode; private ui!: GainNode; private room!: ConvolverNode; private big!: ConvolverNode; private wet!: GainNode; private wetBig!: GainNode;
  private white!: AudioBuffer; private pink!: AudioBuffer; private brown!: AudioBuffer;
  private beds: Partial<Record<"rain" | "drops" | "air" | "mains" | "servers" | "whine" | "fridge" | "klaxon" | "wind", { gain: GainNode; filter: BiquadFilterNode; pan?: PannerNode }>> = {};
  private next = { horn: 9, drop: 0, beat: 0, city: 20, alarm: 0 }; private here: Heard = { x: 26, z: 27, yaw: 0, night: 0, blackout: 0, overheat: 0, wifi: 0, flash: false }; private at: RoomId = "lobby"; private volume = { master: 0.8, ambience: 0.8, effects: 0.9, mute: false }; private low = false;

  /** Browsers allow sound only after a click or a key, so this is called from one. */
  wake(): void {
    if (this.ctx) { if (this.ctx.state === "suspended") void this.ctx.resume(); return; }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!C) return;
    const ctx = (this.ctx = new C({ latencyHint: "interactive" })), gain = (v: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.attack.value = 0.004; limit.release.value = 0.2; limit.connect(ctx.destination);
    this.master = gain(0, limit); this.amb = gain(1, this.master); this.fx = gain(1, this.master); this.ui = gain(1, this.master);
    this.room = ctx.createConvolver(); this.room.buffer = echo(ctx, 0.45, 0.8); this.big = ctx.createConvolver(); this.big.buffer = echo(ctx, 1.5, 0.93); this.wet = gain(0.3, this.fx); this.wetBig = gain(0, this.fx); this.room.connect(this.wet); this.big.connect(this.wetBig);
    this.white = noise(ctx, 2, "white"); this.pink = noise(ctx, 4, "pink"); this.brown = noise(ctx, 4, "brown"); this.lay(); this.setVolume(this.volume);
  }
  get awake() { return this.ctx?.state === "running"; }
  setVolume(v: { master: number; ambience: number; effects: number; mute: boolean }): void { this.volume = { master: v.master, ambience: v.ambience, effects: v.effects, mute: v.mute }; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(v.mute ? 0 : v.master ** 1.6, t, 0.05); this.amb.gain.setTargetAtTime(v.ambience ** 1.6, t, 0.05); this.fx.gain.setTargetAtTime(v.effects ** 1.6, t, 0.05); this.ui.gain.setTargetAtTime(v.effects ** 1.6, t, 0.05); }
  /** Turns the world down behind a menu. */
  hush(on: boolean): void { this.low = on; }

  private lay(): void {
    const ctx = this.ctx!, bed = (key: keyof Sound["beds"], src: AudioNode[], type: BiquadFilterType, f: number, q = 0.7, place?: [number, number, number, number]) => { const gain = ctx.createGain(), filter = ctx.createBiquadFilter(); gain.gain.value = 0; filter.type = type; filter.frequency.value = f; filter.Q.value = q; for (const s of src) s.connect(filter); filter.connect(gain); let pan: PannerNode | undefined; if (place) { pan = this.panner(place[0], place[1], place[2], place[3]); gain.connect(pan); pan.connect(this.amb); } else gain.connect(this.amb); this.beds[key] = { gain, filter, pan }; };
    const loop = (b: AudioBuffer, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * b.duration); return s; }, osc = (f: number, type: OscillatorType, g: number) => { const o = ctx.createOscillator(), k = ctx.createGain(); o.type = type; o.frequency.value = f; k.gain.value = g; o.connect(k); o.start(); return k; };
    bed("rain", [loop(this.pink), loop(this.pink, 1.31)], "lowpass", 900); bed("drops", [loop(this.white, 0.5)], "bandpass", 3200, 0.6); bed("wind", [loop(this.brown, 0.7)], "bandpass", 240, 0.9); bed("air", [loop(this.brown)], "lowpass", 260); bed("mains", [osc(100, "sawtooth", 0.05), osc(200, "sine", 0.06), osc(50, "sine", 0.1)], "lowpass", 420);
    bed("servers", [loop(this.pink, 0.8), osc(118, "sawtooth", 0.09), osc(121.5, "sawtooth", 0.07), osc(236, "triangle", 0.05)], "lowpass", 1500, 0.7, [5.5, 1.3, 3.4, 2.4]); bed("whine", [osc(2350, "sine", 0.4), osc(2391, "sine", 0.3)], "bandpass", 2370, 2, [5.5, 1.3, 3.4, 1.4]); bed("fridge", [osc(50, "triangle", 0.5), osc(100, "sine", 0.4), loop(this.brown, 1.4)], "lowpass", 240, 0.7, [47.2, 0.8, 0.8, 1.1]); bed("klaxon", [osc(1, "sine", 0)], "lowpass", 1800);
  }
  private panner(x: number, y: number, z: number, ref: number): PannerNode { const p = this.ctx!.createPanner(); p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = ref; p.rolloffFactor = 1.35; p.maxDistance = 60; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p; }
  /** A place in the world to play into. Things behind walls arrive quieter and without their top end. */
  private spot(x: number, y: number, z: number, ref: number, dry = 1): Out | null {
    const ctx = this.ctx; if (!ctx || ctx.state !== "running") return null; const d = Math.hypot(x - this.here.x, z - this.here.z); if (d > 34) return null;
    const p = this.panner(x, y, z, ref), f = ctx.createBiquadFilter(), g = ctx.createGain(), clear = canSee(this.here.x, this.here.z, x, z), same = roomAt(x, z)?.id === this.at; f.type = "lowpass"; f.frequency.value = clear ? 16000 : same ? 5200 : 700; g.gain.value = dry * (clear || same ? 1 : 0.6); g.connect(f); f.connect(p); p.connect(this.fx); p.connect(this.room); p.connect(this.big); return { ctx, to: g, at: ctx.currentTime + 0.005 };
  }
  private flat(bus: AudioNode = this.ui): Out | null { return this.ctx && this.ctx.state === "running" ? { ctx: this.ctx, to: bus, at: this.ctx.currentTime + 0.005 } : null; }

  /** Once per frame. */
  update(dt: number, h: Heard): void {
    this.here = h; const ctx = this.ctx; if (!ctx || ctx.state !== "running") return; const t = ctx.currentTime, room = roomAt(h.x, h.z)?.id ?? "lobby"; this.at = room;
    const L = ctx.listener, fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw); if (L.positionX) { L.positionX.value = h.x; L.positionY.value = 1.6; L.positionZ.value = h.z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } else { L.setPosition(h.x, 1.6, h.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
    const set = (k: keyof Sound["beds"], g: number, f?: number, slow = 0.35) => { const b = this.beds[k]; if (!b) return; b.gain.gain.setTargetAtTime(g * (this.low ? 0.45 : 1), t, slow); if (f) b.filter.frequency.setTargetAtTime(f, t, slow); };
    const storm = 1 - Math.min(1, Math.max(0, (h.night - 0.55) / 0.4)) * 0.82, open = RAIN[room] ?? 0.2, out = room === "terrace", power = 1 - h.blackout; const gust = 1 + 0.22 * Math.sin(t * 0.31) + 0.12 * Math.sin(t * 0.83 + 2);
    set("rain", open * storm * 0.85 * gust, out ? 7800 : 420 + open * 2100); set("drops", (out ? 0.05 : open * 0.03) * storm); set("wind", (out ? 0.5 : open * 0.16) * storm * gust, 200 + 90 * gust); set("air", out ? 0.06 : 0.5 * power, 230 + 40 * Math.sin(t * 0.2)); set("mains", out ? 0.005 : 0.05 * power + (room === "power" ? 0.22 * power : 0), undefined, 0.08);
    const heard = room === "server" ? 1 : room === "noc" || room === "north" ? 0.4 : 0.16; set("servers", 0.55 * heard * (0.25 + 0.75 * power) * (1 + h.overheat * 0.5), room === "server" ? 2600 : 380); set("whine", (room === "server" ? 0.012 : 0.0008) * power * (1 + h.overheat * 2)); set("fridge", 0.3 * power);
    this.wet.gain.setTargetAtTime(out ? 0.02 : room === "north" || room === "south" || room === "lobby" || room === "power" ? 0.2 : 0.26, t, 0.3); this.wetBig.gain.setTargetAtTime(room === "north" || room === "south" || room === "lobby" || room === "power" ? 0.3 : 0.04, t, 0.3);
    // The city below: horns of auto-rickshaws, now and then
    if ((this.next.horn -= dt) < 0) { this.next.horn = 11 + Math.random() * 26 * (1 - h.night * 0.6); this.horn(open, h.night); }
    if ((this.next.drop -= dt) < 0 && open > 0.25 && storm > 0.3) { this.next.drop = 0.05 + Math.random() * 0.22; const o = this.flat(this.amb); if (o) hiss(o, { buf: this.white, gain: 0.012 * open * (0.4 + Math.random()), release: 0.018, filter: "bandpass", f: 1800 + Math.random() * 3600, q: 5 }); }
    if (h.flash) this.thunder(open);
    // A pulse you feel more than hear: near dawn, and while the servers cook
    const fear = Math.max(Math.min(1, Math.max(0, (h.night - 0.72) / 0.28)), h.overheat); if (fear > 0.02 && (this.next.beat -= dt) < 0) { this.next.beat = 1.25 - fear * 0.5; const o = this.flat(this.amb); if (o) for (const [d, g] of [[0, 1], [0.2, 0.62]]) tone(o, { f: 62, to: 38, gain: 0.32 * fear * g, attack: 0.012, release: 0.24, delay: d }); }
    if (h.overheat > 0.4 && (this.next.alarm -= dt) < 0) { this.next.alarm = 1.5; const o = this.flat(this.fx); if (o) { const near = room === "server" || room === "noc" ? 1 : 0.55; tone(o, { f: 622, gain: 0.085 * near, attack: 0.02, hold: 0.42, release: 0.1, type: "square", cut: near > 0.9 ? 2600 : 1100 }); tone(o, { f: 466, gain: 0.085 * near, attack: 0.02, hold: 0.42, release: 0.14, type: "square", cut: near > 0.9 ? 2600 : 1100, delay: 0.6 }); } }
  }
  private horn(open: number, night: number): void {
    const o = this.flat(this.amb); if (!o) return; const ctx = o.ctx, pan = ctx.createStereoPanner(), g = ctx.createGain(), f = ctx.createBiquadFilter(); pan.pan.value = Math.random() * 1.7 - 0.85; f.type = "lowpass"; f.frequency.value = 500 + open * 1500; g.gain.value = 0.05 + open * 0.16 * (0.6 + night * 0.7); f.connect(g); g.connect(pan); pan.connect(this.amb); pan.connect(this.big);
    const base = 392 + Math.random() * 90, n = Math.random() < 0.55 ? 2 : Math.random() < 0.6 ? 1 : 4; for (let i = 0; i < n; i++) for (const k of [1, 1.26]) tone({ ...o, to: f }, { f: base * k, to: base * k * 0.985, type: "sawtooth", gain: 0.2, attack: 0.015, hold: n === 1 ? 0.5 : 0.12, release: 0.09, delay: i * 0.27, cut: 1500 });
  }
  private thunder(open: number): void { const o = this.flat(this.amb); if (!o) return; const d = 0.7 + Math.random() * 2; hiss(o, { buf: this.brown, gain: 0.5 + open * 0.7, attack: 0.09, hold: 0.5, release: 3.6, delay: d, filter: "lowpass", f: 380 + open * 500, to: 70, rate: 0.7 }); hiss(o, { buf: this.brown, gain: 0.28, attack: 0.5, hold: 0.8, release: 4, delay: d + 1.1, filter: "lowpass", f: 160, to: 60, rate: 0.5 }); }

  /** A foot coming down. `hard` is 0 for a stroll and 1 for a run. */
  step(x: number, z: number, hard: number, mine: boolean): void {
    const o = mine ? this.flat(this.fx) : this.spot(x, 0.05, z, 1.3, 1.5); if (!o) return; const s = surfaceAt(x, z), k = (mine ? 0.42 : 1) * (0.5 + hard * 0.55) * (0.85 + Math.random() * 0.3), r = 0.9 + Math.random() * 0.2; if (mine && s !== "carpet" && s !== "wet") { const e = this.ctx!.createGain(); e.gain.value = 0.5; e.connect(this.room); e.connect(this.big); hiss({ ...o, to: e }, { buf: this.white, gain: 0.1 * k, release: 0.05, filter: "bandpass", f: 1500 * r, q: 1.2 }); }
    if (s === "carpet") { hiss(o, { buf: this.brown, gain: 0.5 * k, attack: 0.006, release: 0.09, filter: "lowpass", f: 330 * r }); hiss(o, { buf: this.pink, gain: 0.05 * k, attack: 0.012, release: 0.07, filter: "bandpass", f: 1500 * r, delay: 0.02 }); }
    else if (s === "raised") { tone(o, { f: 172 * r, to: 120, gain: 0.2 * k, release: 0.14, type: "triangle" }); tone(o, { f: 415 * r, gain: 0.035 * k, release: 0.18 }); hiss(o, { buf: this.white, gain: 0.12 * k, release: 0.035, filter: "bandpass", f: 2300 * r, q: 1 }); }
    else if (s === "wood") { tone(o, { f: 128 * r, to: 86, gain: 0.26 * k, release: 0.09 }); hiss(o, { buf: this.white, gain: 0.13 * k, release: 0.03, filter: "bandpass", f: 1250 * r, q: 1.4 }); }
    else if (s === "wet") { hiss(o, { buf: this.white, gain: 0.14 * k, attack: 0.008, release: 0.13, filter: "bandpass", f: 2600 * r, to: 900, q: 0.8 }); hiss(o, { buf: this.brown, gain: 0.3 * k, release: 0.07, filter: "lowpass", f: 300 }); }
    else { tone(o, { f: 105 * r, to: 70, gain: 0.2 * k, release: 0.06 }); hiss(o, { buf: this.white, gain: 0.17 * k, release: 0.028, filter: "bandpass", f: 1900 * r, q: 1.1 }); hiss(o, { buf: this.white, gain: 0.05 * k, release: 0.05, filter: "bandpass", f: 3000 * r, delay: 0.045 }); }
  }
  /** A few keystrokes from somebody typing. */
  type(x: number, z: number): void { const o = this.spot(x, 0.8, z, 0.9, 0.8); if (!o) return; let d = 0; const n = 2 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) { const big = Math.random() < 0.14; hiss(o, { buf: this.white, gain: big ? 0.1 : 0.06 + Math.random() * 0.03, release: big ? 0.03 : 0.014, filter: "bandpass", f: big ? 1300 : 2400 + Math.random() * 1500, q: 1.6, delay: d }); hiss(o, { buf: this.brown, gain: 0.08, release: 0.02, filter: "lowpass", f: 500, delay: d }); d += 0.07 + Math.random() * 0.12; } }
  door(x: number, z: number, opening: boolean, badge: boolean): void {
    const o = this.spot(x, 1.2, z, 1.6); if (!o) return; if (opening) { if (badge) tone(o, { f: 1870, gain: 0.05, hold: 0.07, release: 0.03 }); hiss(o, { buf: this.white, gain: 0.16, release: 0.03, filter: "bandpass", f: 950, q: 2, delay: badge ? 0.1 : 0 }); hiss(o, { buf: this.pink, gain: 0.13, attack: 0.1, hold: 0.1, release: 0.3, filter: "bandpass", f: 380, to: 700, delay: 0.08 }); }
    else { hiss(o, { buf: this.pink, gain: 0.1, attack: 0.18, release: 0.3, filter: "bandpass", f: 600, to: 260 }); tone(o, { f: 92, to: 58, gain: 0.34, release: 0.13, delay: 0.52 }); hiss(o, { buf: this.white, gain: 0.18, release: 0.03, filter: "bandpass", f: 1100, q: 2.4, delay: 0.55 }); }
  }
  denied(x: number, z: number): void { const o = this.spot(x, 1.2, z, 1.8); if (!o) return; for (const d of [0, 0.13]) tone(o, { f: 310, gain: 0.09, hold: 0.07, release: 0.03, type: "square", cut: 1600, delay: d }); tone(o, { f: 74, to: 50, gain: 0.5, release: 0.16, delay: 0.02 }); hiss(o, { buf: this.white, gain: 0.22, release: 0.05, filter: "bandpass", f: 720, q: 3, delay: 0.02 }); }
  /** Fire doors shutting and their bolts going home, somewhere on the floor. */
  bolt(x: number, z: number): void { const o = this.spot(x, 1.2, z, 3.2, 1.2); if (!o) return; tone(o, { f: 66, to: 40, gain: 0.9, release: 0.34 }); hiss(o, { buf: this.white, gain: 0.4, release: 0.06, filter: "bandpass", f: 640, q: 2.4 }); hiss(o, { buf: this.white, gain: 0.3, release: 0.04, filter: "bandpass", f: 1500, q: 5, delay: 0.17 }); }
  /** A rising hum while something is held or dialled. `v` from 0 to 1. */
  strain(v: number): void { const o = this.flat(this.fx); if (o) tone(o, { f: 90 + v * 150, gain: 0.05, attack: 0.02, hold: 0.04, release: 0.09, type: "triangle", cut: 900 }); }

  cue(c: Cue): void {
    const o = this.flat(); if (!o) return; const T = (t: Parameters<typeof tone>[1]) => tone(o, t), H = (h: Omit<Parameters<typeof hiss>[1], "buf"> & { buf?: AudioBuffer }) => hiss(o, { buf: this.white, ...h }), marimba = (f: number, delay: number, g = 0.16) => { T({ f, gain: g, release: 0.42, delay }); T({ f: f * 3.93, gain: g * 0.16, release: 0.09, delay }); };
    switch (c) {
      case "click": H({ gain: 0.1, release: 0.012, filter: "bandpass", f: 2100, q: 2 }); T({ f: 190, to: 130, gain: 0.05, release: 0.03 }); break;
      case "tick": H({ gain: 0.05, release: 0.008, filter: "bandpass", f: 3400, q: 3 }); break;
      case "key": H({ gain: 0.07, release: 0.014, filter: "bandpass", f: 2300 + Math.random() * 1400, q: 1.6 }); break;
      case "open": H({ buf: this.pink, gain: 0.08, attack: 0.03, release: 0.14, filter: "bandpass", f: 500, to: 1500 }); T({ f: 420, to: 560, gain: 0.03, release: 0.1 }); break;
      case "close": H({ buf: this.pink, gain: 0.07, attack: 0.01, release: 0.14, filter: "bandpass", f: 1400, to: 420 }); break;
      case "good": marimba(659, 0); marimba(988, 0.09); break;
      case "bad": T({ f: 208, to: 176, gain: 0.12, hold: 0.05, release: 0.16, type: "triangle" }); T({ f: 147, to: 124, gain: 0.1, release: 0.24, delay: 0.11, type: "triangle" }); break;
      case "done": [523, 659, 784, 1047].forEach((f, i) => marimba(f, i * 0.085)); break;
      case "notice": marimba(740, 0, 0.09); break;
      case "chat": T({ f: 880, gain: 0.045, release: 0.09 }); T({ f: 1175, gain: 0.04, release: 0.12, delay: 0.06 }); break;
      case "plug": H({ gain: 0.24, release: 0.02, filter: "bandpass", f: 1500, q: 2 }); T({ f: 240, to: 120, gain: 0.16, release: 0.05 }); H({ gain: 0.12, release: 0.012, filter: "bandpass", f: 3600, q: 3, delay: 0.035 }); break;
      case "switch": H({ gain: 0.3, release: 0.018, filter: "bandpass", f: 1150, q: 2.2 }); T({ f: 150, to: 80, gain: 0.24, release: 0.06 }); break;
      case "lever": T({ f: 92, to: 48, gain: 0.5, release: 0.24 }); H({ gain: 0.34, release: 0.05, filter: "bandpass", f: 820, q: 1.8 }); H({ gain: 0.2, release: 0.03, filter: "bandpass", f: 2100, q: 3, delay: 0.09 }); break;
      case "paper": H({ gain: 0.09, attack: 0.02, release: 0.12, filter: "highpass", f: 2600 }); break;
      case "vote": T({ f: 110, to: 74, gain: 0.36, release: 0.12 }); H({ gain: 0.18, release: 0.02, filter: "bandpass", f: 1000, q: 1.6 }); break;
      case "bell": for (const d of [0, 1.05]) for (const [k, g, r] of [[1, 0.2, 2.2], [2.01, 0.11, 1.5], [2.98, 0.08, 1], [4.21, 0.05, 0.6], [5.43, 0.03, 0.4]] as const) T({ f: 587 * k, gain: g, release: r, delay: d }); H({ gain: 0.12, release: 0.02, filter: "bandpass", f: 3000, q: 1 }); break;
      case "reveal": T({ f: 55, gain: 0.5, attack: 0.02, hold: 0.3, release: 1.6 }); T({ f: 82.5, gain: 0.2, attack: 0.05, release: 1.8 }); H({ buf: this.pink, gain: 0.1, attack: 0.5, release: 1.1, filter: "bandpass", f: 300, to: 1800 }); break;
      case "revoke": T({ f: 1240, gain: 0.07, hold: 0.05, release: 0.03, type: "square", cut: 3000 }); T({ f: 620, to: 155, gain: 0.16, release: 0.34, delay: 0.1, type: "sawtooth", cut: 1200 }); T({ f: 60, to: 34, gain: 0.6, release: 0.5, delay: 0.1 }); break;
      case "revoked": T({ f: 440, to: 55, gain: 0.26, release: 1.5, type: "sawtooth", cut: 900 }); T({ f: 52, gain: 0.55, attack: 0.02, hold: 0.4, release: 1.4 }); H({ gain: 0.12, attack: 0.01, release: 0.6, filter: "bandpass", f: 2400, to: 200 }); break;
      case "power-off": T({ f: 230, to: 28, gain: 0.34, release: 1.5, type: "sawtooth", cut: 700 }); T({ f: 90, to: 45, gain: 0.5, release: 0.3 }); H({ gain: 0.2, release: 0.05, filter: "bandpass", f: 900, q: 2 }); break;
      case "power-on": T({ f: 40, to: 120, gain: 0.26, attack: 0.05, hold: 0.2, release: 0.6, type: "sawtooth", cut: 600 }); [0, 0.13, 0.31].forEach((d) => H({ gain: 0.14, release: 0.02, filter: "bandpass", f: 3400, q: 3, delay: d })); break;
      case "alarm": for (const d of [0, 0.34, 0.68]) T({ f: 932, to: 700, gain: 0.13, hold: 0.16, release: 0.08, type: "square", cut: 2600, delay: d }); break;
      case "wifi-off": [784, 622, 466].forEach((f, i) => T({ f, gain: 0.09, hold: 0.06, release: 0.08, delay: i * 0.13 })); H({ gain: 0.07, attack: 0.05, hold: 0.3, release: 0.3, filter: "bandpass", f: 2200, q: 0.7, delay: 0.36 }); break;
      case "wifi-on": [466, 622, 784].forEach((f, i) => T({ f, gain: 0.08, hold: 0.05, release: 0.1, delay: i * 0.11 })); break;
      case "lock": T({ f: 70, to: 42, gain: 0.7, release: 0.3 }); H({ gain: 0.3, release: 0.05, filter: "bandpass", f: 700, q: 2.4 }); break;
      case "unlock": H({ gain: 0.22, release: 0.03, filter: "bandpass", f: 1300, q: 3 }); T({ f: 120, to: 88, gain: 0.2, release: 0.1 }); break;
      case "commit": T({ f: 330, gain: 0.1, hold: 0.05, release: 0.05, type: "square", cut: 1300 }); T({ f: 262, gain: 0.1, hold: 0.12, release: 0.12, type: "square", cut: 1300, delay: 0.12 }); break;
      case "shaft": H({ buf: this.brown, gain: 0.7, attack: 0.05, hold: 0.35, release: 0.5, filter: "bandpass", f: 260, to: 120, q: 2 }); T({ f: 196, to: 150, gain: 0.16, release: 0.5, type: "triangle" }); H({ gain: 0.2, release: 0.05, filter: "bandpass", f: 900, q: 3, delay: 0.7 }); break;
      case "lift": T({ f: 988, gain: 0.12, release: 1.1 }); T({ f: 784, gain: 0.12, release: 1.4, delay: 0.32 }); H({ buf: this.pink, gain: 0.14, attack: 0.3, hold: 0.7, release: 0.4, filter: "lowpass", f: 420, delay: 0.7 }); break;
      case "win": [392, 494, 587, 784, 988].forEach((f, i) => { marimba(f, i * 0.12, 0.15); T({ f: f / 2, gain: 0.05, attack: 0.1, hold: 0.4, release: 1.2, delay: i * 0.12, type: "triangle" }); }); break;
      case "lose": [392, 370, 311, 247].forEach((f, i) => T({ f, gain: 0.12, attack: 0.03, hold: 0.16, release: 0.7, delay: i * 0.3, type: "triangle" })); T({ f: 49, gain: 0.4, attack: 0.2, hold: 0.8, release: 1.6 }); break;
    }
  }
  dispose(): void { void this.ctx?.close(); this.ctx = null; this.beds = {}; }
}

/** Reads the standup aloud with a voice that lives on this device. Voices that need the internet are never used. */
export class Voices {
  private voices: SpeechSynthesisVoice[] = [];
  private load = () => { const all = speechSynthesis.getVoices().filter((v) => v.localService && /^en/i.test(v.lang)); const rank = (v: SpeechSynthesisVoice) => (/en[-_]IN/i.test(v.lang) ? 0 : /en[-_]GB/i.test(v.lang) ? 1 : 2); this.voices = all.filter((v) => !/novelty|bells|bubbles|jester|organ|cellos|zarvox|trinoids|whisper|wobble|boing|bahh|superstar|albert|bad news|good news|junior|ralph|kathy|fred/i.test(v.name)).sort((a, b) => rank(a) - rank(b)); };
  constructor() { if (typeof speechSynthesis === "undefined") return; this.load(); speechSynthesis.addEventListener?.("voiceschanged", this.load); }
  get available() { return this.voices.length > 0; }
  say(text: string, seat: number, volume: number): void {
    if (!this.voices.length || volume <= 0) return; speechSynthesis.cancel(); const local = this.voices.filter((v) => /en[-_]IN/i.test(v.lang)), pool = local.length ? local : this.voices.slice(0, 4), u = new SpeechSynthesisUtterance(text);
    u.voice = pool[seat % pool.length]; u.lang = u.voice.lang; u.volume = Math.min(1, volume); u.rate = 1.12 + ((seat * 7) % 5) * 0.03; u.pitch = 0.82 + ((seat * 3) % 8) * 0.055; speechSynthesis.speak(u);
  }
  stop(): void { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }
  dispose(): void { this.stop(); if (typeof speechSynthesis !== "undefined") speechSynthesis.removeEventListener?.("voiceschanged", this.load); }
}
