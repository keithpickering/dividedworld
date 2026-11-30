/**
 * Text layers: what an effect draws over runs of a post's own words, by offset into the post's visible text
 * (engine/bbcode/visible.ts). An effect wraps the post's words (`CardUi.Effect`'s `children`), and the BBCode renderer inside
 * them reads the layers above it, so a card that works on words (an instance's phrase matcher) lays its runs where its rules
 * found them, and the server and the screens agree on where a word is because both read the same walk.
 *
 * Three kinds of run:
 * - **replace**: the run's words are drawn by `render` once, at the run's start, and the renderer draws none of them itself,
 *   even across formatting (half bold, half not). `render` is given the run's plain text.
 * - **wrap**: each piece of the run that lies in one text node is drawn by `render` in place, inside its own formatting, and given
 *   that piece's text. Nothing is skipped.
 *
 * A wrap run may also carry a **trail**: something drawn once, right after the last piece of the run that is drawn, inside that piece's
 * formatting, so it sits in the line as the run's words do (an instance's card uses it to leave room after a stretch of words). It is
 * drawn only where the run's own end is drawn; a run whose end lies under a higher run has none, unless it **stands** (`stands: true`):
 * then its trail is drawn at its end (clamped to the text) whatever run is drawn there, cutting a higher wrap run's piece in two or
 * following what a higher replace run draws. Standing trails at one offset go by `z` ascending, then list order; the run on top's own
 * ordinary trail at that offset comes first, and a run that stands draws its trail once, by this rule.
 *
 * - **mark**: no words at all. It is zero-width at `start` (`end` equals `start`), and its `render` draws an empty inline element at that offset,
 *   inside the piece of text that holds it (so a bold word is split around it, inside the bold), whatever run covers the offset: a replace run's
 *   words and a wrap run's pieces are drawn as they were and by the same run. At an offset where a run draws a standing trail, the mark comes after
 *   it. Marks at one offset go by `z` ascending, then list order. An instance's placed marks (graffiti) use it to find where a word is on this
 *   screen. `stretchesOf` ignores marks, since they draw none of the words. A mark's `render` must return an empty element that is `aria-hidden` (an empty `span`
 *   with `aria-hidden="true"`): it sits inside the post's words, which a screen reader reads as they are, so it must add no text, name or role to them.
 *
 * Where runs overlap, a replace run wins over a wrap run, and of two of a kind the one with the higher `z` wins; the lower one is
 * drawn only where it is not covered, each uncovered stretch of it once. A run never reaches into a quote, code, a link or an
 * image, since none of their words are in the visible text. Layers nest: a `TextLayer` inside another adds its runs to those
 * above it, so several effects on one post combine.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';

export interface TextRun {
  /** Offsets into the post's visible text: from the run's first character to just past its last. */
  readonly start: number;
  readonly end: number;
  /** Unique among the post's runs; React's key for what `render` draws. */
  readonly key: string;
  /** Its place in the stack: higher is on top. */
  readonly z: number;
  readonly mode: 'replace' | 'wrap' | 'mark';
  /**
   * What stands for the run (replace), or for one piece of it (wrap), given the words it covers (`text`, always the plain words as a string). With a cover registered (cover.tsx) the words are drawn in a span the engine finds them by, given as `drawn`:
   * a run draws `drawn ?? text` as its child, inside its own element, and reads `text` for anything that needs the words themselves (a label, say).
   *  for a mark, the empty element at its offset (`text` is ''). */
  readonly render: (covered: { readonly text: string; readonly key: string; readonly drawn?: ReactNode }) => ReactNode;
  /** A wrap run's trail: drawn once after the run's last drawn piece, given React's key for it. Never drawn for a replace run. */
  readonly trail?: (key: string) => ReactNode;
  /** Its trail is drawn at the run's end whatever run is drawn there. Only a wrap run with a `trail` may set it. */
  readonly stands?: true;
  /**
   * How a redrawer that prints the post as plain text (see `PlainForm`) shows this run. The renderer (render.tsx) ignores it.
   * A mark may carry it too, for a form at its one offset.
   */
  readonly plain?: PlainForm;
}

/**
 * A run's form when a card redraws the post as plain text in a medium of its own. A redrawer reads these in its own
 * way and the renderer ignores them: the engine names no card and no medium. Everything is optional.
 */
export interface PlainForm {
  /** Printed in place of the run's words, whatever the run's mode (a replace run, or a wrap run such as Autocorrect's tape, whose form is a replacement). */
  readonly text?: string;
  /** Printed just before and just after the run's words. */
  readonly before?: string;
  readonly after?: string;
  /**
   * Lines printed under the line the run's last character ends on, the art laid out from that character's `column` and the line's
   * width in `columns`; `label` is the one part a screen reader reads (the art is hidden from it), and is given to `art` to place.
   */
  readonly below?: { readonly art: (column: number, columns: number, label: string) => string[]; readonly label: string };
  /** A piece printed after the post, as another file. Read on a `mark` run only (the form at its one offset); ignored on a replace or wrap run. */
  readonly appendix?: { readonly name: string; readonly text: string };
  /** How the run's printed characters stand out: each a redrawer's own drawing of it (a stronger ink, say, or an inverted one). */
  readonly ink?: 'inverse' | 'bright';
  /** Told, from 0 to 1, how near the cursor is to the run's end as the reader types toward it (over a redrawer's last few units); 0 once passed. */
  readonly near?: (share: number) => void;
  /** Called once when a reader's press types past the run's end. Never on load. */
  readonly typed?: () => void;
}

const Layers = createContext<readonly TextRun[]>([]);

/** The runs every layer above this point lays over the post's words. */
export const useTextLayers = (): readonly TextRun[] => useContext(Layers);

/**
 * Lays `runs` over the words of the post drawn inside it, on top of any layers above it. Pass the same `runs` array while the
 * runs are the same (an effect's `useMemo`): a new array is a new layer, and every post inside draws its words again.
 */
export function TextLayer({ runs, children }: { readonly runs: readonly TextRun[]; readonly children: ReactNode }) {
  const above = useContext(Layers);
  const all = useMemo(() => (runs.length ? [...above, ...runs] : above), [above, runs]);
  return <Layers.Provider value={all}>{children}</Layers.Provider>;
}

/** A stretch of the visible text and the run drawn there (null where no run is). */
export interface Stretch {
  readonly start: number;
  readonly end: number;
  readonly run: TextRun | null;
}

/** Which of two runs is drawn where both are: a replace run over a wrap run, then the higher `z`, then the later in the list. */
const over = (a: { run: TextRun; i: number }, b: { run: TextRun; i: number }): boolean =>
  a.run.mode !== b.run.mode ? a.run.mode === 'replace' : a.run.z !== b.run.z ? a.run.z > b.run.z : a.i > b.i;

/**
 * The visible text, `length` characters, cut into stretches, each drawn by the run on top there or by none. Consecutive pieces
 * under the same run are one stretch, so a run split by a higher one gives a stretch on each side of it. One sweep over the runs'
 * ends: at each cut only the runs open there are weighed, and one play's runs never overlap each other, so that is a handful
 * however many words a post holds.
 */
export function stretchesOf(length: number, runs: readonly TextRun[]): Stretch[] {
  const kept = runs.map((run, i) => ({ run, i, start: Math.max(0, run.start), end: Math.min(length, run.end) })).filter((r) => r.run.mode !== 'mark' && r.end > r.start);
  const starts = [...kept].sort((a, b) => a.start - b.start);
  const cuts = [...new Set([0, length, ...kept.flatMap((r) => [r.start, r.end])])].sort((a, b) => a - b);
  const out: Stretch[] = [];
  let open: typeof kept = [];
  let next = 0;
  for (let c = 0; c + 1 < cuts.length; c++) {
    const [start, end] = [cuts[c]!, cuts[c + 1]!];
    open = open.filter((r) => r.end > start);
    while (next < starts.length && starts[next]!.start <= start) open.push(starts[next++]!);
    let top: (typeof kept)[number] | null = null;
    for (const r of open) if (!top || over(r, top)) top = r;
    const run = top?.run ?? null;
    const last = out[out.length - 1];
    if (last && last.run === run && last.end === start) out[out.length - 1] = { ...last, end };
    else out.push({ start, end, run });
  }
  return out;
}


/**
 * A piece of the plain-text view of a post. Offsets (`start`, `end`) are UTF-16 code units at the visible text's boundaries.
 *
 * - `own`: the post's own characters.
 * - `text`: a run's `plain.text`, standing for the visible offsets it replaces, whatever the run's mode. A later stretch of the
 *   same run stands for its offsets with `text: ''`. A mark's `plain.text` is a zero-width piece of this kind (`start` equals `end`).
 * - `before` / `after`: a run's `plain.before` / `plain.after`, zero-width, around the run's first / last stretch.
 * - `appendix`: a mark's `plain.appendix` (named `name`), zero-width.
 * - `mark`: a mark whose `plain` has none of `text`, `before`, `after` or `appendix` (it has only `below`, `typed`, `ink` or `near`), so
 *   a redrawer still meets it: zero-width, `text: ''`, and its `run` carries the form. A mark that has any of the four gives those
 *   pieces and no `mark` piece; a mark with no `plain` gives none.
 *
 * A form with no words of its own is zero-width, so a redrawer counts the post's own units under any piece. `run` is the run on top
 * there (null for none), whose `ink`, `near`, `typed` and `below` the redrawer reads; the last piece of a run is the one that ends
 * where the run does.
 */
export interface PlainPiece {
  readonly kind: 'own' | 'text' | 'before' | 'after' | 'appendix' | 'mark';
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly name?: string;
  readonly run: TextRun | null;
}

/**
 * The visible `text` cut into pieces for a plain-text redraw: stretches by `stretchesOf`'s rule for which run is on top, each the
 * post's own characters or the run's `plain.text`, with `before` and `after` around a run's first and last stretch, and each mark's
 * forms at its offset (clamped to the text; by `z`, then list order; a stretch with `plain.text` is not split, so a mark inside it
 * comes just after it). The `own` and `text` pieces tile 0 to the text's length with no gap or overlap.
 */
export function plainOf(text: string, runs: readonly TextRun[]): PlainPiece[] {
  const length = text.length;
  const marks = runs
    .map((run, i) => ({ run, i, at: Math.min(length, Math.max(0, run.start)) }))
    .filter((m) => m.run.mode === 'mark' && m.run.plain)
    .sort((a, b) => a.at - b.at || a.run.z - b.run.z || a.i - b.i);
  const stretches = stretchesOf(length, runs);
  const out: PlainPiece[] = [];
  let m = 0;
  const forms = (upTo: number, inclusive: boolean) => {
    while (m < marks.length && (inclusive ? marks[m]!.at <= upTo : marks[m]!.at < upTo)) {
      const { run, at } = marks[m++]!;
      const p = run.plain!;
      const before = out.length;
      if (p.before !== undefined) out.push({ kind: 'before', start: at, end: at, text: p.before, run });
      if (p.text !== undefined) out.push({ kind: 'text', start: at, end: at, text: p.text, run });
      if (p.after !== undefined) out.push({ kind: 'after', start: at, end: at, text: p.after, run });
      if (p.appendix) out.push({ kind: 'appendix', start: at, end: at, text: p.appendix.text, name: p.appendix.name, run });
      if (out.length === before) out.push({ kind: 'mark', start: at, end: at, text: '', run });
    }
  };
  const first = new Map<TextRun, number>();
  const last = new Map<TextRun, number>();
  stretches.forEach((s, i) => {
    if (!s.run) return;
    if (!first.has(s.run)) first.set(s.run, i);
    last.set(s.run, i);
  });
  stretches.forEach((s, i) => {
    const run = s.run;
    const p = run?.plain;
    if (run && p && first.get(run) === i && p.before !== undefined) {
      forms(s.start, true);
      out.push({ kind: 'before', start: s.start, end: s.start, text: p.before, run });
    }
    if (run && p?.text !== undefined) {
      forms(s.start, true);
      out.push({ kind: 'text', start: s.start, end: s.end, text: first.get(run) === i ? p.text : '', run });
    } else {
      let from = s.start;
      while (from < s.end) {
        forms(from, true);
        const cut = marks[m] && marks[m]!.at < s.end ? marks[m]!.at : s.end;
        out.push({ kind: 'own', start: from, end: cut, text: text.slice(from, cut), run });
        from = cut;
      }
    }
    forms(s.end, false);
    if (run && p && last.get(run) === i && p.after !== undefined) {
      out.push({ kind: 'after', start: s.end, end: s.end, text: p.after, run });
    }
  });
  forms(length, true);
  return out;
}
