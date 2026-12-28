/**
 * What an effect is told of the landing running on its post (`EffectProps.landing`), for a card that draws its own arrival (`CardUi.entrance`): the one place it is worked out, for a live post
 * (`BoundEffect`) and for a play's moment (`MomentEffect`), whose own play lands on it the same way.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useKayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import { FRAME_FALLBACK_MS } from './landing-beats.ts';
import { OWED_START, stepOwedWiring } from './owed.ts';
import type { Plays } from './plays.ts';
import type { CardPlay, EffectProps } from './types.ts';
import { usePostLanding } from './useLanding.ts';

export interface EntranceOf {
  /** The store whose landings run on the post: the page's, or a moment's own. */
  readonly store: Plays;
  readonly post: Id;
  readonly card: string;
  /** The plays the effect draws. */
  readonly plays: readonly CardPlay[];
  /** Whether the effect is on the post's own reach: one above the post is told nothing. */
  readonly own: boolean;
  readonly covered: boolean;
}

/** The `landing` to give the effect, and `held`, stable, to call when the effect holds the post's landings or lets them go: the next owed beat waits for it. */
export function useEntrance({ store, post, card, plays, own, covered }: EntranceOf): { readonly landing: EffectProps['landing']; readonly held: (held: boolean) => void } {
  /* A card that draws its own arrival is told where the post's landing run is, while the run is one of the plays it draws (`CardUi.entrance`). The one subscription is the post's own (`useLanding.ts`). */
  const cardUi = useKayfa().ui.cards.find((c) => c.key === card);
  const entrance = cardUi?.entrance === true;
  const run = usePostLanding(store, post).run;
  const landingPlay = entrance && own && run !== null && run.phase !== 'flying' && plays.some((p) => p.id === run.play) ? run.play : null;
  const landingPhase = landingPlay !== null && run !== null && run.phase !== 'flying' ? run.phase : null;
  /* An entrance that is not a fold is owed while the post is covered: a run that reaches `opened` under a cover gives the effect nothing, and the effect is given that beat once the post is uncovered, one play at a time (owed.ts). A fold's never waits. */
  const owing = entrance && own && cardUi?.foldsRow !== true;
  const [owed, owe] = useReducer(stepOwedWiring, covered, (c) => ({ ...OWED_START, covered: c }));
  /* The plays whose `opened` beat came under a cover: the live run no longer gives them, it is the owed state that does. */
  const deferred = useRef<Set<string>>(new Set());
  /* The plays whose `opened` beat this effect has heard, live or owed: a run still at `opened` when the cover shuts again is not owed a second time. */
  const heard = useRef<Set<string>>(new Set());
  useEffect(() => { if (owing) owe({ kind: 'covered', covered }); }, [owing, covered]);
  /* A run that reaches `opened` uncovered while an owed play is given or waits is owed behind it, so it is given after it, in order, and never lost (`oweBehind`). */
  const queued = owed.giving !== null || owed.owed.length > 0;
  useEffect(() => {
    if (!owing || landingPlay === null || landingPhase !== 'opened' || heard.current.has(landingPlay)) return;
    heard.current.add(landingPlay);
    if (covered) { deferred.current.add(landingPlay); owe({ kind: 'opened', play: landingPlay }); return; }
    if (queued) { deferred.current.add(landingPlay); owe({ kind: 'behind', play: landingPlay }); }
  }, [owing, landingPlay, landingPhase, covered, queued]);
  /* A play that left the effect is no longer owed. */
  useEffect(() => {
    if (!owing) return;
    for (const id of [...owed.owed, ...(owed.giving === null ? [] : [owed.giving])]) if (!plays.some((p) => p.id === id)) { deferred.current.delete(id); heard.current.delete(id); owe({ kind: 'gone', play: id }); }
  }, [owing, owed.owed, owed.giving, plays]);
  /* The effect is given the beat for a frame, the animation frame after it was set or a timer where none comes (a hidden tab), as Landing.tsx ends its run. */
  const waiting = owed.giving !== null || (owed.owed.length > 0 && !owed.covered && !owed.held);
  useEffect(() => {
    if (!waiting) return;
    let done = false;
    const end = (): void => { if (!done) { done = true; owe({ kind: 'frame' }); } };
    const frame = requestAnimationFrame(end);
    const timer = setTimeout(end, FRAME_FALLBACK_MS);
    return () => { done = true; cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [waiting, owed.giving]);
  /* A beat already given live stays live when a cover shuts over it or others queue: it is not taken back and given again. */
  const heardLive = landingPlay !== null && heard.current.has(landingPlay) && !deferred.current.has(landingPlay);
  const live = landingPlay !== null && landingPhase !== null && !(owing && landingPhase === 'opened' && (((covered || queued) && !heardLive) || deferred.current.has(landingPlay) || owed.owed.includes(landingPlay) || owed.giving === landingPlay));
  const liveHere = live ? landingPlay : null;
  const livePhase = live ? landingPhase : null;
  const givingPlay = owing ? owed.giving : null;
  /* One object while the run stands where it was, so an effect may list it among its dependencies. */
  const landing = useMemo(() => (givingPlay !== null ? { play: givingPlay, phase: 'opened' as const } : liveHere !== null && livePhase !== null ? { play: liveHere, phase: livePhase } : undefined), [givingPlay, liveHere, livePhase]);
  const held = useCallback((h: boolean) => { if (owing) owe({ kind: 'held', held: h }); }, [owing]);
  return { landing, held };
}
