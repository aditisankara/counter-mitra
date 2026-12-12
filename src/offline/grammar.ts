// The sentences people say, built from the shop's own list, so a new item is
// understood as soon as it is added. See phrases.ts for the sentences themselves.

interface Node { next: Map<string, Node>; end?: boolean }
const node = (): Node => ({ next: new Map() });

function add(root: Node, text: string): void {
  let n = root;
  for (const ch of `▁${text.trim().replace(/\s+/g, "▁")}`) {
    let m = n.next.get(ch);
    if (!m) n.next.set(ch, (m = node()));
    n = m;
  }
  n.end = true;
}

/** One slot in a sentence: what can be said there, and which slots may follow. */
export interface Part { words: string[]; then: number[]; /** The sentence may stop here. */ end?: boolean }
export interface SentenceShape { parts: Part[]; start: number[] }

/** Every place in the sentence we could be at. */
export type GrammarState = { part: number; at: Node }[];

/** The model's pieces of text, arranged by letter. */
export interface Pieces { next: Map<string, Pieces>; id?: number }

export function arrangePieces(vocab: string[]): Pieces {
  const root: Pieces = { next: new Map() };
  vocab.forEach((p, id) => {
    if (!p || (p.startsWith("<") && p.endsWith(">"))) return;
    let n = root;
    for (const ch of p) {
      let m = n.next.get(ch);
      if (!m) n.next.set(ch, (m = { next: new Map() }));
      n = m;
    }
    n.id = id;
  });
  return root;
}

export class Grammar {
  readonly start: GrammarState;
  private readonly roots: Node[];

  constructor(private readonly pieces: Pieces, private readonly shape: SentenceShape) {
    this.roots = shape.parts.map((p) => { const r = node(); p.words.forEach((t) => t.trim() && add(r, t)); return r; });
    // The model marks the start of every word except the first.
    this.start = this.letter(shape.start.map((part) => ({ part, at: this.roots[part] })), "▁");
  }

  canEnd(state: GrammarState): boolean {
    return state.some((s) => this.shape.parts[s.part].end && s.at.end);
  }

  private letter(state: GrammarState, ch: string): GrammarState {
    const out: GrammarState = [];
    for (const { part, at } of state) {
      const n = at.next.get(ch);
      if (n) out.push({ part, at: n });
      if (!at.end) continue;
      for (const q of this.shape.parts[part].then) {
        const m = this.roots[q].next.get(ch);
        if (m) out.push({ part: q, at: m });
      }
    }
    return out;
  }

  /** Every piece that can come next, and where it leads. */
  next(state: GrammarState, emit: (id: number, state: GrammarState) => void): void {
    const walk = (p: Pieces, s: GrammarState) => {
      for (const [ch, q] of p.next) {
        const t = this.letter(s, ch);
        if (!t.length) continue;
        if (q.id !== undefined) emit(q.id, t);
        walk(q, t);
      }
    };
    walk(this.pieces, state);
  }
}
