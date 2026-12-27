/** Camera work: where the camera is for the title, the standup, the verdict and the end, and where people stand for it. */
import type { PersonView, Snapshot } from "../game/contract";
import { CAMERAS, canSee, roomAt, STANDUP_SEATS, type Station } from "../game/map";
import type { Posture } from "../world/people/rig";
import { turn } from "./track";
import { target } from "./work";

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }
export const mixPose = (a: Pose, b: Pose, k: number): Pose => { const m = (p: number, q: number) => p + (q - p) * k; return { x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.z, b.z), yaw: a.yaw + turn(a.yaw, b.yaw) * k, pitch: m(a.pitch, b.pitch), fov: m(a.fov, b.fov) }; };
export const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** A camera at one point looking at another. */
export const aim = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov: number): Pose => ({ x, y, z, yaw: Math.atan2(x - tx, z - tz), pitch: Math.atan2(ty - y, Math.hypot(tx - x, tz - z)), fov });

export interface Shot { from: Pose; to: Pose; seconds: number }
export const shotAt = (s: Shot, t: number): Pose => mixPose(s.from, s.to, Math.min(1, t / s.seconds));

export interface Stand { x: number; z: number; yaw: number; posture: Posture; handY?: number; reach?: number; talk?: number; look?: [number, number, number] }

/** The floor as the title screen finds it. Each shot leaves its left third quiet, because the menu is there. */
export const TITLE: readonly Shot[] = [
  { from: { x: 9.3, y: 1.5, z: 20.7, yaw: -0.78, pitch: -0.05, fov: 58 }, to: { x: 10.6, y: 1.46, z: 20.6, yaw: -0.7, pitch: -0.05, fov: 58 }, seconds: 16 },
  { from: { x: 40, y: 1.62, z: 8.3, yaw: -0.72, pitch: -0.06, fov: 58 }, to: { x: 40.9, y: 1.56, z: 8.1, yaw: -0.66, pitch: -0.05, fov: 58 }, seconds: 14 },
  { from: { x: 38.1, y: 1.58, z: 8.1, yaw: 0.72, pitch: -0.05, fov: 56 }, to: { x: 37.2, y: 1.55, z: 7.9, yaw: 0.6, pitch: -0.04, fov: 56 }, seconds: 14 },
  { from: { x: 21, y: 1.55, z: 26, yaw: 2.15, pitch: -0.07, fov: 58 }, to: { x: 20, y: 1.5, z: 25.9, yaw: 2.3, pitch: -0.06, fov: 58 }, seconds: 14 },
  { from: { x: 20.2, y: 1.6, z: 8.3, yaw: -0.62, pitch: -0.07, fov: 58 }, to: { x: 21.3, y: 1.55, z: 8.2, yaw: -0.5, pitch: -0.06, fov: 58 }, seconds: 14 },
];
/** People working late behind the title. */
export const TITLE_PEOPLE: readonly Stand[] = [
  { x: 9.75, z: 14.7, yaw: -Math.PI / 2, posture: "sitdesk", handY: 0.74, reach: 0.5 }, { x: 12.25, z: 19.1, yaw: Math.PI / 2, posture: "sitdesk", handY: 0.74, reach: 0.5 }, { x: 16.75, z: 16.9, yaw: -Math.PI / 2, posture: "sitdesk", handY: 0.74, reach: 0.5 },
  { x: 44.6, z: 3.5, yaw: 1.9, posture: "stand", talk: 1, look: [43.4, 1.5, 3.9] }, { x: 43.4, z: 3.9, yaw: -1.25, posture: "stand", look: [44.6, 1.5, 3.5] }, { x: 35, z: 2, yaw: Math.PI, posture: "sitdesk", handY: 0.76, reach: 0.5 },
];

/** Where the camera goes when somebody uses a station. `screen` is the monitor's centre, if it has one. */
export function atStation(s: Station, eye: number, screen?: { x: number; y: number; z: number }): Pose {
  const t = screen ?? target(s), dx = s.x - t.x, dz = s.z - t.z, l = Math.hypot(dx, dz) || 1, away = s.kind === "terminal" || s.kind === "cctv" ? 0.62 : 0.78;
  return aim(t.x + (dx / l) * away, Math.max(t.y + 0.05, eye - 0.32), t.z + (dz / l) * away, t.x, t.y, t.z, 60);
}
export const throughCamera = (i: number): Pose => { const c = CAMERAS[i]; return { x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, fov: 74 }; };

const TABLE = { x: 25, z: 4.4 };
/** The whole table, drifting slowly. */
export const tableWide = (t: number): Pose => { const a = 0.95 + Math.sin(t * 0.045) * 0.34; return aim(TABLE.x + Math.sin(a) * 5, 2.12, TABLE.z + Math.cos(a) * 3.75, TABLE.x - 0.3, 0.98, TABLE.z - 0.15, 56); };
/** Across the table at one person, a little to the side so that they do not stare into the lens. */
export function tableClose(seat: number, t: number): Pose {
  const s = STANDUP_SEATS[seat % STANDUP_SEATS.length], dx = TABLE.x - s.x, dz = TABLE.z - s.z, l = Math.hypot(dx, dz), side = seat % 2 ? 0.55 : -0.55, away = 1.75 - Math.min(0.18, t * 0.022);
  return aim(s.x + (dx / l) * away - (dz / l) * side, 1.5, s.z + (dz / l) * away + (dx / l) * side, s.x, 1.44, s.z, 38);
}

export const VERDICT_CUT = 4.6;
/** The walk to the lift, then the view from inside as the doors close. */
export function verdictPose(t: number, fired: { x: number; z: number }): Pose {
  if (t < VERDICT_CUT) return aim(28.7 - t * 0.12, 1.62, 31.75, fired.x, 1.22, fired.z, 44);
  return aim(24.5, 1.56, 32.52, 24.5, 1.42, 30, 52);
}
export function verdictWalk(t: number): Stand {
  const path: [number, number][] = [[23.85, 27.4], [23.85, 30.4], [24.5, 31.15]], speed = 1.05, d = Math.max(0, t - 0.3) * speed; let left = d;
  for (let i = 0; i + 1 < path.length; i++) { const [ax, az] = path[i], [bx, bz] = path[i + 1], l = Math.hypot(bx - ax, bz - az); if (left < l) return { x: ax + ((bx - ax) * left) / l, z: az + ((bz - az) * left) / l, yaw: Math.atan2(ax - bx, az - bz), posture: "stand" }; left -= l; }
  return { x: 24.5, z: 31.15, yaw: Math.PI, posture: "stand", look: [24.5, 1.5, 32.6] };
}
export const verdictCrowd = (i: number): Stand => ({ x: 24.75 + (i % 5) * 0.95, z: 26.3 + Math.floor(i / 5) * 0.95 + (i % 2) * 0.22, yaw: 2.75, posture: "stand" });

/** The last picture: the team at sunrise if the release went out, or the mole alone at the lifts. */
export function endPose(side: "engineer" | "mole", t: number): Pose {
  if (side === "engineer") { const k = smooth(t / 14); return mixPose(aim(46.9, 1.72, 26.2, 43.2, 1.25, 30.6, 56), aim(45.4, 1.62, 27.3, 43.1, 1.3, 31, 52), k); }
  const k = smooth(t / 16); return mixPose(aim(26, 1.7, 25.6, 24.6, 1.15, 31, 50), aim(25.4, 1.6, 27.4, 24.6, 1.3, 31, 44), k);
}
export function endStand(side: "engineer" | "mole", i: number): Stand | undefined {
  if (side === "engineer") return { x: 41.3 + (i % 5) * 1.02 + (i > 4 ? 0.5 : 0), z: 31.5 - Math.floor(i / 5) * 1.05, yaw: Math.PI - 0.85 + ((i * 37) % 5) * 0.12, posture: "stand", look: i % 3 === 1 ? [41.3 + ((i + 1) % 5) * 1.02, 1.55, 31.5] : [60, 6, 38], talk: i === 1 ? 0.6 : 0 };
  return i < 2 ? { x: 24.5 + i * 1.1, z: 31.2, yaw: 0.12 - i * 0.2, posture: "stand", look: [25.4, 1.6, 27.4] } : undefined;
}
/** Everybody outside the lifts before the shift. */
export const briefingPose = (t: number): Pose => mixPose(aim(26, 1.72, 31.9, 26, 1.2, 26, 58), aim(25.9, 1.62, 28.4, 26, 1.42, 24, 66), smooth(t / 7));
/** Choosing what to wear, in front of the reception desk with the lifts behind. The form covers the left on a wide screen and the bottom on a tall one. */
export const DRESSING = { x: 25.6, z: 27.75 };
export const dressPose = (tall: boolean): Pose => tall ? aim(DRESSING.x + 0.1, 1.5, DRESSING.z - 1.95, DRESSING.x, 1.02, DRESSING.z, 34) : aim(26.55, 1.3, 24.75, 26.62, 0.98, DRESSING.z, 36);
export const lobbyPose = (t: number): Pose => aim(24.8 + Math.sin(t * 0.09) * 0.35, 1.55, 22.8, 24.6 + Math.sin(t * 0.09) * 0.15, 1.2, 27, 60);
/** How far the picture moves aside for the panels, as a part of the screen. On a phone the panels are at the bottom, so faces move up. */
export function makeRoom(phase: Snapshot["phase"] | "title", tall: boolean): [x: number, y: number] {
  if (tall) return phase === "lobby" || phase === "standup" || phase === "vote" ? [0, 0.29] : [0, 0];
  return phase === "lobby" ? [-0.25, 0] : [0, 0];
}
/** Which way to look from here to see the most of the way out, so that a night never starts in front of a wall. Out of the lobby is north. */
export function openView(x: number, z: number): number {
  const here = roomAt(x, z)?.id;
  const clear = (a: number) => { let d = 0; while (d < 12 && canSee(x, z, x - Math.sin(a) * (d + 1), z - Math.cos(a) * (d + 1))) d++; return roomAt(x - Math.sin(a) * d, z - Math.cos(a) * d)?.id === here ? d * 0.25 : d; };
  let best = 0, most = -1; for (let k = -8; k <= 8; k++) { const a = (k * Math.PI) / 18, sum = [-0.4, -0.2, 0, 0.2, 0.4].reduce((s, o) => s + clear(a + o), 0) - Math.abs(k) * 0.05; if (sum > most) { most = sum; best = a; } }
  return best;
}

/** Who is speaking, for how long: about the time it takes to say it. */
export const speakFor = (text: string) => Math.min(7, Math.max(1.5, 0.7 + text.length * 0.056));
export const seatOf = (s: Snapshot, id: string) => s.people.find((p) => p.id === id)?.seat ?? 0;
export const present = (s: Snapshot): PersonView[] => s.people.filter((p) => p.status === "active");
