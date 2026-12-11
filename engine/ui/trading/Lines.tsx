/**
 * One side of an offer as a list of lines, each a picture and the words that say it ("12 Whoops!", "any 3 Sweet cards"): what an offer gives, what it asks, what a trade gave and got. A side of more than
 * `FOLD` lines shows the first `FOLD` and a button, "+N more", that opens the rest ("Show fewer" shuts them). The picture is decoration; the words are the line.
 *
 * Two forms. The dialog's (`Side` with no `big`) is a thumbnail and the line's words, as before. The list's (`big`) is a row's side (the Trading Post look design, section 4): the card's own face at `ART_WIDTH.row`, the count
 * in the display face, then the name (a group's with "your pick" under it, beside a dashed ANY card). A rail row (`RailSide`) draws a trade or an offer in small on the rail's one shared grid.
 */
import { useId, useState } from 'react';
import type { WantLine } from '../../rules/trades.ts';
import type { TradeShown } from '../data/api.ts';
import { ART_WIDTH, ItemArt, type Art, type TradeNames } from './names.tsx';

/** How many lines a side shows before it folds. */
export const FOLD = 4;

export interface SideLine {
  readonly key: string;
  readonly art: Art;
  /** The line as it is said ("3 Whoops!", "any 2 Sweet cards"). */
  readonly text: string;
  /** How many, and what: the count and the name without it ("Sweet cards" for "any 2 Sweet cards"). */
  readonly n: number;
  readonly name: string;
  /** What stands under a name where a group is asked for. */
  readonly note?: string;
}

/** What an offer gave or a taker gave, one line for each entry. */
export function shownLines(xs: readonly TradeShown[], names: TradeNames): SideLine[] {
  return xs.map((s, i): SideLine => ({
    key: `${i}`,
    art: s.item === 'card' ? { kind: 'card', key: s.card } : s.item === 'gear' ? { kind: 'gear', key: s.gear } : { kind: 'pack', key: s.kind },
    text: names.shown([s]),
    n: s.n,
    name: names.shown([{ ...s, n: 1 }]),
  }));
}

/** What an offer asks, one line for each want line; an exact item is drawn as itself and a group as a dashed card with ANY on it. */
export function wantLines(xs: readonly WantLine[], names: TradeNames): SideLine[] {
  return xs.map((l, i): SideLine => {
    const text = names.wanted([l]);
    if ('exact' in l) {
      return {
        key: `${i}`,
        art: l.exact.item === 'card' ? { kind: 'card', key: l.exact.card } : l.exact.item === 'gear' ? { kind: 'gear', key: l.exact.gear } : { kind: 'pack', key: l.exact.kind },
        text, n: l.n, name: names.wanted([{ ...l, n: 1 }]),
      };
    }
    return {
      key: `${i}`,
      art: { kind: 'group', ...(l.group.item === 'card' && l.group.alignment !== undefined ? { alignment: l.group.alignment } : {}) },
      text, n: l.n, name: text.replace(/^any \d+ /u, ''), note: 'your pick',
    };
  });
}

/** One line of a list row's side: the face, the count in the display face, then the name. */
function BigLine({ line }: { readonly line: SideLine }) {
  return (
    <li className="kb-trade-line" data-kb-big="">
      <ItemArt of={line.art} width={ART_WIDTH.row} />
      {line.note !== undefined && <span className="kb-visually-hidden">any </span>}
      <span className="kb-trade-line-n kb-glass-display-face">{line.n}</span>
      <span className="kb-trade-line-text">{' '}{line.name}{line.note !== undefined && <>{' '}<small className="kb-trade-line-note">{line.note}</small></>}</span>
    </li>
  );
}

export function Side({ label, lines, big = false }: { readonly label: string; readonly lines: readonly SideLine[]; readonly big?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const folded = lines.length > FOLD;
  const shown = folded && !open ? lines.slice(0, FOLD) : lines;
  return (
    <div className="kb-trade-side" data-kb-big={big || undefined}>
      <h3 className="kb-trade-side-label" id={`${id}-label`}>{label}</h3>
      <ul className="kb-trade-lines" aria-labelledby={`${id}-label`} id={`${id}-list`}>
        {shown.map((l) => (big
          ? <BigLine key={l.key} line={l} />
          : <li key={l.key} className="kb-trade-line"><ItemArt of={l.art} /><span className="kb-trade-line-text">{l.text}</span></li>))}
      </ul>
      {folded && (
        <button type="button" className="kb-trade-fold" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen((o) => !o)}>
          {open ? 'Show fewer' : `+${lines.length - FOLD} more`}
          {' '}<span className="kb-visually-hidden">{`in ${label.toLowerCase()}`}</span>
        </button>
      )}
    </div>
  );
}

/**
 * A side of a rail row: its first line, a face at `ART_WIDTH.rail` and the words with the count in bold, and "+N more" where the side has more (the offer in full is in the list). The face and the words are two cells of the
 * rail's shared grid, so the faces stand in one column down the pane. The hidden word says which side it is.
 */
export function RailSide({ label, lines }: { readonly label: string; readonly lines: readonly SideLine[] }) {
  const first = lines[0];
  if (first === undefined) return null;
  return (
    <>
      <span className="kb-trade-rail-face"><ItemArt of={first.art} width={ART_WIDTH.rail} /></span>
      <span className="kb-trade-rail-words">
        <span className="kb-visually-hidden">{`${label}: `}</span>
        {first.note !== undefined && <span className="kb-visually-hidden">any </span>}
        <b>{first.n}</b>{' '}{first.name}
        {first.note !== undefined && <span className="kb-visually-hidden">{`, ${first.note}`}</span>}
        {lines.length > 1 && <span className="kb-trade-rail-more">{` +${lines.length - 1} more`}</span>}
      </span>
    </>
  );
}
