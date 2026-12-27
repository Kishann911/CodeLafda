/**
 * Moves one body. Everything is worked out from where the person is and what they are doing: no recorded clips.
 * Planted feet stay exactly where they landed, and the legs are solved to reach them, so feet never slide.
 * Body space: facing -z, y up, left side at -x.
 */
import { Quaternion, Vector3 } from "three";
import { boneId, BONES } from "./format";

export type Posture = "stand" | "desk" | "sitdesk" | "panel" | "sit";
export interface Doing {
  x: number; z: number; yaw: number;
  posture: Posture; /** Height of the hands when working. */ handY: number; /** How far in front the hands are. */ reach: number;
  /** 0 to 1: speaking now. */ talk: number;
  /** Point to look at in the world, if any. */ lookX?: number; lookY?: number; lookZ?: number;
  /** 0 to 1: raised hand, used for voting. */ raise?: number;
}
const B = Object.fromEntries(BONES.map((b, i) => [b.name, i])) as Record<string, number>; void boneId;
const N = BONES.length, TAU = Math.PI * 2, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t, ease = (t: number) => t * t * (3 - 2 * t), ramp = (v: number, a: number, b: number) => ease(clamp((v - a) / (b - a), 0, 1));
const turnTo = (a: number, b: number) => { const d = (b - a) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), FWD = new Vector3(0, 0, -1);
interface Foot { x: number; z: number; yaw: number; moving: boolean; t: number; time: number; fx: number; fz: number; fyaw: number; pitch: number; lift: number; /** 0 to 1 through the time on the ground, when walking */ p: number }
interface Limb { a: number; b: number; c: number; l1: number; l2: number; d1: Vector3; d2: Vector3; h: Vector3 }

const m1 = { x: new Vector3(), y: new Vector3(), z: new Vector3() }, basis = (d: Vector3, h: Vector3, out: Quaternion) => {
  // Columns: d, h made square to d, and their cross product
  const { x, y, z } = m1; x.copy(d).normalize(); y.copy(h).addScaledVector(x, -h.dot(x)).normalize(); z.crossVectors(x, y); const t = x.x + y.y + z.z; let s: number;
  if (t > 0) { s = Math.sqrt(t + 1) * 2; out.set((y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4); } else if (x.x > y.y && x.x > z.z) { s = Math.sqrt(1 + x.x - y.y - z.z) * 2; out.set(s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s); } else if (y.y > z.z) { s = Math.sqrt(1 + y.y - x.x - z.z) * 2; out.set((y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s); } else { s = Math.sqrt(1 + z.z - x.x - y.y) * 2; out.set((z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s); }
  return out;
};
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3();
/** Turns the resting direction and hinge of a bone into the wanted ones. */
const aim = (d0: Vector3, h0: Vector3, d: Vector3, h: Vector3, out: Quaternion) => { basis(d, h, out); basis(d0, h0, qa).invert(); return out.multiply(qa); };
const noise = (t: number, s: number) => Math.sin(t * 1.0 + s) * 0.5 + Math.sin(t * 2.17 + s * 1.7) * 0.3 + Math.sin(t * 4.31 + s * 2.9) * 0.2;

export class Body {
  readonly rest: Vector3[]; readonly pos: Vector3[]; readonly rot: Quaternion[]; readonly feet: [Foot, Foot]; private legs: [Limb, Limb]; private arms: [Limb, Limb];
  private x = 0; private z = 0; yaw = 0; private vx = 0; private vz = 0; private phase = 0; private fresh = true; private t: number; private w = { walk: 0, run: 0, sit: 0, desk: 0, panel: 0, talk: 0, raise: 0 }; private headYaw = 0; private headPitch = 0; private blink = 2; private jaw = 0; private stepped = 0; private lean = 0; private glance = 0; private glanceAt = 0;
  /** Set to the foot that just touched down, for the sound of steps. */ step = -1; speed = 0;
  constructor(joints: readonly (readonly number[])[], private seed: number, private size = 1) {
    this.rest = joints.map((j) => new Vector3(j[0], j[1], j[2])); this.pos = this.rest.map((r) => r.clone()); this.rot = this.rest.map(() => new Quaternion()); this.t = seed * 13.7;
    const limb = (a: number, b: number, c: number, f: Vector3): Limb => { const d1 = this.rest[b].clone().sub(this.rest[a]), d2 = this.rest[c].clone().sub(this.rest[b]), l1 = d1.length(), l2 = d2.length(); d1.normalize(); d2.normalize(); return { a, b, c, l1, l2, d1, d2, h: new Vector3().crossVectors(d1, f).normalize() }; };
    this.legs = [limb(B.thighL, B.shinL, B.footL, FWD), limb(B.thighR, B.shinR, B.footR, FWD)]; this.arms = [limb(B.armL, B.foreL, B.handL, FWD), limb(B.armR, B.foreR, B.handR, FWD)];
    const foot = (): Foot => ({ x: 0, z: 0, yaw: 0, moving: false, t: 0, time: 0.3, fx: 0, fz: 0, fyaw: 0, pitch: 0, lift: 0, p: 0.3 }); this.feet = [foot(), foot()];
  }
  /** Puts the person somewhere at once. */
  jump(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.vx = this.vz = 0; for (const k of [0, 1] as const) { const f = this.feet[k], h = this.home(k, 0.9); f.x = h.x; f.z = h.z; f.yaw = yaw; f.moving = false; f.pitch = f.lift = 0; } this.fresh = false; }
  private home(k: 0 | 1, narrow: number, ahead = 0) { const r = this.rest[k ? B.toesR : B.toesL], x = r.x * narrow, z = r.z + ahead, c = Math.cos(this.yaw), s = Math.sin(this.yaw); return { x: this.x + x * c + z * s, z: this.z + z * c - x * s }; }

  update(o: Doing, dt: number) {
    if (this.fresh || Math.hypot(o.x - this.x, o.z - this.z) > 1.6) this.jump(o.x, o.z, o.yaw); dt = Math.min(dt, 0.1); this.t += dt; this.step = -1; const W = this.w, t = this.t;
    if (dt > 1e-4) { const k = Math.min(1, dt * 14); this.vx += ((o.x - this.x) / dt - this.vx) * k; this.vz += ((o.z - this.z) / dt - this.vz) * k; } this.x = o.x; this.z = o.z; this.yaw += turnTo(this.yaw, o.yaw) * Math.min(1, dt * 12); const speed = (this.speed = Math.hypot(this.vx, this.vz));
    const go = (key: keyof typeof W, to: number, rate = 6) => { W[key] += (to - W[key]) * Math.min(1, dt * rate); }; const sits = o.posture === "sit" || o.posture === "sitdesk"; go("walk", ramp(speed, 0.12, 0.7), 10); go("run", ramp(speed, 2.9, 3.9), 7); go("sit", sits && speed < 0.4 ? 1 : 0, 5); go("desk", (o.posture === "desk" || o.posture === "sitdesk") && speed < 0.4 ? 1 : 0, 5); go("panel", o.posture === "panel" && speed < 0.4 ? 1 : 0, 5); go("talk", o.talk, 8); go("raise", o.raise ?? 0, 6);

    // ---- feet, in the world
    // A cycle is two steps. Brisk walking takes quicker steps rather than longer ones, and a run leaves the floor.
    const run = W.run, brisk = ramp(speed, 1.3, 2.6), stance = mix(mix(0.62, 0.52, brisk), 0.36, run), length = mix(mix(mix(0.7, 1.24, clamp(speed / 1.4, 0, 1)), 1.46, brisk), 2.05, run) * this.size, period = length / Math.max(speed, 0.35), walking = speed > 0.22 && W.sit < 0.3; if (walking) this.phase = (this.phase + dt / period) % 1; else this.phase = (this.phase + dt * 0.02) % 1;
    this.feet.forEach((f, k) => {
      const kk = k as 0 | 1, ph = (this.phase + k * 0.5) % 1, dur = Math.max(0.16, (1 - stance) * period); let lx: number, lz: number, ly = this.yaw;
      if (walking) { const h = this.home(kk, mix(0.62, 0.4, run)), left = f.moving ? (1 - f.t) * f.time : dur, a = left + (stance * period) / 2; lx = h.x + this.vx * a; lz = h.z + this.vz * a; if (!f.moving && ph > stance) this.lift(f, dur); f.p = clamp(ph / stance, 0, 1); }
      else { const h = this.home(kk, W.sit > 0.5 ? 1.15 : 0.95, -W.sit * 0.36); lx = h.x; lz = h.z; ly += (k ? -0.1 : 0.1) * (1 + W.sit); f.p += (0.3 - f.p) * Math.min(1, dt * 8); const other = this.feet[1 - k]; if (!f.moving && !other.moving && t - this.stepped > 0.08 && (Math.hypot(f.x - lx, f.z - lz) > (W.sit > 0.2 ? 0.05 : 0.1) || Math.abs(turnTo(f.yaw, ly)) > 0.5)) this.lift(f, 0.26); }
      if (f.moving) { f.t = Math.min(1, f.t + dt / f.time); const e = ease(f.t), far = Math.hypot(lx - f.fx, lz - f.fz); f.x = mix(f.fx, lx, e); f.z = mix(f.fz, lz, e); f.yaw = f.fyaw + turnTo(f.fyaw, ly) * e; f.lift = Math.sin(Math.PI * Math.min(1, f.t * 1.05)) * mix(mix(Math.min(0.06, 0.03 + far * 0.05), 0.095, walking ? brisk : 0), 0.19, run) * (1 - f.t * 0.3); f.pitch = walking ? mix(-mix(0.75, 1.0, run), 0.3 * (1 - run * 0.6), ease(clamp(f.t * 1.25, 0, 1))) : -0.3 * Math.sin(Math.PI * f.t); if (f.t >= 1) { f.moving = false; f.lift = 0; f.t = 0; this.step = k; this.stepped = t; } }
      else { const p = walking ? f.p : 0.3, to = p < 0.14 ? 0.3 * (1 - run * 0.6) * (1 - p / 0.14) : p > 0.5 ? -mix(0.75, 1.0, run) * ((p - 0.5) / 0.5) ** 1.6 : 0; f.pitch += (to - f.pitch) * Math.min(1, dt * 30); }
    });

    // ---- hips and spine
    const G = this.rot, P = this.pos, R = this.rest, ph = this.phase * TAU, mid = (this.phase - stance / 2) * TAU, wk = W.walk, idle = 1 - wk, breath = Math.sin(t * 1.55) * idle, shift = noise(t * 0.33, this.seed) * idle * (1 - W.sit), vlx = this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw), vlz = this.vz * Math.cos(this.yaw) + this.vx * Math.sin(this.yaw);
    this.lean += (clamp(-vlz * 0.035, -0.1, 0.24) - this.lean) * Math.min(1, dt * 5); const hipYaw = -0.1 * Math.cos(ph) * wk * (1 + run), hip = P[0].copy(R[0]); hip.x += -0.024 * Math.cos(mid) * wk * (1 - run * 0.5) + shift * 0.028; hip.y += -(0.026 + 0.026 * brisk) * wk - 0.035 * run + Math.cos(2 * mid) * mix(0.016, -0.034, run) * wk - Math.abs(shift) * 0.004; hip.z += -this.lean * 0.12;
    hip.y = mix(hip.y, 0.5 + 0.075 * this.size, W.sit); hip.z = mix(hip.z, R[0].z - 0.02, W.sit); if (o.posture === "sitdesk") hip.z -= 0.08 * W.sit;
    const deskLean = W.desk * (W.sit > 0.5 ? 0.1 : clamp((1.05 - o.handY) * 0.9, 0, 0.35)) + W.panel * 0.05 - W.sit * (1 - W.desk) * 0.08, talkSway = W.talk * noise(t * 1.3, this.seed + 4) * 0.05;
    G[0].setFromAxisAngle(Y, hipYaw).multiply(qa.setFromAxisAngle(Z, 0.035 * Math.cos(mid) * wk + shift * 0.035)).multiply(qb.setFromAxisAngle(X, -this.lean * 0.35 + W.sit * 0.12));
    const total = -this.lean * 0.65 - deskLean - run * 0.06, twist = -hipYaw * 2 + talkSway + vlx * 0.02;
    this.turn(B.spine, total * 0.34 - W.sit * 0.12, twist * 0.33, -shift * 0.03); this.turn(B.chest, total * 0.4 + breath * 0.004, twist * 0.36, -shift * 0.012 - 0.03 * Math.cos(mid) * wk); this.turn(B.upper, total * 0.26 - breath * 0.012, twist * 0.31, 0);
    // Lower the hips until both planted feet can be reached
    for (let pass = 0; pass < 2; pass++) for (const k of [0, 1] as const) { const l = this.legs[k], a = this.ankle(k, v1), s = this.at(l.a, v2), max = (l.l1 + l.l2) * 0.996, dx = Math.hypot(a.x - s.x, a.z - s.z); if (dx < max) { const top = a.y + Math.sqrt(max * max - dx * dx); if (s.y > top) hip.y -= s.y - top; } }
    for (const [i, b] of BONES.entries()) if (b.parent >= 0 && (i === B.spine || i === B.chest || i === B.upper || i === B.neck)) this.place(i);

    // ---- legs
    for (const k of [0, 1] as const) {
      const l = this.legs[k], f = this.feet[k], a = this.ankle(k, v1).clone(), s = this.at(l.a, v2).clone(), yaw = turnTo(this.yaw, f.yaw), pole = v3.set(-Math.sin(yaw * 0.6) + (k ? 1 : -1) * (0.08 + W.sit * 0.22), 0.15, -Math.cos(yaw * 0.6)); this.bend(l, s, a, pole, -1);
      const foot = k ? B.footR : B.footL, toes = k ? B.toesR : B.toesL; G[foot].setFromAxisAngle(Y, yaw).multiply(qa.setFromAxisAngle(X, f.pitch)); G[toes].setFromAxisAngle(Y, yaw).multiply(qa.setFromAxisAngle(X, f.moving ? f.pitch * 0.5 : Math.max(0, f.pitch))); this.place(foot); this.place(toes);
    }

    // ---- head: looks at a point, or around the room
    const eye = 0.94 * R[B.head].y; let wantYaw = 0, wantPitch = 0; if (o.lookX !== undefined && o.lookZ !== undefined) { const dx = o.lookX - this.x, dz = o.lookZ - this.z, d = Math.hypot(dx, dz); wantYaw = turnTo(this.yaw, Math.atan2(-dx, -dz)); wantPitch = Math.atan2((o.lookY ?? 1.55) - (W.sit > 0.5 ? 1.2 : 1.6), Math.max(d, 0.3)); if (Math.abs(wantYaw) > 1.75) wantYaw = wantPitch = 0; } else { if ((this.glanceAt -= dt) < 0) { this.glanceAt = 1.6 + ((Math.sin(t * 37.1 + this.seed) + 1) / 2) * 4; this.glance = Math.sin(t * 91.7 + this.seed * 3) * (W.desk > 0.5 || walking ? 0.16 : 0.75); } wantYaw = this.glance; wantPitch = W.desk > 0.5 ? -0.16 + 0.1 * Math.sin(t * 0.7) : -0.03; } void eye;
    wantYaw = clamp(wantYaw, -1.15, 1.15); wantPitch = clamp(wantPitch, -0.6, 0.5); this.headYaw += (wantYaw - this.headYaw) * Math.min(1, dt * 5.5); this.headPitch += (wantPitch - this.headPitch) * Math.min(1, dt * 5.5);
    const nod = W.talk * (noise(t * 3.1, this.seed + 2) * 0.055), tilt = W.talk * noise(t * 1.7, this.seed + 7) * 0.05 + shift * 0.02, hy = this.headYaw, hp = this.headPitch + nod; G[B.neck].copy(G[B.upper]).slerp(qa.setFromAxisAngle(Y, hy).multiply(qb.setFromAxisAngle(X, hp - 0.06)), 0.45); this.place(B.head); G[B.head].setFromAxisAngle(Y, hy).multiply(qa.setFromAxisAngle(X, hp)).multiply(qb.setFromAxisAngle(Z, tilt));
    const syll = Math.max(0, Math.sin(t * 17 + Math.sin(t * 5.3) * 2.2) * 0.6 + noise(t * 9, this.seed) * 0.6) * (Math.sin(t * 2.3 + this.seed) > -0.75 ? 1 : 0.1); this.jaw += (W.talk * syll - this.jaw) * Math.min(1, dt * 24); if ((this.blink -= dt) < -0.14) this.blink = 1.8 + ((Math.sin(t * 51.3) + 1) / 2) * 3.6; const lid = this.blink < 0 ? Math.sin((-this.blink / 0.14) * Math.PI) : 0;
    for (const [b, ax, an] of [[B.jaw, X, -this.jaw * 0.2], [B.lidL, X, -lid * 0.62], [B.lidR, X, -lid * 0.62]] as const) { this.place(b); G[b].copy(G[B.head]).multiply(qa.setFromAxisAngle(ax, an)); } for (const b of [B.eyeL, B.eyeR]) { this.place(b); G[b].copy(G[B.head]).multiply(qa.setFromAxisAngle(Y, clamp(wantYaw - hy, -0.45, 0.45) + noise(t * 0.9, this.seed + 11) * 0.05)).multiply(qb.setFromAxisAngle(X, clamp(wantPitch - this.headPitch, -0.25, 0.25))); }

    // ---- arms
    for (const k of [0, 1] as const) {
      const side = k ? 1 : -1, l = this.arms[k], clav = k ? B.clavR : B.clavL, fore = k ? B.foreR : B.foreL, tw = k ? B.twistR : B.twistL, hand = k ? B.handR : B.handL; const raise = k ? W.raise : 0;
      G[clav].copy(G[B.upper]).multiply(qa.setFromAxisAngle(Z, side * (0.03 * breath * 0.3 + raise * 0.3))); this.place(clav); this.place(l.a); const S = P[l.a];
      // Hanging or swinging
      const swing = -Math.cos(ph + k * Math.PI) * mix(mix(0.34, 0.42, brisk), 0.7, run) * wk + mix(0.06, 0.2, run) * wk + 0.03 * idle, out = mix(0.07, 0.18, run), flex = mix(0.24, mix(0.4, 0.75, brisk), wk) + Math.max(0, swing) * 0.4 * wk + run * 0.95; v1.set(side * Math.sin(out), -Math.cos(out) * Math.cos(swing), -Math.sin(swing)).applyQuaternion(G[B.upper]); v2.crossVectors(v1, v5.set(side * -0.25, 0, -1).applyQuaternion(G[B.upper])).normalize(); v3.copy(v1).applyAxisAngle(v2, flex);
      const armQ = aim(l.d1, l.h, v1, v2, qb).clone(), foreQ = aim(l.d2, l.h, v3, v2, qc).clone(); let spin = 0.25, curl = 0.32 + 0.5 * run, wrist = 0;
      const reachFor = (T: Vector3, pole: Vector3, w: number, twistTo: number, curlTo: number, wristTo: number) => { if (w < 0.01) return; this.bend(l, S, T, pole, 1); armQ.slerp(G[l.a], w); foreQ.slerp(G[fore], w); spin = mix(spin, twistTo, w); curl = mix(curl, curlTo, w); wrist = mix(wrist, wristTo, w); };
      const beat = Math.sin(t * 9.1 + k * 2.1 + this.seed) * Math.sin(t * 3.7 + k * 1.3) > 0.1 ? Math.sin(t * 31 + k) : 0, elbow = v4.set(side * 0.5, -0.8, 0.45);
      reachFor(new Vector3(side * (0.115 + 0.03 * noise(t * 1.1, k + this.seed)), o.handY + 0.055 + beat * 0.004, -o.reach + 0.02 * noise(t * 0.8, k * 3 + this.seed)), elbow.clone(), W.desk, 1.35, 0.42 + 0.06 * beat, 0.12);
      const busy = Math.sin(t * 0.9 + k * 2.6 + this.seed); reachFor(new Vector3(side * (0.13 + 0.06 * busy), o.handY + 0.12 * busy + 0.02 * Math.sin(t * 7 + k), -o.reach + 0.03 * Math.sin(t * 5.1 + k)), elbow.clone(), W.panel * (k || busy > -0.2 ? 1 : 0.55), 0.9, 0.55, 0);
      reachFor(new Vector3(side * 0.13, 0.66, -0.36), elbow.clone(), W.sit * (1 - W.desk) * (1 - W.talk * 0.7), 1.3, 0.35, 0.1);
      const gate = ramp(noise(t * 0.7, this.seed + k * 5), -0.25, 0.35), ga = noise(t * 2.4, this.seed + k * 3), gb = noise(t * 1.9, this.seed + 9 + k); reachFor(new Vector3(side * (0.2 + 0.09 * ga), hip.y + 0.2 + 0.13 * gate + 0.07 * gb, -0.3 - 0.07 * gb).applyAxisAngle(Y, hy * 0.3), elbow.clone(), W.talk * (0.35 + 0.65 * gate) * (1 - wk), 0.35 + 0.3 * ga, 0.25 + 0.15 * gb, 0);
      reachFor(new Vector3(side * 0.22, S.y + 0.5, -0.16), v4.set(side, -0.3, 0.2).clone(), raise, 0.2, 0.12, 0);
      G[l.a].copy(armQ); this.place(fore); G[fore].copy(foreQ); this.place(tw); const pr = -side * spin; G[tw].copy(foreQ).multiply(qa.setFromAxisAngle(l.d2, pr * 0.5)); this.place(hand); G[hand].copy(foreQ).multiply(qa.setFromAxisAngle(l.d2, pr));
      const fb = k ? B.fingersR : B.fingersL, tb = k ? B.tipsR : B.tipsL, th = k ? B.thumbR : B.thumbL, e0 = v1.copy(R[fb]).sub(R[hand]).normalize(), palm = v2.copy(l.h).multiplyScalar(-side), ax = v3.crossVectors(e0, palm).normalize(); if (wrist) G[hand].multiply(qa.setFromAxisAngle(ax, -wrist)); this.place(fb); G[fb].copy(G[hand]).multiply(qa.setFromAxisAngle(ax, curl)); this.place(tb); G[tb].copy(G[fb]).multiply(qa.setFromAxisAngle(ax, curl * 1.25)); this.place(th); G[th].copy(G[hand]).multiply(qa.setFromAxisAngle(ax, curl * 0.35));
    }
  }
  private lift(f: Foot, time: number) { f.moving = true; f.t = 0; f.time = time; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; }
  /** Bends a trunk bone relative to its parent: forward (negative), turn, sideways. */
  private turn(b: number, pitch: number, yaw: number, roll: number) { this.rot[b].copy(this.rot[BONES[b].parent]).multiply(qa.setFromAxisAngle(Y, yaw)).multiply(qa.setFromAxisAngle(X, pitch)).multiply(qa.setFromAxisAngle(Z, roll)); }
  private at(b: number, out: Vector3) { const p = BONES[b].parent; return out.copy(this.rest[b]).sub(this.rest[p]).applyQuaternion(this.rot[p]).add(this.pos[p]); }
  private place(b: number) { this.at(b, this.pos[b]); }
  /** Where the ankle of a foot is now, in body space. */
  private ankle(k: 0 | 1, out: Vector3) { const f = this.feet[k], toe = this.rest[k ? B.toesR : B.toesL], foot = this.rest[k ? B.footR : B.footL], yaw = turnTo(this.yaw, f.yaw), c = Math.cos(this.yaw), s = Math.sin(this.yaw), dx = f.x - this.x, dz = f.z - this.z; out.copy(foot).sub(toe).applyAxisAngle(X, f.pitch).applyAxisAngle(Y, yaw); out.x += dx * c - dz * s; out.z += dz * c + dx * s; out.y += toe.y + f.lift + Math.max(0, f.pitch) * 0.05; return out; }
  /** Two bones reaching for a point. `way` is +1 for elbows and -1 for knees. */
  private bend(l: Limb, S: Vector3, T: Vector3, pole: Vector3, way: 1 | -1) {
    const d = new Vector3().subVectors(T, S), len = clamp(d.length(), Math.abs(l.l1 - l.l2) + 0.02, (l.l1 + l.l2) * 0.999); d.normalize(); const q = new Vector3().copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), cos = clamp((l.l1 * l.l1 + len * len - l.l2 * l.l2) / (2 * l.l1 * len), -1, 1), sin = Math.sqrt(1 - cos * cos), a = d.clone().multiplyScalar(cos).addScaledVector(q, sin), mid = a.clone().multiplyScalar(l.l1), b = d.clone().multiplyScalar(len).sub(mid).normalize(), h = new Vector3().crossVectors(d, q).normalize();
    if (way > 0) h.negate(); aim(l.d1, l.h, a, h, this.rot[l.a]); this.place(l.a); this.place(l.b); aim(l.d2, l.h, b, h, this.rot[l.b]); this.place(l.c);
  }
  /** Writes three rows of numbers per bone: the matrix that carries a resting point into the world. */
  write(out: Float32Array, at: number) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw); qb.setFromAxisAngle(Y, this.yaw); for (let b = 0; b < N; b++) {
      const p = this.pos[b], r = this.rest[b], q = qa.copy(qb).multiply(this.rot[b]), { x, y, z, w } = q, o = at + b * 12, m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w), m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w), m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y), wx = this.x + p.x * c + p.z * s, wz = this.z + p.z * c - p.x * s;
      out[o] = m00; out[o + 1] = m01; out[o + 2] = m02; out[o + 3] = wx - (m00 * r.x + m01 * r.y + m02 * r.z); out[o + 4] = m10; out[o + 5] = m11; out[o + 6] = m12; out[o + 7] = p.y - (m10 * r.x + m11 * r.y + m12 * r.z); out[o + 8] = m20; out[o + 9] = m21; out[o + 10] = m22; out[o + 11] = wz - (m20 * r.x + m21 * r.y + m22 * r.z);
    }
  }
  /** A joint in the world. */
  joint(name: string, out = new Vector3()) { const p = this.pos[B[name]], c = Math.cos(this.yaw), s = Math.sin(this.yaw); return out.set(this.x + p.x * c + p.z * s, p.y, this.z + p.z * c - p.x * s); }
  /** The ball of a foot in the world, as drawn. */
  ball(k: 0 | 1) { return this.joint(k ? "toesR" : "toesL"); }
}
