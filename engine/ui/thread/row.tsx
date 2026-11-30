/**
 * A post's row, held together for any place that draws a post with one: its fold (thread/fold.tsx), its covers (thread/cover.tsx) and its fills (thread/fill.tsx), made by the same three
 * hooks in the same order, so that a thread's post, the ORIGIN box, the front door and a moment draw one row and give a card's effect the same `fold` and `cover`. The row is drawn
 * by `FoldedRow`, whose element carries `data-kb-row`, and found from inside it by `rowOf` (cards/body.ts). Engine code: it names no card and no instance.
 */
import type { RefObject } from 'react';
import type { Plays } from '../cards/plays.ts';
import { useReleaseEffect } from '../cards/release.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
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
 * The row's three states for the Act `actId`, whose plays are in `plays`. `eligible` is whether the Act is a post at all, `now` the instant the plays are live at, `order` the instance's
 * `rowOrder` and `article` the post's element, which the fold's motion marks. `release` is the release a cover's `Cover` is handed (`CoverProps.release`); it is `useReleaseEffect(plays)`
 * unless the caller has one of its own (a moment's refuses).
 */
export function usePostRow({ plays, actId, eligible, now, cards, order, article, release }: {
  readonly plays: Plays; readonly actId: string; readonly eligible: boolean; readonly now: number; readonly cards: readonly CardUi[];
  readonly order: readonly string[] | undefined; readonly article: RefObject<HTMLElement | null>;
  readonly release?: EffectProps['release'];
}): PostRow {
  const released = useReleaseEffect(plays);
  const fold = useRowFolding({ plays, actId, eligible, now, cards, article });
  const cover = useRowCovering({ plays, actId, eligible, now, cards, grid: fold.grid, post: actId, order, release: release ?? released });
  const fill = useRowFilling({ plays, actId, eligible, now, cards, order, covering: cover });
  return { fold, cover, fill };
}
