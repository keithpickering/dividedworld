/**
 * Glitter Bomb's effect (docs/plans/2026-11-06-shine-design.md, sections 2, 3, 5 and 6; the card itself,
 * docs/plans/2026-11-01-card-mechanic-design.md, section 8): every post of the character it was cast on glitters while it is up, a
 * week at most, then stops by itself. About 4,200 flakes of a post (one per 70 px squared, thickest around a seeded burst point) are
 * the engine's (engine/ui/shine/flakes.ts); this file is Divided World's inks and the host. It is decoration, never an obstacle: three
 * canvases go around the words, all hidden from assistive tech, none taking the pointer or any room. Under them, the settled flakes
 * unlit (the base, painted only when the board, the size or the settled count changes) and over that what the light changes this
 * frame (the lit flakes, their flares and the loose glitter); over the words, the burst. A canvas the browser re-rasters every frame
 * of a scroll is then the sparse one, never 4,200 flakes, and the words keep their text shadow in the board's ground. Every pixel the engine draws
 * is held inside the readable band the board leaves free of the post's inks (engine/ui/shine/band.ts), but the dark board's
 * glints, the few flakes facing the light, which leave it by decision (shine design section 5, issue #340); so
 * nothing here proves a palette's contrast at run time. The accessible path is reduced motion: no burst, every flake placed at once, the light at rest.
 *
 * Until its burst it shows 15% of its flakes. The burst waits for the reader to be looking at the post and at the spot it goes off
 * from: the post must be framed (the engine's `framed.ts`: 85% of its content area, or 85% of the clear view for a post taller than
 * the window, in view) and the burst point (`.dw-glitter-origin`, handed to the watch as its spot) must be in the clear view, both held
 * `ARM_MS` by the loop's clock; then the rest fly out of it and land. The post is framed so the burst is not spent on a post still
 * creeping up from under the HUD, where it would go off unseen. The spot is judged as well because the burst is the joke: a post
 * taller than the window is framed while its burst point is still below the fold, and a burst that went off there would be missed, so
 * it is by design that it waits until that part is on screen. A scroll that only passes by fires nothing. The burst fires once per mount: leaving and coming back shows every flake landed. Out of view the flakes object is released and dropped (it is deterministic, so it is built
 * again from its seed when the post returns, at ~4,200 flakes a post this is the memory of a long scroll), and so is the cling
 * registration. The surface is `sticky` for cling (a mouse passing over, or a finger slid over it, picks glitter up, which lands loose on a post, the reader's own
 * and never saved or sent; the pointer is over it as the body it covers, since it takes none itself), and unmounting unregisters it and drops the loose glitter.
 * What a pointer picks up is taken off the post, and the mount remembers it (`taken`), so its gap survives a rebuild from the seed.
 * A play's moment runs this same live effect (the engine gives it the moment's own clock and no reader; this effect never reads
 * either). A kept post (`kept`, docs/plans/2026-11-12-glitter-keeps-design.md,
 * section 4: written while the play was up, loaded after it wore off) starts as a post that has already fired: no burst point is
 * watched and the flakes are built landed, while the loop, the glints, cling and the shake run as for any live post. `kept` is read once, at
 * mount, and is no dependency of the effect: a post on screen when the week ends gets `kept` from the engine mid-life and must not be
 * built again (its glitter would jump to a new load's seed), so it keeps what it shows and the next load draws it settled.
 *
 * The seed is `${play.id}:${post.id}`, both public, then a draw made for this mount (`chance.seed()`), so each load's burst goes off
 * from its own spot and leaves its own glitter, and two posts of one character differ; the mount keeps it, so a post that
 * leaves view and returns shows the same glitter.
 * Nothing here reads who owns a post, who played on it, or any class. The page's one loop (loop.ts) draws the post only while
 * it is in view. The band is read from the tokens the board resolves for this post, after mount, and held: they change only
 * with `data-kb-mode` or `data-kb-effects` (Brighter effects: a bright band, free of the readable band,
 * docs/plans/2026-11-08-brighter-effects-design.md) on the root or the device's color scheme, so it is read in setup (mount and
 * resize) and when any changes, never per draw (a getComputedStyle and a few property reads, ~30 times a second per post). A
 * board that cannot be read draws nothing and leaves the words bare, and is read again at the next setup or board change. That
 * change also asks for one more draw by itself, since a board can change while the loop sleeps.
 *
 * Where. The glitter covers the post, not only its words (2026-11-06: "the card effect should apply to the entire post in all cases"): it
 * is drawn in two bands of the content area (engine/ui/cards/effect-bands.ts, `useBand`; docs/plans/2026-12-18-effect-bands-design.md). The
 * settled flakes (the under and lit canvases and the burst point) stand on one surface in the `ground` band, the burst's canvas in the `air`
 * band over everything solid. Each band's slot fills the area's padding box (engine/ui/cards/body.ts): in the thread the post body's (`.kb-act-main`,
 * bar to bar), in the ORIGIN box the box's area (`.kb-origin-area`, under its band, border to border), and only where there is no content area
 * (Stick Around's view) the host's own. The nearest area is the one it paints. The surface is placed at its slot's corner, inline, over the box
 * the effect paints. A pointer
 * over what the engine lifts over the ink inside that area is the lifted thing's, not the glitter's; so the opening post's glitter
 * ignores a pointer in the ORIGIN box, which is lifted whole over it, while the box's own glitter hears a pointer in its area. That
 * check is the host's `refuses` on its cling registration, asked of every pickup, the first over the host and each the page-wide layer hears
 * after it (flakes.ts `onMove`); flakes already carried ride the pointer wherever it goes.
 * The surface is what cling knows, so a flake can land anywhere on the post, in the surface's px (the `air` canvas is the same box). Painting the
 * body, the host marks itself `data-kb-bleed`, which glitter.css reads for the words. The host watches the body's size as well as its own.
 *
 * How often. The body changes more of the screen in a draw than the words did, so it is redrawn at the share of the loop's rate that
 * keeps the screen area it changes a second to what the words' box changed (engine/ui/cards/body.ts `paintShare`, issue #304), and a
 * draw the loop hands a span (the rows on screen) repaints only the lit flakes on those rows (engine/ui/shine/flakes.ts `drawLit`).
 *
 * Units: the box is CSS px (engine/ui/cards/body.ts `bodyBox`, fractions kept); the canvases are sized to round(box x density)
 * with the density the loop returns (at most 2), and their CSS size is the surface's (100%). A resize builds
 * the flakes again and, because sizing the backing stores clears them, repaints the canvases under the words at once with the last light and the
 * band already held.
 *
 * Memory: the over canvas has a backing store only while a burst is in the air (sized when it runs, zeroed when it ends);
 * a post out of view zeroes all three. Reduced motion turned on mid-burst lands what is in the air at rest. The 40% watcher
 * stops once the burst has fired.
 */
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motionReduced, useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { GroundLayer, type Sparkle } from '../../../../engine/ui/cards/ground.tsx';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import type { EffectProps } from '../../../../engine/ui/cards/types.ts';
import { seeded } from '../seeded.ts';
import { bodyBox, bodyOf, liftedOver, paintScale, paintShare, placeLayer, sameBox, unturned, type BodyBox } from '../../../../engine/ui/cards/body.ts';
import { bandFor, type Band } from '../../../../engine/ui/shine/band.ts';
import { burst, cling, dropLoose, drawBurst, drawLoose, landAll, loose, makeFlakes, release, stepBurst, type Flakes } from '../../../../engine/ui/shine/flakes.ts';
import { watchFramed } from '../../../../engine/ui/cards/framed.ts';
import { type Light } from '../../../../engine/ui/shine/light.ts';
import { register, unregister, wake, type Span } from '../../../../engine/ui/shine/loop.ts';
import './glitter.css';

/** The flakes' inks: the seven rainbow inks, each a plain flake's color and together the rainbow a holographic flake throws, then silver three times, the holographic flakes, a third of the glitter. */
export const GLITTER_INKS: readonly string[] = Object.freeze(['#ff3b4a', '#ff9a2e', '#ffd23f', '#3ddc6b', '#2fd6ff', '#4a6bff', '#b65cff', '#dfe4ec', '#dfe4ec', '#dfe4ec']);
/** The index from which inks are holographic (the silver); the seven before it are plain, and the rainbow the holographic ones throw. */
export const GLITTER_HOLO = 7;
/** The flare, the heart of a dark-board glint, and the puff's tint (the engine names no color; this is Divided World's). It only lightens. */
export const GLITTER_GLINT = '#ffffff';
/** CSS px squared per flake. */
const AREA = 70;
/** How long, by the loop's clock, the post must stay framed, with its burst point in the clear view, first. */
const ARM_MS = 300;

export function GlitterBombEffect({ post, plays, kept, covered, redrawn, children }: EffectProps) {
  const { chance } = useKayfa();
  const host = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const flash = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const play = plays[0]!;
  const seed = `${play.id}:${post.id}`;
  /* The settled flakes (the base, the lit flakes and the loose glitter) lie in the content area's `ground` band, under the words; the flakes in the air, the burst, in its `air` band, over everything solid (engine/ui/cards/effect-bands.ts). A redrawn post draws neither. */
  const key = redrawn ? null : { play: play.id, at: play.playedAt };
  const groundSlot = useBand(host, 'ground', key);
  const airSlot = useBand(host, 'air', key);
  /* A redrawn post (Console Slog) is sparkled in its terminal instead: the same seed (public ids), still under reduced motion. */
  const reduced = useMotionReduced();
  const sparkle = useMemo<Sparkle>(() => ({ glyphs: "*+.'", density: 0.025, seed: Math.floor(seeded(seed)() * 2147483647), still: reduced }), [seed, reduced]);
  /* `kept` is read at mount through a ref and is never a dependency: it flips from absent to true while a post is on screen when its
     play's week ends, and that post keeps the glitter it has (the effect is not built again, so its seed does not change); the next load
     draws it settled. */
  const keptAtMount = useRef(kept === true);
  /* A post under a curtain is out of view: no burst arms or fires, reduced motion included. The effect below reads this at each draw and
     is told when it opens (`opened`), so the 300 ms wait starts then, as for a post that had just scrolled in. */
  const coveredNow = useRef(covered);
  coveredNow.current = covered;
  const opened = useRef<() => void>(() => {});
  useEffect(() => { if (!covered) opened.current(); }, [covered]);

  useEffect(() => {
    const el = host.current, face = surface.current, below = under.current, lit = flash.current, above = over.current, spot = mark.current;
    if (!el || !face || !below || !lit || !above || !spot) return;
    /* This mount's glitter: its own burst point and resting places, kept until it unmounts. Its draw reads nothing about a reader, only
       what makes one load's glitter differ from the next. */
    const drawn = `${seed}:${chance.seed().toString(36)}`;
    /* The flakes a pointer took off this post during the mount (engine/ui/shine/flakes.ts `take`): a build from the seed leaves them out,
       so a post that leaves view and returns shows the gaps a sweep left (docs/plans/2026-11-21-glitter-hands-plan.md). */
    const taken = new Set<string>();
    let flakes: Flakes | null = null;
    let unclung: (() => void) | null = null;
    /* Whether this mount's burst has fired; whether the post is framed with the burst point in the clear view, and since when by the loop's
       clock (null until a draw sees it there): all outlive a flakes object. */
    let fired = keptAtMount.current;
    let aimed = false;
    let aimedAt: number | null = null;
    /* The burst's own watch: the post framed and the burst point in the clear view. The loop draws it (it waits for the post to be seen) and
       times the wait. It stops once the burst has fired, so a long scroll past the post handles no more of its callbacks. `armed` is false
       until the first watch is made, after the first setup. */
    let stopWatch: () => void = () => {};
    const stopWatching = (): void => { stopWatch(); stopWatch = () => {}; };
    let armed = false;
    /* The watch is made again, on the content area the host is under now and with the burst point where it stands now, when either moved:
       the watch reads its area once, so a host a takeover moved under another area would leave it on a detached one, which never reports
       framed, and the burst would never go off; and the point is measured only on the engine's reports, so one placed after the first answer
       (the first draw puts it at its seeded place, a setup draws it again) would leave the answer given for the post's middle, and a post
       taller than the window could burst below the fold, unseen. A new watch answers at once, from what the engine already knows of the area.
       An answer that has not changed leaves the 300 ms wait running (a watch made again must not restart it), and a burst that has fired
       needs no watch. */
    const rewatch = (): void => {
      if (fired || !armed) return;
      /* The new watch is made before the old one stops: an area the engine already watches is not reported again, so a watch made on it with
         the old one gone would wait for a report that does not come, where one made beside it copies what is known and measures at once. */
      const before = stopWatch;
      stopWatch = watchFramed(bodyOf(el) ?? el, (framed) => {
        if (framed !== aimed) { aimed = framed; aimedAt = null; }
        if (framed) wake(el);
      }, { spot });
      before();
    };
    /* The size painted (what the loop and the drawing are handed) and where it stands from the host (the layer's placement). */
    let box = { w: 0, h: 0 };
    let placed: BodyBox = { left: 0, top: 0, w: 0, h: 0 };
    let density = 1;
    /* The share of the density the body is drawn at, and of the flakes it holds per px squared (engine/ui/cards/body.ts `paintScale`). */
    let scale = 1;

    /* The band where this post sits, or null when the board's tokens cannot be read (nothing is drawn then). */
    const readBand = (): Band | null => {
      try { return bandFor(el); } catch (err) { console.error(err); return null; }
    };
    /* The band as last read; null until read, and again after a board that could not be read. Draws use it and never read. */
    let band: Band | null = null;
    /* True while the backing stores are freed (out of view); the next draw sizes the under canvases again. */
    let freed = false;
    /* What the under canvas shows: the flakes object and its `baseKey`; null when it was cleared (sized) or shows nothing. */
    let based: { f: Flakes; key: string } | null = null;
    /* Whether loose flakes were drawn on the lit canvas last time: the next draw clears it whole. */
    let looseShown = false;
    /* The last light and time drawn, for a synchronous repaint after a resize cleared the canvas. */
    let last: { light: Light; t: number } | null = null;
    const unclingNow = (): void => { unclung?.(); unclung = null; };
    /* Lets go of the flakes: what is in the air lands and gives the page-wide cap back, and the cling registration goes. */
    const drop = (): void => {
      unclingNow();
      if (flakes) release(flakes);
      flakes = null;
    };
    const redraw = (): void => { wake(el); };
    /* The flakes, built from the seed on first use; one built after the burst fired is built landed. */
    const ensure = (): Flakes | null => {
      if (flakes) return flakes;
      if (box.w <= 0 || box.h <= 0) return null;
      flakes = makeFlakes({ seed: drawn, box, inks: GLITTER_INKS, holo: GLITTER_HOLO, density: AREA / (scale * scale), glint: GLITTER_GLINT, taken });
      /* The point the burst watches stands on the burst point, in the surface's px. */
      spot.style.left = `${flakes.origin.x}px`;
      spot.style.top = `${flakes.origin.y}px`;
      rewatch();
      if (fired) landAll(flakes);
      clingTo();
      return flakes;
    };
    /* Cling knows the surface, so a flake lands in its px; the surface takes no pointer and holds nothing a pointer hits, so the
       pointer is over it as the element it covers, the body, else the host (`hit`, issue #399). Registered again when that changes. */
    const clingTo = (): void => {
      unclingNow();
      if (flakes) unclung = cling.register(face, { sticky: true, flakes, landed: redraw, hit: body ?? el, refuses: (t) => liftedOver(t, body) });
    };
    /* The over canvas has a backing store only while a burst is in the air. */
    const sizeOver = (): void => {
      const w = Math.round(box.w * density), h = Math.round(box.h * density);
      if (above.width !== w || above.height !== h) { above.width = w; above.height = h; }
    };
    const freeOver = (): void => { if (above.width !== 0 || above.height !== 0) { above.width = 0; above.height = 0; } };
    /* `span`: the rows on screen whose lit flakes are redrawn (the loop's), or null for all of them. */
    const paint = (light: Light, now: number, idle: boolean, span: Span | null = null): boolean => {
      const u = below.getContext('2d'), l = lit.getContext('2d');
      if (!u || !l) return false;
      const f = band ? ensure() : null;
      /* The flakes clear what they drew over the base themselves; loose flakes, which the host draws there, it clears. */
      if (!band || !f || looseShown) { l.setTransform(1, 0, 0, 1, 0, 0); l.clearRect(0, 0, lit.width, lit.height); looseShown = false; }
      if (!band || !f) {
        if (based) { u.setTransform(1, 0, 0, 1, 0, 0); u.clearRect(0, 0, below.width, below.height); based = null; }
        freeOver();
        return false;
      }
      /* Reduced motion has no burst: the flakes are placed at once. Otherwise it waits for the burst point to stay in view. */
      let arming = false;
      const held = coveredNow.current;
      if (!fired && !held && aimed && !motionReduced()) {
        aimedAt ??= now;
        arming = now - aimedAt < ARM_MS;
      }
      if (!fired && !held && (motionReduced() || (aimed && !arming))) { fired = true; stopWatching(); burst(f, now); }
      /* Reduced motion turned on mid-burst: what is in the air lands where it was headed (release), and the over canvas goes. */
      if (f.flying > 0 && motionReduced()) release(f);
      const busy = fired ? stepBurst(f, now) : false;
      /* The unlit flakes, only when what they depend on changed; what the light changes goes over them, fresh each draw. */
      const key = f.baseKey(band);
      if (based?.f !== f || based.key !== key) {
        u.setTransform(1, 0, 0, 1, 0, 0); u.clearRect(0, 0, below.width, below.height);
        f.drawBase(u, band, density);
        based = { f, key };
      }
      f.drawLit(l, light, band, now, idle, density, span);
      looseShown = loose(face).length > 0;
      drawLoose(face, l, light, band, now, idle, density);
      if (busy) {
        sizeOver();
        const o = above.getContext('2d');
        if (o) { o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, above.width, above.height); drawBurst(o, f, band, now, density); }
      } else freeOver();
      return busy || arming;
    };
    const size = (): void => {
      below.width = lit.width = Math.round(box.w * density);
      below.height = lit.height = Math.round(box.h * density);
      based = null;
      freeOver();
      freed = false;
    };
    /* Out of view: the flakes and every backing store go; the next draw sizes the under canvases and builds the flakes fresh. */
    const leave = (): void => { drop(); below.width = below.height = lit.width = lit.height = 0; based = null; freeOver(); freed = true; };
    /* The body this paints, found again at each measure (a takeover moves the words), and watched for its size as the host is. */
    let body: HTMLElement | null = null;
    /* A pointer passing over what the glitter covers (the body, else the host: one of them, so a move is read once) may pick some up; the registration's `refuses` turns away one over something the
       engine lifts over the ink inside the body (the reactions row, the ORIGIN box's History): that is the lifted thing's own. The ORIGIN box itself, lifted whole over the opening post's glitter,
       holds this body and is not inside it, so a pointer in the box's words is the box's own glitter's. */
    const passing = (e: PointerEvent): void => cling.over(e);
    let heard: HTMLElement | null = null;
    const hear = (on: HTMLElement | null): void => {
      if (on === heard) return;
      heard?.removeEventListener('pointermove', passing);
      on?.addEventListener('pointermove', passing);
      heard = on;
    };
    let found = false;
    /* Both layers lie in slots that fill the content area's padding box (the host's, where there is no area), so the box is the body's padding box in size, placed at the slot's own corner. */
    const measure = (): BodyBox => {
      const now = bodyOf(el);
      if (now !== body || !found) {
        found = true;
        if (body) resize?.unobserve(body);
        if (now) resize?.observe(now);
        hear(now ?? el);
        body = now;
        clingTo();
        rewatch();
        el.toggleAttribute('data-kb-bleed', body !== null);
      }
      const m = bodyBox(el, body);
      return { left: 0, top: 0, w: m.w, h: m.h };
    };
    const setup = (): void => {
      band = readBand();
      placed = measure();
      box = { w: placed.w, h: placed.h };
      placeLayer(face, placed);
      /* The body costs what the words' own box did: drawn at a share of the density, its flakes spread over it, as many as the words held. */
      /* Read with the row laid flat: a post opened from a fold is measured while the fold swings its row, when its box as drawn is a sliver (#2438). */
      const own = unturned(el, () => el.getBoundingClientRect());
      scale = paintScale(own.width * own.height, box.w * box.h);
      /* And redrawn at the share of the rate that changes as much screen a second as the words' box did (`paintShare`). */
      const share = paintShare(own.width * own.height, box.w * box.h);
      drop();
      density = register(el, below, box, Math.min(2, window.devicePixelRatio || 1) * scale, (frame) => {
        if (freed) size();
        last = { light: frame.light, t: frame.t };
        return paint(frame.light, frame.t, frame.idle, frame.span);
      }, { hidden: leave, share });
      /* Resizing the backing store clears it, and the loop's next draw waits for the in-view callback: repaint now, with the
         light and band already held, so the post never shows a bare frame. A freed canvas (out of view) stays freed. */
      if (freed) return;
      size();
      if (last) paint(last.light, last.t, false);
    };
    /* A resize (of the host or of the body it paints) builds the flakes again at the new size; the loop draws it fresh. */
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (sameBox(measure(), placed)) return;
      setup();
    }) : null;
    resize?.observe(el);
    setup();
    opened.current = () => { aimedAt = null; wake(el); };
    armed = true;
    rewatch();

    /* The board or Brighter effects switched (the player's choices on the root, or the device's color scheme) while nothing was drawing. */
    const boardChanged = (): void => { band = readBand(); redraw(); };
    const mode = typeof MutationObserver === 'function' ? new MutationObserver(boardChanged) : null;
    mode?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-mode', 'data-kb-effects'] });
    const scheme = window.matchMedia?.('(prefers-color-scheme: dark)');
    scheme?.addEventListener?.('change', boardChanged);

    return () => {
      opened.current = () => {};
      scheme?.removeEventListener?.('change', boardChanged);
      mode?.disconnect();
      resize?.disconnect();
      stopWatching();
      unregister(el);
      drop();
      dropLoose(face);
      hear(null);
      el.removeAttribute('data-kb-bleed');
    };
  }, [seed, !!redrawn, groundSlot, airSlot]); // eslint-disable-line react-hooks/exhaustive-deps -- a release builds the canvases again

  return (
    <div ref={host} className="dw-glitter" data-kb-glitter="">
      {redrawn || !groundSlot ? null : createPortal(
        <div ref={surface} className="dw-glitter-surface">
          <canvas ref={under} className="dw-glitter-under" aria-hidden="true" />
          <canvas ref={flash} className="dw-glitter-flash" aria-hidden="true" />
          <div ref={mark} className="dw-glitter-origin" aria-hidden="true" />
        </div>,
        groundSlot,
      )}
      {redrawn || !airSlot ? null : createPortal(<canvas ref={over} className="dw-glitter-over" aria-hidden="true" />, airSlot)}
      <div className="dw-glitter-words">{redrawn ? <GroundLayer sparkle={sparkle}>{children}</GroundLayer> : children}</div>
    </div>
  );
}
