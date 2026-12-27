/**
 * What one person thinks of the others. Every opinion is a list of notes with a weight and a source, so a bot can always
 * say why, and so that a claim moves it only as far as the evidence behind it goes.
 */
import type { BadgeEntry, Claim } from "../contract";
import type { RoomId } from "../map";
import { away, overlap, type Memory, type Sighting } from "./memory";
import type { Rng } from "./rng";
import { BADGED, BALANCE, isCorridor, NEXT_TO } from "./world";

export type NoteKind =
  | "saw-revoke" | "saw-shaft" | "commit-desk" | "near" | "last-with" | "no-badge"   // things I saw or read
  | "clash-eyes" | "clash-log" | "clash-room" | "about-me" | "clash-other" | "clash-saw"            // claims that do not fit
  | "hearsay" | "quiet" | "gut" | "vote" | "idle"
  | "alibi" | "vouched" | "helped" | "confirmed";                                     // these count in somebody's favour
export interface Note { key: string; about: string; kind: NoteKind; weight: number; at: number; room?: RoomId; other?: RoomId; when?: number; by?: string }

/** What a standup is about. Everybody hears the room and the time, because the reporter reads them off the laptop. */
export interface Focus { room?: RoomId; at: number; since: number; victims: readonly string[] }

export interface Traits {
  kind: "careful" | "chatty" | "stubborn" | "nervous";
  /** Suspicion needed before voting for somebody. */ threshold: number;
  /** How far other people's words move this person. */ swayed: number;
  /** How much they like to speak. */ talk: number;
  /** Natural walking speed, against the standard one. */ pace: number;
}
export const TRAITS: Record<Traits["kind"], Omit<Traits, "pace">> = {
  careful: { kind: "careful", threshold: 34, swayed: 0.75, talk: 0.55 },
  chatty: { kind: "chatty", threshold: 27, swayed: 1.1, talk: 1 },
  stubborn: { kind: "stubborn", threshold: 29, swayed: 0.45, talk: 0.7 },
  nervous: { kind: "nervous", threshold: 22, swayed: 1.3, talk: 0.45 },
};

/** Something in what was just said that this person can answer. */
export interface Reaction { kind: "accused" | "clash" | "agree" | "deny"; about: string; note?: Note; strength: number }

const TALK: ReadonlySet<NoteKind> = new Set(["hearsay", "gut", "clash-other", "clash-saw", "vote", "quiet"]);
/** Hard evidence is what one saw or read oneself. It does not fade between standups. */
const HARD: ReadonlySet<NoteKind> = new Set(["saw-revoke", "saw-shaft", "commit-desk", "clash-log", "no-badge", "clash-eyes", "about-me", "confirmed"]);

export class Opinion {
  private notes = new Map<string, Note>();
  /** Everything said so far, to hold new facts against old words. */
  readonly heard: { by: string; claim: Claim; at: number }[] = [];
  /** What I last read in the control room, and up to when it goes. */
  log: { entries: readonly BadgeEntry[]; until: number; blind: [number, number][] } | undefined;

  constructor(readonly me: string, readonly traits: Traits, private memory: Memory, private rng: Rng, private recallChance = 1, private keeps = 1, private caution = 0.25) {}

  /** Am I sure about this detail? Decided once for each, so that a bot does not waver within a standup. */
  private sure(key: string): number { let s = this.certainty.get(key); if (s === undefined) this.certainty.set(key, (s = this.rng.chance(this.recallChance) ? 1 : 0.35)); return s; }
  private certainty = new Map<string, number>();

  note(n: Omit<Note, "key"> & { key?: string }): Note {
    const key = n.key ?? `${n.kind}:${n.about}:${n.by ?? ""}:${n.room ?? ""}`;
    const old = this.notes.get(key);
    if (old && Math.abs(old.weight) >= Math.abs(n.weight)) return old;
    const made: Note = { ...n, key };
    this.notes.set(key, made);
    return made;
  }
  /** How I happen to feel about somebody at this standup. */
  mood(id: string, weight: number, at: number): void { if (id !== this.me) this.notes.set(`mood:${id}`, { key: `mood:${id}`, about: id, kind: "gut", weight, at }); }
  has(key: string) { return this.notes.has(key); }
  about(id: string): Note[] { return [...this.notes.values()].filter((n) => n.about === id).sort((a, b) => b.weight - a.weight); }
  /** Facts add up. Talk does not: five people repeating one rumour are still one rumour. */
  score(id: string): number {
    let s = 0, talk = 0;
    for (const n of this.notes.values()) if (n.about === id) { if (TALK.has(n.kind) && n.weight > 0) talk += n.weight; else s += n.weight; }
    return s + (talk > 14 ? 14 + (talk - 14) * 0.3 : talk);
  }
  /** 0 to 1: how much this person's word counts for me. */
  trust(id: string): number { return Math.min(1, Math.max(0.05, 0.85 - this.score(id) / 60)); }
  top(ids: readonly string[]): { id: string; score: number; reason?: Note } | undefined {
    let best: { id: string; score: number; reason?: Note } | undefined;
    for (const id of ids) { if (id === this.me) continue; const s = this.score(id); if (!best || s > best.score) best = { id, score: s, reason: this.about(id)[0] }; }
    return best;
  }

  /** Between standups talk fades, evidence stays. */
  fade(): void { for (const n of this.notes.values()) {
    // Nobody forgets that they saw it happen. Who said what about which room is another matter.
    if (!HARD.has(n.kind)) n.weight *= 0.45; else if (n.kind !== "saw-revoke" && n.kind !== "saw-shaft") n.weight *= this.keeps;
  } }

  /** How much it says about somebody that they were in a room around the time it happened. Below zero is an alibi. */
  private place(room: RoomId, from: number, to: number, f: Focus): number {
    if (!f.room) return 0;
    const gap = away(f.at, from, to);
    if (room === f.room) return gap <= 3 ? 40 : gap <= 10 ? 28 : gap <= 25 ? 13 : 3;
    if (NEXT_TO[f.room].has(room)) return gap <= 3 ? 4 : gap <= 10 ? 13 : gap <= 20 ? 6 : 0;
    return gap <= 3 ? -28 : gap <= 8 ? -12 : 0;
  }

  /** At the start of a standup: go through my own memory with the place and the time in mind. */
  recall(f: Focus, ids: readonly string[], moles: number): void {
    if (!f.room) return;
    for (const id of ids) {
      if (id === this.me) continue;
      let worst: { w: number; s: Sighting } | undefined, best: { w: number; s: Sighting } | undefined;
      for (const s of this.memory.during(id, f.at - 30, f.at + 30)) {
        const w = this.place(s.room, s.from, s.to, f) * this.sure(`${id}:${Math.round(s.from)}`);
        if (w > 0 && (!worst || w > worst.w)) worst = { w, s };
        if (w < 0 && (!best || w < best.w)) best = { w, s };
      }
      const key = `${f.room}:${Math.round(f.at)}`;
      if (best) this.note({ key: `alibi:${id}:${key}`, about: id, kind: "alibi", weight: moles > 1 ? best.w * 0.6 : best.w, at: f.at, room: best.s.room, when: f.at });
      if (worst && !(best && best.w <= -9)) this.note({ key: `near:${id}:${key}`, about: id, kind: "near", weight: worst.w, at: f.at, room: worst.s.room, when: Math.min(Math.max(f.at, worst.s.from), worst.s.to) });
    }
    // Who was the last person I saw together with the one who was locked out?
    for (const v of f.victims) {
      const last = this.memory.last(v);
      if (!last || f.at - last.to > 25 || last.to > f.at + 4) continue;
      const near = ids.filter((id) => id !== this.me && id !== v && this.memory.during(id, last.to - 6, last.to + 6).some((s) => s.room === last.room));
      if (near.length === 1) this.note({ key: `last:${near[0]}:${v}`, about: near[0], kind: "last-with", weight: 16, at: f.at, room: last.room, when: last.to, by: v });
    }
  }

  /** A badge log I read myself, held against everything people have said. Returns the claims that it breaks. */
  study(entries: readonly BadgeEntry[], now: number, blind: [number, number][]): Note[] {
    this.log = { entries, until: now, blind };
    const out: Note[] = [];
    for (const h of this.heard) { const n = this.againstLog(h.by, h.claim); if (n) out.push(n); }
    // Seen inside a badged room, and no badge ever opened it for them: there is only one other way in.
    for (const id of this.memory.everyone()) for (const s of this.memory.of(id)) {
      if (!BADGED.has(s.room) || s.to - s.from < 1.5 || this.wasBlind(s.from - 240, s.to)) continue;
      if (!entries.some((e) => e.personId === id && e.room === s.room && e.at <= s.to + 1)) out.push(this.note({ about: id, kind: "no-badge", weight: 46, at: now, room: s.room, when: s.from }));
    }
    return out;
  }
  private wasBlind(from: number, to: number) { return !!this.log?.blind.some(([a, b]) => overlap(a, b, from, to) > -2); }

  private againstLog(by: string, claim: Claim): Note | undefined {
    if (!this.log || by === this.me || (claim.kind !== "was-in" && claim.kind !== "with")) return undefined;
    const { room, from, to } = claim;
    if (from > this.log.until) return undefined;
    const e = this.log.entries.find((q) => q.personId === by && q.room !== room && q.at > from + 4 && q.at < to - 4);
    if (e) return this.note({ key: `log:${by}:${Math.round(e.at)}`, about: by, kind: "clash-log", weight: 44, at: this.log.until, room, other: e.room, when: e.at });
    if (BADGED.has(room) && to < this.log.until && !this.wasBlind(from - 240, to) && !this.log.entries.some((q) => q.personId === by && q.room === room && q.at <= to + 5))
      return this.note({ key: `nolog:${by}:${room}`, about: by, kind: "clash-log", weight: 36, at: this.log.until, room, when: from });
    return undefined;
  }

  /** Somebody said something. Change my mind as far as it deserves, and return what I would like to answer. */
  hear(by: string, claim: Claim, f: Focus, now: number, dark: (from: number, to: number) => boolean): Reaction | undefined {
    if (by === this.me) return undefined;
    this.heard.push({ by, claim, at: now });
    if (this.heard.length > 200) this.heard.shift();
    const sway = this.traits.swayed;
    const tr = this.trust(by) * sway;
    switch (claim.kind) {
      case "was-in": case "with": {
        const log = this.againstLog(by, claim);
        if (claim.kind === "with" && claim.personId === this.me) {
          const mine = this.memory.mine((claim.from + claim.to) / 2);
          const met = this.memory.during(by, claim.from - 4, claim.to + 4).some((s) => s.room === claim.room);
          // I may simply have had my back turned. It is only a lie when I was somewhere else.
          if (mine && !met && mine.room !== claim.room && !NEXT_TO[claim.room].has(mine.room) && !dark(claim.from, claim.to)) return { kind: "deny", about: by, strength: 1, note: this.note({ key: `me:${by}:${claim.room}:${Math.round(claim.from)}`, about: by, kind: "about-me", weight: 38, at: now, room: claim.room, when: claim.from }) };
        }
        let there = false, clash: { w: number; s: Sighting } | undefined;
        for (const s of this.memory.during(by, claim.from, claim.to)) {
          if (s.room === claim.room) { there = true; continue; }
          const a = Math.max(s.from, claim.from), b = Math.min(s.to, claim.to), edge = Math.min(a - claim.from, claim.to - b);
          // Walking in or out of a room is no lie. Being far from it in the middle of the claim is.
          const next = NEXT_TO[claim.room].has(s.room) || isCorridor(s.room);
          const w = (next ? (edge > 9 ? 20 : 0) : edge > 4 ? 40 : b - a > 3 ? 26 : 8) * this.sure(`${by}:${Math.round(s.from)}`);
          if (w > 0 && (!clash || w > clash.w)) clash = { w, s };
        }
        if (clash && clash.w > 7 && !(there && clash.w < 30)) {
          const note = this.note({ key: `eyes:${by}:${Math.round(clash.s.from)}`, about: by, kind: "clash-eyes", weight: clash.w, at: now, room: claim.room, other: clash.s.room, when: Math.max(clash.s.from, claim.from) });
          return { kind: "clash", about: by, note, strength: clash.w / 40 };
        }
        if (log) return { kind: "clash", about: by, note: log, strength: 1 };
        // I was in that room for a good while and never saw them. The open floor is big, so it proves nothing there.
        if (!there && claim.room !== "floor" && !isCorridor(claim.room) && !dark(claim.from, claim.to)) {
          let together = 0;
          for (const s of this.memory.stays) if (s.room === claim.room) together = Math.max(together, overlap(s.from, s.to, claim.from + 2, claim.to - 2));
          if (together > 6) return { kind: "clash", about: by, strength: 0.6, note: this.note({ key: `room:${by}:${claim.room}:${Math.round(claim.from)}`, about: by, kind: "clash-room", weight: Math.min(24, 8 + together), at: now, room: claim.room, when: claim.from }) };
        }
        // Somebody else already put them in another place.
        for (const h of this.heard) {
          if (h.claim.kind !== "saw" || h.claim.personId !== by || h.by === by || h.claim.room === claim.room || NEXT_TO[claim.room].has(h.claim.room)) continue;
          if (h.claim.at > claim.from + 4 && h.claim.at < claim.to - 4) this.note({ key: `other:${by}:${h.by}`, about: by, kind: "clash-other", weight: 20 * this.trust(h.by) * sway, at: now, room: claim.room, other: h.claim.room, by: h.by, when: h.claim.at });
        }
        if (there) this.note({ key: `ok:${by}:${Math.round(claim.from)}`, about: by, kind: "confirmed", weight: -9, at: now, room: claim.room, when: claim.from });
        if (f.room && away(f.at, claim.from, claim.to) < 6) {
          if (claim.room === f.room && !this.has(`near:${by}:${f.room}:${Math.round(f.at)}`)) this.note({ key: `own:${by}:${Math.round(f.at)}`, about: by, kind: "hearsay", weight: 12, at: now, room: claim.room, when: f.at, by });
          if (claim.kind === "with" && claim.personId !== this.me && claim.room !== f.room) this.note({ key: `with:${claim.personId}:${by}:${Math.round(f.at)}`, about: claim.personId, kind: "vouched", weight: -9 * tr, at: now, by, room: claim.room });
        }
        return there ? { kind: "agree", about: by, strength: 0.4, note: { key: "", about: by, kind: "confirmed", weight: -9, at: now, room: claim.room, when: claim.from } } : undefined;
      }
      case "saw": {
        const { personId: who, room, at } = claim;
        if (who === by) return undefined;
        if (who === this.me) {
          const near = this.memory.stays.some((s) => s.room === room && away(at, s.from, s.to) < 9);
          if (near) return room === f.room && away(at, f.at, f.at) < 25 ? { kind: "accused", about: by, strength: 0.7 } : undefined;
          return { kind: "deny", about: by, strength: 1, note: this.note({ key: `me:${by}:${room}:${Math.round(at)}`, about: by, kind: "about-me", weight: 42, at: now, room, when: at }) };
        }
        const mine = this.memory.during(who, at - 3, at + 3);
        if (mine.some((s) => s.room === room)) { this.note({ key: `ok:${by}:saw:${who}`, about: by, kind: "confirmed", weight: -6, at: now }); return { kind: "agree", about: who, strength: 0.5, note: { key: "", about: who, kind: "near", weight: 0, at: now, room, when: at } }; }
        const far = mine.find((s) => s.room !== room && !NEXT_TO[room].has(s.room) && away(at, s.from, s.to) < 1);
        if (far) return { kind: "clash", about: by, strength: 0.9, note: this.note({ key: `lie:${by}:${who}:${room}`, about: by, kind: "clash-saw", weight: 26 * this.sure(`${who}:${Math.round(far.from)}`), at: now, room, other: far.room, by: who, when: at }) };
        const w = this.place(room, at, at, f);
        if (w !== 0) this.note({ key: `hear:${who}:${by}:${Math.round(f.at)}`, about: who, kind: w > 0 ? "hearsay" : "vouched", weight: w * 0.55 * tr, at: now, room, when: at, by });
        for (const h of this.heard) {
          if (h.by !== who || (h.claim.kind !== "was-in" && h.claim.kind !== "with") || h.claim.room === room || NEXT_TO[h.claim.room].has(room)) continue;
          if (at > h.claim.from + 4 && at < h.claim.to - 4) {
            this.note({ key: `lie:${by}:${who}`, about: by, kind: "gut", weight: 7, at: now });
            return { kind: "clash", about: who, strength: 0.45, note: this.note({ key: `other:${who}:${by}`, about: who, kind: "clash-other", weight: 24 * tr, at: now, room: h.claim.room, other: room, by, when: at }) };
          }
        }
        return undefined;
      }
      case "suspect": {
        const base = { "near-evidence": 11, "used-shaft": 34, contradiction: 14, alone: 5, gut: 4 }[claim.why];
        if (claim.personId === this.me) { this.note({ key: `blames-me:${by}`, about: by, kind: "gut", weight: 5, at: now }); return { kind: "accused", about: by, strength: Math.min(1, 0.4 + base / 30) }; }
        if (claim.personId === by) return undefined;
        this.note({ key: `says:${claim.personId}:${by}:${claim.why}`, about: claim.personId, kind: "hearsay", weight: base * tr, at: now, by });
        // A claim this strong means that one of the two is lying.
        if (claim.why === "used-shaft") this.note({ key: `bold:${by}`, about: by, kind: "gut", weight: 9, at: now });
        const alibi = this.about(claim.personId).find((n) => n.kind === "alibi" && n.weight < -10);
        return alibi ? { kind: "agree", about: claim.personId, strength: 0.8, note: alibi } : undefined;
      }
      case "vouch": {
        if (claim.personId === by) return undefined;
        if (claim.personId === this.me) return undefined;
        const base = { together: 14, "fixed-outage": 6, gut: 4 }[claim.why];
        this.note({ key: `for:${claim.personId}:${by}`, about: claim.personId, kind: "vouched", weight: -base * tr, at: now, by });
        return undefined;
      }
      case "nothing": this.note({ key: `quiet:${by}`, about: by, kind: "quiet", weight: 3, at: now }); return undefined;
    }
  }

  /** The verdict is known. People who pushed the wrong way have some explaining to do. */
  learn(fired: string, wasMole: boolean, votes: Record<string, string | null>, now: number): void {
    for (const h of this.heard) {
      if (h.by === this.me || h.by === fired) continue;
      if (h.claim.kind === "suspect" && h.claim.personId === fired) this.note({ key: `push:${h.by}:${fired}`, about: h.by, kind: "vote", weight: wasMole ? -14 : h.claim.why === "used-shaft" ? 48 : 7, at: now, by: fired });
      if (h.claim.kind === "vouch" && h.claim.personId === fired && wasMole) this.note({ key: `cover:${h.by}:${fired}`, about: h.by, kind: "vote", weight: 15, at: now, by: fired });
    }
    for (const [id, v] of Object.entries(votes)) if (id !== this.me && v === fired) this.note({ key: `voted:${id}:${fired}`, about: id, kind: "vote", weight: wasMole ? -7 : 2, at: now, by: fired });
    for (const [k, n] of this.notes) if (n.about === fired) this.notes.delete(k);
  }

  /** Whom to vote for, or null to skip. The fewer engineers are left, the less a bot can afford to wait. */
  ballot(ids: readonly string[], last: boolean): string | null {
    const t = this.top(ids);
    if (!t) return null;
    const second = Math.max(...ids.filter((i) => i !== t.id && i !== this.me).map((i) => this.score(i)), -99);
    // With ten people around there is time for proof. With four there is not.
    const need = this.traits.threshold * (last ? 0.45 : Math.min(BALANCE.cautionMax, Math.max(0.75, 0.1 + ids.length * this.caution + Math.max(0, ids.length - 6) * BALANCE.crowd))) + (t.score - second < 5 ? 7 : 0);
    return t.score + this.rng.range(-3, 3) >= need ? t.id : null;
  }
}
