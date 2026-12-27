/** A small seeded generator (mulberry32). Everything random in a match comes from one of these, so a seed replays exactly. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = (Number.isFinite(seed) ? Math.floor(seed) : 1) >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[this.int(list.length)]; }
  shuffle<T>(list: readonly T[]): T[] {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = this.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  /** Picks an entry with a chance in proportion to its weight. Undefined when every weight is zero. */
  weighted<T>(list: readonly T[], weight: (item: T) => number): T | undefined {
    let total = 0;
    const w = list.map((x) => { const v = Math.max(0, weight(x)); total += v; return v; });
    if (total <= 0) return undefined;
    let r = this.next() * total;
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }
  /** A new independent stream, so that one bot's choices do not shift another's. */
  fork(): Rng { return new Rng(Math.floor(this.next() * 4294967296)); }
}
