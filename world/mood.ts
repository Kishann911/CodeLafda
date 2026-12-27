/** How the office is lit at any moment: the hour of the night, plus whatever is broken. */
import * as THREE from "three";
import { ROOMS, type RoomId } from "../game/map";
import { GROUP, GROUPS } from "./build/mesh";

const v = (r: number, g: number, b: number) => new THREE.Vector3(r, g, b);
/** Tint of each group when it is fully on. */
const TINT = [v(1, 0.93, 0.82), v(1, 0.66, 0.36), v(0.55, 0.78, 1), v(1, 1, 1), v(1, 1, 1), v(1, 1, 1), v(1, 0.94, 0.84), v(1.7, 0.86, 0.42)];
const ACCENT: Partial<Record<RoomId, THREE.Vector3>> = { server: v(0.12, 0.42, 1.2), noc: v(0.15, 0.5, 1.1), pantry: v(1.3, 0.45, 0.14), lounge: v(1.2, 0.28, 0.6) };

export interface Outage { blackout: number; overheat: number; wifi: number }
export class Mood {
  night = 0; readonly outage: Outage = { blackout: 0, overheat: 0, wifi: 0 }; private want: Outage = { blackout: 0, overheat: 0, wifi: 0 };
  /** Strength of each group's lamps, for drawing the lamps themselves. */
  readonly glow = new Array<number>(GROUPS).fill(1); readonly color = TINT.map((t) => t.clone()); readonly accent = ROOMS.map((r) => (ACCENT[r.id] ?? v(0.4, 0.5, 0.7)).clone()); private accentBase = this.accent.map((a) => a.clone());
  flash = 0; dawn = 0; exposure = 1; private next = 14; /** Set when lightning strikes, so that thunder can follow. */ struck = 0; private mixed = new Array<number>(GROUPS * 3).fill(-1);
  constructor(private calm: () => boolean) {}
  set(o: Partial<Outage>) { Object.assign(this.want, o); }
  /** Jumps to the wanted state without the flicker, for the first frame and for tests. */
  settle() { Object.assign(this.outage, this.want); }
  update(dt: number, t: number) {
    const o = this.outage, w = this.want; for (const k of ["blackout", "overheat", "wifi"] as const) o[k] += Math.sign(w[k] - o[k]) * Math.min(Math.abs(w[k] - o[k]), dt * (k === "blackout" ? 2.6 : 1.4));
    this.dawn = THREE.MathUtils.smoothstep(this.night, 0.42, 1); const d = this.dawn, storm = 1 - THREE.MathUtils.smoothstep(this.night, 0.5, 0.75);
    if ((this.next -= dt) < 0) { this.next = 22 + Math.abs(Math.sin(t * 12.9)) * 34; if (storm > 0.2 && !this.calm()) { this.flash = 1; this.struck = t; } } this.flash = Math.max(0, this.flash - dt * 2.6); const flash = this.flash * (0.55 + 0.45 * Math.sin(t * 47)) * storm;
    // Lights stutter while the power goes and comes back
    const mid = o.blackout > 0.01 && o.blackout < 0.99, stutter = mid ? (Math.sin(t * 61) * Math.sin(t * 23 + 1) > 0 ? 1 : 0.1) : 1, power = (1 - THREE.MathUtils.smoothstep(o.blackout, 0.15, 0.95)) * stutter, red = o.overheat, pulse = this.calm() ? 0.6 : 0.5 + 0.5 * Math.sin(t * 5.2);
    const dying = Math.sin(t * 13.7) + Math.sin(t * 31.1 + 2) + Math.sin(t * 2.3) > 0.35 ? 1 : this.calm() ? 0.8 : 0.12, g = this.glow;
    g[GROUP.tubes] = power * (1 - red * 0.72); g[GROUP.warm] = power * (1 - red * 0.55); g[GROUP.screens] = 0.16 + 0.84 * power; g[GROUP.sky] = 1; g[GROUP.emergency] = 0.35 + 1.5 * Math.max(1 - power, red * pulse * 1.6); g[GROUP.accent] = 0.06 + 0.94 * power * (1 - red * 0.6); g[GROUP.flicker] = power * dying; g[GROUP.sun] = d;
    const put = (i: number, k: number) => this.color[i].copy(TINT[i]).multiplyScalar(k);
    put(0, 9 * g[0]); put(1, 7.5 * g[1]); put(2, 7 * g[2]); put(6, 13 * g[6]); put(7, 3.4 * d * d);
    this.color[3].set(0.2, 0.25, 0.4).lerp(v(2.6, 1.95, 1.75), d * d).addScalar(flash * 1.6); this.color[4].set(0.9, 0.62, 0.42).lerp(v(3.4, 0.16, 0.08), red).multiplyScalar(2 + 60 * Math.max(1 - power, red * pulse * 1.7)); this.accent.forEach((a, i) => a.copy(this.accentBase[i]).multiplyScalar(8 * g[5]));
    this.exposure = 1.12 - d * 0.16;
  }
  /** True when the light has changed enough since the last call that things lit by probes must follow. */
  moved(): boolean { let worst = 0; const now: number[] = []; for (let i = 0; i < GROUPS; i++) { if (i === GROUP.flicker) continue; const c = i === GROUP.accent ? this.accent[0] : this.color[i]; for (const q of [c.x, c.y, c.z]) { const at = now.push(q) - 1; worst = Math.max(worst, Math.abs(q - this.mixed[at]) / (0.05 + Math.abs(q))); } } if (worst < 0.06) return false; this.mixed = now; return true; }
}
