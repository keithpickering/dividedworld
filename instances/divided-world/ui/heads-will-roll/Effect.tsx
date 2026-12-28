/**
 * Heads Will Roll's effect (docs/plans/2026-11-27-season-two-cards-design.md, sections 1.3 and 2; bench: docs/research/2026-11-27-heads-will-roll/01-bench.html, Space mode): the post's
 * live reaction tiles come loose and orbit inside its content area, and to react a reader catches one. The orbit (orbit.ts) is the physics; this is the screen.
 *
 * Where. The space fills the post's content area border to border (a post's body in a thread, the ORIGIN box's area in the box: engine/ui/cards/body.ts `bodyOf`, as Feelin' Fab's
 * foil), the sky (a ground and a starfield that drifts while the heads move) in the area's `ground` band under the words, which are drawn over it in light ink with a shadow (or, where Feelin' Fab's foil covers the sky, in the foil's ink: heads-will-roll.css); the heads lie in a layer in its `reach`
 * band, in front of the post (engine/ui/cards/effect-bands.ts, `useBand`): both are portaled into slots that fill the area's padding box, so they are placed at the slot's own corner. The layer takes no pointer but its heads
 * (their own `pointer-events`, since a slot and its layer take none), so whatever a reader presses in the words stays pressable. No head ever crosses the box's borders: the orbit fits every path to the box at its far point.
 *
 * Over ink. The heads are the post's reactions row, loose, and they stand in the area's `reach` band slot, in front of the post and after its words and signature in the DOM (the order `useBand` gives), so
 * no card's words hold them and none that makes its words inert while they are covered (Whoops!'s ink) takes their presses, and the layer carries
 * `data-kb-over-ink`, so another card's ink lies under them and a press on a head starts no scrub there. The layer takes no pointer itself, so a press beside every head is the ink's.
 *
 * The heads. Each chip of the deck (`EffectProps.reactions`) is a head, and the React tile is the last one. A head is its emoji alone, floating in the space like a planet, with no
 * ball or ring around it and no count drawn: its size is its count (the orbit sizes it by mass), and its label says the number. The React head is a bare "+". They are placed once in the
 * order the orbit projects them, heaviest first (the tab order), and each frame only moves them: `transform` on the head, and the roll on its emoji (the "+" stays upright). A head's size is laid out when it changes
 * (the mass changed), never in a frame; its `z-index` is written only when its rank does. A kind that joins arrives at a count of one.
 *
 * The cost. Nothing steps while the post is off screen (`watchInView`), covered (`covered`), still (reduced motion, or History's `still`), or in a box with no area (width or height 0: a hidden or not-yet-laid-out place, which shows nothing; the resize observer starts the frames when it gains area): the heads stand in set-down places, put there once
 * and again when the box or the heads change; under reduced motion alone a timer sets them down in the next place every 10 seconds while the post is in view and uncovered, a cut that moves no focus and says nothing. A frame is one orbit step and one write of each head's transform.
 *
 * Catching. A pointer press is the deck's `press` at once (the React head's waits for its click, below). The reel-in is the way through for keys, switches and every input under reduced motion, which cost the same as a catch: Enter or Space
 * on a head, or a click the browser reports with no pointer press before it (a switch), locks onto the head and the reaction lands after `reelSeconds(speed)`, the head's own speed at the press
 * (design 2.3), drawn as a thin bar under it; pressing again cancels. One head is reeled at a time. Under reduced motion a pointer press reels in too, for the same time: the speed is the one the head would have had moving (`movingSpeedOf`, the orbit's `pace` over its size).
 * The React head opens the deck's picker with only the kinds not yet on the post, at once on any input, since a picker is no catch; a pointer's opens on its click, not its press, because
 * the picker's dimmed page comes up under the finger and the release would land on it and close it (a touch held long enough to send no click was the only way it stayed open).
 *
 * A reel lets go when the post is covered (`covered` turns true), when its head's kind leaves the post, and when the post goes; going off screen does not cancel it.
 * Focus. The heads are in the `reach` band's layer, which follows the post's words in the area, so they are reached after the words and the signature, in their own order (heaviest first). The heads are drawn in tab order, so a change of counts reorders them. A browser drops focus from a node that is moved, and React puts it back on the focused node when it commits (its own selection restore), so a keyboard reader stays on their head; a test holds it.
 *
 * The author's screen (`canReact` false): the heads still orbit but are plain. Each is an image labeled with its emoji and count (and "an Overreaction" for a local kind), takes no press, and has no
 * React head, so a reader's keys have nothing to land on and nothing says to press.
 *
 * Nothing here reads who wrote the post, who played the card or whose reaction a kind is beyond the deck's own `own` (the reader's own, on their screen): the labels say "yours" only for it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { bodyBox, bodyOf, placeLayer, sameBox, type BodyBox } from '../../../../engine/ui/cards/body.ts';
import { GroundLayer, type Sparkle } from '../../../../engine/ui/cards/ground.tsx';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { watchInView } from '../../../../engine/ui/shine/inView.ts';
import { seeded } from '../seeded.ts';
import { byMass, createOrbit, headMass, ORBIT, reelSeconds, type HeadSpec, type Orbit, type ProjectedHead } from './orbit.ts';
import './heads-will-roll.css';

/** The React head's id; a kind's head is `k:<key>`, so the two never meet. */
const REACT_ID = 'react';
const kindId = (key: string): string => `k:${key}`;
/** A click this soon after a pointer press is the same gesture (the press already caught it). */
const SAME_GESTURE_MS = 800;
/** Under reduced motion the heads are set down in a new place this often (ms); a set-down is a cut, never a slide. */
const SET_DOWN_MS = 10_000;
/** A head's emoji is drawn at this share of its size: the emoji is the head, so its size alone says its count. */
const FONT_SHARE = 0.9;

export const STATE_LOOSE = 'Reactions loose in this post';
export const STATE_REELING = 'Reeling in a head';
export const LENS_REPORT = 'Press a head to catch it. By keyboard or switch, focus a head and press Enter or Space to reel it in: the reaction lands when the bar under the head fills, and pressing again to cancel lets it go. With reduced motion the heads do not glide: they are set down in new places every 10 seconds, and every press reels in. The React head opens the picker, which offers only kinds not yet on the post.';

/** One head's words: its emoji and count, then what is true of it. */
function headLabel(emoji: string, count: number, o: { readonly local: boolean; readonly mine: boolean; readonly pending: boolean; readonly plain: boolean }): string {
  const base = o.plain ? `${emoji} ${count}` : `${emoji} ${count}, press to catch`;
  return `${base}${o.local ? ', an Overreaction' : ''}${o.mine ? ', yours' : ''}${o.pending && !o.plain ? ', counting soon, press to undo' : ''}`;
}

interface Reeling { readonly id: string; readonly seconds: number }

/** The starfield's stand-in under a redrawn post: a dot in 1.5% of the terminal's empty cells, still. */
const STARS = { glyphs: '.', density: 0.015, still: true } as const;

export function HeadsWillRollEffect({ post, plays, reactions: deck, still, moment, covered, redrawn, show, followed, children }: EffectProps) {
  const { settings } = useKayfa();
  const reduced = useMotionReduced();
  const calm = still || reduced;
  /* The n-th still place the heads stand in while calm: 0 for History's still, one more every 10 seconds under reduced motion (the timer below). */
  const downN = useRef(0);
  const host = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const starfield = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  /* The sky lies in the content area's `ground` band, under the words, and the heads in its `reach` band, in front of the post and of all the engine lifts (engine/ui/cards/effect-bands.ts). Both slots fill the area's padding box. */
  const first = plays[0];
  const slotKey = { play: first?.id ?? post.id, at: first?.playedAt ?? post.createdAt };
  /* The sky is `beneath`: it is opaque and fills the post, so over another card's ground (Feelin' Fab's foil) it would hide it. The play order decides nothing between them (#2204). */
  const groundSlot = useBand(host, 'ground', redrawn ? null : { ...slotKey, beneath: true });
  /* The heads are what a reader catches, so they are drawn in `reach`: over a spun thread's ORIGIN box when the post is its opening post, and under the tape (#1911). */
  const reachSlot = useBand(host, 'reach', slotKey);
  const nodes = useRef(new Map<string, HTMLElement>());
  const ranks = useRef(new Map<string, number>());
  const sizes = useRef(new Map<string, number>());
  const [inView, setInView] = useState(false);
  /* True while the measured box has width and height: a box with no area shows nothing, so nothing steps in it. */
  const [room, setRoom] = useState(false);
  const [reeling, setReeling] = useState<Reeling | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef(0);
  const pointerHeld = useRef(false);

  const cards = settings.cardSettings;
  const orbitSettings = useMemo(() => ({
    overMass: cards['headsWillRoll.overMass'] ?? ORBIT.defaults.overMass, suns: cards['headsWillRoll.suns'] ?? ORBIT.defaults.suns, mostTurns: cards['headsWillRoll.mostTurns'] ?? ORBIT.defaults.mostTurns,
  }), [cards]);
  const reel = useMemo(() => ({
    reelBase: cards['headsWillRoll.reelBase'] ?? ORBIT.defaults.reelBase, reelPerSpeed: cards['headsWillRoll.reelPerSpeed'] ?? ORBIT.defaults.reelPerSpeed,
  }), [cards]);

  /* Seeded from the post's public id, so every screen sparkles alike. */
  const stars = useMemo<Sparkle>(() => ({ ...STARS, seed: Math.floor(seeded(`${post.id}:stars`)() * 2147483647) }), [post.id]);

  const canReact = deck?.canReact === true;
  const chips = deck?.chips ?? [];
  const specs = useMemo<HeadSpec[]>(() => [
    ...chips.map((c): HeadSpec => ({ id: kindId(c.key), count: Math.max(1, c.count ?? 1), local: c.local })),
    ...(deck && canReact ? [{ id: REACT_ID, count: 0, react: true } as HeadSpec] : []),
  ], [chips, deck, canReact]);

  /* The orbit is made once, seeded from the post's public id so every screen starts alike. */
  const orbitRef = useRef<Orbit | null>(null);
  orbitRef.current ??= createOrbit({ width: 0, height: 0 }, { seed: Math.floor(seeded(post.id)() * 2147483647), settings: orbitSettings });
  const orbit = orbitRef.current;
  /* The projection, kept for the step it was made in so a paint and a speed read share one sort. */
  const projected = useRef<readonly ProjectedHead[] | null>(null);
  const projection = useCallback((): readonly ProjectedHead[] => (projected.current ??= orbit.project()), [orbit]);
  /* The heads in tab order, heaviest first and the React head last: the orbit's own order, worked out from the specs alone so the render needs no orbit step. */
  const order = useMemo(() => specs.map((h) => ({ ...h, react: h.react === true, mass: headMass(h, orbitSettings) })).sort(byMass), [specs, orbitSettings]);

  /* The orbit takes the heads and the card's settings in a layout effect (so it is safe to run twice), before the box is measured and the heads are painted. */
  useLayoutEffect(() => {
    orbit.setSettings(orbitSettings);
    orbit.setHeads(specs);
    projected.current = null;
  }, [orbit, orbitSettings, specs]);

  /* Write the heads where the orbit has them: transform on the head, the roll on its ball, a size only when it changed, a rank only when it changed. */
  const paint = useCallback((): void => {
    for (const p of projection()) {
      const el = nodes.current.get(p.id);
      if (!el) continue;
      if (sizes.current.get(p.id) !== p.size) {
        sizes.current.set(p.id, p.size);
        el.style.width = `${p.size}px`;
        el.style.height = `${p.size}px`;
        el.style.fontSize = `${Math.max(9, p.size * FONT_SHARE)}px`;
      }
      el.style.transform = `translate(${p.x - p.size / 2}px, ${p.y - p.size / 2}px) scale(${p.scale})`;
      if (ranks.current.get(p.id) !== p.rank) { ranks.current.set(p.id, p.rank); el.style.zIndex = String(p.rank); }
      /* The emoji rolls; the "+" stays upright, since a turned "+" reads as a close. */
      const face = el.firstElementChild as HTMLElement | null;
      if (face && p.id !== REACT_ID) face.style.transform = `rotate(${p.angle}rad)`;
    }
  }, [projection]);

  /* Where the heads stand still (calm), they are put in the current set-down place and painted; otherwise they are only painted where the orbit has them. */
  const place = useCallback((): void => {
    if (calm) orbit.setDown(still ? 0 : downN.current);
    projected.current = null;
    paint();
  }, [calm, still, orbit, paint]);

  /* The box: the content area's, found again at each measure, placed over from the host. */
  useLayoutEffect(() => {
    const el = host.current, back = ground.current, front = layer.current;
    if (!el || !front) return;
    /* The layers lie in slots that fill the content area's padding box (the host's, where there is no area): the body's padding box in size, placed at the slot's own corner. */
    let body: HTMLElement | null = null;
    let placed: BodyBox = { left: 0, top: 0, w: -1, h: -1 };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => measure()) : null;
    function measure(): void {
      const now = bodyOf(el!);
      if (now !== body) {
        if (body) resize?.unobserve(body);
        if (now) resize?.observe(now);
        body = now;
        el!.toggleAttribute('data-kb-bleed', body !== null);
      }
      const m = bodyBox(el!, body);
      const box = { left: 0, top: 0, w: m.w, h: m.h };
      setRoom(box.w > 0 && box.h > 0);
      if (sameBox(box, placed)) return;
      placed = box;
      if (back) placeLayer(back, box);
      placeLayer(front!, box);
      orbit.setBox({ width: box.w, height: box.h });
      place();
    }
    resize?.observe(el);
    measure();
    return () => { resize?.disconnect(); el.removeAttribute('data-kb-bleed'); };
  }, [orbit, place, !!redrawn, groundSlot, reachSlot]); // eslint-disable-line react-hooks/exhaustive-deps -- a release draws the starfield, which is placed here

  /* The heads change (a kind joined, a count moved): they are put where the orbit has them before the browser paints. */
  useLayoutEffect(() => { place(); }, [place, specs, orbitSettings]);


  useEffect(() => {
    const el = host.current;
    return el ? watchInView(el, setInView) : undefined;
  }, []);

  /* The frames: only while the post is on screen, uncovered, moving and its box has area. */
  useEffect(() => {
    if (calm || !inView || covered || !room) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (t: number): void => {
      orbit.step(last === null ? 0 : Math.min(ORBIT.mostStep, Math.max(0, (t - last) / 1000)));
      projected.current = null;
      last = t;
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [calm, inView, covered, room, orbit, paint]);

  /* The stars' slide is their CSS animation, paused in the stylesheet: it plays only while the heads move, in view, uncovered and in a box with area. It is played and
     paused through the element's animations, not by a mark on the ground, so the post's markup is the same live and still (the moment contract). */
  const drift = !calm && inView && !covered && room;
  useEffect(() => {
    for (const a of starfield.current?.getAnimations?.() ?? []) { if (drift) a.play(); else a.pause(); }
  }, [drift, redrawn]);

  /* Under reduced motion the heads do not glide: every 10 seconds, while the post is in view and uncovered, they are set down in the next place. It moves no focus and says nothing, and a reel running on a head keeps running. */
  useEffect(() => {
    if (!reduced || still || !inView || covered) return;
    let timeout: ReturnType<typeof setTimeout>;
    const next = (): void => {
      timeout = setTimeout(() => {
        downN.current += 1;
        place();
        next();
      }, SET_DOWN_MS);
    };
    next();
    return () => clearTimeout(timeout);
  }, [reduced, still, inView, covered, place]);

  const cancelReel = useCallback((): void => {
    if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
    setReeling(null);
  }, []);
  useEffect(() => cancelReel, [cancelReel]);
  /* A cover over the post lets a reel go: nothing is caught under it (going off screen does not). */
  useEffect(() => { if (covered) cancelReel(); }, [covered, cancelReel]);
  /* A head that is gone (its kind left the post) is let go. */
  useEffect(() => { if (reeling && !specs.some((s) => s.id === reeling.id)) cancelReel(); }, [reeling, specs, cancelReel]);

  const deckNow = useRef(deck);
  deckNow.current = deck;
  const speedOf = (id: string): number => projection().find((p: ProjectedHead) => p.id === id)?.speed ?? 0;
  /* The speed a still head would have had moving, in its own widths a second: the orbit's own pace for it (px a second in the space) over its size, so a reel-in costs what a catch does. */
  const movingSpeedOf = (id: string): number => {
    const b = orbit.bodies().find((x) => x.id === id);
    return b && b.size > 0 ? b.pace / b.size : 0;
  };

  /* A reaction caught (pressed at once, or reeled in) is the reader following the cue: said once, never on sight, never in a moment or a still. */
  const followedOnce = useRef(false);
  const caught = (): void => {
    if (followedOnce.current || moment !== null) return;
    followedOnce.current = true;
    followed();
  };
  /* A reel-in on a kind's head: the reaction lands after the time a pointer catch of this head would take; again, it lets go. */
  function reelIn(id: string, key: string): void {
    if (reeling?.id === id) { cancelReel(); return; }
    cancelReel();
    const seconds = reelSeconds(calm ? movingSpeedOf(id) : speedOf(id), reel);
    setReeling({ id, seconds });
    timer.current = setTimeout(() => {
      timer.current = null;
      setReeling(null);
      /* The catch lands only where the deck is there to take it. */
      if (deckNow.current) { caught(); deckNow.current.press(key); }
    }, seconds * 1000);
  }

  function activate(id: string, key: string | null, pointer: boolean, anchor: HTMLElement): void {
    if (!deck) return;
    if (key === null) { cancelReel(); deck.picker.open(anchor, true); return; }
    if (pointer && !calm) { cancelReel(); caught(); deck.press(key); return; }
    reelIn(id, key);
  }

  /* The React head opens on its click alone: opened at the press, the picker's dimmed page would be under the release, and a press there closes it (glass/Overlay.tsx). */
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, id: string, key: string | null): void => {
    if (e.button > 0) return;
    if (key === null) { lastPointer.current = 0; return; }
    lastPointer.current = Date.now();
    pointerHeld.current = true;
    activate(id, key, true, e.currentTarget);
  };
  /* A touch tap fires pointerdown, pointerup, pointerleave, then click: a leave after the release is part of the tap and its click still follows, so only a cancel, or a leave while the
     pointer is still held (dragged off, no click will come), ends the press. Such a press must not swallow a switch's click that follows. */
  const onPointerUp = (): void => { pointerHeld.current = false; };
  const onPointerCancel = (): void => { pointerHeld.current = false; lastPointer.current = 0; };
  const onPointerLeave = (): void => { if (pointerHeld.current) { pointerHeld.current = false; lastPointer.current = 0; } };
  const onClick = (e: { currentTarget: HTMLElement }, id: string, key: string | null): void => {
    /* The press that made this click was already handled; a click with none before it is a switch or a screen reader's. */
    if (lastPointer.current !== 0 && Date.now() - lastPointer.current < SAME_GESTURE_MS) { lastPointer.current = 0; return; }
    activate(id, key, false, e.currentTarget);
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>, id: string, key: string | null): void => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
    activate(id, key, false, e.currentTarget);
  };
  /* A Space released on a button clicks it in some browsers, though its keydown was handled. */
  const onKeyUp = (e: ReactKeyboardEvent<HTMLElement>): void => { if (e.key === ' ') e.preventDefault(); };

  /* What the Lens and the mark say. */
  const reelingNow = reeling !== null;
  useEffect(() => {
    const view: CardView = { progress: null, state: reelingNow ? STATE_REELING : STATE_LOOSE, yours: deck !== undefined && canReact, controls: [], notes: {}, report: LENS_REPORT };
    show(view);
    return () => show(null);
  }, [show, reelingNow, deck !== undefined, canReact]); // eslint-disable-line react-hooks/exhaustive-deps

  const ownKinds = new Set((deck?.own ?? []).map((r) => r.kind));
  const reelNote = reeling ? `Reeling in, ${reeling.seconds.toFixed(1)} seconds. Press again to cancel.` : '';

  return (
    <div ref={host} className="dw-hwr" data-kb-hwr="">
      {redrawn || !groundSlot ? null : createPortal(<div ref={ground} className="dw-hwr-ground" aria-hidden="true"><div ref={starfield} className="dw-hwr-stars" /></div>, groundSlot)}
      <div className="dw-hwr-words">{redrawn ? <GroundLayer sparkle={stars}>{children}</GroundLayer> : children}</div>
      {reachSlot && createPortal(
      <div ref={layer} className="dw-hwr-heads" data-kb-over-ink="" data-kb-obstacle="">
        {deck && order.map((p) => {
          const chip = p.react ? null : chips.find((c) => kindId(c.key) === p.id);
          if (!p.react && !chip) return null;
          const ref = (el: HTMLElement | null): void => { if (el) nodes.current.set(p.id, el); else { nodes.current.delete(p.id); sizes.current.delete(p.id); ranks.current.delete(p.id); } };
          const face = p.react
            ? <span className="dw-hwr-face" aria-hidden="true">+</span>
            : <span className="dw-hwr-face" aria-hidden="true">{chip!.emoji}</span>;
          const common = { ref, className: `dw-hwr-head${canReact ? '' : ' dw-hwr-plain'}`, 'data-head': p.id, ...(p.react ? { 'data-react': '' } : {}), ...(p.local ? { 'data-local': '' } : {}) };
          if (!canReact) {
            return (
              <span key={p.id} {...common} role="img" aria-label={headLabel(chip!.emoji, Math.max(1, chip!.count ?? 1), { local: chip!.local, mine: false, pending: false, plain: true })}>
                {face}
              </span>
            );
          }
          const mine = chip ? ownKinds.has(chip.key) : false;
          const key = chip ? chip.key : null;
          return (
            <button
              key={p.id}
              type="button"
              {...common}
              {...(mine ? { 'data-yours': '' } : {})}
              {...(chip?.pending ? { 'data-pending': '' } : {})}
              aria-label={chip ? headLabel(chip.emoji, Math.max(1, chip.count ?? 1), { local: chip.local, mine, pending: chip.pending !== null, plain: false }) : 'React, press to pick a new reaction'}
              onPointerDown={(e) => onPointerDown(e, p.id, key)}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onPointerLeave={onPointerLeave}
              onClick={(e) => onClick(e, p.id, key)}
              onKeyDown={(e) => onKeyDown(e, p.id, key)}
              onKeyUp={onKeyUp}
            >
              {face}
              {reeling?.id === p.id && <span className="dw-hwr-reel" aria-hidden="true" style={{ animationDuration: `${reeling.seconds}s` }} />}
            </button>
          );
        })}
        <p className="dw-hwr-note" role="status">{deck?.refusal ?? reelNote}</p>
      </div>, reachSlot)}
    </div>
  );
}
