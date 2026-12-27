/** Raw material: noise, room echoes and small tone helpers. Everything the game plays is made here, there are no recordings. */
export interface Out { ctx: BaseAudioContext; to: AudioNode; at: number }

export function noise(ctx: BaseAudioContext, seconds: number, kind: "white" | "pink" | "brown"): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, low = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "white") d[i] = w;
    else if (kind === "pink") { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    else { low = (low + 0.02 * w) / 1.02; d[i] = low * 3.4; }
  }
  // Blend the end into the start so that the loop has no click
  const f = Math.min(2048, n >> 3); for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
  return buf;
}
/** The echo of a room: `seconds` long, duller the longer it lasts. */
export function echo(ctx: BaseAudioContext, seconds: number, dull: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const t = i / n, k = Math.max(0.04, 1 - dull * t); y += ((Math.random() * 2 - 1) - y) * k; d[i] = y * (1 - t) ** 2.6; } }
  return buf;
}
export interface Tone { f: number; to?: number; type?: OscillatorType; gain: number; attack?: number; hold?: number; release: number; delay?: number; cut?: number }
/** One note with a soft start and an exponential end. */
export function tone(o: Out, t: Tone): void {
  const { ctx } = o, at = o.at + (t.delay ?? 0), osc = ctx.createOscillator(), g = ctx.createGain(), a = t.attack ?? 0.004, h = t.hold ?? 0, end = at + a + h + t.release;
  osc.type = t.type ?? "sine"; osc.frequency.setValueAtTime(t.f, at); if (t.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, t.to), end);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(t.gain, at + a); if (h) g.gain.setValueAtTime(t.gain, at + a + h); g.gain.exponentialRampToValueAtTime(0.0001, end);
  if (t.cut) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = t.cut; osc.connect(f); f.connect(g); } else osc.connect(g);
  g.connect(o.to); osc.start(at); osc.stop(end + 0.03);
}
export interface Hiss { buf: AudioBuffer; gain: number; attack?: number; hold?: number; release: number; delay?: number; filter: BiquadFilterType; f: number; to?: number; q?: number; rate?: number }
/** A puff of filtered noise: steps, clicks, cloth, water. */
export function hiss(o: Out, h: Hiss): void {
  const { ctx } = o, at = o.at + (h.delay ?? 0), src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), a = h.attack ?? 0.002, hold = h.hold ?? 0, end = at + a + hold + h.release;
  src.buffer = h.buf; src.loop = true; src.playbackRate.value = h.rate ?? 1; f.type = h.filter; f.Q.value = h.q ?? 0.8; f.frequency.setValueAtTime(h.f, at); if (h.to) f.frequency.exponentialRampToValueAtTime(h.to, end);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(h.gain, at + a); if (hold) g.gain.setValueAtTime(h.gain, at + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, end);
  src.connect(f); f.connect(g); g.connect(o.to); src.start(at, Math.random() * (h.buf.duration - 0.05)); src.stop(end + 0.03);
}
