/** The story clock: 02:47 when the shift starts, 06:00 when the sale opens. Standups do not move it. */
const START = 2 * 60 + 47, END = 6 * 60;

/** `shifts` are the stretches of free play so far, on the match clock (`Snapshot.shifts`). The last one may still be open. */
export type Shifts = readonly (readonly [from: number, to: number | null])[];

export function shiftSeconds(at: number, shifts: Shifts): number {
  let total = 0;
  for (const [from, to] of shifts) if (at > from) total += Math.min(at, to ?? at) - from;
  return total;
}
/** Minutes after midnight for a moment on the match clock. */
export const storyMinutes = (at: number, shifts: Shifts, matchMinutes: number): number => START + Math.min(1, shiftSeconds(at, shifts) / (matchMinutes * 60)) * (END - START);
/** "03:20" for a moment on the match clock, as shown in the badge log, the git log and the standup. */
export function storyTime(at: number, shifts: Shifts, matchMinutes: number): string {
  const m = Math.floor(storyMinutes(at, shifts, matchMinutes));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
/** The other way round: the match-clock second for a time somebody typed, or undefined when it has not happened. */
export function fromStory(minutes: number, shifts: Shifts, matchMinutes: number): number | undefined {
  let left = ((minutes - START) / (END - START)) * matchMinutes * 60;
  if (left < 0 || !shifts.length) return undefined;
  for (const [from, to] of shifts) { const len = to === null ? Infinity : to - from; if (left <= len) return from + left; left -= len; }
  return undefined;
}
