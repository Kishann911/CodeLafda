/** Draws every picture in the office at load time: signs, whiteboards, posters, labels, server fronts, and the text on the monitors. */
import { BOARDS, GEAR, PRINTS, SIGNS, type Rect } from "./build/atlas";
import { rng } from "./build/mesh";

type Ctx = CanvasRenderingContext2D;
const SANS = "'Hanken Grotesk', 'Helvetica Neue', Arial, sans-serif", HAND = "'Caveat', 'Bradley Hand', cursive", MONO = "'JetBrains Mono', Menlo, Consolas, monospace";
export const PAINT_FONTS = [`700 40px ${SANS}`, `500 40px ${SANS}`, `600 40px ${HAND}`, `500 40px ${MONO}`];

function sheet(draw: (c: Ctx) => void, bg = "#000"): HTMLCanvasElement { const e = document.createElement("canvas"); e.width = e.height = 1024; const c = e.getContext("2d")!; c.fillStyle = bg; c.fillRect(0, 0, 1024, 1024); draw(c); return e; }
/** Draws inside a rectangle with its own origin, clipped. */
function inside(c: Ctx, r: Rect, f: (w: number, h: number) => void) { c.save(); c.beginPath(); c.rect(r[0], r[1], r[2], r[3]); c.clip(); c.translate(r[0], r[1]); f(r[2], r[3]); c.restore(); }
const fill = (c: Ctx, s: string, x: number, y: number, w: number, h: number) => { c.fillStyle = s; c.fillRect(x, y, w, h); };
const say = (c: Ctx, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left") => { c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = "alphabetic"; c.fillText(s, x, y); };
/** A line that looks drawn by hand. */
function scrawl(c: Ctx, pts: [number, number][], color: string, w = 3, r = Math.random) { c.strokeStyle = color; c.lineWidth = w; c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); pts.forEach(([x, y], i) => { const a = x + (r() - 0.5) * 2.4, b = y + (r() - 0.5) * 2.4; if (i) c.lineTo(a, b); else c.moveTo(a, b); }); c.stroke(); }
const boxed = (c: Ctx, x: number, y: number, w: number, h: number, color: string, r: () => number) => scrawl(c, [[x, y], [x + w / 2, y - 1], [x + w, y], [x + w + 1, y + h], [x + w / 2, y + h + 1], [x - 1, y + h], [x, y - 2]], color, 3, r);
function arrow(c: Ctx, x: number, y: number, X: number, Y: number, color: string, r: () => number) { scrawl(c, [[x, y], [(x + X) / 2, (y + Y) / 2 + 3], [X, Y]], color, 3, r); const a = Math.atan2(Y - y, X - x); scrawl(c, [[X - 11 * Math.cos(a - 0.5), Y - 11 * Math.sin(a - 0.5)], [X, Y], [X - 11 * Math.cos(a + 0.5), Y - 11 * Math.sin(a + 0.5)]], color, 3, r); }

export function paintSigns() {
  return sheet((c) => { for (const [name, r] of Object.entries(SIGNS)) inside(c, r, (w, h) => {
    const red = name === "Danger" || name === "No Food", soft = name === "Service Shaft"; fill(c, red ? "#b3261c" : soft ? "#c9c5ba" : "#1d2528", 0, 0, w, h); const label = { Danger: "Danger: 415 volts", "No Food": "No food. Yes, chai is food.", CCTV: "CCTV" }[name] ?? name, ink = soft ? "#3a3a36" : "#f5efe2"; if (!red && !soft) fill(c, "#e0a02f", 0, 0, 9, h);
    c.font = `700 ${h * 0.58}px ${SANS}`; const size = Math.min(h * 0.58, (h * 0.58 * (w - 70)) / c.measureText(label).width); say(c, label, w / 2 + 4, h / 2 + size * 0.35, `700 ${size}px ${SANS}`, ink, "center"); }); });
}

export function paintBoards() {
  return sheet((c) => {
    const r = rng(5), wipe = (w: number, h: number) => { fill(c, "#eef0ee", 0, 0, w, h); for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(${90 + r() * 60},${100 + r() * 50},${130 + r() * 60},${0.012 + r() * 0.03})`; c.save(); c.translate(r() * w, r() * h); c.rotate(-0.4 + r() * 0.5); c.fillRect(-120, -14, 200 + r() * 160, 18 + r() * 26); c.restore(); } };
    const pen = (s: string, x: number, y: number, size: number, color: string, tilt = 0) => { c.save(); c.translate(x, y); c.rotate(tilt); say(c, s, 0, 0, `600 ${size}px ${HAND}`, color); c.restore(); }; const blue = "#1d4aa8", red = "#b8261e", green = "#1f7a42", ink = "#23262a";
    inside(c, BOARDS.architecture, (w, h) => { wipe(w, h);
      pen("Checkout, how it REALLY works", 40, 52, 42, ink, -0.01); scrawl(c, [[40, 62], [300, 66], [478, 60]], ink, 3, r);
      boxed(c, 60, 110, 140, 62, blue, r); pen("app", 104, 152, 38, blue); boxed(c, 290, 100, 170, 72, blue, r); pen("gateway", 316, 148, 38, blue); arrow(c, 206, 140, 284, 138, blue, r);
      boxed(c, 540, 60, 150, 60, green, r); pen("cart", 584, 102, 36, green); boxed(c, 540, 150, 170, 60, green, r); pen("payments", 556, 192, 36, green); boxed(c, 540, 240, 150, 60, green, r); pen("search", 572, 282, 36, green); arrow(c, 466, 128, 534, 92, blue, r); arrow(c, 466, 140, 534, 178, blue, r); arrow(c, 466, 158, 534, 262, blue, r);
      scrawl(c, Array.from({ length: 25 }, (_, i) => [830 + Math.cos(i / 24 * 6.3) * 62, 150 + Math.sin(i / 24 * 6.3) * 20] as [number, number]), ink, 3, r); scrawl(c, [[768, 150], [768, 236], [800, 252], [860, 252], [892, 236], [892, 150]], ink, 3, r); pen("the DB", 792, 212, 34, ink); arrow(c, 716, 180, 760, 190, green, r); arrow(c, 696, 92, 764, 160, green, r); arrow(c, 696, 270, 764, 226, green, r);
      pen("DO NOT", 906, 130, 40, red, -0.08); pen("RESTART", 892, 170, 40, red, -0.08); scrawl(c, [[760, 128], [830, 110], [905, 140], [908, 230], [840, 268], [762, 250], [750, 180], [762, 124]], red, 4, r);
      pen("why is there a cron job here??", 60, 250, 34, red, 0.02); arrow(c, 150, 258, 118, 330, red, r); boxed(c, 60, 340, 150, 56, ink, r); pen("legacy", 88, 380, 36, ink); arrow(c, 216, 366, 740, 246, ink, r); pen("nobody knows", 60, 432, 32, "#6a6f74");
      pen("cache? (ask Lakshmi)", 330, 360, 34, blue, -0.02); pen("sale opens 06:00", 620, 372, 44, red, -0.02); scrawl(c, [[620, 384], [740, 388], [862, 380]], red, 4, r); pen("TODO: sleep", 640, 432, 36, green); c.globalAlpha = 0.16; pen("Q3 plan: rewrite everyth", 300, 442, 46, blue, 0.01); c.globalAlpha = 1; });
    inside(c, BOARDS.wireframes, (w, h) => { wipe(w, h); pen("Sale page v14 FINAL final", 36, 48, 40, ink); for (let i = 0; i < 4; i++) { const x = 50 + i * 170; boxed(c, x, 76, 130, 230, blue, r); boxed(c, x + 12, 90, 106, 60 + i * 8, blue, r); if (i % 2) scrawl(c, [[x + 12, 90], [x + 118, 150 + i * 8]], blue, 2, r); for (let k = 0; k < 3; k++) scrawl(c, [[x + 14, 188 + k * 22 + i * 4], [x + 60 + k * 18, 188 + k * 22 + i * 4]], ink, 3, r); boxed(c, x + 18, 268, 94, 24, i === 2 ? green : red, r); if (i < 3) arrow(c, x + 136, 180, x + 166, 180, ink, r); } pen("bigger button", 740, 110, 38, red, 0.03); arrow(c, 736, 116, 690, 264, red, r); pen("less button", 760, 170, 38, green, -0.02); pen("CTO: can it be teal?", 740, 230, 34, blue, 0.02); pen("no", 900, 280, 54, red, -0.1); });
    inside(c, BOARDS.roadmap, (w, h) => { wipe(w, h); pen("Days since last incident", 24, 46, 38, ink); pen("0", 400, 128, 130, red, 0.04); c.globalAlpha = 0.25; pen("3", 330, 128, 110, blue, -0.03); c.globalAlpha = 1; pen("record: 11 (Diwali week, office closed)", 24, 164, 28, "#5a6066"); });
    inside(c, BOARDS.incident, (w, h) => { wipe(w, h); pen("INCIDENT 02:31", 20, 44, 40, red); ["02:31 checkout 500s", "02:38 rolled back. worse.", "02:44 rolled back the rollback", "02:47 everyone called in"].forEach((s, i) => pen(s, 24, 80 + i * 30, 30, i === 3 ? red : ink)); pen("who pushed??", 330, 60, 36, blue, -0.06); });
  });
}

export function paintPrints() {
  return sheet((c) => {
    const r = rng(11), poster = (k: number, f: (w: number, h: number) => void) => inside(c, PRINTS[`poster${k}` as "poster0"], f);
    poster(0, (w, h) => { fill(c, "#e6dcc4", 0, 0, w, h); c.fillStyle = "#c2452d"; c.beginPath(); c.arc(w / 2, 104, 62, 0, 7); c.fill(); fill(c, "#e6dcc4", 0, 104, w, 70); for (let i = 0; i < 5; i++) fill(c, i % 2 ? "#e6dcc4" : "#2b4a55", 22, 112 + i * 12, w - 44, 8); say(c, "Ship small.", w / 2, 208, `700 27px ${SANS}`, "#2b3436", "center"); say(c, "Sleep more.", w / 2, 236, `700 27px ${SANS}`, "#c2452d", "center"); });
    poster(1, (w, h) => { fill(c, "#1f3d43", 0, 0, w, h); say(c, "It works", 16, 60, `700 32px ${SANS}`, "#f2e6cc"); say(c, "on my", 16, 94, `700 32px ${SANS}`, "#f2e6cc"); say(c, "machine", 16, 128, `700 32px ${SANS}`, "#e79a3c"); c.strokeStyle = "#f2e6cc"; c.lineWidth = 5; c.strokeRect(38, 152, 104, 66); fill(c, "#f2e6cc", 24, 224, 132, 8); fill(c, "#e79a3c", 52, 166, 40, 5); fill(c, "#f2e6cc", 52, 178, 66, 5); fill(c, "#f2e6cc", 52, 190, 50, 5); });
    poster(2, (w, h) => { fill(c, "#d98a2b", 0, 0, w, h); c.fillStyle = "#2a1a10"; c.beginPath(); c.moveTo(56, 74); c.lineTo(124, 74); c.lineTo(114, 176); c.lineTo(66, 176); c.fill(); c.fillStyle = "#b5652a"; c.beginPath(); c.moveTo(61, 96); c.lineTo(119, 96); c.lineTo(111, 170); c.lineTo(69, 170); c.fill(); c.strokeStyle = "#fbeed3"; c.lineWidth = 4; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(74 + i * 16, 64); c.bezierCurveTo(64 + i * 16, 50, 86 + i * 16, 42, 74 + i * 16, 26); c.stroke(); } say(c, "Chai first.", w / 2, 212, `700 26px ${SANS}`, "#2a1a10", "center"); say(c, "Deploy later.", w / 2, 238, `500 20px ${SANS}`, "#2a1a10", "center"); });
    poster(3, (w, h) => { fill(c, "#f1ede2", 0, 0, w, h); fill(c, "#1f4f8a", 0, 0, w, 44); say(c, "In case of outage", w / 2, 29, `700 18px ${SANS}`, "#fff", "center"); ["1  Breathe", "2  Read the logs", "3  Tell people", "4  Fix it", "5  Write it down", "6  No blame"].forEach((s, i) => { say(c, s, 16, 80 + i * 26, `500 18px ${SANS}`, "#26323a"); }); say(c, "(ok, a little blame)", 16, 240, `600 20px ${HAND}`, "#b8261e"); });
    poster(4, (w, h) => { fill(c, "#7b2f3f", 0, 0, w, h); c.strokeStyle = "#f3c86a"; c.lineWidth = 3; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(w / 2, 112, 14 + i * 9, 0, 7); c.stroke(); } for (let i = 0; i < 16; i++) { c.save(); c.translate(w / 2, 112); c.rotate((i / 16) * 6.283); fill(c, "#e8743b", 60, -4, 22, 8); c.restore(); } say(c, "Lafda Labs", w / 2, 222, `700 26px ${SANS}`, "#f7e9cf", "center"); say(c, "Diwali 2025", w / 2, 242, `500 15px ${SANS}`, "#f3c86a", "center"); });
    inside(c, PRINTS.calendar, (w, h) => { fill(c, "#f6f2e8", 0, 0, w, h); fill(c, "#b8261e", 0, 0, w, 40); say(c, "December", w / 2, 27, `700 18px ${SANS}`, "#fff", "center"); for (let i = 0; i < 31; i++) say(c, String(i + 1), 14 + (i % 7) * 16, 62 + Math.floor(i / 7) * 20, `500 10px ${SANS}`, "#333", "center"); });
    inside(c, PRINTS.card, (w, h) => { c.save(); c.translate(w, 0); c.rotate(Math.PI / 2); fill(c, "#f4f0e6", 0, 0, h, w); fill(c, "#2f7f78", 0, 0, h, 26); say(c, "LAFDA LABS", h / 2, 17, `700 10px ${SANS}`, "#fff", "center"); c.fillStyle = "#a9775a"; c.beginPath(); c.arc(h / 2, 58, 15, 0, 7); c.fill(); fill(c, "#33454c", h / 2 - 18, 74, 36, 14); fill(c, "#333", 14, 96, h - 28, 5); fill(c, "#888", 20, 106, h - 40, 4); c.restore(); });
    const jots = ["call mom", "prod = scary", "merge??", "ask Joseph", "LGTM", "fix fix_final", "rent!!", "6 AM", "chai 4pm", "don't touch", "rotate keys", "wifi: nope", "TODO", "why", "ticket #404", "lunch?", "it's DNS", "always DNS", "sleep", "cat photo", "retro 5pm", "hello", "1:1", "ship it", "gym (lol)", "backup?", "pls test", "undo", "v2", "again", "help", "smile"];
    inside(c, PRINTS.notes, () => jots.forEach((s, i) => { const x = (i % 8) * 64, y = Math.floor(i / 8) * 64; fill(c, ["#f6e27a", "#f4a9a0", "#a9d8b8", "#a8cbe8"][Math.floor(r() * 4)], x, y, 64, 64); fill(c, "rgba(0,0,0,.05)", x, y, 64, 9); c.save(); c.translate(x + 32, y + 36); c.rotate((r() - 0.5) * 0.16); c.font = `600 21px ${HAND}`; const k = Math.min(1, 56 / c.measureText(s).width); say(c, s, 0, 0, `600 ${21 * k + 1}px ${HAND}`, "#26303a", "center"); c.restore(); }));
    const page = (rect: Rect, title: string, chart: boolean) => inside(c, rect, (w, h) => { fill(c, "#faf8f2", 0, 0, w, h); say(c, title, 14, 26, `700 14px ${SANS}`, "#222"); for (let i = 0; i < 17; i++) { if (chart && i > 2 && i < 9) continue; fill(c, "#8f9296", 14, 40 + i * 12, (w - 28) * (0.55 + r() * 0.45), 3); } if (chart) { c.strokeStyle = "#b8261e"; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 12; i++) c.lineTo(18 + i * 13, 140 - i * i * 0.35 - r() * 16); c.stroke(); c.strokeStyle = "#555"; c.strokeRect(14, 76, w - 28, 72); } });
    page(PRINTS.paperA, "Incident report", true); page(PRINTS.paperB, "Release checklist", false);
    inside(c, PRINTS.menu, (w, h) => { fill(c, "#23282a", 0, 0, w, h); say(c, "Pantry", w / 2, 34, `600 34px ${HAND}`, "#f4d58a", "center"); ["masala chai", "ginger chai", "filter coffee", "maggi (2 min*)", "biscuits", "bananas"].forEach((s, i) => say(c, s, 14, 70 + i * 25, `600 23px ${HAND}`, "#f0ece0")); say(c, "*it is never 2 min", 14, 236, `600 18px ${HAND}`, "#e79a3c"); });
    inside(c, PRINTS.books, () => { const t = ["Clean-ish Code", "SQL", "Design Docs", "JS: Some Parts", "Linux", "Scaling", "Regex", "Estimates"]; for (let i = 0; i < 32; i++) { fill(c, ["#7a2e24", "#26415a", "#2f5a3a", "#d8cdb8", "#3a2a4a", "#b8863a", "#e8e2d4", "#1f2427"][Math.floor(r() * 8)], i * 32, 0, 32, 200); fill(c, "rgba(255,230,180,.5)", i * 32, 14, 32, 3); fill(c, "rgba(255,230,180,.5)", i * 32, 182, 32, 3); c.save(); c.translate(i * 32 + 21, 28); c.rotate(Math.PI / 2); say(c, t[i % 8], 0, 0, `700 16px ${SANS}`, i % 3 ? "#f4e9cc" : "#e0b04a"); c.restore(); } });
    inside(c, PRINTS.snacks, () => [["#c8321f", "Jhatka", "masala chips"], ["#2f7a3c", "Mirchi", "banana chips"], ["#e0a11c", "Bhujia", "extra sev"], ["#2a4f9a", "Nimki", "salted"]].forEach(([bg, a, b], i) => { fill(c, bg, i * 128, 0, 128, 180); fill(c, "rgba(255,255,255,.18)", i * 128, 0, 128, 12); fill(c, "rgba(255,255,255,.18)", i * 128, 168, 128, 12); c.fillStyle = "#fbe9b8"; c.beginPath(); c.ellipse(i * 128 + 64, 74, 54, 30, -0.12, 0, 7); c.fill(); say(c, a, i * 128 + 64, 83, `700 28px ${SANS}`, bg, "center"); say(c, b, i * 128 + 64, 132, `600 15px ${SANS}`, "#fff", "center"); }));
    inside(c, PRINTS.boxes, (w, h) => { fill(c, "#f3efe4", 0, 0, w, h); fill(c, "#b8261e", 0, 0, w, 34); say(c, "ARCHIVE", 14, 25, `700 22px ${SANS}`, "#fff"); say(c, "2019 invoices", 14, 80, `600 38px ${HAND}`, "#26303a"); say(c, "do not open", 14, 124, `600 34px ${HAND}`, "#26303a"); for (let i = 0; i < 40; i++) fill(c, "#222", 14 + i * 5, 140, r() * 3 + 1, 28); });
    inside(c, PRINTS.keyboard, (w, h) => { fill(c, "#1c1d20", 0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 17; x++) { if (y === 4 && x > 3 && x < 10) continue; fill(c, x === 0 && y === 0 ? "#b0452f" : x > 12 ? "#3d4147" : "#55595f", 4 + x * 14.7, 5 + y * 17, 12.6, 14.5); } fill(c, "#55595f", 63, 73, 86, 14.5); });
    inside(c, PRINTS.laptop, (w, h) => { fill(c, "#b9bdc1", 0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 14; x++) fill(c, "#232528", 14 + x * 16.4, 5 + y * 10, 14.6, 8.4); fill(c, "#a6aaae", 84, 60, 88, 27); });
    inside(c, PRINTS.logo, (w, h) => { fill(c, "#241c17", 0, 0, w, h); c.strokeStyle = "#f0a93a"; c.lineWidth = 9; c.lineCap = "round"; c.beginPath(); c.moveTo(40, 36); c.lineTo(40, 98); c.lineTo(74, 98); c.moveTo(74, 36); c.lineTo(98, 67); c.lineTo(74, 80); c.stroke(); say(c, "Lafda Labs", 128, 84, `700 62px ${SANS}`, "#fbeed3"); });
    inside(c, PRINTS.plan, (w, h) => { fill(c, "#f4f1e8", 0, 0, w, h); c.strokeStyle = "#2b3436"; c.lineWidth = 1.6; const k = 4.4; for (const [x, y, X, Y, s] of [[0, 0, 11, 9, "Servers"], [11, 0, 19, 9, "Control"], [19, 0, 31, 9, "Standup"], [31, 0, 39, 9, "CTO"], [39, 0, 48, 9, "Pantry"], [0, 12, 8, 22, "Power"], [8, 12, 36, 22, "Open floor"], [36, 12, 48, 22, "QA"], [0, 25, 10, 33, "Archive"], [10, 25, 22, 33, "Lounge"], [22, 25, 30, 33, "Lifts"], [30, 25, 40, 33, "Studio"], [40, 25, 48, 33, "Terrace"]] as [number, number, number, number, string][]) { c.fillStyle = s === "Lifts" ? "#f0c06a" : s === "Terrace" ? "#bcd8c0" : "#e4dfd2"; c.fillRect(9 + x * k, 5 + y * 3.7, (X - x) * k, (Y - y) * 3.7); c.strokeRect(9 + x * k, 5 + y * 3.7, (X - x) * k, (Y - y) * 3.7); say(c, s, 9 + ((x + X) / 2) * k, 8 + ((y + Y) / 2) * 3.7, `700 7px ${SANS}`, "#2b3436", "center"); } });
    inside(c, PRINTS.fridge, (w, h) => { fill(c, "#f7f3e6", 0, 0, w, h); ["Label your food.", "Whoever took my", "paneer: I have the", "badge logs."].forEach((s, i) => say(c, s, 10, 34 + i * 26, `600 23px ${HAND}`, i > 1 ? "#b8261e" : "#26303a")); });
  }, "#888");
}

export function paintGear() {
  return sheet((c) => {
    const r = rng(23);
    const rack = (rect: Rect, k: number) => inside(c, rect, (w, h) => { fill(c, "#0b0c0e", 0, 0, w, h); let y = 6; while (y < h - 26) { const q = r(), uh = q < 0.5 ? 26 : q < 0.8 ? 52 : 14; if (y + uh > h - 4) break; fill(c, q < 0.5 ? "#23272c" : q < 0.8 ? "#2b3036" : "#15171a", 4, y, w - 8, uh - 3); fill(c, "rgba(255,255,255,.07)", 4, y, w - 8, 1.5); if (q < 0.5) { for (let i = 0; i < 8; i++) { fill(c, "#121417", 26 + i * 26, y + 5, 22, uh - 13); fill(c, "#3a4047", 28 + i * 26, y + 7, 3, uh - 17); } fill(c, "#4a5058", w - 38, y + 7, 22, 9); } else if (q < 0.8) { for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) { fill(c, "#0f1114", 24 + i * 20, y + 5 + j * 21, 17, 18); } if (k) { fill(c, "#2a6fb0", w - 26, y + 8, 10, 30); } } else for (let i = 0; i < 40; i++) fill(c, "#22262b", 10 + i * 7, y + 3, 4, uh - 9); for (const x of [8, w - 14]) { c.fillStyle = "#6a7078"; c.beginPath(); c.arc(x + 3, y + uh / 2 - 1, 2.4, 0, 7); c.fill(); } y += uh; } });
    rack(GEAR.rackA, 0); rack(GEAR.rackB, 1);
    const slats = (rect: Rect, bg: string, line: string, n: number) => inside(c, rect, (w, h) => { fill(c, bg, 0, 0, w, h); for (let i = 0; i < n; i++) { fill(c, line, 8, 8 + (i * (h - 16)) / n, w - 16, ((h - 16) / n) * 0.55); fill(c, "rgba(255,255,255,.18)", 8, 8 + (i * (h - 16)) / n + ((h - 16) / n) * 0.55, w - 16, 1.5); } });
    slats(GEAR.crac, "#aeb4b8", "#2a2e32", 26); slats(GEAR.vent, "#7d8488", "#1b1e21", 9);
    inside(c, GEAR.breaker, (w, h) => { fill(c, "#aab3a6", 0, 0, w, h); fill(c, "#23282a", 12, 12, w - 24, h - 24); for (let y = 0; y < 7; y++) for (let x = 0; x < 4; x++) { fill(c, "#e6e3da", 24 + x * 33, 24 + y * 31, 26, 24); fill(c, "#15181a", 32 + x * 33, 28 + y * 31, 10, 15); fill(c, (x + y) % 5 ? "#2f9950" : "#c2281c", 34 + x * 33, 29 + y * 31, 6, 5); } });
    inside(c, GEAR.regulator, (w, h) => { fill(c, "#9aa6ad", 0, 0, w, h); for (let i = 0; i < 2; i++) { c.fillStyle = "#f2efe4"; c.beginPath(); c.arc(48 + i * 78, 58, 33, 0, 7); c.fill(); c.strokeStyle = "#22282c"; c.lineWidth = 3; c.stroke(); for (let k = 0; k < 9; k++) { const a = Math.PI * (0.85 + (k / 8) * 1.3); c.beginPath(); c.moveTo(48 + i * 78 + Math.cos(a) * 24, 58 + Math.sin(a) * 24); c.lineTo(48 + i * 78 + Math.cos(a) * 30, 58 + Math.sin(a) * 30); c.stroke(); } c.strokeStyle = "#c2281c"; c.beginPath(); c.moveTo(48 + i * 78, 58); c.lineTo(48 + i * 78 + 18, 40 + i * 9); c.stroke(); } say(c, "230 V", 87, 118, `700 18px ${SANS}`, "#22282c", "center"); for (let i = 0; i < 6; i++) { fill(c, "#22282c", 20 + i * 24, 140, 16, 60); fill(c, "#d8a92a", 20 + i * 24, 150 + ((i * 13) % 34), 16, 9); } });
    inside(c, GEAR.generator, (w, h) => { fill(c, "#2b2f33", 0, 0, w, h); say(c, "Backup generator", 20, 34, `700 24px ${SANS}`, "#f0c35a"); fill(c, "#0d1a14", 20, 50, 170, 80); say(c, "READY", 105, 102, `500 36px ${MONO}`, "#63e39a", "center"); for (let i = 0; i < 4; i++) { c.fillStyle = ["#2f9950", "#2f9950", "#d8a92a", "#c2281c"][i]; c.beginPath(); c.arc(236 + i * 48, 90, 18, 0, 7); c.fill(); c.strokeStyle = "#888"; c.lineWidth = 3; c.stroke(); say(c, ["Fuel", "Crank", "Load", "Stop"][i], 236 + i * 48, 132, `500 14px ${SANS}`, "#d8d4c8", "center"); } fill(c, "#d8a92a", 0, 160, w, 40); for (let i = 0; i < 14; i++) { c.fillStyle = "#191b1d"; c.beginPath(); c.moveTo(i * 34, 200); c.lineTo(i * 34 + 20, 160); c.lineTo(i * 34 + 36, 160); c.lineTo(i * 34 + 16, 200); c.fill(); } });
    const ports = (rect: Rect, bg: string) => inside(c, rect, (w, h) => { fill(c, bg, 0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) { fill(c, "#0a0b0c", 24 + x * 29, 16 + y * 44, 23, 26); fill(c, "#c9a04a", 29 + x * 29, 18 + y * 44, 13, 4); say(c, String(x + 1 + y * 16), 35 + x * 29, 54 + y * 44, `500 9px ${SANS}`, "#c8ccd0", "center"); } }); ports(GEAR.switch, "#1c2a3a"); ports(GEAR.patch, "#24272b");
    inside(c, GEAR.coffee, (w) => { fill(c, "#17191b", 0, 0, w, 210); say(c, "BARISTA", w / 2, 26, `700 18px ${SANS}`, "#d8c39a", "center"); for (let i = 0; i < 4; i++) { c.fillStyle = "#3a3e42"; c.beginPath(); c.arc(26 + i * 36, 44, 9, 0, 7); c.fill(); } });
    inside(c, GEAR.lift, (w, h) => { fill(c, "#b9bdc0", 0, 0, w, h); for (let i = 0; i < 2; i++) { c.fillStyle = "#e8e4da"; c.beginPath(); c.arc(w / 2, 74 + i * 58, 19, 0, 7); c.fill(); c.strokeStyle = "#55595d"; c.lineWidth = 3; c.stroke(); c.fillStyle = "#c2791c"; c.beginPath(); const y = 74 + i * 58, s = i ? 1 : -1; c.moveTo(w / 2, y + s * 9); c.lineTo(w / 2 - 9, y - s * 6); c.lineTo(w / 2 + 9, y - s * 6); c.fill(); } });
    inside(c, GEAR.arcade, (w, h) => { fill(c, "#f0a93a", 0, 0, w, 80); say(c, "BUG HUNT", w / 2, 58, `700 50px ${SANS}`, "#7b1f2f", "center"); fill(c, "#1c2a33", 0, 80, w, 130); for (let i = 0; i < 9; i++) { c.fillStyle = ["#d9674f", "#e0b04a", "#2f9950"][i % 3]; c.beginPath(); c.ellipse(24 + i * 31, 146 + (i % 2) * 24, 12, 9, 0, 0, 7); c.fill(); for (let k = -1; k < 2; k++) fill(c, c.fillStyle as string, 22 + i * 31 + k * 8, 134 + (i % 2) * 24, 2.4, 24); } void h; });
    inside(c, GEAR.badge, (w, h) => { fill(c, "#141618", 0, 0, w, h); c.strokeStyle = "#8f969c"; c.lineWidth = 4; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(w / 2 - 16, 72, 14 + i * 12, -0.8, 0.8); c.stroke(); } say(c, "Badge", w / 2, 104, `500 14px ${SANS}`, "#8f969c", "center"); });
    inside(c, GEAR.bell, (w, h) => fill(c, "#6a4a30", 0, 0, w, h));
    inside(c, GEAR.drawers, (w, h) => { fill(c, "#dcd9d1", 0, 0, w, h); for (let i = 0; i < 3; i++) { fill(c, "#8f8d86", 0, i * 34.6, w, 2.4); fill(c, "#55585b", w / 2 - 34, i * 34.6 + 12, 68, 6); } });
    inside(c, GEAR.consoleKeys, (w, h) => fill(c, "#222", 0, 0, w, h));
  }, "#333");
}

/** All printable characters on one sheet, 16 across. */
/**
 * Letters as a distance field: each texel says how far it is from the edge of the letter, so that a screen stays sharp with
 * your nose against it. One byte per texel, 0.5 on the edge, 8 texels of slope on both sides.
 */
export function paintGlyphs(): { data: Uint8Array; w: number; h: number } {
  const W = 1024, H = 768, e = document.createElement("canvas"); e.width = W; e.height = H; const c = e.getContext("2d", { willReadFrequently: true })!; fill(c, "#000", 0, 0, W, H); c.fillStyle = "#fff"; c.font = `500 80px ${MONO}`; c.textAlign = "center"; c.textBaseline = "alphabetic";
  for (let i = 0; i < 95; i++) { c.save(); c.beginPath(); c.rect((i % 16) * 64, Math.floor(i / 16) * 128, 64, 128); c.clip(); c.fillText(String.fromCharCode(32 + i), (i % 16) * 64 + 32, Math.floor(i / 16) * 128 + 88); c.restore(); }
  const px = c.getImageData(0, 0, W, H).data, cover = new Float32Array(W * H); for (let i = 0; i < W * H; i++) cover[i] = px[i * 4] / 255;
  const out = distanceField(cover, W, H, 8), data = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[(H - 1 - y) * W + x] = out[y * W + x]; return { data, w: W, h: H };
}
/** Signed distance to the edge of a picture, as bytes. Grey edge pixels place the edge between two texels. */
export function distanceField(cover: Float32Array, w: number, h: number, reach: number): Uint8Array {
  const FAR = 1e9, run = (inside: boolean) => {
    const g = new Float64Array(w * h); for (let i = 0; i < g.length; i++) { const a = inside ? 1 - cover[i] : cover[i]; g[i] = a <= 0 ? FAR : a >= 1 ? 0 : Math.max(0, 0.5 - a) ** 2; }
    const f = new Float64Array(Math.max(w, h)), v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
    const pass = (at: number, step: number, n: number) => { for (let q = 0; q < n; q++) f[q] = g[at + q * step]; let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR; for (let q = 1; q < n; q++) { let s = 0; for (;;) { const p = v[k]; s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; } if (s > z[k]) k++; v[k] = q; z[k] = k ? s : -FAR; z[k + 1] = FAR; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; g[at + q * step] = (q - v[k]) ** 2 + f[v[k]]; } };
    for (let x = 0; x < w; x++) pass(x, w, h); for (let y = 0; y < h; y++) pass(y * w, 1, w); return g;
  };
  const out = run(false), inn = run(true), b = new Uint8Array(w * h); for (let i = 0; i < b.length; i++) b[i] = Math.max(0, Math.min(255, Math.round(255 * (0.5 - (Math.sqrt(out[i]) - Math.sqrt(inn[i])) / (2 * reach))))); return b;
}

const CODE = `import { db } from "../db";
import { priceOf, applyCoupon } from "./pricing";

// Do not touch. Touched in March, regretted in March.
export async function checkout(cart, user) {
  const items = cart.items.filter((i) => i.qty > 0);
  let total = 0;
  for (const item of items) {
    total += priceOf(item) * item.qty;
  }
  if (cart.coupon) {
    total = applyCoupon(total, cart.coupon);
  }
  const order = await db.orders.insert({
    userId: user.id,
    items,
    total: Math.round(total * 100),
    status: "pending",
  });
  await queue.push("payment", { orderId: order.id });
  return order;
}

export function retry(fn, times = 3) {
  return async (...args) => {
    let last;
    for (let i = 0; i < times; i++) {
      try {
        return await fn(...args);
      } catch (err) {
        last = err;
        await sleep(100 * 2 ** i);
      }
    }
    throw last;
  };
}

// TODO: ask Lakshmi why this is 1.18 and not 18
const GST = 1.18;

export function rank(results, query) {
  const words = query.toLowerCase().split(" ");
  return results
    .map((r) => ({ ...r, score: scoreOf(r, words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
}

function scoreOf(result, words) {
  let score = 0;
  for (const word of words) {
    if (result.title.includes(word)) score += 3;
    if (result.tags.includes(word)) score += 1;
  }
  return score * result.boost;
}

export class Session {
  constructor(token, expires) {
    this.token = token;
    this.expires = expires;
  }
  get alive() {
    return Date.now() < this.expires;
  }
}`.split("\n");
const LOGS = ["GET /cart 200 12ms", "GET /search?q=kurta 200 48ms", "POST /checkout 500 3021ms", "worker 4 restarted", "payment gateway timeout, retry 2 of 3", "cache miss ratio 0.71", "GET /product/88123 200 9ms", "connection pool exhausted (50/50)", "order 991203 stuck in pending", "GET /healthz 200 1ms", "disk 81% on db-1", "deploy 7f3a rolled back", "POST /login 200 88ms", "queue depth 12881", "ssl renew ok", "GET /sale 503 0ms"];
const CHAT = ["meera: checkout is down again", "arjun: define down", "meera: DOWN down", "cto: quick sync?", "farhan: it was fine at 2", "lakshmi: I am looking", "gurpreet: who pushed at 02:31", "tenzin: not me", "arjun: also not me", "joseph: chai is ready", "cto: great energy team", "nandini: the graph is a cliff", "zoya: rolling back", "zoya: rolled back the rollback", "meera: sale opens at 6", "cto: we will be fine"];

/** Text for the monitors as character codes and ink numbers. Lines 0-379 code, 400-779 logs, 790 on: chat. */
export function paintDocs(): { data: Uint8Array; w: number; h: number } {
  const w = 64, h = 1024, data = new Uint8Array(w * h * 4), r = rng(3), put = (x: number, y: number, s: string, ink: number | number[]) => { for (let i = 0; i < s.length && x + i < w; i++) { const o = (y * w + x + i) * 4; data[o] = s.charCodeAt(i) & 127; data[o + 1] = typeof ink === "number" ? ink : ink[i]; } };
  const key = /\b(import|from|export|async|function|const|let|for|of|if|return|await|try|catch|throw|class|constructor|this|get|new)\b/g, str = /"[^"]*"/g, num = /\b\d[\d.]*\b/g, fun = /\b\w+(?=\()/g;
  for (let y = 0; y < 400; y++) { const s = CODE[y % CODE.length].slice(0, 58), ink = Array<number>(s.length).fill(0), mark = (re: RegExp, k: number) => { for (const m of s.matchAll(re)) ink.fill(k, m.index, m.index + m[0].length); }; mark(fun, 5); mark(num, 3); mark(key, 6); mark(str, 4); const at = s.indexOf("//"); if (at >= 0) ink.fill(1, at); put(0, y, s, ink); put(60, y, String((y % 380) + 1).padStart(3), 1); }
  for (let y = 400; y < 790; y++) { const m = LOGS[Math.floor(r() * LOGS.length)], bad = /500|503|timeout|exhausted|stuck|miss|depth/.test(m), t = `02:${String(30 + Math.floor((y - 400) / 13)).padStart(2, "0")}:${String(Math.floor(r() * 60)).padStart(2, "0")}`; put(0, y, t, 1); put(9, y, bad ? "ERROR" : r() < 0.15 ? "WARN" : "info", bad ? 7 : 4); put(15, y, m, bad ? 3 : 0); }
  for (let y = 790; y < 1024; y++) { const m = CHAT[(y - 790) % CHAT.length], at = m.indexOf(":"); put(1, y, m.slice(0, at), 5); put(at + 2, y, m.slice(at + 1), 0); }
  return { data, w, h };
}
