/**
 * Tune It Out's effect on a post (docs/plans/2026-11-27-season-two-cards-design.md, section 4; the plan's Task 10). Where a post has a row (a thread's post) the card sets
 * `coversRow`, the engine draws the set over the whole row (Cover.tsx) and gives this effect `cover`; the effect then draws `children` alone and tells the Lens what the set shows,
 * which the Cover keeps for it (status.ts), and how it ends. It also makes the page read the reader's releases of the play (an effect's plays are what the page reads them for), so a
 * reader who tuned the post in on another device is never covered. Where a post has no row (the ORIGIN box, the front door, a moment, History) it covers the content area with the set itself, as It's Curtains does.
 * Nothing is saved or sent from here: the release is the Cover's, at the lock.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bodyBox, bodyOf, sameBox, type BodyBox } from '../../../../engine/ui/cards/body.ts';
import type { CardView, EffectProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { CoveredCtx } from '../../../../engine/ui/thread/cover.tsx';
import { TvSet } from './Cover.tsx';
import { useSetWords } from './status.ts';

/** The Lens's way out of a set that is tuned to static. */
export const LENS_ENDS = 'Ends when you turn both dials to the station.';

export function TuneItOutEffect({ plays, cover, released, release, show, met, moment, children }: EffectProps) {
  const play = plays[0];
  const id = play?.id;
  const mine = useId();
  /* A row's cover writes its words under the play's id; a set this effect stands over a content area under its own, so one play drawn twice keeps two. */
  const rowless = cover === undefined;
  const statusKey = rowless && id !== undefined ? `${id}#${mine}` : id;
  const said = useSetWords(statusKey);
  /* Where there is no row, this covers the content area itself and keeps its own state: the reader's set, opened when they lock it. A moment's set starts on static whatever the reader did on the live post, and keeps and sends nothing (TvSet's `forgets`). */
  const [opened, setOpened] = useState(false);
  const own = useMemo<RowCover>(() => ({ shut: opened ? 0 : 1, total: 1, open: () => setOpened(true), encore: () => setOpened(false) }), [opened]);
  const through = id !== undefined && released.has(id);
  /* Whether the set stands over the area is decided when it mounts: a reader who locks it is released while its reveal runs, and the reveal is not cut by hearing of it. */
  const releasedAtMount = useRef(through).current;
  const covered = rowless && play !== undefined && !opened && !releasedAtMount;
  const shut = (rowless ? covered : cover.shut > 0) && !through;
  const state = shut ? said ?? 'Static on the screen' : 'Tuned in';

  useEffect(() => {
    const view: CardView = { progress: null, state, ...(shut ? { ends: LENS_ENDS } : {}), yours: shut, controls: [], notes: {} };
    show(view);
  }, [show, state, shut]);
  useEffect(() => () => show(null), [show]);

  /* The reader has met the card when it is first drawn (a moment meets nothing). */
  const met1 = useRef(false);
  useEffect(() => {
    if (moment !== null || met1.current) return;
    met1.current = true;
    met();
  }, [met, moment]);

  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<BodyBox | null>(null);
  useLayoutEffect(() => {
    if (!rowless) return;
    const h = host.current;
    if (!h) return;
    const body = bodyOf(h);
    const measure = (): void => setBox((was) => { const b = bodyBox(h, body); return was && sameBox(was, b) ? was : b; });
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(measure);
    ro.observe(h);
    if (body) ro.observe(body);
    return () => ro.disconnect();
  }, [rowless]);

  if (!rowless) return <>{children}</>;
  return (
    <CoveredCtx.Provider value={covered}>
      <div className="dw-tune-host" data-dw-tune-host="" {...(covered ? { 'data-dw-tune-room': '' } : {})} ref={host}>
        <div data-dw-words="" inert={covered}>{children}</div>
        {covered && play && box && (
          <div className="dw-tune-overlay" style={{ left: box.left, top: box.top, width: box.w, height: box.h }}>
            <TvSet key={play.id} play={play} cover={own} released={false} release={release} rowless silent={moment !== null} forgets={moment !== null} statusKey={statusKey!} />
          </div>
        )}
      </div>
    </CoveredCtx.Provider>
  );
}
