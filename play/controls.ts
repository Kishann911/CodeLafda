/** Which key does what. */
export const ACTIONS = ["forward", "back", "left", "right", "run", "use", "torch", "map", "phone", "chat", "revoke", "sabotage"] as const;
export type Action = (typeof ACTIONS)[number];
export type Keys = Record<Action, string>;

export const DEFAULT_KEYS: Keys = {
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", run: "ShiftLeft", use: "KeyE",
  torch: "KeyF", map: "KeyM", phone: "Tab", chat: "KeyT", revoke: "KeyQ", sabotage: "KeyR",
};
export const ACTION_NAMES: Record<Action, string> = {
  forward: "Walk forward", back: "Walk back", left: "Step left", right: "Step right", run: "Run", use: "Use what is in front of you",
  torch: "Phone torch", map: "Floor map", phone: "Look at your phone", chat: "Say something", revoke: "Revoke access (mole)", sabotage: "Sabotage (mole)",
};
/** Arrow keys always walk too, whatever has been changed. */
const ALSO: Record<string, Action> = { ArrowUp: "forward", ArrowDown: "back", ArrowLeft: "left", ArrowRight: "right", ShiftRight: "run" };
const TAKEN = new Set(["Escape", "MetaLeft", "MetaRight", "F5", "F11", "F12"]);

export function actionOf(code: string, keys: Keys): Action | undefined { return ACTIONS.find((a) => keys[a] === code) ?? ALSO[code]; }
/** Gives a key to an action. If another action had it, the two swap, so nothing is ever left without a key. */
export function rebind(keys: Keys, action: Action, code: string): Keys {
  if (TAKEN.has(code) || !code) return keys;
  const other = ACTIONS.find((a) => keys[a] === code), next = { ...keys, [action]: code };
  if (other && other !== action) next[other] = keys[action];
  return next;
}
export function cleanKeys(v: unknown): Keys {
  let out = { ...DEFAULT_KEYS };
  if (v && typeof v === "object") for (const a of ACTIONS) { const c = (v as Record<string, unknown>)[a]; if (typeof c === "string" && /^[A-Za-z0-9]{2,20}$/.test(c)) out = rebind(out, a, c); }
  return out;
}
const NAMES: Record<string, string> = { ShiftLeft: "Shift", ShiftRight: "Right Shift", ControlLeft: "Ctrl", ControlRight: "Right Ctrl", AltLeft: "Alt", AltRight: "Right Alt", Space: "Space", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" };
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^Key|^Digit/, "").replace(/^Numpad/, "Num ");

/** Walking direction from the keys held down: x to the right, y forward, never longer than 1. */
export function heading(held: ReadonlySet<Action>): { x: number; y: number } {
  const x = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0), y = (held.has("forward") ? 1 : 0) - (held.has("back") ? 1 : 0), l = Math.hypot(x, y);
  return l > 1 ? { x: x / l, y: y / l } : { x, y };
}
/** A stick with a dead zone in the middle, rescaled so that it starts from zero at its edge. */
export function deadZone(x: number, y: number, dead = 0.16): { x: number; y: number } { const l = Math.hypot(x, y); if (l <= dead) return { x: 0, y: 0 }; const k = Math.min(1, (l - dead) / (1 - dead)) / l; return { x: x * k, y: y * k }; }
