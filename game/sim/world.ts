/**
 * What a bot is given. This interface is the wall that keeps bots honest: it has nothing in it that a human in the same
 * seat could not know. Positions arrive only through `Percept`, which the match fills by line of sight, range and facing.
 */
import type { ActiveSabotage, BadgeEntry, Command, Commit, Difficulty, Evidence, Phase, Pose, Role, Settings, Status, Ticket } from "../contract";
import { DOORS, ROOMS, STATIONS, type Box, type RoomId, type Station } from "../map";

export interface PublicPerson { id: string; name: string; seat: number; status: Status /* as far as this person knows */ }
export interface SeenPerson { id: string; x: number; z: number; room: RoomId; pose: Pose; stationId?: string; distance: number }
export interface Percept { people: SeenPerson[]; evidence: Evidence[] }

/** A bot's own body. Read only for the bot: it acts through `World.act`, which goes through the same checks as a human's command. */
export interface Body {
  readonly id: string; readonly name: string; readonly seat: number; readonly role: Role; readonly status: Status;
  readonly x: number; readonly z: number; readonly yaw: number; readonly room: RoomId; readonly stationId?: string;
  readonly tickets: readonly Ticket[]; readonly bellsLeft: number; readonly revokeReadyAt: number; readonly sabotageReadyAt: number; readonly shaftReadyAt: number;
}

export interface World {
  readonly now: number; readonly phase: Phase; readonly night: number; readonly settings: Settings; readonly bellReadyAt: number;
  /** The release bar as everybody sees it. */
  readonly release: number;
  readonly sabotages: readonly ActiveSabotage[];
  /** Boxes of the doors of the room that was announced as locked. */
  readonly locked: readonly Box[];
  /** Fellow moles, only for a mole. */
  readonly fellows: readonly string[];
  people(): readonly PublicPerson[];
  nameOf(id: string): string;
  storyTime(at: number): string;
  /** Returns whether the match accepted it. */ act(c: Command): boolean;
  badgeLog(): readonly BadgeEntry[]; gitLog(): readonly Commit[];
}

export const STATION = new Map<string, Station>(STATIONS.map((s) => [s.id, s]));
export const SHAFTS = STATIONS.filter((s) => s.kind === "shaft");
export const COOLING = STATIONS.filter((s) => s.kind === "cooling");

/** Rooms that share a door or an archway. */
export const NEXT_TO: Record<RoomId, ReadonlySet<RoomId>> = Object.fromEntries(
  ROOMS.map((r) => [r.id, new Set(DOORS.filter((d) => d.a === r.id || d.b === r.id).map((d) => (d.a === r.id ? d.b : d.a)))]),
) as unknown as Record<RoomId, ReadonlySet<RoomId>>;
/** Rooms whose every way in is a real door, so that locking them means something. */
export const LOCKABLE: readonly RoomId[] = ROOMS.map((r) => r.id).filter((id) => { const d = DOORS.filter((q) => q.a === id || q.b === id); return d.length > 0 && d.every((q) => q.door); });
/** Rooms where a badge reader logs every way in, apart from the shafts. */
export const BADGED: ReadonlySet<RoomId> = new Set(ROOMS.map((r) => r.id).filter((id) => { const d = DOORS.filter((q) => q.a === id || q.b === id); return d.length > 0 && d.every((q) => q.badge); }));
export const isCorridor = (id: RoomId) => id === "north" || id === "south";

/** How sharp the bots are. Difficulty changes these numbers and nothing else: no bot ever gets extra information. */
export interface Skill {
  /** Chance per look to register somebody at the edge of attention. */ attention: number;
  /** Seconds of who-was-where that stay in memory. */ memory: number;
  /** How often a bot goes to read the badge log or the git log. */ audit: number;
  /** How well a mole bot lies: 0 says any room, 1 avoids what is easy to disprove, 2 also bends the truth as little as possible. */ lying: 0 | 1 | 2;
  /** Seconds a mole bot waits for a better moment before it takes a risk. */ patience: number;
  /** Chance that a bot is sure about a detail from its own memory. Otherwise it counts for much less. */ recall: number;
  /** How much proof bots want, against the standard. */ proof: number;
  /** How much of an old contradiction still counts at the next standup. */ keeps: number;
  /** How far a mere feeling about somebody can go, one way or the other. */ whim: number;
}
export const SKILL: Record<Difficulty, Skill> = {
  intern: { attention: 0.45, memory: 70, audit: 0.12, lying: 0, patience: 14, recall: 0.25, proof: 0.8, keeps: 0.6, whim: 50 },
  senior: { attention: 0.75, memory: 150, audit: 0.4, lying: 1, patience: 16, recall: 0.5, proof: 0.9, keeps: 0.8, whim: 36 },
  staff: { attention: 0.95, memory: 420, audit: 0.7, lying: 2, patience: 26, recall: 0.7, proof: 0.95, keeps: 0.95, whim: 28 },
};

/** Numbers that set the balance of a match. Found with `npm run simulate`, see the table in its output. */
export const BALANCE = {
  /** A small team loses people faster, so the mole has to wait longer there. Times `RULES.revokeCooldown`, by number of seats. */
  oneMole: { 5: 2.3, 6: 1.25, 7: 0.88, 8: 0.5, 9: 0.42, 10: 0.34 } as Record<number, number>,
  /** Two moles share the work. */
  twoMoles: { 7: 4.4, 8: 4.1, 9: 3, 10: 2.35 } as Record<number, number>,
  /** Better bots on both sides do not cancel out exactly. */
  level: { intern: 0.62, senior: 0.78, staff: 0.84 } as Record<Difficulty, number>,
  levelTwoMoles: { intern: 0.8, senior: 1, staff: 1.04 } as Record<Difficulty, number>,
  /** How much more careful a mole is right behind a glass wall. */
  glass: 0.2,
  /** How often a mole that can lie well claims to have seen somebody at the scene. */
  frame: 0.3,
  /** Seconds before a bot reacts to an overheat. */
  alarm: 19,
  /** How much more proof bots want for every person still in the building. */
  caution: { intern: 0.28, senior: 0.24, staff: 0.21 } as Record<Difficulty, number>,
  /** On top of that, for every person above six. */
  crowd: 0.25,
  cautionMax: 3.6,
  /** How long bots take for a ticket, against the times in `workTime`. One mole among many needs more of the night. */
  work: { 5: 0.86, 6: 0.93, 7: 0.96, 8: 1, 9: 1.03, 10: 1.06 } as Record<number, number>,
  workTwoMoles: 0.75,
};
