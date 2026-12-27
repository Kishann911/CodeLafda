import type { Challenge } from "../contract";
import { INTERN } from "./intern";
import { SENIOR } from "./senior";
import { STAFF } from "./staff";

export const CHALLENGES: Challenge[] = [...INTERN, ...SENIOR, ...STAFF];
const BY_ID = new Map(CHALLENGES.map((c) => [c.id, c]));
export const challengeById = (id: string | undefined): Challenge | undefined => (id ? BY_ID.get(id) : undefined);

/** The starter code with its broken line replaced, for `noCode` play. The options come without indentation. */
export function withLine(c: Challenge, option: string): string {
  const lines = c.starter.split("\n"), i = c.noCode.line;
  lines[i] = (/^\s*/.exec(lines[i])?.[0] ?? "") + option;
  return lines.join("\n");
}
