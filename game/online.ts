/** The online half of `session.ts`: one socket to a room, which comes back by itself and returns to the same seat. */
import PartySocket from "partysocket";
import type { BadgeEntry, Command, Commit, GameEvent, LinkState, Look, Session, Snapshot } from "./contract";
import { Listeners } from "./listeners";
import { cleanRoomCode, Decoder, ROOM_CODE, ROOM_LETTERS, type ToClient, type ToServer } from "./sim/wire";

export { cleanRoomCode, ROOM_CODE } from "./sim/wire";

/** A code for a new room. */
export function newRoomCode(): string { return Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => ROOM_LETTERS[n % ROOM_LETTERS.length]).join(""); }

/** The private token that proves this seat is ours. It lives in the tab, so two tabs are two people. */
const seat = {
  key: (host: string, room: string) => `lafda:seat:${host}:${room}`,
  get(host: string, room: string): string | undefined { try { return sessionStorage.getItem(seat.key(host, room)) ?? undefined; } catch { return undefined; } },
  set(host: string, room: string, token: string): void { try { sessionStorage.setItem(seat.key(host, room), token); } catch { /* private mode: the seat is lost on reload, nothing else */ } },
  drop(host: string, room: string): void { try { sessionStorage.removeItem(seat.key(host, room)); } catch { /* as above */ } },
};

/** Whether this tab has already sat in that room, for example before a reload. */
export const hasSeat = (host: string, code: string): boolean => seat.get(host, cleanRoomCode(code)) !== undefined;

export function joinRoom(o: { room: string; name: string; look: Look; host: string }): Session {
  const room = cleanRoomCode(o.room), onSnap = new Listeners<[Snapshot]>(), onEvent = new Listeners<[GameEvent]>(), onLink = new Listeners<[LinkState, string?]>();
  let link: LinkState = "connecting", why: string | undefined, selfId = "", token = seat.get(o.host, room), last: Snapshot | undefined, asked = 0, everOpen = false;
  const decoder = new Decoder(), waiting = new Map<number, (v: unknown[]) => void>();
  const to = (l: LinkState, reason?: string) => { if (link === "closed" || (l === link && reason === why)) return; link = l; why = reason; onLink.tell(l, reason); };
  const flush = () => { for (const f of waiting.values()) f([]); waiting.clear(); };

  const socket = new PartySocket({ host: o.host, party: "office", room: room.toLowerCase(), maxEnqueuedMessages: 0, minReconnectionDelay: 600, maxReconnectionDelay: 6000, connectionTimeout: 8000 });
  const post = (m: ToServer) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m)); };
  const end = (reason?: string) => { if (link === "closed") return; to("closed", reason); socket.close(); flush(); };

  socket.addEventListener("open", () => post({ t: "hello", name: o.name, look: o.look, ...(token ? { token } : {}) }));
  socket.addEventListener("message", (ev) => {
    let m: ToClient;
    try { m = JSON.parse(String(ev.data)) as ToClient; } catch { return; }
    if (m.t === "welcome") { selfId = m.selfId; token = m.token; seat.set(o.host, room, token); everOpen = true; to("open"); }
    else if (m.t === "s") { const s = decoder.apply(m.w); if (s) { last = s; onSnap.tell(s); } }
    else if (m.t === "e") for (const e of m.e) onEvent.tell(e as GameEvent);
    else if (m.t === "log") { waiting.get(m.id)?.(m.entries); waiting.delete(m.id); }
  });
  socket.addEventListener("close", (ev) => {
    if (link === "closed") return;
    flush();
    // The room said no, with a reason. Coming back would only get the same answer.
    if (ev.code >= 4000 && ev.code < 5000) { if (ev.code !== 4004) seat.drop(o.host, room); end(ev.reason || "The room closed the connection."); return; }
    to(everOpen ? "reconnecting" : "connecting", everOpen ? undefined : "The room server does not answer yet. Trying again.");
  });
  if (!ROOM_CODE.test(room)) queueMicrotask(() => end("That is not a room code. It has five letters."));

  const ask = (which: "badge" | "git") => new Promise<unknown[]>((resolve) => {
    if (link !== "open") return resolve([]);
    const id = ++asked;
    waiting.set(id, resolve);
    post({ t: "log", id, which });
    setTimeout(() => { if (waiting.delete(id)) resolve([]); }, 4000);
  });
  return {
    kind: "online", get selfId() { return selfId; }, get link() { return link; },
    send(c: Command) { if (link === "open") post({ t: "c", c }); },
    onSnapshot(f) { const off = onSnap.add(f); if (last) f(last); return off; },
    onEvent: (f) => onEvent.add(f),
    onLink(f) { const off = onLink.add(f); f(link, why); return off; },
    badgeLog: () => ask("badge") as Promise<BadgeEntry[]>, gitLog: () => ask("git") as Promise<Commit[]>,
    close() { if (link !== "closed") { link = "closed"; socket.close(1000, "bye"); flush(); onLink.tell("closed"); } onSnap.clear(); onEvent.clear(); onLink.clear(); },
  };
}
