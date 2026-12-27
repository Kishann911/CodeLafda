/** The two ways to play. Solo runs the whole match here in the page, online talks to a room server. The screen cannot tell them apart. */
import type { BadgeEntry, Command, Commit, GameEvent, LinkState, Look, Session, Settings, Snapshot } from "./contract";
import { RULES } from "./contract";
import { Listeners } from "./listeners";
import { Match } from "./sim/match";

export { joinRoom, hasSeat, newRoomCode, cleanRoomCode, ROOM_CODE } from "./online";

/**
 * A full match against bots, without a server. The simulation costs far less than a millisecond a tick, so it runs on the
 * page itself. That also means it stops when the tab is hidden, which is what a person playing alone wants.
 */
export function startSolo(o: { name: string; look: Look; settings: Settings; seed?: number }): Session {
  const selfId = "me", seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const match = new Match({ seed, settings: o.settings, mode: "solo", people: [{ id: selfId, name: o.name, look: o.look }] });
  const onSnap = new Listeners<[Snapshot]>(), onEvent = new Listeners<[GameEvent]>(), onLink = new Listeners<[LinkState, string?]>();
  let link: LinkState = "open", last = performance.now(), owed = 0;
  match.start();

  const publish = () => {
    for (const e of match.drainEventsFor(selfId)) onEvent.tell(e);
    const s = match.snapshotFor(selfId);
    if (s) onSnap.tell(s);
  };
  const timer = setInterval(() => {
    const now = performance.now(), hidden = typeof document !== "undefined" && document.hidden;
    // A hidden tab, or a laptop that slept, must not fast-forward the night.
    owed = hidden ? 0 : Math.min(0.25, owed + (now - last) / 1000);
    last = now;
    if (owed < RULES.tick) return;
    while (owed >= RULES.tick) { match.tick(RULES.tick); owed -= RULES.tick; }
    publish();
  }, 1000 / 60);

  return {
    kind: "solo", selfId, get link() { return link; },
    send(c: Command) {
      if (link === "closed") return;
      match.command(selfId, c);
      // Answer at once to anything that is not walking, so that buttons feel immediate.
      if (c.type !== "move") publish();
    },
    onSnapshot(f) { const off = onSnap.add(f), s = match.snapshotFor(selfId); if (s) f(s); return off; },
    onEvent: (f) => onEvent.add(f), onLink(f) { const off = onLink.add(f); f(link); return off; },
    badgeLog: async (): Promise<BadgeEntry[]> => match.badgeLog(selfId), gitLog: async (): Promise<Commit[]> => match.gitLog(selfId),
    close() { if (link === "closed") return; clearInterval(timer); link = "closed"; onLink.tell("closed"); onSnap.clear(); onEvent.clear(); onLink.clear(); },
  };
}
