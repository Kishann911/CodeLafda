/**
 * What the simulation and the client agree on. The simulation (`game/sim`) owns the truth and never imports anything
 * from the browser, so the same code runs in a Web Worker for solo play and in the room server for online play.
 */
import type { RoomId, StationKind } from "./map";

export type Role = "engineer" | "mole";
export type Phase =
  | "lobby"      // waiting for people (online only)
  | "briefing"   // roles are shown, nobody can move
  | "shift"      // free movement
  | "standup"    // everyone at the table, talking
  | "vote"
  | "verdict"    // who is escorted to the lift
  | "over";

/** active: working. lockedOut: access revoked by the mole. fired: voted out. Both of the latter keep playing as "remote". */
export type Status = "active" | "lockedOut" | "fired";
export type Pose = "idle" | "walk" | "run" | "type" | "use" | "sit" | "talk";
export type Difficulty = "intern" | "senior" | "staff";

export interface Look { skin: number; hair: number; hairStyle: number; top: number; bottom: number; build: number; glasses: boolean }

export interface PersonView {
  id: string; name: string; seat: number; look: Look; color: string; bot: boolean; connected: boolean;
  x: number; z: number; yaw: number; pose: Pose; status: Status; stationId?: string;
  /** Only filled in for yourself, for fellow moles, for fired people, and for everyone once the match is over. */
  role?: Role;
  /** ADDED by sim: true when you cannot see this person now. x and z are then far off the floor: do not draw them, and jump (do not glide) when it clears. */
  hidden?: boolean;
  /** ADDED by sim: lobby only. */
  ready?: boolean;
}

export type TicketKind = Extract<StationKind, "terminal" | "patch" | "rackboot" | "logs" | "dial">;
export interface Ticket {
  id: string; kind: TicketKind; stationId: string; title: string; done: boolean;
  /** For terminal tickets: which challenge to open. For the others: a seed, so that the puzzle is the same after a reload. */
  challengeId?: string; seed: number;
}

export type SabotageKind = "blackout" | "overheat" | "doors" | "badcommit" | "wifi";
export interface ActiveSabotage {
  kind: SabotageKind; endsAt?: number; /** overheat: the match is lost at `endsAt` */ room?: RoomId;
  /** Stations that fix it, and who is holding each one now (overheat needs both held at once). */
  fix?: { stationId: string; heldBy?: string }[];
}

/** A laptop left where somebody was locked out. Reporting it calls a standup. */
export interface Evidence { id: string; victimId: string; x: number; z: number; room: RoomId; at: number }
export interface BadgeEntry { at: number; room: RoomId; personId: string }
/** `authorId` is missing on an unsigned commit: that is the mole reopening a ticket. The desk it came from is still recorded. */
export interface Commit { at: number; hash: string; message: string; stationId: string; authorId?: string }

export type Claim =
  | { kind: "was-in"; room: RoomId; from: number; to: number }
  | { kind: "saw"; personId: string; room: RoomId; at: number }
  | { kind: "with"; personId: string; room: RoomId; from: number; to: number }
  | { kind: "suspect"; personId: string; why: "near-evidence" | "used-shaft" | "contradiction" | "alone" | "gut" }
  | { kind: "vouch"; personId: string; why: "together" | "fixed-outage" | "gut" }
  | { kind: "nothing" };
/** Something said at a standup. `text` is what people read, `claim` is what it means, so that anyone can compare it with the logs. */
export interface Line { id: string; at: number; speakerId: string; text: string; claim?: Claim; /** set when it answers somebody */ toId?: string }

export interface Meeting {
  reason: "evidence" | "bell"; callerId: string; evidenceRoom?: RoomId; victimIds: string[];
  endsAt: number; lines: Line[];
  voted: string[];                        // who has voted, not for whom
  votes?: Record<string, string | null>;  // shown at the verdict. null is a skip
  firedId?: string | null;                // set at the verdict
  firedRole?: Role;
  /** ADDED by sim: when the reported person was locked out, as shown on their laptop's lock screen. */
  evidenceAt?: number;
  /** ADDED by sim: who has pressed "ready to vote" (`ready` during a standup). When every connected human has, the talking ends early. */
  readyIds?: string[];
}

export interface Settings {
  seats: number;        // 5 to 10, bots fill the empty ones
  moles: 1 | 2;
  difficulty: Difficulty; /** how hard the code tickets are and how sharp the bots are */
  matchMinutes: number; // shift time until dawn, standups not counted
  /** true: code tickets are "find the broken line" choices instead of writing code, for people who do not program. */
  noCode: boolean;
  rolePreference?: Role; // solo only
}
export const DEFAULT_SETTINGS: Settings = { seats: 8, moles: 1, difficulty: "senior", matchMinutes: 12, noCode: false };

/** Everything one person is allowed to know, sent about 12 times a second. All times are seconds on the match clock. */
export interface Snapshot {
  now: number; phase: Phase; phaseEndsAt?: number;
  /** ADDED by sim: solo only, true while paused. */
  paused?: boolean;
  /** ADDED by sim: stretches of free play so far. Pass to `storyTime(at, shifts, matchMinutes)` in `game/sim/clock.ts` to turn any time into "03:20". */
  shifts: [from: number, to: number | null][];
  /** 0 at 02:47, 1 at 06:00 when the sale opens. If it reaches 1 before the release is ready, the mole wins. */
  night: number;
  selfId: string; hostId?: string; settings: Settings;
  people: PersonView[]; // positions of people you could not see are still sent; the client only draws them
  tickets: Ticket[];    // yours. A mole gets a believable fake list
  release: number;      // 0 to 1, tickets closed by the whole team. Frozen on screen during "wifi"
  sabotages: ActiveSabotage[];
  evidence: Evidence[];
  meeting?: Meeting;
  me: {
    role: Role; status: Status; bellReadyAt: number; bellsLeft: number;
    revokeReadyAt?: number; revokeTargetId?: string; // mole: who is in reach now
    sabotageReadyAt?: number; shaftReady?: boolean;
    canReport?: string;                              // evidence in reach
  };
  winner?: { side: Role; why: "release" | "moles-found" | "dawn" | "outnumbered" | "overheat"; };
  /** After the match: what really happened, for the replay on the final screen. */
  truth?: { roles: Record<string, Role>; timeline: { at: number; text: string; personId?: string; x?: number; z?: number }[]; paths: Record<string, [t: number, x: number, z: number][]> };
}

/** One-off things to show or play a sound for. */
export type GameEvent =
  | { type: "phase"; phase: Phase }
  | { type: "ticket-done"; ticketId: string; mine: boolean }
  | { type: "revoked"; victimId: string; byMe: boolean }      // sent only to the victim and the moles
  | { type: "sabotage"; kind: SabotageKind; room?: RoomId } | { type: "sabotage-over"; kind: SabotageKind }
  | { type: "door"; doorId: string; open: boolean; denied?: boolean }
  | { type: "shaft"; personId: string; fromId: string; toId: string } // only to people who could see it
  | { type: "line"; line: Line }
  | { type: "chat"; fromId: string; text: string; remote: boolean }
  | { type: "correction"; x: number; z: number }              // the server refused your position: go here
  | { type: "notice"; text: string };

export type Command =
  | { type: "move"; x: number; z: number; yaw: number; pose: Pose } // up to 15 a second
  | { type: "use"; stationId: string }                      // start using a station
  | { type: "leave" }                                       // stop using it
  | { type: "solve"; ticketId: string; code?: string }      // the client has checked the answer
  | { type: "hold"; stationId: string; on: boolean }        // cooling
  | { type: "fix"; stationId: string }                      // breaker
  | { type: "report"; evidenceId: string } | { type: "bell" }
  | { type: "revoke"; targetId: string }
  | { type: "sabotage"; kind: SabotageKind; room?: RoomId; commitTicketId?: string }
  | { type: "shaft"; toId: string }
  | { type: "say"; claim?: Claim; text?: string }           // at a standup: a structured claim, free text, or both
  | { type: "ask"; personId: string; question: "where" | "who" | "suspect" | "explain"; about?: string }
  | { type: "vote"; targetId: string | null }
  | { type: "ready"; ready: boolean } | { type: "settings"; settings: Partial<Settings> } | { type: "start" } | { type: "kick"; personId: string } | { type: "again" }
  | { type: "pause"; paused: boolean };                     // solo only

export type LinkState = "connecting" | "open" | "reconnecting" | "closed";
/** The client talks to this and does not care whether the match is local or online. */
export interface Session {
  readonly kind: "solo" | "online"; readonly selfId: string; readonly link: LinkState;
  send(c: Command): void;
  onSnapshot(f: (s: Snapshot) => void): () => void;
  onEvent(f: (e: GameEvent) => void): () => void;
  onLink(f: (l: LinkState, why?: string) => void): () => void;
  badgeLog(): Promise<BadgeEntry[]>; gitLog(): Promise<Commit[]>; // resolves with nothing when you are not at the station
  close(): void;
}
// Provided by the simulation side, in `game/session.ts`:
//   startSolo(o: { name: string; look: Look; settings: Settings; seed?: number }): Session
//   joinRoom(o: { room: string; name: string; look: Look; host: string }): Session

export interface Challenge {
  id: string; title: string; service: string; difficulty: Difficulty; file: string;
  /** Two short sentences: what users see going wrong, and what the function should do. */
  story: string;
  starter: string; solution: string; hint: string;
  entry: string; // name of the function under test
  tests: { args: unknown[]; expect: unknown; label: string; hidden?: boolean }[];
  /** For `noCode`: the 0-based broken line in `starter`, and three replacements, the first being right (shuffle before showing). */
  noCode: { line: number; options: [string, string, string]; why: string };
}
export interface TestResult { label: string; ok: boolean; expected: string; got: string; hidden?: boolean }
export interface RunResult { ok: boolean; results: TestResult[]; error?: { message: string; line?: number }; logs: string[]; ms: number }
// Provided in `game/challenges/index.ts`: CHALLENGES: Challenge[], and in `game/challenges/run.ts`:
//   runChallenge(c: Challenge, code: string): Promise<RunResult>   (Web Worker, killed after 2 s, no network or DOM)

export const RULES = {
  tick: 1 / 12, walk: 2.6, run: 4.2, reach: 1.6, revokeReach: 1.7, revokeCooldown: 28, sabotageCooldown: 32,
  overheatSeconds: 55, doorSeconds: 12, wifiSeconds: 22, blackoutSight: 3.5, sight: 16,
  briefingSeconds: 7, standupSeconds: 75, voteSeconds: 25, verdictSeconds: 8, bellCooldown: 25, bellsEach: 1,
  ticketsEach: 5, codeTicketsEach: 2,
} as const;
