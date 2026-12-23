/**
 * The state of a post's covers for this reader, and the presses that change it, given to a card that covers the row
 * (`CardUi.coversRow`; `EffectProps.cover`). A cover is the card's `Cover`, which the engine mounts over a post's whole row
 * (`div.kb-row-cover`, inside the row's grid) for each live play of the card on the post's own reach; the reader opens them one
 * at a time, outermost first, and Encore shuts them all again. The state is the reader's own, in the page's memory.
 */
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ComponentType, type ReactNode, type RefObject } from 'react';
import { livePlays, usePlays, type Plays } from '../cards/plays.ts';
import { drawnNow, usePostLanding } from '../cards/useLanding.ts';
import { Loading } from '../cards/Loading.tsx';
import { createSettling, LOAD_PREFIX, markAreaIn, useSettle, type Settling } from '../cards/settling.ts';
import type { CardUi, CoverProps, EffectProps, RowCover } from '../cards/types.ts';

export type { CoverProps, RowCover };

/**
 * A card's place among the row's layers, outermost first (`InstanceUi.rowOrder`): its index, and -1 for a card the order does not list (the build refuses that, so it only
 * happens in a test), which sorts outside every listed one, as the latest play did before the order existed.
 */
export const rowRank = (order: readonly string[] | undefined, key: string): number => order?.indexOf(key) ?? -1;

/**
 * Whether a play of `card` would be drawn under the row's shut covers (`shut`, outermost first). A card that folds the row draws its bar outside the grid, so never. A card that covers or fills the row is under a shut cover ranked outside it
 * (a play of a shut card's own key is its latest, so outermost). Any other card, or one this machine does not have, is under any shut cover.
 */
export function behindCovers(card: { readonly key: string; readonly coversRow?: true; readonly fillsRow?: true; readonly foldsRow?: true } | undefined, shut: readonly string[], order: readonly string[] | undefined): boolean {
  if (shut.length === 0 || card?.foldsRow) return false;
  if (card?.coversRow || card?.fillsRow) { const own = rowRank(order, card.key); return shut.some((k) => rowRank(order, k) < own); }
  return true;
}

/**
 * Whether what is shut over the row holds back the tip of a mark of `card` (issue #2410): a tip never asks for something the reader cannot reach. A shut fold (`folded`) hides the whole
 * row, so only its own card's may show. Else, while a cover is shut, only a card's that no shut cover is over; the bar of a fold that is open is over none of them, but it has nothing left to ask.
 */
export function tipHeldBack(card: { readonly key: string; readonly coversRow?: true; readonly fillsRow?: true; readonly foldsRow?: true }, folded: boolean, shut: readonly string[], order: readonly string[] | undefined): boolean {
  if (folded) return card.foldsRow !== true;
  return shut.length > 0 && (card.foldsRow === true || behindCovers(card, shut, order));
}

/** The row's shut cards, outermost first (`RowCovering.shutCards`): what a play landing in the row is drawn under. Empty outside a row. */
export const ShutCardsCtx = createContext<readonly string[]>([]);

export const useShutCards = (): readonly string[] => useContext(ShutCardsCtx);

/** The key of the live row's state (`useRowFolding`, `useRowCovering`): a row shown for a moment is given another, so what the reader opened in it is its own. */
export const LIVE_STATE = 'live';

const NONE_OPENED: ReadonlySet<string> = new Set();

export const RowCoverCtx = createContext<RowCover | null>(null);

/** The post's covers for this reader; null where a post is drawn with no row of its own. */
export const useRowCover = (): RowCover | null => useContext(RowCoverCtx);

/** True while any cover over this post is shut for this reader. A card's `Effect` may provide it where there is no row (`CoveredCtx.Provider`). */
export const CoveredCtx = createContext(false);

export const useCovered = (): boolean => useContext(CoveredCtx);

/** What a post draws with its covers: whether it is covered, the reader's state, and the host drawn over the row while any is shut. */
export interface RowCovering {
  readonly covering: boolean;
  readonly shut: number;
  readonly rowCover: RowCover | null;
  /** The cards whose covers are still shut for this reader, outermost first, one entry for each shut play: what a layer inside them is `covered` by (thread/fill.tsx). */
  readonly shutCards: readonly string[];
  /** The level an over-ink box stands at in this row while a fill layer is up (`overInkZ`). */
  readonly overZ: number;
  /** The `div.kb-row-cover` holding the card's `Cover`, to be drawn first inside the grid; null while none is shut. */
  readonly host: ReactNode;
}

/** The stacking of a row layer, the outermost highest, within the band above the post's own cells (5 and up) that fold.css gives a cover and a fill: a layer ranked outside another draws over it. */
export const rowZ = (order: readonly string[] | undefined, key: string): number => ROW_Z_BASE + ROW_Z_STEP * ((order?.length ?? 0) - rowRank(order, key));

/**
 * The lowest level of the row's layers and covers. An effect's own element inside the post's body (Whoops!'s cursor at 60 and drips at 50, Graffiti's at 6) is stacked in the grid's context while a layer is up (the body is no context then, fold.css),
 * so every level the row gives is over any such element: a shut cover hides them as it hides the body. An effect keeps its elements under this.
 */
export const ROW_Z_BASE = 100;
/** The room between two ranks: an over-ink box, the marks strip, with its cue, over it stand in the levels under a cover (fold.css). */
const ROW_Z_STEP = 4;

/**
 * The level an over-ink box (the ORIGIN box, spin/Origin.tsx) stands at in the row's grid while a fill layer is up (`--kb-over-z`, thread/fold.css): over every layer, and under the cover that is drawn, if one is. Layers are four levels
 * apart, so the levels under a cover (this one, the marks' above it) are over every layer ranked inside it and under every layer ranked outside it; with no cover it is over the topmost layer a card unranked in the order could have.
 */
export const overInkZ = (order: readonly string[] | undefined, cover: string | undefined): number => (cover === undefined ? rowZ(order, '') + 1 : rowZ(order, cover) - 3);

/** A card's `Cover`, given the `settling` bound to the row's store and the card: the engine clears the card's mark when the cover goes. */
function BoundCover({ Cover, settles, card, ...props }: Omit<CoverProps, 'settling'> & { readonly Cover: ComponentType<CoverProps>; readonly settles: Settling; readonly card: string }) {
  const settling = useSettle(settles, `cover:${card}`);
  return <Cover {...props} settling={settling} />;
}

/**
 * Whether a post covers its row and the reader's state of it, for a thread's post. It covers while the post wears a live play, on its own reach, of a card that covers the row;
 * an admin's ending of one lowers `total` when the post next renders. The covers run outermost first in the instance's order (`InstanceUi.rowOrder`, `rowRank`), the latest play first
 * among plays of one card. The state is the set of play ids this reader has opened, in the page's memory: a play is shut until its id is in it, so a play ended after it was opened
 * leaves nothing shut, and a play landing later is shut however many the reader has opened. The
 * drawn cover is the latest play not yet opened; `open` adds its id and `encore` clears the set. While the host draws a Cover, every child of the grid but the host is made `inert`,
 * so nothing under it can be focused or pressed; only what the effect marked is lifted again.
 */
export function useRowCovering({ plays, actId, eligible, now, cards, grid, post, order, release, stateKey = LIVE_STATE, moment = false }: {
  readonly plays: Plays; readonly actId: string; readonly eligible: boolean; readonly now: number; readonly cards: readonly CardUi[]; readonly grid: RefObject<HTMLElement | null>; readonly post: string;
  /** `InstanceUi.rowOrder`. */
  readonly order?: readonly string[] | undefined;
  /** The release a row's `Cover` is handed (`CoverProps.release`): the caller's, so a row that cannot be released from (a moment's) hands one that refuses. `usePostRow` defaults it to `useReleaseEffect(plays)`. */
  readonly release: EffectProps['release'];
  /** Whose state this is (`useRowFolding`'s `stateKey`): the set of plays the reader has opened is kept for each key. */
  readonly stateKey?: string;
  /** The row stands in a moment (`CoverProps.moment`). */
  readonly moment?: boolean;
}): RowCovering {
  const here = usePlays(plays, actId);
  /* A play that has not landed yet covers nothing (`useLanding.ts`). */
  const own = drawnNow(here.plays, usePostLanding(plays, actId).withheld);
  /* Outermost first: by the instance's rank, and the latest play first among the plays of one card (the sort is stable, and the plays run latest first before it). */
  const covering = eligible ? livePlays(own, now).filter((p) => !p.reach && cards.find((c) => c.key === p.card)?.coversRow === true).reverse().sort((a, b) => rowRank(order, a.card) - rowRank(order, b.card)) : [];
  const total = covering.length;
  /* Ids of plays gone from `covering` are harmless: they are never looked up. */
  const [openedBy, setOpenedBy] = useState<ReadonlyMap<string, ReadonlySet<string>>>(() => new Map());
  const opened = openedBy.get(stateKey) ?? NONE_OPENED;
  const stillShut = covering.filter((p) => !opened.has(p.id));
  const shut = stillShut.length;
  const next = stillShut[0];
  const open = useCallback(() => { if (next) setOpenedBy((was) => new Map(was).set(stateKey, new Set(was.get(stateKey)).add(next.id))); }, [next?.id, stateKey]);
  const encore = useCallback(() => setOpenedBy((was) => new Map(was).set(stateKey, new Set())), [stateKey]);
  const rowCover = useMemo<RowCover | null>(() => (total > 0 ? { shut, total, open, encore } : null), [total, shut, open, encore]);
  const shown = next ? cards.find((c) => c.key === next.card) : undefined;
  const Cover = shown?.Cover;
  const same = shown ? stillShut.filter((p) => p.card === shown.key) : [];
  const drawn = Boolean(rowCover && Cover);
  /* What its covers say about still taking their place (CoverProps.settling): the content area the grid holds is marked while any is busy, as a post's effects mark it (cards/settling.ts). */
  const settles = useMemo(createSettling, []);
  useEffect(() => {
    const g = grid.current;
    return g ? markAreaIn(g, settles) : undefined;
  }, [grid, settles]);
  /* Run after every render: a cell added to the grid while a Cover is drawn is made inert at the next one. The slot of a cue (cards/Cue.tsx) whose mark the cover hides is no cell: the cue stands over the cover and its ✕ takes presses. */
  useLayoutEffect(() => {
    const g = grid.current;
    if (!g) return;
    const marked: Element[] = [];
    if (drawn) for (const el of g.children) if (!el.classList.contains('kb-row-cover') && !(el.classList.contains('kb-row-layer') && el.getAttribute('data-kb-covered') !== 'true') && !el.hasAttribute('inert') && !el.hasAttribute('data-kb-cue-slot')) { el.setAttribute('inert', ''); marked.push(el); }
    return () => { for (const el of marked) el.removeAttribute('inert'); };
  });
  /* A card's Cover may load the first time a post wears it (`lazy`): until it lands, a plain cover in the row's color hides the row, so neither the post nor its author shows, and nothing else on the page waits for it. */
  const host = drawn && Cover && rowCover ? (
    <div className="kb-row-cover" data-kb-row-layer="" data-kb-leaves={shown?.leavesRow ? '' : undefined} style={{ zIndex: rowZ(order, next!.card) }}>
      <Suspense fallback={<Loading settles={settles} id={`${LOAD_PREFIX}cover:${next!.card}`}><div className="kb-row-cover-wait" /></Loading>}><BoundCover Cover={Cover} settles={settles} card={next!.card} plays={same} cover={rowCover} post={post} released={here.released} release={release} {...(moment ? { moment } : {})} /></Suspense>
    </div>
  ) : null;
  return { covering: total > 0, shut, overZ: overInkZ(order, drawn ? next!.card : undefined), shutCards: stillShut.map((p) => p.card), rowCover, host };
}
