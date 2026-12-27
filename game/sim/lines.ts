/** Words for what people mean. Short office English as spoken on a long night in Bengaluru. Every line carries one claim. */
import type { Claim } from "../contract";
import { roomName, type RoomId } from "../map";
import type { Note } from "./opinion";
import type { Rng } from "./rng";

export interface Teller { name(id: string): string; time(at: number): string }

/** Picks a line that has not been used at this standup, as long as there is one left. */
export class Phrases {
  private used = new Set<string>();
  constructor(private rng: Rng) {}
  reset() { this.used.clear(); }
  pick(list: readonly string[], fill: Record<string, string> = {}): string {
    const open = list.filter((l) => !this.used.has(l));
    if (!open.length) for (const l of list) this.used.delete(l);
    const t = this.rng.pick(open.length ? open : list);
    this.used.add(t);
    const s = t.replace(/\{(\w+)\}/g, (_, k: string) => fill[k] ?? "");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}

const at = (r: RoomId) => (r === "terrace" ? "on the terrace" : r === "floor" ? "on the open floor" : `in the ${roomName(r).replace(/^CTO Cabin$/, "CTO's cabin").replace(/^(?!CTO|QA)(.*)$/, (m) => m.toLowerCase())}`);
export const place = at;
/** The name without "in the", for "went into the …". */
export const the = (r: RoomId) => at(r).replace(/^(in|on) /, "");

const WAS_IN = [
  "I was {at} around {t}.", "Around {t} I was {at} only.", "{t}? I was {at}, working on my ticket.", "I was {at} the whole time around {t}.",
  "My side is simple. {At}, around {t}.", "I was {at}. Head down, ticket open.", "See, at {t} I was {at}. You can check.", "{At}, from about {t0} to {t1}.",
  "I was stuck {at} with that ticket. This was around {t}.", "Me, I was {at}. Did not hear anything.", "At {t} I was {at}, cursing at a config file.",
  "I went {to} around {t0} and stayed there.", "Honestly, just {at}. Nothing exciting.", "I was {at}. I remember because the clock said {t}.",
];
/** Nobody works in a corridor. */
const PASSING = [
  "I was {at} around {t}, on my way to a ticket.", "Around {t} I was walking, {at}.", "Between two tickets. {At}, around {t}.", "{t}? Walking, {at}.",
  "I was just {at} at {t}. On the move.", "I was passing by, {at}. It was around {t}.",
];
const isPassage = (r: RoomId) => r === "north" || r === "south";
const WITH = [
  "{p} and I were both {at} around {t}.", "I was {at} with {p}.", "Ask {p}, we were {at} together.", "At {t} it was me and {p}, {at}.",
  "I was {at}, and {p} was right there.", "{p} can tell you. We were both {at}.", "Me and {p}, {at}, around {t}. That I am sure of.",
];
const SAW = [
  "I saw {p} {at} around {t}.", "{p} was {at} when I passed, about {t}.", "Around {t} {p} was {at}. I saw them myself.", "One thing. {p} was {at} at {t}.",
  "I am fairly sure I saw {p} {at}, near {t}.", "{p}, I saw you {at} around {t}.", "I passed {p} {at}. That was {t} or so.", "For the record, {p} was {at} around {t}.",
];
const NOTHING = [
  "Nothing from my side.", "I did not see anything, sorry.", "I was busy with my ticket. I saw nobody.", "I have nothing useful. Go ahead.", "No idea, honestly.",
  "I only saw my own screen, yaar.", "Nothing to add yet. I am listening.",
];
const SUSPECT: Record<Extract<Claim, { kind: "suspect" }>["why"], readonly string[]> = {
  "near-evidence": [
    "{p} was right there when it happened.", "I don't like it, but {p} was close by.", "{p} was the nearest person. Just saying.", "Who else was near? Only {p}.",
    "{p} was coming from that side.", "If I look at who was near, it is {p}.",
  ],
  "used-shaft": [
    "I saw {p} come out of the service shaft. Who even has the key?", "{p} went into the service shaft. I saw it with my own eyes.", "{p} used the shaft. Engineers don't have access to that.",
    "It is {p}. They climbed out of the shaft right in front of me.",
  ],
  contradiction: [
    "{p}'s story does not add up.", "What {p} said and what I know are two different things.", "{p} is not telling us the truth.", "Something is off in what {p} told us.", "{p}, that does not match at all.",
  ],
  alone: ["Nobody can confirm where {p} was.", "{p} was alone the whole time. No one saw them.", "Did anyone actually see {p}? I did not.", "{p} keeps going off alone."],
  gut: ["I have a feeling about {p}. No proof.", "{p} is too quiet today.", "Not sure, but {p} is behaving strangely.", "My gut says {p}.", "{p} has been odd since the shift started."],
};
const VOUCH: Record<Extract<Claim, { kind: "vouch" }>["why"], readonly string[]> = {
  together: ["Not {p}. I had them in front of me.", "{p} is fine. We were {at} around then.", "It cannot be {p}, I saw them {at}.", "Leave {p}. They were {at}, I saw them."],
  "fixed-outage": ["{p} fixed the outage. Why would a mole do that?", "{p} ran to fix it when things went down. I trust them."],
  gut: ["I don't think it is {p}.", "{p} is okay, I feel.", "I would not go for {p}."],
};

export const T = {
  found: ["I found {v}'s laptop {at}. The lock screen says {t}.", "{v} is locked out. Their laptop was {at}, locked at {t}.", "Quick sync, everyone. {v}'s laptop is {at}, access revoked at {t}.", "Bad news. {v}'s access is gone. {At}, around {t}."],
  foundMore: ["And {v} is locked out too.", "{v} is also not answering. Locked out."],
  bellPlain: ["I rang it. Can we just check where everybody was?", "I called this. Something is not right tonight.", "Two minutes, please. I want to compare notes."],
  bellReason: ["I rang the bell. It is about {p}.", "I called this because of {p}.", "Sorry to stop the work. We need to talk about {p}."],
  clashEyes: ["Wait. {p}, you said {the}. I saw you {at2} around {t}.", "That is not right. {p} was {at2} at {t}, not {at}.", "{p}, no. At {t} you were {at2}. I saw you.", "Hold on, {p} was {at2} around {t}. Not {at}."],
  clashLog: ["I read the badge log. It has {p} entering {the2} at {t}. You said {the}, {p}.", "Badge log says {p} went into {the2} at {t}. So why did you say {the}?", "The badge log does not agree with {p}. {The2}, {t}. It is there in black and white."],
  clashNoLog: ["{p} says {the}, but the badge log has no entry for them there.", "You need a badge for {the}. The log does not have {p} at all."],
  clashRoom: ["I was {at} myself around {t}. I never saw you, {p}.", "Strange. I was {at} too, and {p} was not there.", "{p}, I was sitting {at}. You were not."],
  clashOther: ["{q} said they saw {p} {at2}. But {p} says {the}. So who is right?", "{p} says {the}, {q} says {the2}. Both cannot be true.", "Those two stories do not fit, {p}. {q} saw you {at2}."],
  clashSaw: ["{p}, you say {q} was {at}. I had {q} in front of me, {at2}, at {t}.", "That cannot be. At {t} {q} was {at2}, not {at}. I saw them.", "{q} {at}? No, {p}. {q} was {at2} around {t}."],
  noBadge: ["I saw {p} {at}, but the badge log never let them in. How did they get there?", "{p} was {at} and there is no badge entry. Think about it."],
  commit: ["The bad commit came from {d}. {p} was sitting there at that time.", "Git log says the unsigned commit is from {d}. I saw {p} there."],
  denyRoom: ["That is not true, {p}. I was never {at}.", "{p}, what are you saying? I was not {at}.", "No. I was not {at}, {p}. You are mixing me up with somebody."],
  denyWith: ["{p}, we were not together. I did not see you {at}.", "No, {p}. I was not with you."],
  defend: ["Me? I was {at} around {t}.", "Arre, not me. I was {at} at {t}.", "You are wasting time on me. I was {at}, around {t}.", "Check it if you want. {At}, {t}.", "It is not me, {p}. I was {at}.", "Okay, that is unfair. Around {t} I was {at}."],
  defendWith: ["Not me. Ask {w}, we were both {at}.", "I was {at} with {w}. Leave me out of it.", "{w} saw me {at}. It is not me."],
  defendHere: ["Yes, I was {at}. I was doing my ticket there. That does not make me the mole.", "I was {at}, I am not hiding it. When I left, everything was fine.", "Yes, I was close by. So I should have seen something, and I did not."],
  defendPassing: ["Yes, I was {at}. I walked past, nothing more.", "I was {at}, I am not hiding it. Everybody uses that corridor.", "Yes, I came through there around {t}. I did not see anything."],
  counter: ["Funny that you are the one pushing this, {p}.", "And why are you in such a hurry to blame me, {p}?", "{p}, where were you, by the way?"],
  agree: ["That matches. I saw {p} {at}.", "True, {p} was {at}. I saw them.", "I can confirm that. {p} was {at}.", "Yes, {p} was there."],
  askWhere: ["{p}, where were you around {t}?", "{p}, you have not told us where you were.", "And you, {p}? Where were you at {t}?", "{p}, your turn. Where were you?"],
  askWho: ["{p}, did you see anybody near {the}?", "{p}, who did you see around {t}?"],
  noneSuspect: ["Nobody yet. I need more than a feeling.", "I don't have a name. Honestly.", "Not sure. It could be anyone right now."],
  about: ["About {p}? I have nothing against them.", "{p} seems okay to me so far.", "{p}? I have not seen anything bad."],
  aboutBad: ["{p}? Yes, I have a doubt there.", "Since you ask, {p} worries me."],
  noExplain: ["I have told you what I know. I was {at}.", "There is nothing to explain. I was {at} around {t}."],
  mind: ["Okay, I was not sure before. Now I think it is {p}.", "That changes it for me. {p}.", "Fine, you have convinced me. {p}."],
  cool: ["Okay, that helps. I am less worried about {p} now.", "Fine. {p} may be telling the truth."],
  final: ["I am voting {p}.", "My vote goes to {p}.", "I say {p}. Let us finish this.", "For me it is {p}."],
  skip: ["We don't have enough. I will skip.", "I am skipping this one. No proof.", "Let us not fire someone on a guess.", "Skip, and we watch each other more closely."],
  heard: ["Noted.", "Okay, let me think about that.", "Hmm. Good point."],
  coffee: ["This coffee tastes like the staging server.", "Is it even legal to be awake at this hour?", "If prod comes up before sunrise, I am sleeping till Tuesday.", "Who put the oat milk behind the router?", "My mother thinks I have a normal job.", "One more \"quick sync\" and I am moving to Coorg.",
    "The machine ate my token again.", "I told them not to deploy on a Friday.", "Chai is better. I said it.", "Did you see the dashboard? It is more red than green."],
  dark: ["Who switched off the lights?", "Ayyo, lights gone.", "Power cut? In this building?"],
  hot: ["The server room is cooking! Somebody get the other valve!", "Overheat! Go, go!", "I am going to the cooling unit. Somebody take the other one."],
  yours: ["All yours.", "Sit, sit. I was leaving.", "Take the desk, I will come back."],
} as const;

const fill = (tell: Teller, o: { p?: string; room?: RoomId; room2?: RoomId; t?: number; t0?: number; t1?: number; q?: string; w?: string; v?: string; d?: string }): Record<string, string> => {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const r = o.room ? at(o.room) : "there", r2 = o.room2 ? at(o.room2) : "somewhere else";
  return {
    p: o.p ? tell.name(o.p) : "", q: o.q ? tell.name(o.q) : "somebody", w: o.w ? tell.name(o.w) : "", v: o.v ?? "", d: o.d ?? "",
    at: r, At: cap(r), the: o.room ? the(o.room) : "there", to: o.room ? r.replace(/^(in|on) /, "to ") : "there", at2: r2, the2: o.room2 ? the(o.room2) : "somewhere else", The2: o.room2 ? cap(the(o.room2)) : "Somewhere else",
    t: o.t === undefined ? "then" : tell.time(o.t), t0: o.t0 === undefined ? "then" : tell.time(o.t0), t1: o.t1 === undefined ? "now" : tell.time(o.t1),
  };
};
export type FillIn = Parameters<typeof fill>[1];
export const phrase = (ph: Phrases, tell: Teller, list: readonly string[], o: FillIn = {}): string => ph.pick(list, fill(tell, o));

/** A plain sentence for a claim. Also used for people who only press the claim buttons. */
export function claimText(ph: Phrases, tell: Teller, c: Claim, about?: number, met?: RoomId): string {
  switch (c.kind) {
    case "was-in": return phrase(ph, tell, isPassage(c.room) ? PASSING : WAS_IN, { room: c.room, t: about ?? (c.from + c.to) / 2, t0: c.from, t1: c.to });
    case "with": return phrase(ph, tell, WITH, { p: c.personId, room: c.room, t: about ?? (c.from + c.to) / 2 });
    case "saw": return phrase(ph, tell, SAW, { p: c.personId, room: c.room, t: c.at });
    case "suspect": return phrase(ph, tell, SUSPECT[c.why], { p: c.personId });
    case "vouch": return phrase(ph, tell, c.why === "together" && !met ? VOUCH.gut : VOUCH[c.why], { p: c.personId, room: met });
    case "nothing": return phrase(ph, tell, NOTHING);
  }
}

/** Says out loud why a story does not hold, from the note behind it. */
export function clashText(ph: Phrases, tell: Teller, n: Note): string {
  const o: FillIn = { p: n.about, room: n.room, room2: n.other, t: n.when, q: n.by };
  switch (n.kind) {
    case "clash-eyes": return phrase(ph, tell, T.clashEyes, o);
    case "clash-log": return phrase(ph, tell, n.other ? T.clashLog : T.clashNoLog, o);
    case "clash-room": return phrase(ph, tell, T.clashRoom, o);
    case "clash-other": return n.by && n.other ? phrase(ph, tell, T.clashOther, o) : phrase(ph, tell, SUSPECT.contradiction, o);
    case "clash-saw": return phrase(ph, tell, T.clashSaw, o);
    case "no-badge": return phrase(ph, tell, T.noBadge, o);
    case "saw-shaft": return phrase(ph, tell, SUSPECT["used-shaft"], o);
    case "saw-revoke": return phrase(ph, tell, ["I saw it. {p} did it, right in front of me.", "It was {p}. I was standing there and watched it happen."], o);
    default: return phrase(ph, tell, SUSPECT.contradiction, o);
  }
}
