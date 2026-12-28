/**
 * What a mark and a Lens's tab both draw of a card kind (docs/plans/2026-12-19-lens-marks-design.md, section 1), written once so the two cannot say different things of a kind:
 * the icon (the art's `mark`, the swatch where it has none, or a live back's face-down card and its cloud), the count of the kind and the ink. `Marks.tsx` imports `Lens.tsx`, so this module imports
 * neither.
 *
 * A live back is the same for every back and every reader, its setter too: its face names no card, ink or alignment (`faceOf` gives it no art and no rules).
 */
import { useMemo, type CSSProperties } from 'react';
/* The faces' rules are marks.css's, which a Lens's tab wears too (lens.css); the back's cloud is postcard.css's, which marks.css draws over, so it loads first. */
import '../glass/meta-tile.css';
import './postcard.css';
import './marks.css';
import type { Instance } from '../../rules/types.ts';
import type { CardPlay, CardUi } from './types.ts';
import { inkOf } from './Effects.tsx';
import { inPlayOrder, isBack, type KindTally } from './plays.ts';

/** The card a kind's face shows: its own, or for a sprung back the card it was; none for a face-down back. */
export interface Face {
  /** A live back, face down: the cloud and the back's card shape, naming no card. */
  readonly down: boolean;
  /** The card a sprung back became. */
  readonly revealed: string | undefined;
  /** The card whose rules and art the face reads (the kind, or the revealed card); the kind itself for a face-down back, which has neither. */
  readonly shown: string;
  readonly rules: Instance['cards'][number] | undefined;
  readonly art: CardUi['art'] | undefined;
}

export function kindFace(instance: Pick<Instance, 'cards'>, ui: { readonly cards: readonly CardUi[] }, kind: string, plays: readonly CardPlay[]): Face {
  const back = isBack(kind);
  /* A card back that sprang shows the card it was, in its place: no mark moves (the card mechanic's design, section 4). */
  const revealed = back ? plays.find((p) => p.revealed)?.revealed?.card : undefined;
  const shown = revealed ?? kind;
  const down = back && !revealed;
  return { down, revealed, shown, rules: instance.cards.find((c) => c.key === shown), art: down ? undefined : ui.cards.find((c) => c.key === shown)?.art };
}

/** What the store counts of a kind: the plays that took, or, where none did, all it has had (0 where it counts nothing). A number, so a mark subscribed to it is drawn again only when its own count moves. */
export const keptOf = (tally: KindTally | undefined): number => (tally ? tally.took || tally.all : 0);

/**
 * What a kind counts, given what the store counts of it (`keptOf`): that, while it counts the kind, else the plays held that took, else all of them. `stored` says the count is the store's, which a
 * rewind lowers by the plays it hides (Marks.tsx); a back's kinds are counted by the store as one, which is no one mark's, so a back passes none.
 */
export function countOf(kept: number, plays: readonly CardPlay[]): { readonly n: number; readonly stored: boolean } {
  return kept > 0 ? { n: kept, stored: true } : { n: plays.filter((p) => !p.untaken).length || plays.length, stored: false };
}

export const kindCount = (tally: KindTally | undefined, plays: readonly CardPlay[]): { readonly n: number; readonly stored: boolean } => countOf(keptOf(tally), plays);

/** The plays in play order: what `CardUi.tag` is given. */
const inOrder = (plays: readonly CardPlay[]): readonly CardPlay[] => [...plays].sort(inPlayOrder);

/** A kind's ink: the top-billed play's, where its card chooses one (`CardUi.tag` is given the kind's plays in play order), else the art's color. `ordered` is the plays in play order where the caller kept them. */
export function inkFor(ui: { readonly cards: readonly CardUi[] }, plays: readonly CardPlay[], onInk: string, art: CardUi['art'] | undefined, ordered: readonly CardPlay[] = inOrder(plays)): string | undefined {
  if (plays.length === 0) return art?.color;
  return inkOf(ui, plays[0]!, ordered, onInk) ?? art?.color;
}

/** `inkFor` for a mark, which sorts the plays only when they change: the card is asked for the ink on every draw, as it was. */
export function useInk(ui: { readonly cards: readonly CardUi[] }, plays: readonly CardPlay[], onInk: string, art: CardUi['art'] | undefined): string | undefined {
  const ordered = useMemo(() => inOrder(plays), [plays]);
  return inkFor(ui, plays, onInk, art, ordered);
}

/** What a drawing that holds many kinds (the Lens's tabs, drawn in a loop, where a hook cannot stand) keeps between draws: a kind to its plays in play order. */
export type OrderCache = Map<string, { readonly plays: readonly CardPlay[]; readonly ordered: readonly CardPlay[] }>;
export const orderCache = (): OrderCache => new Map();

/** A kind's ink as `inkFor` gives it, the plays sorted only when they are not the plays of the last draw (the array is new on each draw, its plays are the store's). */
export function inkOfKind(cache: OrderCache, kind: string, ui: { readonly cards: readonly CardUi[] }, plays: readonly CardPlay[], onInk: string, art: CardUi['art'] | undefined): string | undefined {
  let kept = cache.get(kind);
  if (!kept || kept.plays.length !== plays.length || !kept.plays.every((p, i) => p === plays[i])) {
    kept = { plays, ordered: inOrder(plays) };
    cache.set(kind, kept);
  }
  return inkFor(ui, plays, onInk, art, kept.ordered);
}

/** The properties a mark and its tab carry: the card's color, and its ink unless the kind is spent (a spent kind is gray). */
export function faceStyle(art: { readonly color: string } | undefined, ink: string | undefined, spent: boolean): CSSProperties {
  return { ...(art ? { '--kb-mark-color': art.color } : {}), ...(ink && !spent ? { '--kb-mark-ink': ink } : {}) } as CSSProperties;
}

/** A face-down back's cloud: an element of its own under the tile's border, so the lit state's tint lies over it. */
export function FaceCloud({ face }: { readonly face: Face }) {
  return face.down ? <span className="kb-mark-cloud" aria-hidden="true" /> : null;
}

/** The icon: a face-down back is the face-down card itself, the same for every reader; else the art's mark, or its swatch where it has none. */
export function FaceIcon({ face }: { readonly face: Face }) {
  if (face.down) return <span className="kb-card-back" />;
  const mark = face.art?.mark;
  return mark ? <img className="kb-mark-icon" src={mark} alt="" draggable={false} /> : <span className="kb-mark-swatch" />;
}
