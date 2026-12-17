/**
 * Below the Fold's effect on a post (docs/plans/2026-11-11-below-the-fold-plan.md, Task 3; the card notes design, section 2; the row's fold is
 * docs/plans/2026-11-13-fold-the-row-design.md; every place has the row, docs/plans/2026-11-29-origin-row-design.md): the post is drawn as one bar and nothing else until a reader
 * presses it, which opens the post for that reader on this page, and a second press folds it again. It is a 2003 `[spoiler]` bar, a real button, the same for every reader alike.
 *
 * Wherever a post is drawn with a row (a thread's post, the ORIGIN box, the front door, a moment) the card sets `foldsRow` and the engine draws the bar over the whole row
 * (thread/FoldBar.tsx) and gives this effect `fold`; the effect then draws `children` and nothing else, and only tells the Lens the row's state, with the row's own press as its one
 * control. The row's state is the reader's own and in the page's memory: nothing is saved, sent or counted, so it lasts until the page is left, and the effect reads neither who wrote
 * the post nor who played the card. There is no animation here (the row's unfold is the engine's), so reduced motion has nothing to change. Where a post has no row (History, which
 * draws no row card) there is no `fold` and the effect draws the words alone and says nothing.
 *
 * In a play's moment the row is the moment's: it starts folded, the bar opens it and folds it again, and the Lens is given the same press control. The Lens says how the fold ends
 * (`show`): the reader's press on Show post.
 *
 * Sounds and the jolt (docs/plans/2026-11-29-below-the-fold-sounds-design.md): an open plays `below-the-fold.open`; a close plays the close take
 * and, when the row moves, jolts the page as that take's slam lands, or plays the slam take and jolts at once where nothing moves. The row's bar is
 * the engine's, so the effect hangs these on a change of `open` it saw happen (never its first value), which every press makes, from the engine's
 * bar or the Lens alike, in a thread, the ORIGIN box and a moment alike, and no mount or unmount does: one sound per press. A landing is the one change of `open` no press made
 * (the card has `CardUi.entrance`: the row is drawn open through the engine's landing and shuts at `opened`, by the fold's own close motion): it plays the close take and jolts like any
 * close, but the effect follows no cue for a mount, or the one change of `open` the landing makes, while `landing` is given (a later press follows). With motion off the post is found folded and the engine's hit is all there is: no slam. (A mount that finds the fold already open, outside a moment, makes no sound but follows the cue: the reader has the post open.) Nothing here is saved or sent: they are the reader's own page.
 */
import { useEffect, useRef } from 'react';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import { jolt } from '../../../../engine/ui/frame/jolt.ts';

const SOUND_OPTS = { group: 'below-the-fold', voices: 1 } as const;
/** The close take's slam starts about 420 ms in, and the row's close is 380 ms (engine/ui/thread/fold.tsx); the owner approved 410 on the bench. */
const SLAM_AT_MS = 410;

/** The Lens's way out of the fold, for either state (the row's bar is its own way out and its own way back). */
export const LENS_ENDS = 'Ends when you press Show post.';

export function BelowTheFoldEffect({ fold, ...props }: EffectProps) {
  /* Where there is no row (History) there is nothing to fold: the words alone. */
  return fold ? <FoldedWords fold={fold} {...props} /> : <>{props.children}</>;
}

function FoldedWords({ show, followed, moment, landing, fold, children }: EffectProps & { readonly fold: NonNullable<EffectProps['fold']> }) {
  const shown = fold.open;
  const press = fold.toggle;
  const sound = useSound();
  const moves = fold.moves;
  /* The sounds and the jolt follow a change of `shown` seen here, never its first value. */
  const seen = useRef(shown);
  const followed1 = useRef(false);
  const slam = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* A landing's own changes of `open` follow nothing: the row held open while its play is `covered` (Task 6, `useRowFolding`), and its one shut, the first seen for
   * that play. A mount may find the landing given, which follows nothing either. Any other change while `landing` is still given is the reader's press. */
  const landed = landing !== undefined;
  const shutFor = useRef<string | null>(null);
  /* Effects load lazily, so a reader may press the bar (or open it from the Lens) before this mounts. A fold starts shut for the reader and only their press opens it, so
   * mounting open outside a moment means that press already happened: follow the cue once, with no sound and no jolt (the sounds answer a press seen here; the mount is not one). */
  useEffect(() => {
    if (shown && moment === null && !landed && !followed1.current) { followed1.current = true; followed(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);
  useEffect(() => {
    if (seen.current === shown) return;
    seen.current = shown;
    /* The bar pressed, from the row's bar or the Lens: a change of `shown` seen here is a press, never a mount. The reader follows the cue once; a moment follows nothing. */
    const landingsOwn = landing !== undefined && (landing.phase === 'covered' || (!shown && shutFor.current !== landing.play));
    if (landing !== undefined && !shown) shutFor.current = landing.play;
    if (moment === null && !landingsOwn && !followed1.current) { followed1.current = true; followed(); }
    if (slam.current !== null) { clearTimeout(slam.current); slam.current = null; }
    if (shown) {
      void sound.play('below-the-fold.open', SOUND_OPTS);
    } else if (moves) {
      void sound.play('below-the-fold.close', SOUND_OPTS);
      slam.current = setTimeout(() => { slam.current = null; jolt(); }, SLAM_AT_MS);
    } else {
      void sound.play('below-the-fold.slam', SOUND_OPTS);
      jolt();
    }
  }, [shown, moves, sound, moment, landing, followed]);
  useEffect(() => () => { if (slam.current !== null) clearTimeout(slam.current); }, []);

  /* The Lens's tab: what the fold is doing to this reader now, its one control (the bar's own press), and no edge. */
  useEffect(() => {
    const label = shown ? 'Hide post' : 'Show post';
    const view: CardView = {
      progress: null,
      state: shown ? 'Open for you' : 'Folded for you',
      ends: LENS_ENDS,
      yours: !shown,
      controls: [{ kind: 'press', label, run: press }],
      notes: {},
    };
    show(view);
  }, [show, shown, press]);
  useEffect(() => () => show(null), [show]);

  /* In the post's row the engine draws the bar; this draws the words alone. */
  return <>{children}</>;
}
