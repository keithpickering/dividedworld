/**
 * A thread's stamp (docs/plans/2026-12-20-press-and-landing-sounds-plan.md, Task 6): the one `LandingState`, the one timer and the playing of
 * the rule in `post-landing.ts`, for the thread that shows posts as they land.
 *
 * `release` shows the held Acts the feed would show, at the stamp's moment: at once where that is now, else from the one timer, which a later
 * landing never re-arms or moves (it only makes the waiting release a forced one). A timer that is late is not waited for: the next release
 * makes it. A release that would show nothing (a gap before what is held, nothing held, the tail not loaded) plays and waits for nothing.
 * Where no stamp would be heard (the instance names no `land`, the interface bus is off, the tab is hidden, or the page has had no gesture
 * yet, so its sound is locked) a release is made at once. A hidden tab's audio clock stands still, so stamps played there would all sound
 * together when the reader came back.
 * A reveal's or an announced Turn's band has sounds of its own, so a release that shows nothing but bands is made at once with no stamp. A band
 * that lands behind a waiting post comes in with that post, in the thread's order.
 *
 * `opened` is told when the thread's first page is shown, and when the page of the reader's own reply is, and plays the still render if a
 * form expected this thread (`postLandings`), which is taken once whether or not it can be heard. `cancel` drops a waiting release, for a
 * caller that replaces the pages shown; unmounting drops it too, and the next page read shows them. A caller that shows the Acts itself
 * cancels nothing: the waiting release then shows only what has come since. `coming` says a release is waiting, so the bar does not offer what is
 * about to appear by itself.
 *
 * The clock is `performance.now()` throughout, which a device clock set back cannot turn back.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch } from 'react';
import { interfaceSoundOn, soundUnlocked, useSound, useWarmSoundsWhenInterfaceOn } from '../audio/sound.ts';
import { motionReduced } from '../appearance.ts';
import { useKayfa } from '../context.tsx';
import { isEvent } from './event.ts';
import { feedReducer, type Feed, type FeedAction } from './feed.ts';
import { land, NO_LANDING, postLandings, type LandingState } from './post-landing.ts';

export interface Stamp {
  release(feed: Feed, force: boolean): void;
  opened(thread: string): void;
  cancel(): void;
  readonly coming: boolean;
}

interface Waiting { readonly timer: ReturnType<typeof setTimeout>; readonly showAt: number; force: boolean }

export function useStamp(dispatch: Dispatch<FeedAction>): Stamp {
  const sounds = useKayfa().ui.boardSounds?.land;
  const sound = useSound();
  useWarmSoundsWhenInterfaceOn(sounds ? [sounds.key, sounds.still] : undefined);
  /* Read when called, so the functions handed back never change. */
  const latest = useRef({ sounds, sound });
  latest.current = { sounds, sound };
  const state = useRef<LandingState>(NO_LANDING);
  const waiting = useRef<Waiting | null>(null);
  const [coming, setComing] = useState(false);

  /* Drops the waiting release, and hands it back. */
  const drop = useCallback((): Waiting | null => {
    const was = waiting.current;
    if (!was) return null;
    clearTimeout(was.timer);
    waiting.current = null;
    setComing(false);
    return was;
  }, []);
  const cancel = useCallback(() => { drop(); }, [drop]);
  /* A reply may be answered after the reader has left the thread: nothing plays or waits then. */
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; cancel(); };
  }, [cancel]);

  /* The instance's stamp, where one played now would be heard now. */
  const audible = useCallback(() => (interfaceSoundOn() && soundUnlocked() && !document.hidden ? latest.current.sounds : undefined), []);

  /* The stamp for something landing now, played if it is to have a sound of its own; when it is to show. */
  const stamp = useCallback((now: number, motion: boolean): number => {
    const named = audible();
    if (!named) return now;
    const landed = land(state.current, now, named.leadMs, motion);
    state.current = landed.state;
    if (landed.play) void latest.current.sound.play(landed.play === 'full' ? named.key : named.still, { group: 'board.land', voices: 1, fadeMs: 5, caption: null });
    return landed.showAt;
  }, [audible]);

  const release = useCallback((feed: Feed, force: boolean) => {
    if (gone.current) return;
    const slide = !motionReduced();
    /* Whether it shows anything that stamps: with nothing to show, or bands alone, it neither plays nor waits. */
    const { shown } = feedReducer(feed, { type: 'release', slide: false, force });
    const lands = [...feed.held.values()].some((a) => shown.has(a.id) && !isEvent(a));
    const now = performance.now();
    const held = waiting.current;
    if (held && audible() && now < held.showAt) { held.force ||= force; return; }
    const late = drop();
    const show = { type: 'release', slide, force: force || (late?.force ?? false) } as const;
    /* A late release is made now, under the stamp already played for it. */
    const showAt = late || !lands ? now : stamp(now, slide);
    if (showAt <= now) { dispatch(show); return; }
    const timer = setTimeout(() => {
      const due = waiting.current!;
      waiting.current = null;
      setComing(false);
      dispatch({ ...show, force: due.force });
    }, showAt - now);
    waiting.current = { timer, showAt, force: show.force };
    setComing(true);
  }, [dispatch, drop, audible, stamp]);

  const opened = useCallback((thread: string) => {
    const now = performance.now();
    /* A page that opens is shown whole already: the still render, as under reduced motion. */
    if (postLandings.take(thread, now)) stamp(now, false);
  }, [stamp]);

  return useMemo(() => ({ release, opened, cancel, coming }), [release, opened, cancel, coming]);
}
