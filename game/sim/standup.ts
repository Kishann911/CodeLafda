/**
 * Who speaks when. Bots queue things they want to say, the most urgent goes first, and lines come slowly enough to read.
 * Everything that is said, by a bot or a person, passes through every listener's `Opinion`, which decides how much it moves them.
 */
import type { Claim } from "../contract";
import type { Brain } from "./brain";
import { clashText, claimText, phrase, Phrases, T, type FillIn, type Teller } from "./lines";
import type { Focus, Note, Reaction } from "./opinion";
import type { Question } from "./parse";
import type { Rng } from "./rng";
import { BALANCE, isCorridor, NEXT_TO, STATION } from "./world";

export interface Speech { text: string; claim?: Claim; toId?: string }
export interface StandupHost {
  /** People who are still in the building, bots and humans. */
  active: readonly string[];
  /** Everybody listens, including the memory kept for a human who may drop out. */
  brains: ReadonlyMap<string, Brain>;
  /** Only these speak on their own. Asked again each time, since a person can drop out in the middle. */
  drives(id: string): boolean;
  speak(id: string, s: Speech): void;
}
interface Wish { id: string; prio: number; from: number; until: number; make: () => Speech | undefined }

export class Standup {
  private queue: Wish[] = []; private nextAt: number; private lastLine: number;
  private accounted = new Set<string>(); private defended = new Map<string, number>(); private said = new Set<string>();
  private tops = new Map<string, string>(); private lines = new Map<string, number>(); private asked = new Set<string>();
  /** Whom somebody has said they were with. Naming the same person somewhere else would be odd. */
  private mates = new Map<string, string>();
  private closing = false; private wait: number;

  constructor(private host: StandupHost, private ph: Phrases, private tell: Teller, private rng: Rng, readonly focus: Focus, private caller: string, private bell: boolean, private started: number, private names: (id: string) => string) {
    ph.reset();
    const humanCalled = !host.drives(caller);
    // Leave room for a human who called this to say why.
    this.wait = started + (humanCalled ? 6.5 : 1.3);
    this.nextAt = this.wait; this.lastLine = started;
    for (const id of host.active) host.brains.get(id)?.prepare(focus, host.active);
    this.open();
  }

  private bots(): string[] { return this.host.active.filter((id) => this.host.drives(id)); }
  private brain(id: string): Brain { return this.host.brains.get(id)!; }
  private wish(id: string, prio: number, delay: number, make: Wish["make"], life = 40): void {
    const now = this.lastLine;
    if (this.queue.length < 40) this.queue.push({ id, prio, from: now + delay, until: now + delay + life, make });
  }
  private say(list: readonly string[], o: FillIn = {}): string { return phrase(this.ph, this.tell, list, o); }

  /** The opening round. */
  private open(): void {
    const { focus: f, rng } = this;
    if (this.host.drives(this.caller)) {
      const b = this.brain(this.caller);
      if (!this.bell) this.wish(this.caller, 9, 0, () => ({ text: this.say(T.found, { v: this.names(f.victims[0] ?? ""), room: f.room, t: f.at }) }));
      else this.wish(this.caller, 9, 0, () => {
        const hard = this.hard(b);
        if (hard) { this.said.add(hard.key); return { text: this.reason(hard), claim: this.claimOf(hard) }; }
        const t = b.opinion.top(this.host.active);
        return t && t.score > b.traits.threshold && !b.isMole ? { text: this.say(T.bellReason, { p: t.id }), claim: { kind: "suspect", personId: t.id, why: "gut" } } : { text: this.say(T.bellPlain) };
      });
    }
    const extra = f.victims.slice(1);
    if (extra.length) { const who = this.bots()[0]; if (who) this.wish(who, 8, 1, () => ({ text: this.say(T.foundMore, { v: extra.map((v) => this.names(v)).join(" and ") }) })); }
    for (const id of this.bots()) {
      const b = this.brain(id), hard = this.hard(b);
      if (hard && id !== this.caller) this.wish(id, 6, 0.5, () => { if (this.said.has(`${hard.key}`)) return undefined; this.said.add(hard.key); return { text: this.reason(hard), claim: this.claimOf(hard) }; });
      // A practised liar lets others go first, and then says something that fits.
      const late = b.isMole ? b.skill.lying * 0.9 : 0;
      this.wish(id, 2 + b.traits.talk * rng.next() - late, id === this.caller ? 1 : rng.range(0.5, 4), () => this.statement(id));
      // A second thought, for those who saw something worth telling.
      this.wish(id, 1 + b.traits.talk * rng.next(), 6, () => this.sighting(id));
    }
  }

  private hard(b: Brain): Note | undefined {
    if (b.isMole) return undefined;
    let best: Note | undefined;
    for (const id of this.host.active) for (const n of b.opinion.about(id)) if (["saw-revoke", "saw-shaft", "commit-desk", "clash-log", "no-badge"].includes(n.kind) && !this.said.has(n.key) && (!best || n.weight > best.weight)) best = n;
    return best;
  }
  private reason(n: Note): string {
    if (n.kind === "commit-desk") return this.say(T.commit, { p: n.about, d: `the ${STATION.get(n.by ?? "")?.name ?? "same desk"}`.replace(/the (CTO)/, "the $1") });
    return clashText(this.ph, this.tell, n);
  }
  private claimOf(n: Note): Claim {
    if (n.kind === "saw-shaft") return { kind: "suspect", personId: n.about, why: "used-shaft" };
    if (n.kind === "saw-revoke") return { kind: "suspect", personId: n.about, why: "used-shaft" };
    if ((n.kind === "clash-eyes" || n.kind === "no-badge") && (n.other ?? n.room) && n.when !== undefined) return { kind: "saw", personId: n.about, room: (n.other ?? n.room)!, at: n.when };
    return { kind: "suspect", personId: n.about, why: "contradiction" };
  }

  /** Where I was. The one thing everybody is expected to say. */
  private statement(id: string): Speech | undefined {
    if (this.accounted.has(id)) return undefined;
    this.accounted.add(id);
    const b = this.brain(id), f = this.focus, own = b.account(f);
    const mate = b.company(f, this.host.active);
    if (mate && own && own.room === mate.room && this.rng.chance(0.65)) { const claim: Claim = { kind: "with", personId: mate.id, room: mate.room, from: Math.max(own.from, f.at - 8), to: Math.min(own.to, f.at + 8) }; return { text: claimText(this.ph, this.tell, claim, f.at), claim }; }
    if (!own) return { text: claimText(this.ph, this.tell, { kind: "nothing" }), claim: { kind: "nothing" } };
    return { text: claimText(this.ph, this.tell, own, Math.min(Math.max(f.at, own.from), own.to)), claim: own };
  }

  private sighting(id: string): Speech | undefined {
    const b = this.brain(id), f = this.focus;
    if (b.isMole) {
      if (this.rng.chance(BALANCE.frame)) {
        const claim = b.frame(f, this.host.active);
        if (claim && !this.said.has(`goat:${id}`)) { this.said.add(`goat:${id}`); return { text: claimText(this.ph, this.tell, claim), claim }; }
      }
      if (this.rng.chance(b.skill.lying === 0 ? 0.6 : 0.45)) {
        const claim = b.scapegoat(f, this.host.active);
        if (claim && !this.said.has(`goat:${id}`)) { this.said.add(`goat:${id}`); return { text: claimText(this.ph, this.tell, claim), claim }; }
      }
      return undefined;
    }
    for (const c of b.sightings(f, this.host.active).slice(0, 3)) {
      const key = `saw:${c.personId}:${c.room}`, near = !!f.room && (c.room === f.room || NEXT_TO[f.room].has(c.room));
      if (c.personId === this.mates.get(id) || this.said.has(key) || (!near && this.rng.chance(0.6))) continue;
      this.said.add(key);
      return { text: claimText(this.ph, this.tell, c), claim: c };
    }
    const t = b.opinion.top(this.host.active);
    if (t && t.score > b.traits.threshold * 0.8) return this.blame(id, t.id);
    return undefined;
  }

  private blame(id: string, who: string): Speech {
    const n = this.brain(id).opinion.about(who)[0];
    const why = !n ? "gut" : n.kind === "near" || n.kind === "last-with" ? "near-evidence" : n.kind.startsWith("clash") || n.kind === "about-me" ? "contradiction" : n.kind === "saw-shaft" ? "used-shaft" : n.kind === "quiet" ? "alone" : "gut";
    const claim: Claim = { kind: "suspect", personId: who, why };
    return { text: claimText(this.ph, this.tell, claim), claim };
  }

  /** Everybody hears a line. `claims` is what it means, already worked out. */
  hear(by: string, claims: readonly Claim[], now: number): void {
    this.lastLine = now;
    this.lines.set(by, (this.lines.get(by) ?? 0) + 1);
    if (!this.host.drives(by)) this.nextAt = Math.max(this.nextAt, now + 1.3);
    for (const c of claims) {
      if (c.kind === "was-in" || c.kind === "with") this.accounted.add(by);
      if (c.kind === "with") this.mates.set(by, c.personId);
      let clash: { id: string; r: Reaction } | undefined, agree: { id: string; r: Reaction } | undefined;
      for (const id of this.host.active) {
        const b = this.brain(id);
        if (id === by || !b) continue;
        const r = b.opinion.hear(by, c, this.focus, now, b.wasDark);
        if (!r || !this.host.drives(id) || b.isMole && this.friend(b, r.about)) continue;
        if (r.kind === "accused" || r.kind === "deny") this.answer(id, by, r, c);
        else if (r.kind === "clash" && (!clash || r.strength + this.rng.range(0, 0.2) > clash.r.strength)) clash = { id, r };
        else if (r.kind === "agree" && r.note && (!agree || this.rng.chance(0.4))) agree = { id, r };
      }
      if (clash?.r.note && !this.said.has(clash.r.note.key) && this.rng.chance(0.35 + clash.r.strength * 0.65)) {
        const { id } = clash, n = clash.r.note;
        this.said.add(n.key);
        this.wish(id, 4 + clash.r.strength, this.rng.range(0.4, 1.2), () => ({ text: this.reason(n), claim: this.claimOf(n), toId: n.about }), 18);
      } else if (agree?.r.note && this.rng.chance(c.kind === "suspect" ? 0.7 : 0.22)) {
        const { id } = agree, n = agree.r.note, about = agree.r.about, key = `agree:${about}`;
        if (!this.said.has(key) && about !== id) {
          this.said.add(key);
          this.wish(id, c.kind === "suspect" ? 3.2 : 1.6, this.rng.range(0.4, 1.4), () => c.kind === "suspect" || c.kind === "vouch"
            ? { text: claimText(this.ph, this.tell, { kind: "vouch", personId: about, why: "together" }, undefined, n.room), claim: { kind: "vouch", personId: about, why: "together" } }
            : { text: this.say(T.agree, { p: about, room: n.room, t: n.when }), claim: n.room && n.when !== undefined && n.weight ? { kind: "saw", personId: about, room: n.room, at: n.when } : undefined }, 12);
        }
      }
    }
    if (claims.length) this.minds(by);
  }
  private friend(b: Brain, about: string) { return b.isMole && this.host.active.includes(about) && this.brain(about)?.isMole; }

  private answer(id: string, by: string, r: Reaction, c: Claim): void {
    const times = this.defended.get(id) ?? 0, b = this.brain(id), f = this.focus;
    if (times >= 2 || (times === 1 && this.rng.chance(0.5)) || !this.rng.chance(0.5 + r.strength * 0.5)) return;
    this.defended.set(id, times + 1);
    this.wish(id, 5, this.rng.range(0.5, 1.4), () => {
      if (r.kind === "deny" && r.note?.room) return { text: this.say(c.kind === "with" ? T.denyWith : T.denyRoom, { p: by, room: r.note.room, t: r.note.when }), claim: { kind: "suspect", personId: by, why: "contradiction" }, toId: by };
      const own = b.account(f), t = own ? Math.min(Math.max(f.at, own.from), own.to) : f.at;
      if (own && f.room && own.room === f.room) { this.accounted.add(id); return { text: this.say(isCorridor(own.room) ? T.defendPassing : T.defendHere, { room: own.room, t }), claim: own, toId: by }; }
      const mate = b.company(f, this.host.active);
      if (own && mate && mate.id !== by && mate.room === own.room) { this.accounted.add(id); return { text: this.say(T.defendWith, { room: own.room, w: mate.id, t, p: by }), claim: { kind: "with", personId: mate.id, room: own.room, from: Math.max(own.from, f.at - 8), to: Math.min(own.to, f.at + 8) }, toId: by }; }
      if (own && (times === 0 || !this.accounted.has(id))) { this.accounted.add(id); return { text: this.say(T.defend, { room: own.room, t, p: by }), claim: own, toId: by }; }
      return { text: this.say(T.counter, { p: by }), claim: { kind: "suspect", personId: by, why: "gut" }, toId: by };
    }, 20);
  }

  /** After something was said: has anybody changed their mind? */
  private minds(by: string): void {
    let left = 1;
    for (const id of this.rng.shuffle(this.bots())) {
      const b = this.brain(id);
      if (b.isMole) continue;
      const t = b.opinion.top(this.host.active), old = this.tops.get(id);
      if (!t || t.score < b.traits.threshold) { if (old && b.opinion.score(old) < b.traits.threshold * 0.6) { this.tops.delete(id); if (left && !this.said.has(`cool:${old}`)) { left--; this.said.add(`cool:${old}`); this.wish(id, 1.4, 0.6, () => ({ text: this.say(T.cool, { p: old }), claim: { kind: "vouch", personId: old, why: "gut" } }), 12); } } continue; }
      if (old === t.id) continue;
      this.tops.set(id, t.id);
      if (left && by !== id && !this.said.has(`mind:${id}`) && this.rng.chance(0.3 + b.traits.talk * 0.3)) { left--; this.said.add(`mind:${id}`); this.wish(id, 1.5, 0.8, () => ({ text: this.say(old ? T.mind : T.mind.slice(0, 2), { p: t.id }), claim: { kind: "suspect", personId: t.id, why: "gut" } }), 14); }
    }
  }

  /** A direct question. Bots answer soon, because somebody is waiting. */
  ask(by: string, to: string, question: Question, about?: string): void {
    if (!this.host.drives(to) || !this.host.active.includes(to)) return;
    const b = this.brain(to), f = this.focus;
    this.queue = this.queue.filter((w) => w.id !== to || w.prio >= 5);
    this.wish(to, 7, this.rng.range(0.7, 1.5), () => {
      const own = b.account(f), t = own ? Math.min(Math.max(f.at, own.from), own.to) : f.at;
      const seen = b.isMole ? [] : b.sightings(f, this.host.active);
      if (question === "who") {
        const c: Claim = seen[0] ?? (b.isMole ? b.scapegoat(f, this.host.active) : undefined) ?? { kind: "nothing" };
        return { text: claimText(this.ph, this.tell, c), claim: c, toId: by };
      }
      if (question === "suspect" || (question === "explain" && about && about !== to)) {
        const who = about && about !== to ? about : b.isMole ? b.scapegoat(f, this.host.active)?.personId : b.opinion.top(this.host.active)?.id;
        if (who) {
          const s = b.opinion.score(who), note = b.opinion.about(who)[0];
          if (b.isMole ? !about || s > 8 : s > b.traits.threshold * 0.55) {
            if (note && !b.isMole && note.weight > 18) return { text: this.reasonFor(note), claim: this.claimOf(note), toId: by };
            const sp = this.blame(to, who); return about ? { text: this.say(T.aboutBad, { p: who }), claim: sp.claim, toId: by } : { ...sp, toId: by };
          }
          if (about) return s < -8 ? { text: claimText(this.ph, this.tell, { kind: "vouch", personId: who, why: "gut" }), claim: { kind: "vouch", personId: who, why: "gut" }, toId: by } : { text: this.say(T.about, { p: who }), toId: by };
        }
        return { text: this.say(T.noneSuspect), toId: by };
      }
      if (!own) return { text: claimText(this.ph, this.tell, { kind: "nothing" }), claim: { kind: "nothing" }, toId: by };
      const again = this.accounted.has(to);
      this.accounted.add(to);
      const here = f.room && own.room === f.room;
      return { text: here ? this.say(isCorridor(own.room) ? T.defendPassing : T.defendHere, { room: own.room, t }) : again || question === "explain" ? this.say(T.noExplain, { room: own.room, t }) : claimText(this.ph, this.tell, own, t), claim: own, toId: by };
    }, 30);
    this.nextAt = Math.min(this.nextAt, this.lastLine + 1.6);
  }
  private reasonFor(n: Note): string {
    if (n.kind === "near" && n.room) return claimText(this.ph, this.tell, { kind: "saw", personId: n.about, room: n.room, at: n.when ?? this.focus.at });
    if (n.kind === "near" || n.kind === "last-with") return claimText(this.ph, this.tell, { kind: "suspect", personId: n.about, why: "near-evidence" });
    if (n.kind === "hearsay" || n.kind === "gut" || n.kind === "vote" || n.kind === "quiet") return claimText(this.ph, this.tell, { kind: "suspect", personId: n.about, why: "gut" });
    return this.reason(n);
  }

  /** Lets the next person speak when it is time. */
  tick(now: number, endsAt: number): void {
    if (now < this.nextAt) return;
    this.queue = this.queue.filter((w) => w.until > now && this.host.drives(w.id));
    // Somebody has not said a word. A bot asks them, once.
    if (now > this.started + 16) for (const id of this.host.active) {
      if (this.host.drives(id) || this.lines.get(id) || this.asked.has(id)) continue;
      this.asked.add(id);
      const who = this.rng.weighted(this.bots(), (b) => this.brain(b).traits.talk);
      if (who) this.wish(who, 3.5, 0, () => (this.lines.get(id) ? undefined : { text: this.say(T.askWhere, { p: id, t: this.focus.at }), toId: id }));
    }
    if (!this.closing && (now > endsAt - 14 || (!this.queue.length && now > this.started + 12))) { this.closing = true; this.close(); }
    for (;;) {
      let best = -1;
      this.queue.forEach((w, i) => { if (w.from <= now && (best < 0 || w.prio - (this.lines.get(w.id) ?? 0) * 0.35 > this.queue[best].prio - (this.lines.get(this.queue[best].id) ?? 0) * 0.35)) best = i; });
      if (best < 0) return;
      const [w] = this.queue.splice(best, 1), s = w.make();
      if (!s) continue;
      this.nextAt = now + Math.min(3.3, Math.max(2.3, 1.7 + s.text.length * 0.019));
      this.host.speak(w.id, s);
      return;
    }
  }

  /** The last round: who is voting for whom, from two or three people who like to talk. */
  private close(): void {
    let n = 0;
    for (const id of this.rng.shuffle(this.bots())) {
      const b = this.brain(id);
      if (n >= 3 || !this.rng.chance(0.35 + b.traits.talk * 0.5)) continue;
      n++;
      this.wish(id, 0.6, n * 0.3, () => {
        const pick = b.isMole ? b.scapegoat(this.focus, this.host.active)?.personId : b.opinion.ballot(this.host.active, false);
        b.pledge = pick ?? undefined;
        return pick ? { text: this.say(T.final, { p: pick }), claim: { kind: "suspect", personId: pick, why: "gut" } } : { text: this.say(T.skip) };
      });
    }
  }
  /** True when nobody has anything left to say. */
  quiet(now: number): boolean { return this.closing && !this.queue.length && now > this.nextAt + 1.5; }
}
