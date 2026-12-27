/** Where each hand-drawn picture sits in its 1024 x 1024 layer, in pixels: x, y, w, h. `world/paint.ts` draws them. */
export type Rect = [number, number, number, number];

const SIGN_NAMES = [
  "Server Room", "Control Room", "Standup Room", "CTO Cabin", "Pantry", "Electrical Room", "Open Floor", "QA Lab", "Archive", "Lounge",
  "Lift Lobby", "Design Studio", "Terrace", "Payments", "Search", "Cart", "Login", "Orders", "Notifications", "Ranking", "Infra",
  "On-call", "Test Bench", "North Corridor", "South Corridor", "Main Breaker", "Voltage Regulator", "Service Shaft", "Badge Log", "Danger", "No Food", "CCTV",
] as const;
export type SignName = (typeof SIGN_NAMES)[number];
/** 32 signs, 512 x 64 each. */
export const SIGNS = Object.fromEntries(SIGN_NAMES.map((n, i) => [n, [(i % 2) * 512, (i >> 1) * 64, 512, 64]])) as unknown as Record<SignName, Rect>;

export const BOARDS = {
  architecture: [0, 0, 1024, 478], wireframes: [0, 478, 1024, 358], roadmap: [0, 836, 512, 188], incident: [512, 836, 512, 188],
} satisfies Record<string, Rect>;

export const PRINTS = {
  poster0: [0, 0, 180, 254], poster1: [180, 0, 180, 254], poster2: [360, 0, 180, 254], poster3: [540, 0, 180, 254], poster4: [720, 0, 180, 254],
  calendar: [900, 0, 124, 180], card: [900, 180, 124, 74],
  notes: [0, 254, 512, 256], // 8 x 4 sticky notes
  paperA: [512, 254, 180, 254], paperB: [692, 254, 180, 254], menu: [872, 254, 152, 254],
  books: [0, 510, 1024, 200], // 32 spines
  snacks: [0, 710, 512, 180], // 4 packets
  boxes: [512, 710, 256, 180], keyboard: [768, 710, 256, 90], laptop: [768, 800, 256, 90],
  logo: [0, 890, 512, 134], rug: [512, 890, 134, 134], plan: [646, 890, 230, 134], fridge: [876, 890, 148, 134],
} satisfies Record<string, Rect>;

export const GEAR = {
  rackA: [0, 0, 300, 700], rackB: [300, 0, 300, 700], crac: [600, 0, 250, 500], breaker: [850, 0, 174, 260], regulator: [850, 260, 174, 240],
  generator: [600, 500, 424, 200], switch: [0, 700, 512, 110], patch: [0, 810, 512, 110], coffee: [512, 700, 160, 210], lift: [672, 700, 70, 210],
  arcade: [742, 700, 282, 210], badge: [512, 910, 110, 114], bell: [622, 910, 120, 114], vent: [742, 910, 282, 114], drawers: [0, 920, 256, 104], consoleKeys: [256, 920, 256, 104],
} satisfies Record<string, Rect>;

/** A rectangle as fractions of the layer, for `Mesh.picture`. A small inset keeps neighbours from bleeding in. */
export const frac = (r: Rect, inset = 1): [number, number, number, number] => [(r[0] + inset) / 1024, (r[1] + inset) / 1024, (r[2] - 2 * inset) / 1024, (r[3] - 2 * inset) / 1024];
/** Cell `i` of a rectangle that holds a grid of pictures. */
export const cell = (r: Rect, cols: number, rows: number, i: number): [number, number, number, number] => {
  const w = r[2] / cols, h = r[3] / rows; return frac([r[0] + (i % cols) * w, r[1] + (Math.floor(i / cols) % rows) * h, w, h], 1.5);
};
