/** One room: a match, the people connected to it, and the clock that drives it. */
import { Server, type Connection, type WSMessage } from "partyserver";
import { RULES } from "../game/contract";
import { Match } from "../game/sim/match";
import { CLOSE, Encoder, type ToClient, type ToServer } from "../game/sim/wire";

/** What is known about one connection. Kept outside the socket, because a reconnect must find the old seat. */
interface Link { seat?: Seat; encoder: Encoder; tokens: number; at: number; strikes: number; since: number }
interface Seat { id: string; token: string; conn?: Connection }

const MAX_MESSAGE = 4096, MAX_LINKS = 14, HELLO_SECONDS = 10, IDLE_MINUTES = 25;
/** Messages a second that a client may send for long, and in a burst. Walking is 15 a second. */
const RATE = 30, BURST = 90;
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export class Office extends Server {
  // A running match lives in memory and ticks, so the object cannot sleep between messages.
  static options = { hibernate: false };

  /** Always 1, except for `scripts/check-room.ts`, which fits a whole match into a minute or two. */
  private speed = Math.min(8, Math.max(1, Number(this.env.TEST_SPEED) || 1));
  private match = this.fresh();
  private links = new Map<string, Link>(); private seats = new Map<string, Seat>(); // by token
  private timer: ReturnType<typeof setInterval> | undefined;
  private last = 0; private owed = 0; private quietSince = 0; private emptySince = 0; private slow = 0; private sentAt = 0;

  private fresh(): Match { return new Match({ seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: "online" }); }

  onConnect(conn: Connection): void {
    const now = Date.now();
    if (this.links.size >= MAX_LINKS) { conn.close(CLOSE.full, "This room is full."); return; }
    this.links.set(conn.id, { encoder: new Encoder(), tokens: BURST, at: now, strikes: 0, since: now });
    this.wake();
  }

  onMessage(conn: Connection, raw: WSMessage): void {
    const link = this.links.get(conn.id);
    if (!link) return;
    const now = Date.now();
    link.tokens = Math.min(BURST, link.tokens + ((now - link.at) / 1000) * RATE); link.at = now;
    if (link.tokens < 1) { if (++link.strikes > 200) conn.close(CLOSE.abuse, "Too many messages."); return; }
    link.tokens--;
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) { link.strikes += 20; return; }
    let m: ToServer;
    try { m = JSON.parse(raw) as ToServer; } catch { link.strikes += 5; return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "hello") return this.hello(conn, link, m);
    if (!link.seat) return;
    if (m.t === "c") {
      const type = (m.c as { type?: unknown } | null)?.type;
      if (type !== "move") this.quietSince = now;
      this.match.command(link.seat.id, m.c);
      for (const id of this.match.kicked.splice(0)) this.kick(id);
      // Anything but walking is answered at once, unless an update has only just gone out.
      if (type !== "move" && now - this.sentAt > 40) this.publish();
    } else if (m.t === "log" && typeof m.id === "number") this.send(conn, { t: "log", id: m.id, entries: m.which === "badge" ? this.match.badgeLog(link.seat.id) : m.which === "git" ? this.match.gitLog(link.seat.id) : [] });
  }

  onClose(conn: Connection): void { this.gone(conn); }
  onError(conn: Connection): void { this.gone(conn); }

  private hello(conn: Connection, link: Link, m: Extract<ToServer, { t: "hello" }>): void {
    if (link.seat) return;
    const old = typeof m.token === "string" ? this.seats.get(m.token) : undefined;
    if (old && this.match.has(old.id)) {
      // The same seat from a new socket: a reload, a dropped line, or a second tab. The newest one wins.
      if (old.conn && old.conn.id !== conn.id) { const was = old.conn; const l = this.links.get(was.id); if (l) l.seat = undefined; this.links.delete(was.id); was.close(CLOSE.elsewhere, "This seat was opened somewhere else."); }
      old.conn = conn; link.seat = old; link.encoder.reset();
      this.match.setConnected(old.id, true);
      this.send(conn, { t: "welcome", selfId: old.id, token: old.token });
      return this.publish();
    }
    // Nobody is left from the last match: start clean for whoever comes.
    if (this.match.phase !== "lobby" && ![...this.seats.values()].some((s) => s.conn)) this.restart();
    if (this.match.phase !== "lobby") { conn.close(CLOSE.started, "This match has already started. Ask the host for the next one."); return; }
    const seat: Seat = { id: `p${secret().slice(0, 10)}`, token: secret(), conn };
    if (!this.match.join({ id: seat.id, name: String(m.name ?? ""), look: m.look as never })) { conn.close(CLOSE.full, "This room is full."); return; }
    this.seats.set(seat.token, seat); link.seat = seat; this.quietSince = Date.now();
    this.send(conn, { t: "welcome", selfId: seat.id, token: seat.token });
    this.publish();
  }

  private gone(conn: Connection): void {
    const link = this.links.get(conn.id);
    this.links.delete(conn.id);
    if (link?.seat?.conn === conn) { link.seat.conn = undefined; this.match.setConnected(link.seat.id, false); this.publish(); }
    if (!this.links.size) this.emptySince = Date.now();
  }
  private kick(id: string): void {
    for (const [token, s] of this.seats) if (s.id === id) { this.seats.delete(token); if (s.conn) { this.links.delete(s.conn.id); s.conn.close(CLOSE.kicked, "The host removed you from the room."); } }
  }
  private restart(): void { this.match = this.fresh(); this.seats.clear(); }

  // ---- the clock -------------------------------------------------------------------------------------------------

  private wake(): void {
    if (this.timer) return;
    this.last = Date.now(); this.owed = 0; this.quietSince = this.last;
    this.timer = setInterval(() => this.beat(), RULES.tick * 1000);
  }
  private sleep(): void { if (this.timer) clearInterval(this.timer); this.timer = undefined; }

  private beat(): void {
    const now = Date.now();
    this.owed = Math.min(0.5 * this.speed, this.owed + ((now - this.last) / 1000) * this.speed); this.last = now;
    if (!this.links.size) {
      // Everybody left. Wait a little for them to come back, then forget the room and stop costing anything.
      if (now - this.emptySince > (this.match.phase === "lobby" || this.match.phase === "over" ? 15_000 : 60_000)) { this.restart(); this.sleep(); }
      return;
    }
    while (this.owed >= RULES.tick) { this.match.tick(RULES.tick); this.owed -= RULES.tick; }
    for (const [id, l] of this.links) if (!l.seat && now - l.since > HELLO_SECONDS * 1000) { this.links.delete(id); this.getConnection(id)?.close(CLOSE.abuse, "No hello."); }
    const waiting = this.match.phase === "lobby" || this.match.phase === "over";
    if (waiting && now - this.quietSince > IDLE_MINUTES * 60_000) {
      for (const s of this.seats.values()) s.conn?.close(CLOSE.idle, "The room was closed because nobody did anything for a while.");
      this.links.clear(); this.restart(); this.sleep(); return;
    }
    // The lobby and the final screen barely change. Four updates a second are plenty.
    if (waiting && ++this.slow % 3) return;
    this.publish();
  }

  private publish(): void {
    this.sentAt = Date.now();
    for (const s of this.seats.values()) {
      const link = s.conn && this.links.get(s.conn.id);
      if (!s.conn || !link) continue;
      const events = this.match.drainEventsFor(s.id);
      if (events.length) this.send(s.conn, { t: "e", e: events });
      const snap = this.match.snapshotFor(s.id);
      if (snap) this.send(s.conn, { t: "s", w: link.encoder.encode(snap) });
    }
    for (const [token, s] of this.seats) if (!s.conn && !this.match.has(s.id)) this.seats.delete(token);
  }
  private send(conn: Connection, m: ToClient): void { try { conn.send(JSON.stringify(m)); } catch { /* the socket is closing, onClose follows */ } }
}
