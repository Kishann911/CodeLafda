/** Makes sense of what people type at a standup: names, rooms, times and a handful of everyday sentences. */
import type { Claim } from "../contract";
import type { RoomId } from "../map";

export type Question = "where" | "who" | "suspect" | "explain";
export interface Parsed { claims: Claim[]; asks: { personId: string; question: Question; about?: string }[] }
export interface ParseContext {
  selfId: string; people: readonly { id: string; name: string }[];
  /** The stretch of time the standup is about. */ from: number; to: number;
  /** Turns a typed "3:20" (minutes after midnight) into the match clock. */ at(minutes: number): number | undefined;
}

const ROOM_WORDS: [RegExp, RoomId][] = [
  [/\bserver(?: ?room)?s?\b|\bracks?\b|\bdata ?cent(?:er|re)\b/, "server"], [/\bcontrol(?: ?room)?\b|\bnoc\b|\bcctv\b|\bcamera room\b/, "noc"], [/\bstandup room\b|\bmeeting room\b/, "standup"],
  [/\bcto\b|\bcabin\b/, "cabin"], [/\bpantry\b|\bcoffee\b|\bkitchen\b|\bchai\b/, "pantry"], [/\bnorth(?: corridor)?\b/, "north"], [/\bsouth(?: corridor)?\b/, "south"],
  [/\belectrical(?: room)?\b|\bpower room\b|\bbreakers?\b|\bgenerator\b/, "power"], [/\bqa(?: lab)?\b|\btest lab\b/, "qa"], [/\barchives?\b|\bstore ?room\b/, "archive"],
  [/\blounge\b|\barcade\b|\btable tennis\b|\btt table\b/, "lounge"], [/\blift(?: lobby)?\b|\blobby\b|\breception\b/, "lobby"], [/\bdesign(?: studio)?\b|\bstudio\b/, "studio"], [/\bterrace\b|\bbalcony\b|\broof\b/, "terrace"],
  [/\bopen floor\b|\bmain floor\b|\bfloor\b|\bat my desk\b|\bmy desk\b|\bdesks\b/, "floor"],
];

/** At most one letter wrong, for names typed in a hurry. */
function close(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}

const COMMON = new Set(["the", "was", "saw", "with", "and", "not", "you", "who", "where", "room", "near", "then", "that", "this", "they", "vote", "skip", "safe", "from", "there", "were", "have", "just", "mole", "sure", "lying"]);

function names(words: readonly string[], ctx: ParseContext): { id: string; at: number }[] {
  const out: { id: string; at: number }[] = [];
  words.forEach((w, at) => {
    if (w.length < 2) return;
    const full = ctx.people.map((p) => ({ id: p.id, parts: p.name.toLowerCase().split(/\s+/) }));
    const hit = full.find((p) => p.parts.includes(w)) ?? (COMMON.has(w) ? undefined : full.find((p) => close(p.parts[0], w)) ?? (() => { const m = w.length >= 3 ? full.filter((p) => p.parts[0].startsWith(w)) : []; return m.length === 1 ? m[0] : undefined; })());
    if (hit && !out.some((o) => o.id === hit.id)) out.push({ id: hit.id, at });
  });
  return out;
}

export function parseText(text: string, ctx: ParseContext): Parsed {
  const out: Parsed = { claims: [], asks: [] };
  if (typeof text !== "string") return out;
  const add = (c: Claim) => { if (out.claims.length < 3 && !out.claims.some((o) => JSON.stringify(o) === JSON.stringify(c))) out.claims.push(c); };
  let lastRoom: RoomId | undefined;
  for (const raw of text.toLowerCase().slice(0, 240).split(/(?<=[?!.;\n])\s+|\s+but\s+|,\s+(?=i |it|and|he|she|they)/)) {
    const s = raw.replace(/['’`]s\b/g, " is").replace(/['’`]/g, "").trim();
    if (!s) continue;
    const words = s.replace(/[^\p{L}\p{N}: ]/gu, " ").split(/\s+/).filter(Boolean);
    const who = names(words, ctx), others = who.filter((w) => w.id !== ctx.selfId), first = others[0]?.id;
    const room = ROOM_WORDS.find(([re]) => re.test(s))?.[1];
    if (room) lastRoom = room;
    const clock = /\b(0?[2-6])[:. ]([0-5]\d)\b/.exec(s), when = clock ? ctx.at(Number(clock[1]) * 60 + Number(clock[2])) : undefined;
    const from = when === undefined ? ctx.from : when - 10, to = when === undefined ? ctx.to : when + 10, mid = when ?? (ctx.from + ctx.to) / 2;
    const no = /\b(not|isnt|wasnt|never|cant be|cannot be|dont think|no way)\b/.test(s);
    const question = s.includes("?") || /^(where|who|why|what|did|do|are|were)\b/.test(s) || /\bwhere (were|was|are) (you|u)\b/.test(s);
    if (question && first) {
      if (/\bwhere\b|\bwhich room\b|\blocation\b/.test(s)) { out.asks.push({ personId: first, question: "where" }); continue; }
      if (/\bwho\b.*\b(see|saw|seen)\b|\bsee (anyone|anybody|someone)\b|\bsaw (anyone|anybody)\b/.test(s)) { out.asks.push({ personId: first, question: "who" }); continue; }
      if (/\bwho\b|\bsuspect\b|\bthink\b/.test(s)) { out.asks.push({ personId: first, question: "suspect", about: others[1]?.id }); continue; }
      if (/\bwhy\b|\bexplain\b|\bwhat were you\b|\bwhat (are|r) you\b/.test(s)) { out.asks.push({ personId: first, question: "explain" }); continue; }
    }
    if (question && /\bwhere (were|was|is) every(one|body)\b/.test(s)) continue;
    if (/\b(shaft|vent|duct)(s|ed)?\b/.test(s) && first && !no) { add({ kind: "suspect", personId: first, why: "used-shaft" }); if (room) add({ kind: "saw", personId: first, room, at: mid }); continue; }
    if (first && /\b(i|we)\b.*\bwith\b|\bwith me\b|\btogether\b|\bboth (in|on|at)\b|\bme and\b/.test(s) && !no) {
      if (room) add({ kind: "with", personId: first, room, from, to }); else add({ kind: "vouch", personId: first, why: "together" });
      continue;
    }
    if (first && room && /\b(saw|seen|noticed|spotted|passed|was|were|is|went|going|coming|left|leaving|entered|entering|near)\b/.test(s) && !/^i (was|am|went)\b/.test(s)) { if (!no) add({ kind: "saw", personId: first, room, at: mid }); continue; }
    if (first && (no || /\b(safe|clear|cleared|clean|innocent|fine|okay|ok|trust|vouch)\b/.test(s)) && !/\b(not|dont) (safe|clear|clean|innocent|fine|trust|ok|okay)\b/.test(s)) { add({ kind: "vouch", personId: first, why: "gut" }); continue; }
    if (first && /\b(lying|lied|liar|lies|contradict\w*|doesnt add up|does not add up|badge log|log says|not true)\b/.test(s)) { add({ kind: "suspect", personId: first, why: "contradiction" }); continue; }
    if (first && /\b(near|close|next to|standing over|beside)\b/.test(s)) { add({ kind: "suspect", personId: first, why: "near-evidence" }); continue; }
    if (first && /\b(alone|nobody saw|no one saw)\b/.test(s)) { add({ kind: "suspect", personId: first, why: "alone" }); continue; }
    if (first && (/\b(its|it is|it was|mole|sus|suspicious|suspect|vote|fire|guilty|definitely|blame|dont trust|not safe|culprit|imposter|impostor)\b/.test(s) || words.length === 1)) { add({ kind: "suspect", personId: first, why: "gut" }); continue; }
    if (!first && /\b(i|me|my)\b/.test(s) && (room ?? (/\bthere\b/.test(s) ? lastRoom : undefined)) && !no && !question) { add({ kind: "was-in", room: (room ?? lastRoom)!, from, to }); continue; }
    if (room && words.length <= 4 && !first && !question) { add({ kind: "was-in", room, from, to }); continue; }
    if (/\b(nothing|no idea|dont know|didnt see|did not see|dunno|nobody)\b/.test(s) && !first) add({ kind: "nothing" });
  }
  return out;
}
