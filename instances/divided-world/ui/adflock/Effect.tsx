/**
 * AdFlock's effect (docs/plans/2026-11-27-season-two-cards-plan.md, Task 11; design sections 1.1 and 5; bench: docs/research/2026-11-28-adflock/01-bench.html): every load of the
 * post deals a fresh hand of pop-up windows over its row, enough to cover the words, and a reader drags them aside or closes them. The deal is deal.ts's; the ads are ads.ts's. Nothing is
 * saved, sent or counted: the flock is dealt in the reader's browser, and a window closed stays closed until the page loads again. A post under a shut fold has no size
 * to deal over, so its flock is dealt when the reader first opens it, over the row at its full size, and shut and opened again the windows are where they were.
 *
 * Where. In a thread's post the card fills the row (`CardUi.fillsRow`): the engine draws this effect in a `div.kb-row-layer` inside the post's row (`[data-kb-post-row]`: a thread's `div.kb-act-grid`, the ORIGIN box's `div.kb-origin-row`, the front door's and a moment's, found with the engine's `rowOf` and `areaOfRow`) and gives it no words. The
 * flock layer is the row plus `adFlock.overhang` px, clipped there (`overflow: hidden`), so a window may hang a little over the row's border and never reaches another post, the HUD or
 * the page's controls. The windows are dealt over the post's words (the content area's words box, found as Hot Box finds them). Where the engine draws it around the words instead (the rewind's Present, engine/ui/cards/Effects.tsx, which wraps the framed post in the cards that cover or fill the row, and Stick Around's lifted view by design) there is
 * no row layer, `rowOf` is null, and the effect wraps the words and the flock layer is the content area, border to border, with no overhang (`bodyOf`, `bodyBox`): the windows are clipped to the frame.
 * Nothing starts while a cover ranked outside is shut (`covered`): no window is drawn, the words alone are, and the deal is made once the cover is open.
 *
 * The arrival (design section 2). The deal is made as above, but no window is drawn until the post's content area is framed (`watchFramed`, engine/ui/cards/framed.ts) and no cover is shut. Then the windows appear one at a
 * time in the deal's order, the first at once and each next after its gap (`arrivalTimes`, arrival.ts), each playing its alert as it appears: a toy ad's own (`alertOf`), any other's drawn at random from the four (`drawAlerts`, sounds.ts), never the one played just before, with the flock's `random` taken after the deal and the times so the hand a seed deals does not change. A window not yet arrived is not rendered: it covers nothing, is not in the Lens's count, and
 * starts no music until it is there. The arrival runs once a load: the post out of frame (or under a cover) holds the gap that was running, and framed again it goes on from where it was; the windows that arrived stay. A moment and a version's
 * still show every window at once and play nothing. Reduced motion keeps the times: nothing moves, a window only appears. A window a press spawns (a hydra's ×, a call to action, a toy's) arrives at once with its alert, drawn the same way, away from the last one played. The presses sound: an honest ×,
 * a call to action and a no-thanks line play the click; a dead no-thanks × plays the error; a dodge plays the error at `DODGE_RATE`. Every timer is cleared when the effect goes.
 *
 * The windows. Each is a `role="dialog"` labelled by its title. Its title bar is a focusable group: dragged by a pointer, or moved 20 px an arrow key, and kept inside the layer. A pressed
 * window comes to the front (its level is its place in the stack, far under the row's own levels; the page keeps the windows in the order they were made). Every close, real or decoy, is a button in the tab order, so a keyboard meets the same
 * decoys: a dodging × leaps to another place twice and closes on the third press (under reduced motion it jumps, where it would slide); a hydra's × closes its window and opens another
 * until the load's `adFlock.spawns` are spent (the only thing they limit), then simply closes; a no-thanks ad's × does nothing and its tiny line of words closes it. An ad's call to action (and a toy's spawn) always opens another window and spends no spawn; once a post holds `SOFT_MOST` windows the earliest-made one that is no toy's, not focused, not the one pressed and already arrived is quietly dropped, and a spawn draws only from the ads that are no toy's. Closing a window that held focus lets focus go to the page; nothing here traps it or hides a control.
 *
 * Privacy. The deal draws on the screen's `random` and on nothing about the post's author, its caster or anyone's reactions.
 */
import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { areaOfRow, bodyBox, bodyOf, placeLayer, rowOf, underBand, unturned, wordsBoxOf } from '../../../../engine/ui/cards/body.ts';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useSound, useWarmSounds } from '../../../../engine/ui/audio/sound.ts';
import { watchFramed } from '../../../../engine/ui/cards/framed.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { WHERE } from '../../../../engine/ui/where.ts';
import { seeded } from '../seeded.ts';
import { frameTime } from '../steel-chair/clock.ts';
import { lidArcOf, lidAt, type LidArc } from '../steel-chair/lid.ts';
import { STATE_CLEARED, STATE_COVERED, ENDS } from './words.ts';
import { dealt, type Ad, type Alert, type Toy, type Track } from './ads.ts';
import { arrivalTimes } from './arrival.ts';
import { clampTo, deal, scatter, sizeOf, type Box, type Placed } from './deal.ts';
import { MUSIC_FADE_MS, musicBoard } from './music.ts';
import { ALERT_GROUP, ALERT_VOICES, DODGE_RATE, LANDING_CAPTION, LANDING_MS, ALERTS, drawAlert, drawAlerts } from './sounds.ts';
import { TOYS } from './toys/index.ts';
import type { ToyProps } from './toys/types.ts';
import './adflock.css';

/** How far an arrow key moves a window, px. */
const KEY_STEP = 20;
/** The default numbers (the instance's settings give these; they hold if a read is missing). */
const DEFAULTS = { cover: 1.1, most: 9, overhang: 14, spawns: 3 } as const;
/**
 * The most windows a post shows before a new one recycles an old one (the owner's decision: every reader press opens another ad, so the flock needs a ceiling). A soft limit: where no window may go (all toys,
 * the focused one, the one just pressed, one still to arrive) the new one is added anyway, so nothing a reader is using is ever taken.
 */
const SOFT_MOST = 16;
/** The few words a title bar shows while it has keyboard focus (the owner's answer to the arrow-key hint). */
const MOVE_HINT = 'Arrow keys move';
/** A dodging × leaps this many times, and the next press closes. */
const DODGES = 2;

const upWords = (n: number): string => `${n} ${n === 1 ? 'ad' : 'ads'} up`;

/** Each window with music is a number on the page's music board; the arrival is a number too, rising with each (the board's order, not a time). */
let musicIds = 0;

/**
 * A window's music (music.ts): its track's loop starts when the window arrives, silent. The window tells the board whether it is on screen (an IntersectionObserver on its own box; off screen until it first
 * reports, and a page without one counts every window as on screen), and ramps the loop to 1 over `MUSIC_FADE_MS` (the slot's glide) while the board says its music plays, and to 0 while it does not. A window that
 * closes or unmounts stops the loop, drops its observer and subscription and leaves the board, so a window that goes never silences the others.
 */
function useWindowMusic(track: Track | undefined, box: { readonly current: HTMLElement | null }): void {
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  useEffect(() => {
    const el = box.current;
    if (track === undefined || !el) return;
    const id = ++musicIds;
    const arrived = id;
    /* Off screen until the observer's first report says otherwise (it reports on the next frame), so a window that loads below the fold never takes the music from one in view. */
    let inView = typeof IntersectionObserver !== 'function';
    const loop = soundRef.current.loop(`adflock.${track}`, { id: `adflock-music-${id}` });
    const follow = (): void => loop.setGain(musicBoard.playing() === id ? 1 : 0);
    const stopFollowing = musicBoard.subscribe(follow);
    const tell = (): void => musicBoard.set(id, { arrived, open: true, inView });
    const watch = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((seen) => { const last = seen[seen.length - 1]; if (last) { inView = last.isIntersecting; tell(); } })
      : null;
    watch?.observe(el);
    tell();
    follow();
    return () => {
      watch?.disconnect();
      stopFollowing();
      musicBoard.remove(id);
      loop.stop(MUSIC_FADE_MS);
    };
  }, [track, box]);
}

/** A toy in flight on the air layer (the Wiggler's launch): what it draws, the box it leaves from in the layer's px, and the lid's arc it flies. */
interface Flight { readonly id: number; readonly arc: LidArc; readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly draw: ReactNode }

/**
 * One flight, on the lid's arc (steel-chair/lid.ts `lidAt`), turning in the plane by the arc's `spinX`. Its own frame loop moves it and ends with it: the loop stops when the arc is done (`done` removes it) or the effect unmounts.
 * The air layer it is drawn on is `overflow: visible` and a sibling of the clipped flock layer (adflock.css), and the post's ancestors up to the page were read for a clip as the lid's were (steel-chair/Effect.tsx):
 * only `.kb-frame` and `body` cut, at the screen's edges. e2e/adflock-wiggler.spec.ts watches a flight leave a thread post's row and ORIGIN box and be seen outside it.
 */
function FlightOf({ flight, done }: { readonly flight: Flight; readonly done: (id: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    /* Aged by the frames' own time, capped by `frameTime` as the lid's is (steel-chair/clock.ts), so a watcher on virtual frames (e2e/lid-watch.ts) sees the same arc on every machine. */
    let last = 0, t = 0, raf = 0;
    const frame = (ts: number): void => {
      t += last ? frameTime((ts - last) / 1000) : 0;
      last = ts;
      const at = lidAt(flight.arc, t);
      const node = el.current;
      if (node) {
        node.style.transform = `translate(${at.position.x - flight.arc.start.x}px, ${at.position.y - flight.arc.start.y}px) rotate(${flight.arc.spinX * t}rad)`;
        node.style.opacity = String(at.opacity);
      }
      if (at.done) done(flight.id);
      else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [flight, done]);
  return <div ref={el} className="dw-adflock-flight" style={{ left: px(flight.left), top: px(flight.top), width: px(flight.width), height: px(flight.height) }}>{flight.draw}</div>;
}

/** The sound of his landing out of sight, LANDING_MS after he leaves: Steel Chair's can-settle takes (steel-chair/Effect.tsx plays the lid's the same way). */
const LANDING_KEY = 'steel-chair.can-settle';
const LANDING_TAKES = 2;

/** A window as the effect holds it: where it stands, how often its × has dodged, and whether its next move slides. */
interface Win extends Placed { readonly id: number; readonly dodged: number; readonly glide: boolean; readonly alert: Alert }

interface Geometry { readonly layer: { readonly width: number; readonly height: number }; readonly words: Box }

const px = (n: number): string => `${Math.round(n * 100) / 100}px`;
/** A box's size from `getBoundingClientRect`, kept finite. */
const rect = (el: Element): DOMRect => el.getBoundingClientRect();

/**
 * What `read` answers with every post row around `el` at its full size, as it lies once a fold has finished opening it. The fold swings a row by an inline turn, which `unturned` lays flat, and an inline height
 * (engine/ui/thread/fold.tsx `useFoldMotion`), which is taken off here for the read: a flock dealt over the row at its first frames would stand in a strip at its top, and one clamped to the row as it closes would be
 * swept up to it (#3023, #2463). Both are given back before this returns, so nothing is painted so; a row at rest is not written to.
 */
function atFullSize<T>(el: Element, read: () => T): T {
  const rows: { readonly row: HTMLElement; readonly height: string }[] = [];
  for (let row = el.closest<HTMLElement>('[data-kb-post-row]'); row; row = row.parentElement?.closest<HTMLElement>('[data-kb-post-row]') ?? null) if (row.style.height) rows.push({ row, height: row.style.height });
  for (const { row } of rows) row.style.height = '';
  try { return unturned(el, read); } finally { for (const { row, height } of rows) row.style.height = height; }
}

/** The effect the engine draws: the flock of the pool the build deals (`dealt`: the fourteen), fixed for the load. */
export function AdFlockEffect(props: EffectProps) {
  const [ads] = useState(() => dealt(WHERE));
  return <AdFlock {...props} ads={ads} />;
}

/** A flock dealt from `ads`, which the gallery (Ads.stories.tsx) gives one ad at a time. */
export function AdFlock({ ads, post, plays, covered, still, moment, show, followed, children }: EffectProps & { readonly ads: readonly Ad[] }) {
  const { settings, chance } = useKayfa();
  const random = chance.random;
  /* A moment is the post as it was at a time, drawn again each time it is shown: its flock is seeded from its play, so it is the same flock each time. A live post draws from the screen's random. */
  const seedOf = plays[0]?.id ?? post.id;
  const momentRandom = useMemo(() => (moment ? seeded(seedOf) : null), [moment !== null, seedOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const randomRef = useRef(random);
  randomRef.current = momentRandom ?? random;
  const reduced = useMotionReduced();
  /* The music plays in a live post's flock: a moment and a version's still are the post as it was, and make no sound. */
  const music = !still && moment === null;
  const root = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const air = useRef<HTMLDivElement>(null);
  const [flights, setFlights] = useState<readonly Flight[]>([]);
  const flightNo = useRef(0);
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const landings = useRef(new Set<ReturnType<typeof setTimeout>>());
  /* The landing is the effect's, not the toy's: the window may be closed while he is in the air, and the landing is still heard. Only the post going (the effect unmounting) silences it. */
  useEffect(() => { const held = landings.current; return () => { for (const t of held) clearTimeout(t); held.clear(); }; }, []);
  const geo = useRef<Geometry | null>(null);
  const [wins, setWins] = useState<readonly Win[] | null>(null);
  /* The windows of the deal that have not arrived yet, by id, in the deal's order; and, with each, the gap still to run before it (ms). Empty where nothing arrives by turns (a moment, a still). */
  const [waiting, setWaiting] = useState<readonly number[]>([]);
  const queue = useRef<{ id: number; ad: Ad; alert: Alert; gap: number }[]>([]);
  const [framed, setFramed] = useState(false);
  const isDealt = useRef(false);
  const spawned = useRef(0);
  const next = useRef(1);
  const bars = useRef(new Map<number, HTMLElement>());
  const drag = useRef<{ id: number; pointer: number; x: number; y: number; left: number; top: number } | null>(null);

  const cards = settings.cardSettings;
  const flock = useMemo(() => ({
    cover: cards['adFlock.cover'] ?? DEFAULTS.cover, most: cards['adFlock.most'] ?? DEFAULTS.most, overhang: cards['adFlock.overhang'] ?? DEFAULTS.overhang, spawns: cards['adFlock.spawns'] ?? DEFAULTS.spawns,
  }), [cards]);

  /* Measure the layer and the words, and place the layer: the row plus the overhang in a row, the content area elsewhere, each at its full size (`atFullSize`). Returns null, and places nothing, while there is nothing to measure: a row a fold has shut has no size. */
  const measure = useCallback((): Geometry | null => {
    const el = root.current, flockEl = layer.current;
    if (!el || !flockEl) return null;
    return atFullSize(el, () => {
      /* The air layer is placed as the flock layer is, so a flight's box is the row's. */
      const mirror = (): void => { const a = air.current; if (a) for (const k of ['left', 'top', 'width', 'height'] as const) a.style[k] = flockEl.style[k]; };
      const grid = rowOf(el);
      el.toggleAttribute('data-dw-in-row', grid !== null);
      if (grid) {
        const g = rect(grid), hang = flock.overhang;
        if (g.width * g.height <= 0) return null;
        /* The overhang on each side is the smaller of the setting and the room there is: the gap to the neighboring post above or below, the column's edge at the sides, so another post is never covered. A side with no neighbor post (the first post's top, the last post's bottom) has the thread's header, pagination, reply controls or the HUD past it, so it gets none at all.
         The room is measured when the flock is dealt and whenever the row or the area is resized: a neighbor that changes later is not measured again (the next load measures anew). */
        const post = grid.closest('article');
        const above = post?.previousElementSibling, below = post?.nextElementSibling, column = post?.parentElement;
        const room = (gap: number | null): number => (gap === null ? 0 : Math.max(0, Math.min(hang, gap)));
        let ht = room(above ? g.top - rect(above).bottom : null), hb = room(below ? rect(below).top - g.bottom : null);
        let hl = room(column ? g.left - rect(column).left : null), hr = room(column ? rect(column).right - g.right : null);
        if (post && underBand(grid)) {
          /* The ORIGIN box's row sits under its band, which stays in view: no overhang above. The box is inside the opening post, so the other sides are bounded by that post, not by the posts around it. */
          const p = rect(post);
          ht = 0;
          hb = room(p.bottom - g.bottom);
          hl = room(g.left - p.left);
          hr = room(p.right - g.right);
        }
        flockEl.style.left = px(-hl);
        flockEl.style.top = px(-ht);
        flockEl.style.width = px(g.width + hl + hr);
        flockEl.style.height = px(g.height + ht + hb);
        mirror();
        const area = areaOfRow(grid);
        const words = area ? wordsBoxOf(area) ?? area : null;
        const w = words ? rect(words) : g;
        return { layer: { width: g.width + hl + hr, height: g.height + ht + hb }, words: { left: w.left - g.left + hl, top: w.top - g.top + ht, width: w.width, height: w.height } };
      }
      const box = bodyBox(el, bodyOf(el));
      if (box.w * box.h <= 0) return null;
      placeLayer(flockEl, box);
      mirror();
      return { layer: { width: box.w, height: box.h }, words: { left: 0, top: 0, width: box.w, height: box.h } };
    });
  }, [flock.overhang]);

  /* The load's one deal, over the post as `g` has it. A second call deals nothing. */
  const dealOnce = useCallback((g: Geometry): void => {
    if (isDealt.current) return;
    isDealt.current = true;
    const dealt_ = deal(ads, g.words, g.layer, flock, randomRef.current);
    /* The times, then the alerts: drawn after the deal and the times have taken their randoms, so the hand a seed deals is the same as before alerts were drawn. */
    const times = music ? arrivalTimes(dealt_.length, randomRef.current) : [];
    const alerts = drawAlerts(dealt_.map((p) => p.ad), randomRef.current);
    const hand = dealt_.map((p, i) => ({ ...p, id: next.current++, dodged: 0, glide: false, alert: alerts[i]! }));
    setWins(hand);
    if (music) {
      queue.current = hand.map((w, i) => ({ id: w.id, ad: w.ad, alert: w.alert, gap: times[i]! - (times[i - 1] ?? 0) }));
      setWaiting(hand.map((w) => w.id));
    }
  }, [flock, ads, music]);

  /* The first time the post is uncovered and has a size: the deal. Never while covered, never in a version's still, never twice. A row under a shut fold has no size, so its deal is not spent: it waits for the row to open (below). */
  useLayoutEffect(() => {
    /* A version's still draws no flock (a load's deal is no part of the post as it was), but places the layer all the same where the post has a size, so its markup is the live one's. */
    const g = still || !covered ? measure() : null;
    if (still || covered || !g) return;
    geo.current = g;
    dealOnce(g);
  }, [still, covered, measure, dealOnce]);

  /* The row or the area changes size: the layer follows and every window is kept inside it, and a row that had no size until now is dealt its flock. A row a fold has shut measures nothing and moves nothing, so the windows are where they were when it opens again. */
  useEffect(() => {
    const el = root.current;
    if (still || covered || !el || typeof ResizeObserver !== 'function') return;
    const target = rowOf(el) ?? bodyOf(el);
    const watch = new ResizeObserver(() => {
      const g = measure();
      if (!g) return;
      geo.current = g;
      dealOnce(g);
      setWins((was) => (was ? was.map((w) => ({ ...w, ...clampTo(g.layer, w) })) : was));
    });
    watch.observe(target ?? el);
    return () => watch.disconnect();
  }, [still, covered, measure, dealOnce]);

  /* Windows are first placed by estimates of their size (deal.ts); once drawn they are measured, and any whose real size or place overruns the layer is placed again by it, so no window, and no control in it, stands past the layer's borders. */
  useLayoutEffect(() => {
    const g = geo.current;
    if (!g || !wins || covered) return;
    let changed = false;
    const next = wins.map((w) => {
      const el = bars.current.get(w.id)?.parentElement;
      if (!el) return w;
      const s = { w: el.offsetWidth || w.w, h: el.offsetHeight || w.h };
      const to = clampTo(g.layer, { x: w.x, y: w.y, ...s });
      if (Math.abs(s.w - w.w) < 1 && Math.abs(s.h - w.h) < 1 && to.x === w.x && to.y === w.y) return w;
      changed = true;
      return { ...w, ...s, ...to };
    });
    if (changed) setWins(next);
  });

  /* The post's content area is framed: the arrival waits on it (in a live post, while some window has yet to come). */
  const arriving = waiting.length > 0;
  useEffect(() => {
    const el = root.current;
    if (!arriving || !el) return;
    const row = rowOf(el);
    return watchFramed((row ? areaOfRow(row) : null) ?? bodyOf(el) ?? el, setFramed);
  }, [arriving]);

  /** Alerts and clicks: said in a live post. */
  const say = useCallback((key: string, opts?: Parameters<typeof sound.play>[1]): void => {
    if (!music) return;
    void soundRef.current.play(key, opts);
  }, [music]);
  /** The alert played last, so the next window's is never the same. */
  const lastAlert = useRef<Alert | undefined>(undefined);
  const sayAlert = (alert: Alert): void => { lastAlert.current = alert; say(`adflock.${alert}`, { group: ALERT_GROUP, voices: ALERT_VOICES }); };
  const alertRef = useRef(sayAlert);
  alertRef.current = sayAlert;

  /* While the post is framed and no cover is shut, each next window arrives after the rest of its gap. Out of frame or under a cover the gap that was running keeps what is left of it, and the effect goes on from there. */
  const arrives = framed && !covered && arriving;
  useEffect(() => {
    if (!arrives) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let started = 0;
    const land = (some: { id: number; ad: Ad; alert: Alert }[]): void => {
      const ids = new Set(some.map((s) => s.id));
      setWaiting((was) => was.filter((id) => !ids.has(id)));
      /* A pop-up lands on top, as pop-ups do: the newcomer goes above every window there is, a spawn and one the reader raised or is dragging included. */
      setWins((was) => (was ? [...was.filter((w) => !ids.has(w.id)), ...was.filter((w) => ids.has(w.id))] : was));
      /* The alert drawn for a window stands unless a spawn played it just before: then it is drawn again, away from that one. */
      for (const s of some) alertRef.current(s.alert === lastAlert.current ? drawAlert(s.ad, randomRef.current, lastAlert.current) : s.alert);
    };
    const run = (): void => {
      timer = undefined;
      const q = queue.current;
      const now = q.filter((x, i) => q.slice(0, i + 1).every((y) => y.gap <= 0));
      if (now.length > 0) { queue.current = q.slice(now.length); land(now); }
      const head = queue.current[0];
      if (!head) return;
      started = Date.now();
      timer = setTimeout(() => { head.gap = 0; run(); }, head.gap);
    };
    run();
    return () => {
      const head = queue.current[0];
      if (timer !== undefined) {
        clearTimeout(timer);
        if (head) head.gap = Math.max(0, head.gap - (Date.now() - started));
      }
    };
  }, [arrives]);

  const open = covered ? [] : (wins ?? []).filter((w) => !waiting.includes(w.id));
  /* `open` is the stack, the last on top, and says each window's level. The page holds the windows in the order they were made, which no raise changes: a raise that moved the pressed window's element would take it out of the page between a press and its release, and the browser sends no click to a button that left (issue #2247). Tab and a reader meet the windows in that same order. */
  const inPage = open.map((win, i) => ({ win, level: i + 1 })).sort((a, b) => a.win.id - b.win.id);

  /* The sounds a flock uses are fetched ahead, so none is late: every ad of the pool, since a spawn may draw any of them. */
  const warm = useMemo<readonly string[] | undefined>(() => (music ? [...new Set([...ALERTS.map((a) => `adflock.${a}`), 'adflock.click', 'adflock.error'])] : undefined), [ads, music]);
  useWarmSounds(warm);

  const lent = useRef<HTMLElement | null>(null);
  const giveBack = useCallback((): void => {
    lent.current?.removeAttribute('tabindex');
    lent.current?.removeEventListener('blur', giveBack);
    lent.current = null;
  }, []);
  useEffect(() => giveBack, [giveBack]);

  /* A window that held focus closed: focus goes to the title bar now where it stood (the next window's), or to the post when none is left, so a keyboard reader is never dropped to the page's top. */
  useLayoutEffect(() => {
    const was = refocus.current;
    if (was === null) return;
    refocus.current = null;
    /* By identity, not by place: the same update may take an older window out from below the closed one's index (`recycled`), which would shift an index by one. The next window is the first of those that stood after it in the page that is still open; then one made since (the hydra's spawn, when none stood after); then the last. */
    const after = was.order.slice(was.order.indexOf(was.closed) + 1);
    const target = after.map((id) => open.find((w) => w.id === id)).find((w) => w !== undefined) ?? open.find((w) => !was.order.includes(w.id)) ?? inPage[inPage.length - 1]?.win;
    const bar = target ? bars.current.get(target.id) : undefined;
    if (bar) { bar.focus(); return; }
    const el = root.current;
    const row = el ? rowOf(el) : null;
    const post = el ? bodyOf(el) ?? (row ? areaOfRow(row) : null) ?? el : null;
    /* A tabindex lent to take focus is this effect's to take back: when focus leaves, or the effect goes. One the element had before is left alone. */
    if (post && !post.hasAttribute('tabindex') && !post.matches('a, button, input, select, textarea')) {
      post.setAttribute('tabindex', '-1');
      lent.current = post;
      post.addEventListener('blur', giveBack, { once: true });
    }
    post?.focus();
  });

  /* What the Lens says. */
  const view = useMemo<CardView | null>(() => {
    if (still) return null;
    const state = covered ? STATE_COVERED : wins === null || open.length > 0 || waiting.length > 0 ? upWords(open.length) : STATE_CLEARED;
    return { progress: null, state, ends: ENDS, yours: !covered && open.length > 0, controls: [], notes: {} };
  }, [still, covered, wins === null, waiting.length > 0, open.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { show(view); return () => show(null); }, [view, show]);

  /** An ad closed or dragged aside is the reader following the cue: said once, never in a moment or a still. */
  const followed1 = useRef(false);
  const follow = (): void => {
    if (followed1.current || moment !== null) return;
    followed1.current = true;
    followed();
  };
  const patch = (id: number, to: (w: Win) => Win): void => setWins((was) => was?.map((w) => (w.id === id ? to(w) : w)) ?? was);
  /** A window's size as laid out (its title bar's window), or the deal's estimate where there is no layout. */
  const sizeNow = (w: Win): { w: number; h: number } => {
    const el = bars.current.get(w.id)?.parentElement;
    return { w: el?.offsetWidth || w.w, h: el?.offsetHeight || w.h };
  };
  const moveTo = (w: Win, x: number, y: number): Win => {
    const g = geo.current;
    const s = sizeNow(w);
    return { ...w, w: s.w, h: s.h, glide: false, ...(g ? clampTo(g.layer, { x, y, ...s }) : { x, y }) };
  };
  const raise = (id: number): void => setWins((was) => {
    if (!was || was[was.length - 1]?.id === id) return was;
    const w = was.find((x) => x.id === id);
    return w ? [...was.filter((x) => x.id !== id), w] : was;
  });
  /* A guard for a drag that raises its window. The raise once moved the window's element to the layer's end, out of the page and back, and the browser dropped the capture its title bar had just taken; a raise moves no element now (`inPage`), so the bar should hold the pointer still and this finds nothing to do. Where the capture is lost, a drag's moves reach the bar only while the pointer is over it, and a fast drag outruns the window and leaves it behind (issue #2127). So the press that starts a drag on a lower window (`regrab`, set by `startDrag`) takes the pointer again once the windows are laid out, before any move is dispatched: once, at its own raise's layout, and only for the window that layout put on top, so a drag whose release was missed never takes a later press's pointer. */
  const regrab = useRef(false);
  useLayoutEffect(() => {
    if (!regrab.current) return;
    regrab.current = false;
    const d = drag.current;
    const el = d ? bars.current.get(d.id) : undefined;
    /* Held already (the top window, not moved), or no capture to ask about (a browser or a test without it): nothing to take again. */
    if (!d || !el || wins?.at(-1)?.id !== d.id || el.hasPointerCapture?.(d.pointer) !== false) return;
    /* The pointer was released in between (no longer active): there is nothing to hold, and the release ends the drag. */
    try { el.setPointerCapture(d.pointer); } catch { /* not active */ }
  }, [wins]);
  /** Where focus goes when the window that holds it closes: the window that closed and the windows open then, in the page's order (Tab's), so the next one is found by identity after the list changes (`useLayoutEffect` above). */
  const refocus = useRef<{ closed: number; order: readonly number[] } | null>(null);
  const keepFocus = (id: number): void => {
    const el = bars.current.get(id)?.parentElement;
    const at = open.findIndex((w) => w.id === id);
    refocus.current = el && at >= 0 && el.contains(document.activeElement) ? { closed: id, order: inPage.map((w) => w.win.id) } : null;
  };
  const close = (id: number): void => { follow(); keepFocus(id); setWins((was) => was?.filter((w) => w.id !== id) ?? was); };
  /**
   * Another ad on the words. A hydra's × is `budgeted`: it opens one only while the load's `adFlock.spawns` last. Every press of a reader's (a call to action, a toy's spawn) is not: it always opens one.
   * Past `SOFT_MOST` windows the earliest-made one that may go is recycled, silently (`recycled`); `pressed` is the window whose call to action was just pressed, which is never the one (a hydra's × has none: that window is already closed).
   */
  const spawn = (budgeted: boolean, pressed?: number): void => {
    const g = geo.current;
    if (!g || ads.length === 0 || (budgeted && spawned.current >= flock.spawns)) return;
    if (budgeted) spawned.current++;
    const r = randomRef.current;
    /* While the post holds `SOFT_MOST` windows or more (arrived or still waiting, as `recycled` counts them), a spawn draws from the ads that are no toy's, which the limit can recycle, so the post holds at the limit (a toy is never recycled from under a reader). A pool of toys alone still draws from them: a press always opens one. */
    const plain = (wins ?? []).length >= SOFT_MOST ? ads.filter((a) => !a.toy) : ads;
    const from = plain.length > 0 ? plain : ads;
    const pick = from[Math.floor(r() * from.length)]!;
    const more = scatter(pick, g.words, g.layer, r);
    const alert = drawAlert(pick, r, lastAlert.current);
    alertRef.current(alert);
    setWins((was) => [...recycled(was ?? [], pressed), { ...more, id: next.current++, dodged: 0, glide: false, alert }]);
  };
  /** The windows with the earliest-made eligible one left out when the post already holds `SOFT_MOST` or more: eligible is no toy, no focus within it, not `pressed`, and arrived. The earliest made is the lowest id (ids count up in deal and spawn order), not the first in `was`, which is the stacking order a raise or a drag changes. None eligible, none is left out (the limit is soft). */
  const recycled = (was: readonly Win[], pressed: number | undefined): readonly Win[] => {
    if (was.length < SOFT_MOST) return was;
    let gone: Win | undefined;
    for (const w of was) {
      if (w.ad.toy || w.id === pressed || waiting.includes(w.id) || bars.current.get(w.id)?.parentElement?.contains(document.activeElement)) continue;
      if (!gone || w.id < gone.id) gone = w;
    }
    return gone ? was.filter((w) => w !== gone) : was;
  };

  /* What a toy is handed is the same function on every render, so a toy may depend on it without restarting on a drag. */
  const spawnRef = useRef(spawn);
  spawnRef.current = spawn;
  const stableSpawn = useCallback((): void => spawnRef.current(false), []);
  const stableRandom = useCallback((): number => randomRef.current(), []);
  /* A toy's flight: its own generator, seeded from one draw of the screen's random, so the arc's six draws and the landing's take move no one else's. A null `draw` is no flight (reduced motion), and the landing is the same.
     It flies the way the toy sends it (`dir`), whichever side of the layer it is nearer: the Wiggler leaves through a wall the way he is going (#2122). */
  const stableLaunch = useCallback((from: DOMRect, draw: ReactNode, dir: 1 | -1): void => {
    const a = air.current;
    if (!a) return;
    const box = a.getBoundingClientRect();
    const left = from.left - box.left, top = from.top - box.top;
    const own = seeded(String(randomRef.current()));
    const thrown = lidArcOf(own, { x: left + from.width / 2, y: top + from.height / 2 }, { width: box.width, height: box.height });
    const arc = { ...thrown, vx: dir * Math.abs(thrown.vx) };
    if (draw !== null) setFlights((was) => [...was, { id: ++flightNo.current, arc, left, top, width: from.width, height: from.height, draw }]);
    const take = 1 + Math.floor(own() * LANDING_TAKES);
    const t = setTimeout(() => { landings.current.delete(t); void soundRef.current.play(`${LANDING_KEY}-${take}`, { caption: LANDING_CAPTION }); }, LANDING_MS);
    landings.current.add(t);
  }, []);
  const flightDone = useCallback((id: number): void => setFlights((was) => was.filter((f) => f.id !== id)), []);

  const press = (w: Win): void => {
    const g = geo.current;
    if (w.ad.decoy === 'dodge' && w.dodged < DODGES && g) {
      const r = randomRef.current, s = sizeNow(w);
      const to = clampTo(g.layer, { x: r() * g.layer.width, y: r() * g.layer.height, ...s });
      patch(w.id, (x) => ({ ...x, ...to, dodged: x.dodged + 1, glide: !reduced }));
      say('adflock.error', { rate: DODGE_RATE });
      return;
    }
    if (w.ad.decoy === 'nothanks') { say('adflock.error'); return; }
    say('adflock.click', { caption: null });
    close(w.id);
    if (w.ad.decoy === 'hydra') spawn(true);
  };

  const startDrag = (w: Win, e: ReactPointerEvent<HTMLElement>): void => {
    if ((e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { id: w.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, left: w.x, top: w.y };
    /* Armed only by a press that raises its window (the raise's layout follows at once and disarms it); the top window is not moved and keeps the capture it took. */
    regrab.current = wins?.at(-1)?.id !== w.id;
  };
  const moveDrag = (w: Win, e: ReactPointerEvent<HTMLElement>): void => {
    const d = drag.current;
    if (!d || d.id !== w.id || d.pointer !== e.pointerId) return;
    /* Dragged aside is followed once the window has actually moved (the layer's edge may hold it where it was); a zero-distance move is no drag. */
    const to = moveTo(w, d.left + e.clientX - d.x, d.top + e.clientY - d.y);
    if (to.x !== w.x || to.y !== w.y) follow();
    patch(w.id, (x) => moveTo(x, d.left + e.clientX - d.x, d.top + e.clientY - d.y));
  };
  const keyMove = (w: Win, e: ReactKeyboardEvent<HTMLElement>): void => {
    const by = { ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP] }[e.key];
    if (!by || e.target !== e.currentTarget) return;
    e.preventDefault();
    const to = moveTo(w, w.x + by[0]!, w.y + by[1]!);
    if (to.x !== w.x || to.y !== w.y) follow();
    patch(w.id, (x) => moveTo(x, x.x + by[0]!, x.y + by[1]!));
    raise(w.id);
  };

  return (
    <div ref={root} className="dw-adflock">
      {children}
      {/* `data-dw-arriving` while some dealt window has yet to land: what a test waits on to see the whole hand, since the windows come one at a time. */}
      <div ref={layer} className="dw-adflock-layer" data-dw-arriving={arriving ? '' : undefined} {...(open.length > 0 ? { role: 'group', 'aria-label': 'Pop-up ads' } : {})}>
        {inPage.map(({ win: w, level }) => (
          <AdWindow key={w.id} win={w} level={level} maxH={geo.current?.layer.height} bar={(el) => { if (el) bars.current.set(w.id, el); else bars.current.delete(w.id); }} reduced={reduced} still={still || moment !== null} music={music} random={stableRandom} spawn={stableSpawn} launch={stableLaunch}
            onPress={() => press(w)} onCta={() => { say('adflock.click', { caption: null }); spawn(false, w.id); }} onNoThanks={() => { say('adflock.click', { caption: null }); close(w.id); }} onRaise={() => raise(w.id)}
            onBarDown={(e) => startDrag(w, e)} onBarMove={(e) => moveDrag(w, e)} onBarUp={() => { drag.current = null; }} onBarKey={(e) => keyMove(w, e)} />
        ))}
      </div>
      <div ref={air} className="dw-adflock-air" aria-hidden="true">
        {flights.map((f) => <FlightOf key={f.id} flight={f} done={flightDone} />)}
      </div>
    </div>
  );
}

interface WindowProps {
  readonly win: Win; readonly level: number; readonly maxH: number | undefined; readonly reduced: boolean; readonly still: boolean; readonly music: boolean; readonly random: () => number; readonly spawn: () => void; readonly launch: (from: DOMRect, draw: ReactNode, dir: 1 | -1) => void; readonly bar: (el: HTMLElement | null) => void;
  readonly onPress: () => void; readonly onCta: () => void; readonly onNoThanks: () => void; readonly onRaise: () => void;
  readonly onBarDown: (e: ReactPointerEvent<HTMLElement>) => void; readonly onBarMove: (e: ReactPointerEvent<HTMLElement>) => void; readonly onBarUp: () => void;
  readonly onBarKey: (e: ReactKeyboardEvent<HTMLElement>) => void;
}

/** One pop-up window. Its level is its place in the stack of windows, a small number: the layer is its own context, far under the row's levels. */
function AdWindow({ win, level, maxH, reduced, still, music, random, spawn, launch, bar, onPress, onCta, onNoThanks, onRaise, onBarDown, onBarMove, onBarUp, onBarKey }: WindowProps) {
  const { ad } = win;
  const title = useId();
  const image = ad.art.includes('/');
  /* A toy may take the call to action for a while (`setCta`): its words and what a press does. Null is the ad's own. */
  const [cta, setCta] = useState<{ words: string; press(): void } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useWindowMusic(music ? ad.music : undefined, box);
  return (
    <div ref={box} role="dialog" aria-labelledby={title} className={`dw-ad dw-ad-${ad.look}`} data-size={ad.size === 'large' ? 'large' : undefined} data-kb-obstacle="" onPointerDown={onRaise}
      style={{ left: px(win.x), top: px(win.y), zIndex: level, ...(maxH !== undefined ? { maxHeight: px(maxH) } : {}), ...(win.glide ? { transition: 'left .18s, top .18s' } : {}), width: sizeOf(ad, Infinity).w }}>
      <div ref={bar} className="dw-ad-tb" role="group" tabIndex={0} aria-label={`${ad.title}, title bar: drag it, or press an arrow key, to move this window`}
        onPointerDown={onBarDown} onPointerMove={onBarMove} onPointerUp={onBarUp} onPointerCancel={onBarUp} onKeyDown={onBarKey}>
        <span id={title} className="dw-ad-title">{ad.title}</span>
        {/* Shown only while the bar has keyboard focus (adflock.css); a screen reader hears the bar's label, which says the same. */}
        <span className="dw-ad-hint" aria-hidden="true">{MOVE_HINT}</span>
        <button type="button" className="dw-ad-x" data-tiny={ad.decoy === 'nothanks' ? '' : undefined} aria-label={`Close ${ad.title}`} onClick={(e) => { e.stopPropagation(); onPress(); }}>×</button>
      </div>
      <div className="dw-ad-bd">
        {ad.toy
          ? <Suspense fallback={<div className="dw-ad-stage" />}><ToyOf ad={ad} toy={ad.toy} reduced={reduced} random={random} still={still} spawn={spawn} setCta={setCta} launch={launch} /></Suspense>
          : <div className="dw-ad-art" aria-hidden="true">{image ? <img src={ad.art} alt="" /> : ad.art}</div>}
        {ad.text !== '' ? <div>{ad.text}</div> : null}
        <button type="button" className="dw-ad-cta" onClick={cta ? cta.press : onCta}>{cta ? cta.words : ad.cta}</button>
        {ad.decoy === 'nothanks' && ad.noThanks ? <button type="button" className="dw-ad-nt" onClick={onNoThanks}>{ad.noThanks}</button> : null}
      </div>
    </div>
  );
}

/** An ad's toy, by its kind. The registry's types are per kind; a window holds whichever kind its ad names, so the props are read as the union's. */
export function ToyOf(props: ToyProps<Toy>) {
  const Component = TOYS[props.toy.kind] as ComponentType<ToyProps<Toy>>;
  /* A toy that goes (its window closed, or its component swapped) gives the call to action back: the window never keeps words for a toy that is not there. */
  const { setCta } = props;
  useEffect(() => () => setCta(null), [setCta]);
  return <Component {...props} />;
}
