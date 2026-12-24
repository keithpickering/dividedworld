/**
 * The host of a post's landings (docs/plans/2026-12-16-play-landing-design.md, sections 1 to 3; the store is `landings.ts`, the timetable `landing-beats.ts`).
 * A play that arrives live is thrown at its post as a card: it flies in, hits, floods the post's row in the card's color (a cover) or does not (a tap),
 * and falls out through the foot while the flood leaves, and the post is drawn with the play only from the moment it has shut (`PostEffects` withholds it
 * until then). One host is mounted for each `PostEffects`. It draws nothing of its own at rest: the layers exist for a run and are gone when it ends.
 *
 * What it does for the store: it joins with the ids a play beyond the post reaches it by and its place on the page, says when the post has been framed (a
 * post the reader is looking at lands a play the moment it arrives; one scrolled to waits `LANDING_FRAMED_MS` for the reader to stay), and runs each run the
 * store gives it, telling the store `shut` when the flood has covered the row, `open` when the card has fallen and `done` a frame later, so that
 * the card's effect sees `opened` before the run is gone.
 *
 * Where the flood is drawn. The flood fills the post's row, not its content area, over every cover and layer the row draws and under the card (docs/plans/2026-12-17-landing-row-design.md):
 * a flood confined to the content area left the postbit, the date line and the foot showing beside it, and a card that draws in the row (a curtain, a fold, a smoke) was
 * seen through it or drawn over it. It is a child of the row, at the level `rowZ(order, '') + 2`, one under the card's layer at `+ 3`, so the cards' own levels (which stop at
 * `rowZ(order, '')`, and the over-ink boxes at `+ 1`) are all beneath it. The marks strip and the landed meta cell are lifted one over the over-ink boxes
 * (fold.css, `--kb-over-z` + 1), which is the flood's own level when no cover is shut: the flood is portaled in as the row's last child, so it is drawn over them by order. Its circle opens from the card's center and reaches past every corner of the row's padding box, the
 * box the layers fill, and the flood is cut to the row's corners as any layer over the row is (`data-kb-row-layer`, fold.css); the card's layer is not, since the card leaves the row. `landingPlace` (landing-place.ts) is where the card and the circle are worked out, so the host and its tests read one set of numbers.
 *
 * The clock. The state moves on timers from the start of the run, and the Web Animations API only draws: an animation that is not supported draws nothing and
 * the post still lands, on time. The timetable's last beat (the fall) waits for the post's effects to settle (`settles`, settling.ts) up to `SETTLE_CAP_MS`,
 * so a card whose effect is still loading is not uncovered on a flat frame; a card that says its own effect arrives as the landing ends (`CardUi.entrance`)
 * does not wait.
 *
 * Why the shake takes `translate`. The content area is moved by the `translate` property and never by `transform`, so an effect that sets the area's own
 * transform is not undone by it, and the property is back to nothing when the animation is over. A moved area is the containing block of anything fixed inside it,
 * and nothing the engine draws in a content area is fixed: a card's toolbar that is fixed to the window is drawn in the glass's host, outside the area. The one exception
 * found is a card's fallback dock, drawn in the post only where the glass has no host for it (Graffiti's `kb-graffiti-dockhost`); it would shift for the 220ms of a shake
 * that landed on a post being drawn on, which the owner accepted on #1816 (design question 1: the shake stays, with no guard).
 *
 * A press or a key in the row ends a run at once (passively, taking nothing from the event): the reader's click does what it was aimed at, and the landing
 * is over. At rest (the feel is off, motion is reduced, or the browser cannot animate) a run is `shut`, `open` and `done` in the same tick with nothing drawn, and the lead's hit sounds
 * softer, so the post changes at once and the one sound says where.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { useSound, useWarmSounds } from '../audio/sound.ts';
import { useMotionReduced } from '../appearance.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Id } from '../data/api.ts';
import { useFeel } from '../glass/motion.ts';
import { behindCovers, rowZ, useShutCards } from '../thread/cover.tsx';
import { bodyOf } from './body.ts';
import { faceOf, type CardFace } from './faces.ts';
import { watchFramed } from './framed.ts';
import { landingBeats, landingLook, FRAME_FALLBACK_MS, LANDING_FRAMED_MS, SETTLE_CAP_MS, type LandingBeats, type LandingLook } from './landing-beats.ts';
import { landingPlace, reachOf, type LandingPlace } from './landing-place.ts';
import { landingsOf, type LandingRun } from './landings.ts';
import { measureReach } from './marks-reach.ts';
import { actsOnPost, type Plays } from './plays.ts';
import { Postcard, PostcardBack } from './Postcard.tsx';
import type { Settling } from './settling.ts';
import type { CardPlay } from './types.ts';
import { usePostLanding } from './useLanding.ts';
import './landing.css';

export interface LandingProps {
  readonly plays: Plays;
  readonly post: Act;
  /** The board the post's thread is on, where the screen knows it: a play on the board reaches the post by it. */
  readonly board?: Id | null;
  /** Where the post's words are drawn (`PostEffects` keeps it): the host finds its content area and its row from there, and never renders an element of its own among the words. */
  readonly seat: MutableRefObject<HTMLElement | null>;
  /** The post's busy cards (settling.ts): the fall waits while any is busy. */
  readonly settles: Settling;
}

/** The throw's, the squash's and the fall's motion, as the bench draws them (docs/research/2026-12-16-play-landing/bench.src.html). */
const THROW_EASE = 'cubic-bezier(0.5, 0, 0.9, 0.4)';
const FLOOD_EASE = 'cubic-bezier(0.2, 0.7, 0.3, 1)';
const FALL_EASE = 'cubic-bezier(0.5, 0, 0.8, 0.5)';
const RECEDE_EASE = 'cubic-bezier(0.5, 0, 0.5, 1)';
const SQUASH_MS = 160;
const SHAKE_MS = 220;
/** The shake's five frames, in px: down and left, up and right, a little back, home. */
const SHAKE: readonly string[] = ['0 0', '-5px 4px', '4px -3px', '-2px 2px', '0 0'];
/** The hit's gain at rest, where only the sound says a card landed. */
const REST_GAIN = 0.6;
const GROUP = 'landing';
const VOICES = 2;

/** What a run draws: its look, the card's face where it shows one, the boxes it is drawn in and where. */
interface View {
  readonly run: LandingRun;
  readonly look: LandingLook;
  readonly beats: LandingBeats;
  readonly face: CardFace | null;
  readonly area: HTMLElement;
  readonly row: HTMLElement;
  /** Where the card lands and the flood opens and how far it reaches, in the row's padding box (`landingPlace`). */
  readonly place: LandingPlace;
  /** The card's level, and the flood's, one under it. */
  readonly z: number;
  readonly floodZ: number;
  readonly entrance: boolean;
}

export function Landing({ plays, post, board = null, seat, settles }: LandingProps) {
  const { ui, instance } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  const reduced = useMotionReduced();
  const sound = useSound();
  const landings = landingsOf(plays);
  const shut = useShutCards();
  const { run } = usePostLanding(plays, post.id);
  const [view, setView] = useState<View | null>(null);
  const cardEl = useRef<HTMLElement | null>(null);
  const floodEl = useRef<HTMLSpanElement | null>(null);
  const seamEl = useRef<HTMLSpanElement | null>(null);

  /* Every sound the instance names, from every host alike. */
  const keys = useMemo(() => [...Object.values(ui.landing?.throws ?? {}), ...Object.values(ui.landing?.hits ?? {})], [ui.landing]);
  useWarmSounds(keys);

  /* What the run's start reads, kept current: the run's own effect runs once for each landing and must not be restarted by any of it. */
  const now = { feel, reduced, sound, ui, instance, plays, post, board, seat, settles, landings, shut };
  const latest = useRef(now);
  latest.current = now;

  const homes = useMemo(() => [post.character, post.thread, board].filter((h): h is Id => typeof h === 'string' && h !== ''), [post.character, post.thread, board]);
  const homesKey = homes.join('\n');
  const rank = Date.parse(post.createdAt);

  /* The host joins once for its post and leaves with it. Drawn again under another character (a veil's own play changes the byline of the post it lands on), it rejoins, which keeps the landing that is running. */
  const spec = { homes, rank: Number.isFinite(rank) ? rank : 0 };
  useLayoutEffect(() => landings.join(post.id, spec), [landings, post.id]);
  useLayoutEffect(() => { landings.rejoin(post.id, spec); }, [landings, post.id, homesKey, rank]);

  /* Framed: the post's content area has been in view for `LANDING_FRAMED_MS` without a break. A post with no area to watch is told framed, so a play is never held for a post that cannot be looked at. */
  useEffect(() => {
    const area = seat.current ? bodyOf(seat.current) : null;
    if (area === null) { landings.framed(post.id, true); return () => landings.framed(post.id, false); }
    let timer: ReturnType<typeof setTimeout> | null = null;
    /* A watch with no observer behind it (framed.ts) answers before it returns: there is no looking to wait for, so the post is framed at once. */
    let watching = false;
    const stop = watchFramed(area, (framed) => {
      if (timer !== null) { clearTimeout(timer); timer = null; }
      if (framed && !watching) landings.framed(post.id, true);
      else if (framed) timer = setTimeout(() => { timer = null; landings.framed(post.id, true); }, LANDING_FRAMED_MS);
      else landings.framed(post.id, false);
    });
    watching = true;
    return () => { stop(); if (timer !== null) clearTimeout(timer); landings.framed(post.id, false); };
  }, [landings, post.id, seat]);

  /* The play the run is of, by the homes it may have been played on. */
  const flying = run !== null && run.phase === 'flying' ? run : null;
  const runKey = flying === null ? '' : `${flying.play}\n${flying.index}\n${flying.lead}`;

  /* A run begins: at rest it is over in this tick, and otherwise its layers are mounted (`view`) and `perform` draws them. */
  useLayoutEffect(() => {
    if (flying === null) return;
    const l = latest.current;
    const found = [l.post.id, ...homes].map((h) => l.plays.get(h).plays.find((p) => p.id === flying.play)).find((p): p is CardPlay => p !== undefined);
    const rules = found === undefined ? undefined : l.instance.cards.find((c) => c.key === found.card);
    const cardUi = found === undefined ? undefined : l.ui.cards.find((c) => c.key === found.card);
    const draws = found !== undefined && (cardUi?.Effect !== undefined || cardUi?.drawnBy !== undefined) && (actsOnPost(found) || found.reach !== undefined);
    const look = landingLook(found ?? {}, rules === undefined ? undefined : { alignment: rules.alignment, draws, behind: behindCovers(cardUi ?? (found === undefined ? undefined : { key: found.card }), l.shut, l.ui.rowOrder) });
    const id = l.post.id;
    const area = l.seat.current ? bodyOf(l.seat.current) : null;
    const row = area?.closest<HTMLElement>('[data-kb-post-row]') ?? null;
    /* A browser that cannot animate draws no landing, and the post lands at once as at rest. */
    if (l.feel === null || l.reduced || area === null || row === null || typeof area.animate !== 'function') {
      l.landings.shut(id);
      l.landings.open(id);
      l.landings.done(id);
      const hit = ui.landing?.hits[look.flavor ?? 'back'];
      if (flying.lead && hit !== undefined) void l.sound.play(hit, { group: GROUP, voices: VOICES, gain: REST_GAIN });
      return;
    }
    const face = look.face === 'card' && rules !== undefined ? faceOf(rules, cardUi, l.instance.settings, l.ui.copy?.cardKinds) : null;
    /* Measured as the run starts: the card and the flood are placed against the area and the row as they stand. The card stays there; the flood follows the row if it is resized under it (below). */
    const place = landingPlace({ area: area.getBoundingClientRect(), row: row.getBoundingClientRect(), rowBorder: { left: row.clientLeft, top: row.clientTop }, rowInner: { width: row.clientWidth, height: row.clientHeight } });
    const z = rowZ(l.ui.rowOrder, '');
    setView({ run: flying, look, beats: landingBeats(look.kind, l.feel.pace, flying.index), face, area, row, place, z: z + 3, floodZ: z + 2, entrance: cardUi?.entrance === true });
  }, [runKey]);

  /* The store dropped the run the view draws (its host was replaced, or something else ended it): the view goes with it, and its layers, timers and sounds are undone below.
   * The test is made on the view as it will stand, not as this render saw it: where one run ends and the next starts in one notification, the effect above has
   * just set the next run's view, and that view is kept. */
  useLayoutEffect(() => {
    if (view === null) return;
    setView((v) => (v !== null && (run === null || run.play !== v.run.play || run.index !== v.run.index) ? null : v));
  }, [view, run]);

  /* Drawn: the animations and the timers of the run, undone together. */
  useLayoutEffect(() => {
    if (view === null) return;
    const l = latest.current;
    const { beats, look, run: r, area, row, place } = view;
    const id = l.post.id;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const drawn: Animation[] = [];
    let frame: number | null = null;
    let over = false;
    const waiting: { release: (() => void) | null } = { release: null };
    const draw = (el: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null => {
      if (el === null || typeof el.animate !== 'function') return null;
      const a = el.animate(frames, options);
      drawn.push(a);
      return a;
    };
    /*
     * The flood follows the row it fills (issue #1940). A row can be resized while the landing plays (a moment's words typed out again, a cover opening on them), and a
     * circle sized once would leave the corners the row grew into bare. While the run is drawn the row is watched: each resize gives the flood's circle the reach to the
     * new farthest corner from the same center (`reachOf`), and the seam the new foot, set on the running animations, so their timing stays the run's. The card is not
     * moved: it is where it was thrown.
     */
    const at = `${place.origin.x}px ${place.origin.y}px`;
    const circle = (px: number): Keyframe[] => [{ clipPath: `circle(0px at ${at})` }, { clipPath: `circle(${px}px at ${at})` }];
    const toFoot = (h: number): Keyframe[] => [{ transform: 'translateY(0)' }, { transform: `translateY(${h}px)` }];
    const reframe = (a: Animation | null, frames: Keyframe[]): void => {
      const effect = a?.effect as KeyframeEffect | null | undefined;
      if (effect && typeof effect.setKeyframes === 'function') effect.setKeyframes(frames);
    };
    let radius = place.radius;
    let foot = row.clientHeight;
    let floodOpen: Animation | null = null;
    let seamFall: Animation | null = null;
    const follow = (): void => {
      if (over) return;
      const reach = reachOf(place.origin, { width: row.clientWidth, height: row.clientHeight });
      if (reach !== radius) { radius = reach; reframe(floodOpen, circle(radius)); }
      if (row.clientHeight !== foot) { foot = row.clientHeight; reframe(seamFall, toFoot(foot)); }
    };
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(follow) : null;
    resized?.observe(row);
    const later = (ms: number, fn: () => void): void => {
      if (ms <= 0) fn();
      else timers.push(setTimeout(fn, ms));
    };
    const stop = (): void => {
      over = true;
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
      waiting.release?.();
      waiting.release = null;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      resized?.disconnect();
      for (const a of drawn) a.cancel();
      drawn.length = 0;
      row.removeEventListener('pointerdown', press, true);
      row.removeEventListener('keydown', press, true);
    };
    /* The reader's press or key: the landing is over, and what the press was aimed at goes on. */
    function press(): void {
      if (over) return;
      stop();
      l.landings.open(id);
      l.landings.done(id);
      setView(null);
    }
    row.addEventListener('pointerdown', press, { capture: true, passive: true });
    row.addEventListener('keydown', press, { capture: true, passive: true });

    const sounds = ui.landing;
    const key = look.flavor ?? 'back';
    const lead = r.lead;
    const cover = look.kind === 'cover';

    /* The card: thrown in, squashed where it hits. */
    draw(cardEl.current, [
      { opacity: 0, transform: 'scale(3.2) rotate(-22deg)' },
      { opacity: 1, offset: 0.35 },
      { opacity: 1, transform: 'scale(1) rotate(-5deg)' },
    ], { duration: beats.throwMs, delay: beats.startAt, easing: THROW_EASE, fill: 'both' });
    draw(cardEl.current, [
      { transform: 'scale(1) rotate(-5deg)' },
      { transform: 'scale(1.06, 0.94) rotate(-5deg)' },
      { transform: 'scale(1) rotate(-5deg)' },
    ], { duration: SQUASH_MS, delay: beats.hitAt, fill: 'none', composite: 'replace' });
    /* The flood opens from the card's center past every corner of the row, and the area shakes where the lead hits. */
    if (cover) floodOpen = draw(floodEl.current, circle(radius), { duration: beats.floodMs, delay: beats.hitAt, easing: FLOOD_EASE, fill: 'both' });
    const shake = lead ? draw(area, SHAKE.map((translate) => ({ translate })), { duration: SHAKE_MS, delay: beats.hitAt, easing: 'linear', fill: 'none' }) : null;
    /* The marks' reach may have been measured while the area was off its place, so it is measured again as the shake ends or is stopped. */
    if (shake !== null) shake.onfinish = shake.oncancel = () => measureReach(area);

    /* The sting: the throw as the card starts, the hit as it lands; the throw runs at the feel's pace. */
    if (lead) {
      const throwKey = sounds?.throws[key];
      const hitKey = sounds?.hits[key];
      if (throwKey !== undefined) later(beats.startAt, () => { void l.sound.play(throwKey, { group: GROUP, voices: VOICES, rate: 1 / (l.feel?.pace || 1), caption: null }); });
      if (hitKey !== undefined) later(beats.hitAt, () => { void l.sound.play(hitKey, { group: GROUP, voices: VOICES }); });
    }

    /* The fall: the card drops through the foot and the flood's top edge, the seam on it, falls to its foot. */
    const fall = (): void => {
      if (over) return;
      draw(cardEl.current, [
        { opacity: 1, transform: 'translateY(0) rotate(-5deg)' },
        { opacity: 1, transform: 'translateY(140%) rotate(24deg)', offset: 0.85 },
        { opacity: 0, transform: 'translateY(170%) rotate(28deg)' },
      ], { duration: beats.fallMs, easing: FALL_EASE, fill: 'forwards', composite: 'replace' });
      if (cover) {
        const recede = { duration: beats.recedeMs, delay: beats.recedeAt - beats.openAt, easing: RECEDE_EASE, fill: 'forwards' } as const;
        draw(floodEl.current, [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }], recede);
        foot = row.clientHeight;
        seamFall = draw(seamEl.current, toFoot(foot), recede);
      }
      later(beats.fallMs, () => {
        if (over) return;
        l.landings.open(id);
        /* `done` comes with the next frame, or on a timer where none will (a hidden tab draws none): whichever is first, once. */
        const finish = (): void => {
          if (over) return;
          stop();
          l.landings.done(id);
          setView(null);
        };
        frame = requestAnimationFrame(finish);
        later(FRAME_FALLBACK_MS, finish);
      });
    };
    /* The wait before the fall: the post's effects are drawn under the flood, and the fall holds while any is still moving the layout or the words. */
    const open = (): void => {
      if (over) return;
      if (view.entrance || !l.settles.busy()) { fall(); return; }
      const go = (): void => { waiting.release?.(); waiting.release = null; fall(); };
      const unsubscribe = l.settles.subscribe(() => { if (!l.settles.busy()) go(); });
      const cap = setTimeout(go, SETTLE_CAP_MS);
      waiting.release = () => { unsubscribe(); clearTimeout(cap); };
    };
    later(beats.shutAt, () => { if (!over) l.landings.shut(id); });
    later(beats.openAt, open);
    return stop;
  }, [view]);

  if (view === null) return null;
  const { face, place: { card }, z, floodZ } = view;
  const placed: CSSProperties = { left: card.left, top: card.top };
  return (
    <>
      {createPortal(
        <div className="kb-landing-layer" aria-hidden="true" style={{ zIndex: z }}>
          {face !== null
            ? <Postcard ref={cardEl} face={face} size="fan" className="kb-landing-card" width={card.width} style={placed} />
            : <PostcardBack ref={cardEl} size="fan" {...(ui.cardBack ?? {})} className="kb-landing-card" width={card.width} style={placed} />}
        </div>,
        view.row,
      )}
      {view.look.kind === 'cover' && face !== null && createPortal(
        <div className="kb-landing-flood kb-glass-pane" data-kb-row-layer="" data-kb-cut="none" aria-hidden="true" style={{ '--kb-card-color': face.art.color, zIndex: floodZ } as CSSProperties}>
          <span ref={floodEl} className="kb-glass-pane-face"><span ref={seamEl} className="kb-landing-seam" /></span>
        </div>,
        view.row,
      )}
    </>
  );
}
