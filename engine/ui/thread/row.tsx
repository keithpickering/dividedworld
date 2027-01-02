/**
 * A post's row, held together for any place that draws a post with one: its fold (thread/fold.tsx), its covers (thread/cover.tsx) and its fills (thread/fill.tsx), made by the same three
 * hooks in the same order, so that a thread's post, the ORIGIN box, the front door and a moment draw one row and give a card's effect the same `fold` and `cover`. The row is drawn
 * by `FoldedRow`, whose element carries `data-kb-post-row`, and found from inside it by `rowOf` (cards/body.ts). Engine code: it names no card and no instance.
 */
import type { RefObject } from 'react';
import type { Plays } from '../cards/plays.ts';
import { useMemo } from 'react';
import { momentStore, momentTime } from '../cards/Effects.tsx';
import { useReleaseEffect } from '../cards/release.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Id, PlayMoment } from '../data/api.ts';
import { useRowCovering, type RowCovering } from './cover.tsx';
import { useRowFilling, type RowFilling } from './fill.tsx';
import { useRowFolding, type RowFolding } from './fold.tsx';

/** What a row draws: its fold, its covers and its fills, for `FoldedRow`. */
export interface PostRow {
  readonly fold: RowFolding;
  readonly cover: RowCovering;
  readonly fill: RowFilling;
}

/**
 * The row's three states for the Act `actId`, whose plays are in `plays`. `act` is that Act where the place draws effects on it (`PostEffects`), null where it does not, and `board` the board `PostEffects` is given there. `eligible` is whether the Act is a post at all, `now` the instant the plays are live at, `order` the instance's
 * `rowOrder` and `article` the post's element, which the fold's motion marks. `release` is the release a cover's `Cover` is handed (`CoverProps.release`); it is `useReleaseEffect(plays)`
 * unless the caller has one of its own (a moment's refuses).
 */
export function usePostRow({ plays, actId, act, board, eligible, now, cards, order, article, release, stateKey, moment }: {
  readonly plays: Plays; readonly actId: string; readonly act: Act | null; readonly board?: Id | null; readonly eligible: boolean; readonly now: number; readonly cards: readonly CardUi[];
  readonly order: readonly string[] | undefined; readonly article: RefObject<HTMLElement | null>;
  readonly release?: EffectProps['release'];
  /** Whose state the fold and the covers keep (`useMomentRow`); the live row's when absent (a rewind's own, under a rewind with a picture), so a row swapped between live and a moment keeps each its own. */
  readonly stateKey?: string;
  /** The row stands in a moment (`CoverProps.moment`). */
  readonly moment?: boolean;
}): PostRow {
  const released = useReleaseEffect(plays);
  const keyed = stateKey === undefined ? {} : { stateKey };
  const fold = useRowFolding({ plays, actId, eligible, now, cards, article, ...keyed });
  const cover = useRowCovering({ plays, actId, act, ...(board === undefined ? {} : { board }), eligible, now, cards, grid: fold.grid, post: actId, order, release: release ?? released, ...keyed, ...(moment ? { moment } : {}) });
  const fill = useRowFilling({ plays, actId, eligible, now, cards, order, covering: cover });
  return { fold, cover, fill };
}

/** A moment's row refuses what a live one saves, as its effects do (`momentRelease`, cards/Effects.tsx): nothing in a moment is saved. */
const momentRowRelease: EffectProps['release'] = async () => ({ ok: false, error: 'nothing in a moment is saved' });

/** What `usePostRow` is given in place of the live post's own for a moment's row. */
export interface MomentRow {
  readonly plays: Plays;
  readonly actId: string;
  readonly act: Act;
  readonly now: number;
  readonly release: EffectProps['release'];
  readonly stateKey: string;
  readonly moment: true;
}

/**
 * The arguments `usePostRow` takes for a post shown in a moment, or null when no moment is shown: the moment's own store (`momentStore`, which `MomentEffects` reads too), its version's Act,
 * the moment's own time, and a release that refuses without asking. `run` is the Lens store's run for the moment (Reset adds one, and so does showing the moment anew, #1941): the fold and cover state is keyed by the Lens key (the play shown; the act when none is given) and the run, so two moments of different plays on one post keep their own and a
 * Reset shuts what the reader opened, and Back to now leaves the live row's own state as it was. A caller spreads it over its live arguments, so it calls `usePostRow` once either way.
 */
export function useMomentRow(moment: PlayMoment | null, run: number, key?: string): MomentRow | null {
  const { instance, ui } = useKayfa();
  return useMemo(() => (moment === null ? null : {
    plays: momentStore(moment, instance.cards, ui.cards), actId: moment.version.id, act: moment.version, now: momentTime(moment), release: momentRowRelease,
    stateKey: `moment:${key ?? moment.version.id}:${run}`, moment: true as const,
  }), [moment, run, instance.cards, ui.cards]);
}
