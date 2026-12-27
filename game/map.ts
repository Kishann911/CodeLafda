/**
 * The 14th floor of Lafda Labs. One source of truth for the simulation (collision, paths, room names)
 * and the renderer (walls, doors, furniture). Units are metres. x grows to the east, z grows to the south, y is up.
 * Yaw is in radians: 0 looks towards -z (north), positive turns left, as in three.js.
 */

export type RoomId =
  | "server" | "noc" | "standup" | "cabin" | "pantry"
  | "north" | "power" | "floor" | "qa" | "south"
  | "archive" | "lounge" | "lobby" | "studio" | "terrace";

export interface Room { id: RoomId; name: string; x0: number; z0: number; x1: number; z1: number; outdoor?: boolean }

export const FLOOR = { width: 48, depth: 33, height: 3, wall: 0.2 } as const;
export const BODY_RADIUS = 0.3;

export const ROOMS: readonly Room[] = [
  { id: "server", name: "Server Room", x0: 0, z0: 0, x1: 11, z1: 9 },
  { id: "noc", name: "Control Room", x0: 11, z0: 0, x1: 19, z1: 9 },
  { id: "standup", name: "Standup Room", x0: 19, z0: 0, x1: 31, z1: 9 },
  { id: "cabin", name: "CTO Cabin", x0: 31, z0: 0, x1: 39, z1: 9 },
  { id: "pantry", name: "Pantry", x0: 39, z0: 0, x1: 48, z1: 9 },
  { id: "north", name: "North Corridor", x0: 0, z0: 9, x1: 48, z1: 12 },
  { id: "power", name: "Electrical Room", x0: 0, z0: 12, x1: 8, z1: 22 },
  { id: "floor", name: "Open Floor", x0: 8, z0: 12, x1: 36, z1: 22 },
  { id: "qa", name: "QA Lab", x0: 36, z0: 12, x1: 48, z1: 22 },
  { id: "south", name: "South Corridor", x0: 0, z0: 22, x1: 48, z1: 25 },
  { id: "archive", name: "Archive", x0: 0, z0: 25, x1: 10, z1: 33 },
  { id: "lounge", name: "Lounge", x0: 10, z0: 25, x1: 22, z1: 33 },
  { id: "lobby", name: "Lift Lobby", x0: 22, z0: 25, x1: 30, z1: 33 },
  { id: "studio", name: "Design Studio", x0: 30, z0: 25, x1: 40, z1: 33 },
  { id: "terrace", name: "Terrace", x0: 40, z0: 25, x1: 48, z1: 33, outdoor: true },
];

/** An opening in a wall. `along` is the axis the wall runs on. `door: false` is an open archway. */
export interface Door { id: string; a: RoomId; b: RoomId; x: number; z: number; along: "x" | "z"; width: number; door: boolean; badge?: boolean }

export const DOORS: readonly Door[] = [
  { id: "server-n", a: "server", b: "north", x: 6, z: 9, along: "x", width: 1.4, door: true, badge: true },
  { id: "noc-n", a: "noc", b: "north", x: 15, z: 9, along: "x", width: 1.4, door: true, badge: true },
  { id: "server-noc", a: "server", b: "noc", x: 11, z: 4.5, along: "z", width: 1.4, door: true, badge: true },
  { id: "standup-w", a: "standup", b: "north", x: 22, z: 9, along: "x", width: 1.8, door: true },
  { id: "standup-e", a: "standup", b: "north", x: 28, z: 9, along: "x", width: 1.8, door: true },
  { id: "cabin-n", a: "cabin", b: "north", x: 35, z: 9, along: "x", width: 1.4, door: true, badge: true },
  { id: "pantry-n", a: "pantry", b: "north", x: 43.5, z: 9, along: "x", width: 2.6, door: false },
  { id: "power-n", a: "north", b: "power", x: 4, z: 12, along: "x", width: 1.4, door: true, badge: true },
  { id: "power-s", a: "power", b: "south", x: 4, z: 22, along: "x", width: 1.4, door: true, badge: true },
  { id: "floor-n1", a: "north", b: "floor", x: 14, z: 12, along: "x", width: 3, door: false },
  { id: "floor-n2", a: "north", b: "floor", x: 22, z: 12, along: "x", width: 3, door: false },
  { id: "floor-n3", a: "north", b: "floor", x: 30, z: 12, along: "x", width: 3, door: false },
  { id: "floor-s1", a: "floor", b: "south", x: 14, z: 22, along: "x", width: 3, door: false },
  { id: "floor-s2", a: "floor", b: "south", x: 22, z: 22, along: "x", width: 3, door: false },
  { id: "floor-s3", a: "floor", b: "south", x: 30, z: 22, along: "x", width: 3, door: false },
  { id: "floor-qa", a: "floor", b: "qa", x: 36, z: 17, along: "z", width: 1.6, door: true },
  { id: "qa-n", a: "north", b: "qa", x: 42, z: 12, along: "x", width: 1.6, door: true },
  { id: "qa-s", a: "qa", b: "south", x: 42, z: 22, along: "x", width: 1.6, door: true },
  { id: "archive-n", a: "south", b: "archive", x: 5, z: 25, along: "x", width: 1.4, door: true, badge: true },
  { id: "lounge-n", a: "south", b: "lounge", x: 16, z: 25, along: "x", width: 3, door: false },
  { id: "archive-lounge", a: "archive", b: "lounge", x: 10, z: 29, along: "z", width: 1.4, door: true },
  { id: "lobby-n", a: "south", b: "lobby", x: 26, z: 25, along: "x", width: 4, door: false },
  { id: "studio-n", a: "south", b: "studio", x: 35, z: 25, along: "x", width: 1.6, door: true },
  { id: "terrace-n", a: "south", b: "terrace", x: 44, z: 25, along: "x", width: 1.8, door: true },
  { id: "studio-terrace", a: "studio", b: "terrace", x: 40, z: 29, along: "z", width: 1.6, door: true },
];

export type PropKind =
  | "desk" | "chair" | "rack" | "crac" | "breaker" | "genset" | "videowall" | "console" | "roundtable" | "standupTable"
  | "bossDesk" | "bookshelf" | "sofa" | "coffeeTable" | "tableTennis" | "arcade" | "counter" | "fridge" | "coffeeMachine"
  | "pantryTable" | "shelf" | "boxes" | "lift" | "reception" | "plant" | "bench" | "deviceWall" | "drawingTable"
  | "waterCooler" | "printer" | "whiteboard" | "planter" | "cable" | "vending" | "windowBar" | "daybed" | "beanbag" | "ups" | "plotter";

/** `w` is the size along x and `d` along z, both already rotated. `solid` props block walking and paths. */
export interface Prop { kind: PropKind; x: number; z: number; yaw: number; w: number; d: number; h: number; solid: boolean }

const N = 0, W = Math.PI / 2, S = Math.PI, E = -Math.PI / 2;
const p = (kind: PropKind, x: number, z: number, w: number, d: number, h: number, yaw = N, solid = true): Prop => ({ kind, x, z, yaw, w, d, h, solid });

const DESK_ROWS = [14.7, 16.9, 19.1];
const DESK_COLS = [11, 18, 26, 33];
/** Two desks back to back per row. The person on the west side looks east, the one on the east side looks west. */
const deskClusters: Prop[] = DESK_COLS.flatMap((x) => DESK_ROWS.flatMap((z) => [
  p("desk", x - 0.42, z, 0.8, 1.7, 0.74, E), p("desk", x + 0.42, z, 0.8, 1.7, 0.74, W),
  p("chair", x - 1.15, z, 0.55, 0.55, 1, E, false), p("chair", x + 1.15, z, 0.55, 0.55, 1, W, false),
]));

export const PROPS: readonly Prop[] = [
  ...deskClusters,
  // Server room: three rows of racks with aisles, cooling units on the west wall
  ...[2.2, 4.6].flatMap((z) => [3, 4, 5, 6, 7, 8].map((x) => p("rack", x, z, 0.95, 1, 2.1, S))),
  p("crac", 0.6, 3.4, 0.9, 1.8, 2, E), p("crac", 0.6, 6, 0.9, 1.8, 2, E),
  // Control room
  p("videowall", 15, 0.35, 6, 0.3, 2.2, S), p("console", 13.6, 3, 2, 0.8, 0.76, N), p("console", 16.4, 3, 2, 0.8, 0.76, N),
  p("chair", 13.6, 3.9, 0.55, 0.55, 1, N, false), p("chair", 16.4, 3.9, 0.55, 0.55, 1, N, false), p("sofa", 18.4, 4.3, 0.95, 2.1, 0.8, W),
  // Standup room
  p("standupTable", 25, 4.4, 5, 2, 0.76), p("whiteboard", 19.25, 4.4, 0.1, 3, 1.4, E), p("daybed", 25, 0.42, 8.6, 0.6, 0.45, S),
  // CTO cabin
  p("bossDesk", 35, 3, 2.2, 1, 0.76, S), p("chair", 35, 1.9, 0.6, 0.6, 1.2, S, false), p("bookshelf", 31.35, 4.5, 0.4, 3, 2.1, E), p("sofa", 37.9, 6, 0.9, 2, 0.8, W),
  // Pantry
  p("counter", 43.5, 0.5, 6, 0.7, 0.92, S), p("fridge", 47.4, 0.6, 0.8, 0.8, 1.9, S), p("coffeeMachine", 42, 0.5, 0.45, 0.45, 1.4, S, false),
  p("pantryTable", 42, 5, 1.2, 1.2, 0.76), p("pantryTable", 45.3, 5, 1.2, 1.2, 0.76), p("pantryTable", 41.6, 7.3, 1.2, 1.2, 0.76), p("vending", 39.55, 2.3, 0.8, 1, 1.9, E), p("windowBar", 47.66, 5.3, 0.45, 5, 1.02, E),
  // Corridors
  p("waterCooler", 18.6, 11.65, 0.4, 0.4, 1.2, N), p("printer", 38.6, 11.55, 0.8, 0.6, 1.1, N), p("plant", 0.6, 10.5, 0.6, 0.6, 1.5), p("plant", 47.4, 10.5, 0.6, 0.6, 1.5),
  p("plant", 0.6, 23.5, 0.6, 0.6, 1.5), p("plant", 47.4, 23.5, 0.6, 0.6, 1.5),
  // Electrical room
  p("breaker", 0.35, 15, 0.4, 2.4, 2, E), p("breaker", 0.35, 19, 0.4, 2.4, 2, E), p("genset", 6.4, 17, 1.6, 3.2, 1.6, W), p("ups", 7.55, 14.5, 0.65, 1.2, 1.9, W), p("ups", 7.55, 19.9, 0.65, 1.8, 1.9, W),
  // QA lab
  p("deviceWall", 47.75, 17, 0.3, 5, 2, W), p("bench", 39.5, 14.6, 2.6, 0.9, 0.9), p("bench", 39.5, 19.4, 2.6, 0.9, 0.9), p("bench", 44.6, 17, 0.9, 3, 0.9), p("boxes", 36.8, 12.9, 1.2, 1.4, 1.2), p("rack", 46.2, 12.62, 0.95, 1, 2.1, S),
  // Archive
  ...[2, 4.2, 6.4].map((x) => p("shelf", x, 30, 0.7, 3.6, 2.2)), p("boxes", 9, 31.8, 1.2, 1.4, 1.2), p("rack", 4.45, 27.4, 0.6, 0.6, 1.9, E),
  // Lounge
  p("sofa", 13, 32.3, 3, 0.95, 0.8, N), p("coffeeTable", 13, 30.6, 1.3, 0.7, 0.42), p("tableTennis", 18, 29.6, 1.5, 2.7, 0.76), p("arcade", 21.4, 31.8, 0.8, 0.9, 1.8, W), p("beanbag", 12.5, 27.3, 0.85, 0.85, 0.7), p("beanbag", 13.7, 28.1, 0.85, 0.85, 0.7), p("beanbag", 19.6, 26.7, 0.85, 0.85, 0.7),
  // Lift lobby
  p("lift", 24.5, 32.8, 1.8, 0.3, 2.4, N), p("lift", 27.5, 32.8, 1.8, 0.3, 2.4, N), p("reception", 26, 29.2, 3, 0.9, 1.05, S), p("sofa", 22.65, 29.8, 0.95, 2.2, 0.8, E),
  // Design studio
  p("drawingTable", 35, 29, 3, 1.4, 0.9), p("whiteboard", 35, 32.75, 4, 0.1, 1.4, N), p("plant", 30.7, 32.3, 0.6, 0.6, 1.5), p("pantryTable", 32.7, 31.2, 1.2, 1.2, 0.76), p("plotter", 30.5, 26.05, 0.7, 1.4, 1.1, E),
  // Terrace
  p("planter", 44, 32.5, 6, 0.6, 0.7), p("crac", 47.55, 28.5, 0.7, 1.8, 1.4, W), p("planter", 47.6, 31.1, 0.5, 1.6, 0.7), p("bench", 42.5, 28, 0.6, 2, 0.45),
];

export type StationKind =
  | "terminal"    // write code, read the git log
  | "patch"       // cable patching
  | "rackboot"    // restart services in the right order
  | "logs"        // find the failing line
  | "dial"        // hold a value steady
  | "breaker"     // restores the lights
  | "cooling"     // two of these must be held together to stop an overheat
  | "cctv" | "badgelog"
  | "bell"        // calls a standup
  | "shaft";      // service shaft: only the mole can use it

/** `x,z` is where a person stands, `yaw` is the way they face when using it. */
export interface Station { id: string; kind: StationKind; room: RoomId; name: string; x: number; z: number; yaw: number }
const s = (id: string, kind: StationKind, room: RoomId, name: string, x: number, z: number, yaw: number): Station => ({ id, kind, room, name, x, z, yaw });

export const STATIONS: readonly Station[] = [
  s("t-payments", "terminal", "floor", "Payments desk", 11 - 1.25, 14.7, E), s("t-search", "terminal", "floor", "Search desk", 11 + 1.25, 19.1, W),
  s("t-cart", "terminal", "floor", "Cart desk", 18 - 1.25, 16.9, E), s("t-login", "terminal", "floor", "Login desk", 18 + 1.25, 14.7, W),
  s("t-orders", "terminal", "floor", "Orders desk", 26 - 1.25, 19.1, E), s("t-push", "terminal", "floor", "Notifications desk", 26 + 1.25, 16.9, W),
  s("t-ranking", "terminal", "floor", "Ranking desk", 33 - 1.25, 14.7, E), s("t-infra", "terminal", "floor", "Infra desk", 33 + 1.25, 19.1, W),
  s("t-noc", "terminal", "noc", "On-call console", 13.6, 3.85, N), s("t-cto", "terminal", "cabin", "CTO's computer", 35, 2, S),
  s("t-qa", "terminal", "qa", "Test bench", 39.5, 15.5, N), s("t-studio", "terminal", "studio", "Design workstation", 35, 27.9, S),
  s("patch-server", "patch", "server", "Core switch", 5, 3.4, N), s("patch-qa", "patch", "qa", "Device hub", 47.1, 17, E), s("patch-archive", "patch", "archive", "Old patch panel", 5.3, 27.4, W),
  s("boot-server", "rackboot", "server", "Database rack", 7, 5.8, N), s("boot-power", "rackboot", "power", "Backup generator", 5.1, 17, E),
  s("logs-noc", "logs", "noc", "Log wall", 15, 1.2, N), s("logs-lounge", "logs", "lounge", "Arcade cabinet server", 20.5, 31.8, E), s("logs-qa", "logs", "qa", "Crash reporter", 39.5, 18.5, S),
  s("dial-power", "dial", "power", "Voltage regulator", 1.1, 15, W), s("dial-pantry", "dial", "pantry", "Coffee machine", 42, 1.3, N), s("dial-terrace", "dial", "terrace", "Microwave dish", 44, 31.6, S),
  s("breaker", "breaker", "power", "Main breaker", 1.1, 19, W),
  s("cool-server", "cooling", "server", "Cooling unit", 1.5, 4.7, W), s("cool-terrace", "cooling", "terrace", "Chiller valve", 46.8, 28.5, E),
  s("cctv", "cctv", "noc", "CCTV desk", 16.4, 3.85, N), s("badgelog", "badgelog", "noc", "Door badge log", 11.8, 6.8, W),
  s("bell", "bell", "standup", "Standup bell", 25, 6.1, N),
  s("shaft-server", "shaft", "server", "Service shaft", 10.3, 0.8, N), s("shaft-pantry", "shaft", "pantry", "Service shaft", 39.7, 0.8, N),
  s("shaft-archive", "shaft", "archive", "Service shaft", 0.8, 26, W), s("shaft-qa", "shaft", "qa", "Service shaft", 47.2, 21.2, S),
];

/** Fixed cameras shown on the CCTV desk. */
export const CAMERAS = [
  { id: "cam-floor", name: "Open Floor", x: 35.5, y: 2.7, z: 12.5, yaw: 2.2, pitch: -0.35 },
  { id: "cam-north", name: "North Corridor", x: 0.5, y: 2.7, z: 10.5, yaw: E, pitch: -0.25 },
  { id: "cam-south", name: "South Corridor", x: 47.5, y: 2.7, z: 23.5, yaw: W, pitch: -0.25 },
  { id: "cam-server", name: "Server Room", x: 10.6, y: 2.7, z: 8.6, yaw: 0.8, pitch: -0.4 },
] as const;

/** Seats around the standup table, by seat number 0 to 9. Everybody is placed here when a standup starts. */
export const STANDUP_SEATS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2, x = 25 + Math.sin(a) * 3.3, z = 4.4 + Math.cos(a) * 1.9;
  return { x, z, yaw: Math.atan2(x - 25, z - 4.4) };
});
/** Where everyone starts: outside the lifts. */
export const SPAWNS = Array.from({ length: 10 }, (_, i) => ({ x: 23.2 + (i % 5) * 1.4, z: 26.2 + Math.floor(i / 5) * 1.3, yaw: 0 }));

export interface Box { x0: number; z0: number; x1: number; z1: number }

/** Wall pieces with the door openings cut out. `out` marks the outer walls, which carry the windows. */
export const WALLS: readonly (Box & { along: "x" | "z"; out: boolean })[] = (() => {
  const cuts = new Map<string, { along: "x" | "z"; at: number; from: number; to: number; count: number }>();
  const points = { x: new Set<number>(), z: new Set<number>() };
  for (const r of ROOMS) { points.x.add(r.x0).add(r.x1); points.z.add(r.z0).add(r.z1); }
  const add = (along: "x" | "z", at: number, from: number, to: number) => {
    const stops = [...points[along]].filter((v) => v >= from && v <= to).sort((a, b) => a - b);
    for (let i = 0; i + 1 < stops.length; i++) {
      const key = `${along}:${at}:${stops[i]}`, seen = cuts.get(key);
      if (seen) seen.count++; else cuts.set(key, { along, at, from: stops[i], to: stops[i + 1], count: 1 });
    }
  };
  for (const r of ROOMS) { add("x", r.z0, r.x0, r.x1); add("x", r.z1, r.x0, r.x1); add("z", r.x0, r.z0, r.z1); add("z", r.x1, r.z0, r.z1); }
  const half = FLOOR.wall / 2, out: (Box & { along: "x" | "z"; out: boolean })[] = [];
  for (const c of cuts.values()) {
    const holes = DOORS.filter((d) => d.along === c.along && (c.along === "x" ? d.z : d.x) === c.at)
      .map((d) => { const m = c.along === "x" ? d.x : d.z; return [m - d.width / 2, m + d.width / 2] as const; })
      .filter(([a, b]) => b > c.from && a < c.to).sort((a, b) => a[0] - b[0]);
    let at = c.from;
    const put = (a: number, b: number) => { if (b - a > 0.01) out.push(c.along === "x"
      ? { x0: a, x1: b, z0: c.at - half, z1: c.at + half, along: "x", out: c.count === 1 }
      : { x0: c.at - half, x1: c.at + half, z0: a, z1: b, along: "z", out: c.count === 1 }); };
    for (const [a, b] of holes) { put(at, a); at = Math.max(at, b); }
    put(at, c.to);
  }
  return out;
})();

// ADDED by sim, for the client's glass walls.
/** Inner walls made of clear glass: they stop bodies, hands and voices, but not eyes. */
export const GLASS: readonly { along: "x" | "z"; at: number; a: number; b: number }[] = [
  // North Corridor: Control Room, Standup Room, CTO Cabin
  { along: "x", at: 9, a: 11.6, b: 14.1 }, { along: "x", at: 9, a: 15.9, b: 18.7 }, { along: "x", at: 9, a: 19.3, b: 20.9 }, { along: "x", at: 9, a: 23.1, b: 26.9 },
  { along: "x", at: 9, a: 29.1, b: 30.7 }, { along: "x", at: 9, a: 31.3, b: 34.1 }, { along: "x", at: 9, a: 35.9, b: 38.7 },
  // Open Floor and QA Lab
  { along: "z", at: 36, a: 12.5, b: 16 }, { along: "z", at: 36, a: 18, b: 21.5 },
  // South Corridor and Design Studio
  { along: "x", at: 25, a: 30.4, b: 34 }, { along: "x", at: 25, a: 36, b: 39.6 },
];
// ADDED by sim.
/** What is left of the walls for the eyes: the same pieces with the glass cut out. Bodies still use WALLS. */
export const OPAQUE_WALLS: readonly Box[] = WALLS.flatMap((w) => {
  const x = w.along === "x", at = x ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2, end = x ? w.x1 : w.z1, out: Box[] = [];
  let from = x ? w.x0 : w.z0;
  const put = (a: number, b: number) => { if (b - a > 1e-6) out.push(x ? { x0: a, x1: b, z0: w.z0, z1: w.z1 } : { x0: w.x0, x1: w.x1, z0: a, z1: b }); };
  for (const g of GLASS.filter((q) => q.along === w.along && Math.abs(q.at - at) < 1e-6 && q.b > from && q.a < end).sort((a, b) => a.a - b.a)) { put(from, g.a); from = Math.max(from, g.b); }
  put(from, end);
  return out;
});

export const SOLIDS: readonly Box[] = [...WALLS, ...PROPS.filter((q) => q.solid).map((q) => ({ x0: q.x - q.w / 2, x1: q.x + q.w / 2, z0: q.z - q.d / 2, z1: q.z + q.d / 2 }))];

export const roomAt = (x: number, z: number): Room | undefined => ROOMS.find((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1);
export const roomName = (id: RoomId) => ROOMS.find((r) => r.id === id)!.name;
/** "in" or "on", the way people say it: on the terrace, on the open floor, in the pantry. */
export const inOrOn = (id: RoomId) => (id === "terrace" || id === "floor" ? "on" : "in");

/** The box that fills a doorway when it is locked. */
export const doorBox = (d: Door): Box => d.along === "x"
  ? { x0: d.x - d.width / 2, x1: d.x + d.width / 2, z0: d.z - 0.1, z1: d.z + 0.1 }
  : { x0: d.x - 0.1, x1: d.x + 0.1, z0: d.z - d.width / 2, z1: d.z + d.width / 2 };

/** Slides a round body along everything solid. Used by the player's own movement, by the bots and by the server's check. */
export function slide(x: number, z: number, dx: number, dz: number, blocked: readonly Box[] = SOLIDS, r = BODY_RADIUS): { x: number; z: number } {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
  for (let i = 0; i < steps; i++) {
    x += dx / steps; z += dz / steps;
    for (let pass = 0; pass < 2; pass++) for (const b of blocked) {
      if (x + r <= b.x0 || x - r >= b.x1 || z + r <= b.z0 || z - r >= b.z1) continue;
      const cx = Math.min(Math.max(x, b.x0), b.x1), cz = Math.min(Math.max(z, b.z0), b.z1), ex = x - cx, ez = z - cz, d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; x += ex * k; z += ez * k; continue; }
      const l = x - b.x0, q = b.x1 - x, n = z - b.z0, o = b.z1 - z, m = Math.min(l, q, n, o);
      if (m === l) x = b.x0 - r; else if (m === q) x = b.x1 + r; else if (m === n) z = b.z0 - r; else z = b.z1 + r;
    }
  }
  return { x, z };
}

const TALL_PROPS: readonly Box[] = PROPS.filter((q) => q.solid && q.h > 1.5).map((q) => ({ x0: q.x - q.w / 2, x1: q.x + q.w / 2, z0: q.z - q.d / 2, z1: q.z + q.d / 2 }));
const TALL: readonly Box[] = [...OPAQUE_WALLS, ...TALL_PROPS], TALL_AND_GLASS: readonly Box[] = [...WALLS, ...TALL_PROPS];
/** True when nothing taller than a person's eyes stands between two points. Walls and racks block sight, desks and GLASS do not. */
export const canSee = (ax: number, az: number, bx: number, bz: number, extra: readonly Box[] = []): boolean => clear(TALL, ax, az, bx, bz, extra);
// ADDED by sim.
/** The same for a hand or a voice, which glass does stop. */
export const canReach = (ax: number, az: number, bx: number, bz: number, extra: readonly Box[] = []): boolean => clear(TALL_AND_GLASS, ax, az, bx, bz, extra);
function clear(tall: readonly Box[], ax: number, az: number, bx: number, bz: number, extra: readonly Box[]): boolean {
  const dx = bx - ax, dz = bz - az;
  const hit = (b: Box) => {
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[ax, dx, b.x0, b.x1], [az, dz, b.z0, b.z1]] as const) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
      let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
    }
    return true;
  };
  return !tall.some(hit) && !extra.some(hit);
}
