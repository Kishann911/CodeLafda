/**
 * A first night, about ninety seconds long, played in the real office with the real controls. It is a small script that
 * speaks the same language as a match (`Session`), so the rest of the game does not know the difference.
 */
import type { Command, GameEvent, Line, LinkState, Look, PersonView, Phase, Session, Snapshot, Ticket } from "../game/contract";
import { DEFAULT_SETTINGS } from "../game/contract";
import { CHALLENGES } from "../game/challenges";
import { Listeners } from "../game/listeners";
import { roomAt, STANDUP_SEATS } from "../game/map";
import { SEAT_COLORS } from "../game/sim";
import type { TrainingStep } from "./state";
import { STATION } from "./work";

const DESK = "t-orders", LAPTOP = { x: 5.6, z: 23.7 };
/** Words in [square brackets] are shown as the key the player has chosen for that action. */
const STEPS: Pick<TrainingStep, "text" | "detail" | "touch">[] = [
  { text: "Look around with the mouse and walk with [forward] [left] [back] [right].", detail: "Leave the lift lobby through the wide opening ahead.", touch: "Drag to look around. Walk with the stick on the left." },
  { text: "Meera is waiting at the Orders desk. Follow the marker.", detail: "[run] makes you run." },
  { text: "Stand at the desk and press [use].", detail: "Your tickets are on your phone. Closing them is how engineers win." },
  { text: "Find the broken line, then choose the fix.", detail: "In a match you can write the fix yourself instead. That is a setting." },
  { text: "Blackout. Somebody did that on purpose.", detail: "The main breaker is in the Electrical Room, at the west end. Your phone is the torch." },
  { text: "Pull the breaker.", detail: "Stand in front of it and press [use]." },
  { text: "A locked laptop, in the South Corridor. Go and report it.", detail: "Someone's access was revoked there. Did you notice who walked out of this room?" },
  { text: "Kabir says he was in the Pantry. You saw him.", detail: "Open “I saw” and put it on the table." },
  { text: "Now vote.", detail: "One vote each. Most votes goes to the lift." },
  { text: "That is the whole game: fix, notice, remember, speak up." },
];
interface Actor extends PersonView { path: [number, number][]; speed: number }

export function startTraining(o: { name: string; look: Look; onStep: (s: TrainingStep) => void; onDone: () => void }): Session {
  const snaps = new Listeners<[Snapshot]>(), events = new Listeners<[GameEvent]>(), links = new Listeners<[LinkState, string?]>(), challenge = CHALLENGES.find((c) => c.difficulty === "intern") ?? CHALLENGES[0];
  const person = (id: string, name: string, seat: number, look: Look, x: number, z: number, yaw: number): Actor => ({ id, name, seat, look, color: SEAT_COLORS[seat], bot: id !== "me", connected: true, x, z, yaw, pose: "idle", status: "active", path: [], speed: 2.3 });
  const me = person("me", o.name, 0, o.look, 26, 28, 0), meera = person("meera", "Meera", 3, { skin: 1, hair: 0, hairStyle: 7, top: 2, bottom: 0, build: 0, glasses: true }, 25.4, 23.6, 0), kabir = person("kabir", "Kabir", 7, { skin: 2, hair: 1, hairStyle: 1, top: 6, bottom: 1, build: 1, glasses: false }, 1.8, 17.2, STATION.get("breaker")!.yaw), zoya = person("zoya", "Zoya", 5, { skin: 1, hair: 0, hairStyle: 5, top: 5, bottom: 1, build: 0, glasses: false }, LAPTOP.x, LAPTOP.z, 0);
  zoya.hidden = true; zoya.x = zoya.z = -99; const people = [me, meera, kabir, zoya], ticket: Ticket = { id: "first", kind: "terminal", stationId: DESK, title: challenge.title, done: false, challengeId: challenge.id, seed: 7 };
  let now = 0, phase: Phase = "shift", step = -1, since = 0, paused = false, closed = false, dark = false, found = false, ends = 0, shifts: [number, number | null][] = [[0, null]], last = performance.now(), fired = false, said = 0; const voted: string[] = [], lines: Line[] = [], timers: { at: number; f: () => void }[] = [];
  const later = (s: number, f: () => void) => timers.push({ at: now + s, f }), tell = (e: GameEvent) => events.tell(e);
  const go = (n: number) => { step = n; since = now; o.onStep({ index: n, count: STEPS.length, ...STEPS[n] }); };
  const speak = (id: string, text: string, claim?: Line["claim"]) => { const line: Line = { id: `l${lines.length}`, at: now, speakerId: id, text, ...(claim ? { claim } : {}) }; lines.push(line); tell({ type: "line", line }); };
  const chat = (fromId: string, text: string) => tell({ type: "chat", fromId, text, remote: false });
  const setPhase = (p: Phase, seconds = 0) => { phase = p; ends = seconds ? now + seconds : 0; tell({ type: "phase", phase: p }); };

  const snapshot = (): Snapshot => ({
    now, phase, ...(ends ? { phaseEndsAt: ends } : {}), paused, shifts, night: Math.min(0.3, now / 500), selfId: "me", settings: { ...DEFAULT_SETTINGS, seats: 5, noCode: true, matchMinutes: 12 },
    people: people.map(({ path, speed, ...p }) => { void path; void speed; return phase === "over" ? { ...p, role: p.id === "kabir" ? "mole" as const : "engineer" as const } : p; }), tickets: [{ ...ticket }], release: ticket.done ? 0.62 : 0.4,
    sabotages: dark ? [{ kind: "blackout", fix: [{ stationId: "breaker" }] }] : [], evidence: found && phase === "shift" ? [{ id: "ev", victimId: "zoya", x: LAPTOP.x, z: LAPTOP.z, room: "south", at: since }] : [],
    ...(phase === "standup" || phase === "vote" || phase === "verdict" ? { meeting: { reason: "evidence" as const, callerId: "me", evidenceRoom: "south" as const, victimIds: ["zoya"], endsAt: ends, lines: [...lines], voted: [...voted], ...(fired ? { votes: { me: "kabir", meera: "kabir", kabir: "meera" }, firedId: "kabir", firedRole: "mole" as const } : {}) } } : {}),
    me: { role: "engineer", status: "active", bellReadyAt: 1e9, bellsLeft: 0, ...(found && phase === "shift" && Math.hypot(me.x - LAPTOP.x, me.z - LAPTOP.z) < 1.9 ? { canReport: "ev" } : {}) },
    ...(phase === "over" ? { winner: { side: "engineer" as const, why: "moles-found" as const } } : {}),
  });
  const publish = () => snaps.tell(snapshot());
  const walk = (p: Actor, dt: number) => { const q = p.path[0]; if (!q) { if (p.pose === "walk") p.pose = "idle"; return; } const dx = q[0] - p.x, dz = q[1] - p.z, d = Math.hypot(dx, dz), go = p.speed * dt; if (d <= go) { p.x = q[0]; p.z = q[1]; p.path.shift(); return; } p.x += (dx / d) * go; p.z += (dz / d) * go; p.yaw = Math.atan2(-dx, -dz); p.pose = "walk"; };
  const near = (id: string, r: number) => { const s = STATION.get(id)!; return Math.hypot(me.x - s.x, me.z - s.z) < r; };

  function tick(dt: number) {
    now += dt; for (const t of timers.splice(0)) if (now >= t.at) t.f(); else timers.push(t); for (const p of people) if (p !== me) walk(p, dt);
    if (step === -1) go(0);
    else if (step === 0 && (me.z < 24.8 || Math.hypot(me.x - 26, me.z - 28) > 4)) { chat("meera", "There you are. Checkout is down and the sale opens at six. Come on."); meera.path = [[22, 23], [22, 20.9], [23.6, 20.6]]; go(1); }
    else if (step === 1 && near(DESK, 2.6)) { meera.yaw = -1.9; chat("meera", "This one is yours. Take a look, I will hold the chai."); go(2); }
    else if (step === 4 && roomAt(me.x, me.z)?.id === "power") go(5);
    // The one who did it stands at the breaker and leaves by the other door when you come in, so that there is something to notice
    if (step === 4 && !kabir.path.length && kabir.x < 2 && roomAt(me.x, me.z)?.id === "power") kabir.path = me.z < 17 ? [[4, 17.4], [4, 22.6], [4.4, 23.4], [12, 23.4], [20, 23.4]] : [[4, 13], [4, 11], [4.4, 10.5], [12, 10.5], [20, 10.5]];
    if (phase === "standup" && now > ends) vote();
    if (phase === "vote" && now > ends) finishVote();
    if (phase === "verdict" && now > ends) { setPhase("over"); o.onDone(); }
  }
  const seat = () => { for (const p of people) if (p.status === "active") { const s = STANDUP_SEATS[p.seat]; p.x = s.x; p.z = s.z; p.yaw = s.yaw; p.path = []; p.pose = "idle"; } };
  const vote = () => { if (phase !== "standup") return; setPhase("vote", 40); if (step < 8) go(8); later(2, () => { voted.push("meera"); }); later(3.5, () => { voted.push("kabir"); }); };
  const finishVote = () => { if (phase !== "vote") return; fired = true; setPhase("verdict", 9.5); go(9); };

  const timer = setInterval(() => { const t = performance.now(), dt = Math.min(0.2, (t - last) / 1000); last = t; if (closed || paused || document.hidden) return; tick(dt); publish(); }, 80);
  queueMicrotask(() => links.tell("open"));
  return {
    kind: "solo", selfId: "me", get link(): LinkState { return closed ? "closed" : "open"; },
    send(c: Command) {
      if (closed) return; switch (c.type) {
        case "move": if (phase === "shift") { me.x = c.x; me.z = c.z; } me.yaw = c.yaw; me.pose = c.pose; return;
        case "use": me.stationId = c.stationId; if (c.stationId === DESK && step === 2) go(3); break;
        case "leave": me.stationId = undefined; if (step === 3 && !ticket.done) go(2); break;
        case "solve": if (ticket.done || c.ticketId !== ticket.id) break; ticket.done = true; tell({ type: "ticket-done", ticketId: ticket.id, mine: true }); later(2.2, () => { dark = true; tell({ type: "sabotage", kind: "blackout" }); chat("meera", "Not again. The breaker is in the Electrical Room. Go, I will stay with checkout."); go(4); }); break;
        case "fix": if (!dark || !near("breaker", 2.4)) break; dark = false; tell({ type: "sabotage-over", kind: "blackout" }); found = true; go(6); break;
        case "report": if (!found) break; setPhase("standup", 60); shifts = [[0, now]]; seat(); zoya.status = "lockedOut"; go(7); later(2.4, () => speak("meera", "Zoya is locked out. Her laptop was in the South Corridor. Where was everybody?")); later(7.4, () => { said = now; speak("kabir", "I was in the Pantry the whole time. The coffee machine ate my cup.", { kind: "was-in", room: "pantry", from: Math.max(0, now - 40), to: now }); }); break;
        case "say": { if (phase === "shift") { if (c.text) chat("me", c.text); break; } const k = c.claim, name = (id: string) => people.find((p) => p.id === id)?.name ?? "them", text = c.text ?? (k?.kind === "saw" ? `I saw ${name(k.personId)} by the Electrical Room, right after the lights went out.` : k?.kind === "suspect" ? `I think it was ${name(k.personId)}.` : "I was fixing the Orders desk, then the breaker."); speak("me", text, k); if (said && k && "personId" in k && k.personId === "kabir") { later(3.2, () => speak("kabir", "That... could have been anybody with my face.")); later(6.4, vote); } break; }
        case "ask": later(1.4, () => speak(c.personId, c.personId === "kabir" ? "Pantry. I already said so." : "At the Orders desk. You left me there with two cups of chai.")); break;
        case "ready": if (phase === "standup") vote(); break;
        case "vote": if (phase !== "vote" || voted.includes("me")) break; voted.push("me"); later(4, finishVote); break;
        case "pause": paused = c.paused; break;
        default: break;
      }
      publish();
    },
    onSnapshot(f) { const off = snaps.add(f); f(snapshot()); return off; }, onEvent: (f) => events.add(f), onLink(f) { f("open"); return links.add(f); },
    badgeLog: async () => [], gitLog: async () => [], close() { closed = true; clearInterval(timer); snaps.clear(); events.clear(); links.clear(); },
  };
}
