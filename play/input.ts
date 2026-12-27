/** Turns keys, mouse, touch and a gamepad into one steady stream of intentions. */
import { actionOf, deadZone, heading, type Action, type Keys } from "./controls";

export interface Tuning { keys: Keys; sensitivity: number; invertY: boolean }
const PAD: Record<number, Action> = { 0: "use", 2: "revoke", 3: "sabotage", 4: "torch", 8: "map", 9: "phone", 10: "run" };

export class Input {
  readonly held = new Set<Action>(); /** From the on-screen stick, -1 to 1. */ stick = { x: 0, y: 0 }; runTouch = false;
  private look = { x: 0, y: 0 }; private pad = { x: 0, y: 0, run: false }; private padDown = new Set<number>(); private dragging: number | null = null; private last = { x: 0, y: 0 }; private off: (() => void)[] = [];
  /** Whether keys belong to the walk. False while something is being typed or a panel is open. */ walking = false;
  constructor(private el: HTMLElement, private tuning: () => Tuning, private on: { action(a: Action): void; escape(): void; lock(on: boolean): void; pad(): void }) {
    const add = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    add(window, "keydown", (e) => {
      const t = e.target as HTMLElement | null; if (t?.closest?.("input, textarea, select, [contenteditable=true], [role=slider]")) return;
      if (e.code === "Escape") { this.on.escape(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return; const a = actionOf(e.code, this.tuning().keys); if (!a) return;
      // Buttons that have the focus keep Tab for themselves unless the walk is on
      if (!this.walking && a !== "map" && a !== "phone") return; if (!this.walking && e.code === "Tab") return;
      e.preventDefault(); if (e.repeat) return; this.held.add(a); this.on.action(a);
    });
    add(window, "keyup", (e) => { const a = actionOf(e.code, this.tuning().keys); if (a) this.held.delete(a); }); add(window, "blur", () => this.release());
    add(document, "pointerlockchange" as keyof WindowEventMap, () => { this.on.lock(this.locked); if (!this.locked) this.dragging = null; });
    add(window, "mousemove", (e) => { if (this.locked) this.turn(e.movementX, e.movementY, 0.0022); });
    // Without a locked pointer, dragging looks around. Fingers do the same, with the stick handled elsewhere.
    add(el, "pointerdown", (e) => { if (!this.walking || this.dragging !== null) return; if (e.pointerType === "mouse") { if (e.button === 0) this.lock(); } this.dragging = e.pointerId; this.last = { x: e.clientX, y: e.clientY }; });
    add(window, "pointermove", (e) => { if (e.pointerId !== this.dragging || this.locked) return; this.turn(e.clientX - this.last.x, e.clientY - this.last.y, e.pointerType === "mouse" ? 0.0034 : 0.0056); this.last = { x: e.clientX, y: e.clientY }; });
    const up = (e: PointerEvent) => { if (e.pointerId === this.dragging) this.dragging = null; }; add(window, "pointerup", up); add(window, "pointercancel", up);
  }
  get locked() { return document.pointerLockElement === this.el; }
  /** Asks for the mouse. Browsers may say no, and then dragging still works. */
  lock() { if (this.locked || typeof this.el.requestPointerLock !== "function" || matchMedia("(pointer: coarse)").matches) return; try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* not allowed right now */ } }
  unlock() { if (this.locked) document.exitPointerLock(); }
  /** From the on-screen stick and the run button. */
  thumb(x: number, y: number) { this.stick = { x, y }; }
  runBy(on: boolean) { this.runTouch = on; }
  release() { this.held.clear(); this.stick = { x: 0, y: 0 }; this.dragging = null; }
  private turn(dx: number, dy: number, k: number) { const s = this.tuning(); this.look.x -= dx * k * s.sensitivity; this.look.y -= dy * k * s.sensitivity * (s.invertY ? -1 : 1); }
  /** How far the view should turn since the last call. */
  takeLook(dt: number): { x: number; y: number } {
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [], g = [...pads].find((p) => p?.connected && p.mapping === "standard");
    if (g) {
      const m = deadZone(g.axes[0] ?? 0, g.axes[1] ?? 0), l = deadZone(g.axes[2] ?? 0, g.axes[3] ?? 0), s = this.tuning(); this.pad = { x: m.x, y: -m.y, run: !!g.buttons[10]?.pressed || !!g.buttons[7]?.pressed }; this.look.x -= l.x * Math.abs(l.x) * 3.4 * dt * s.sensitivity; this.look.y -= l.y * Math.abs(l.y) * 2.2 * dt * s.sensitivity * (s.invertY ? -1 : 1); if (m.x || m.y || l.x || l.y) this.on.pad();
      g.buttons.forEach((b, i) => { if (b.pressed && !this.padDown.has(i)) { this.padDown.add(i); if (i === 1) this.on.escape(); else if (PAD[i] && this.walking) this.on.action(PAD[i]); } else if (!b.pressed) this.padDown.delete(i); });
    } else this.pad = { x: 0, y: 0, run: false };
    const out = this.look; this.look = { x: 0, y: 0 }; return out;
  }
  /** Direction to walk, x to the right and y forward. */
  get move(): { x: number; y: number; run: boolean } {
    if (!this.walking) return { x: 0, y: 0, run: false }; const k = heading(this.held), x = k.x + this.stick.x + this.pad.x, y = k.y + this.stick.y + this.pad.y, l = Math.hypot(x, y), s = l > 1 ? 1 / l : 1;
    return { x: x * s, y: y * s, run: this.held.has("run") || this.runTouch || this.pad.run };
  }
  dispose() { this.unlock(); for (const f of this.off) f(); this.off = []; }
}
