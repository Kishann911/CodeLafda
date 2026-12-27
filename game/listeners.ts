/** A set of listeners. One that throws must not stop the others, or the match. */
export class Listeners<A extends unknown[]> {
  private all = new Set<(...a: A) => void>();
  add(f: (...a: A) => void): () => void { this.all.add(f); return () => { this.all.delete(f); }; }
  tell(...a: A): void { for (const f of [...this.all]) try { f(...a); } catch (e) { console.error(e); } }
  clear(): void { this.all.clear(); }
}
