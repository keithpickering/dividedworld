/**
 * One side of an offer as a list of lines, each a thumbnail and the words that say it ("12 Whoops!", "any 3 Sweet cards"): what an offer gives, what it asks, what a trade gave and got. A side of more than
 * `FOLD` lines shows the first `FOLD` and a button, "+N more", that opens the rest ("Show fewer" shuts them). The thumbnail is decoration; the words are the line.
 */
import { useId, useState } from 'react';
import type { WantLine } from '../../rules/trades.ts';
import type { TradeShown } from '../data/api.ts';
import { ItemArt, type Art, type TradeNames } from './names.tsx';

/** How many lines a side shows before it folds. */
export const FOLD = 4;

export interface SideLine { readonly key: string; readonly art: Art; readonly text: string }

/** What an offer gave or a taker gave, one line for each entry. */
export function shownLines(xs: readonly TradeShown[], names: TradeNames): SideLine[] {
  return xs.map((s, i): SideLine => ({
    key: `${i}`,
    art: s.item === 'card' ? { kind: 'card', key: s.card } : s.item === 'gear' ? { kind: 'gear', key: s.gear } : { kind: 'pack', key: s.kind },
    text: names.shown([s]),
  }));
}

/** What an offer asks, one line for each want line; an exact item is drawn as itself and a group has no picture of its own. */
export function wantLines(xs: readonly WantLine[], names: TradeNames): SideLine[] {
  return xs.map((l, i): SideLine => ({
    key: `${i}`,
    art: 'exact' in l ? (l.exact.item === 'card' ? { kind: 'card', key: l.exact.card } : l.exact.item === 'gear' ? { kind: 'gear', key: l.exact.gear } : { kind: 'pack', key: l.exact.kind }) : { kind: 'group' },
    text: names.wanted([l]),
  }));
}

export function Side({ label, lines }: { readonly label: string; readonly lines: readonly SideLine[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const folded = lines.length > FOLD;
  const shown = folded && !open ? lines.slice(0, FOLD) : lines;
  return (
    <div className="kb-trade-side">
      <h3 className="kb-trade-side-label" id={`${id}-label`}>{label}</h3>
      <ul className="kb-trade-lines" aria-labelledby={`${id}-label`} id={`${id}-list`}>
        {shown.map((l) => (
          <li key={l.key} className="kb-trade-line"><ItemArt of={l.art} /><span className="kb-trade-line-text">{l.text}</span></li>
        ))}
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
