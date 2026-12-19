/**
 * Fan Site's banner toy (docs/plans/2026-12-07-fan-site-banner-design.md, sections 4, 5 and 11; the plan's Tasks 4 and 9): the level along
 * the banner's foot, drawn once as a picture of art.ts's blocks, each floating block and `?` block a picture of its own so a bump can nudge
 * it and a spent one can go dim; every mushroom, each a button; and the coin. A pointer or key going down on a standing or walking
 * mushroom holds it where it is (design, section 18); let go within TAP_MS it is a press from there, as it was a click before: it walks,
 * or, walking, it jumps. Held longer, it only resumes. Each pointer holds the mushroom under it, so several can be held and let go at
 * once, and the next frame steps them together. A hold ends at the release, a cancelled pointer or lost capture, the key's button
 * losing focus, the page hidden, a new level, or the toy going; a click that follows a handled release is swallowed, and one that
 * follows neither (a screen reader's activation) is a plain press. A mushroom takes presses only while it stands or walks clear of
 * the banner's own content, so a press elsewhere reaches what is under it.
 * Held CHARGE_MS a mushroom is charged: it squashes, flashes between its own coloring and the site's lit one (a second picture over the
 * first, shown on alternate beats by toy.css), and plays its power-up once; let go it jumps twice as high, and a hold that ends any other
 * way (cancelled, a lost capture, a blur, the page hidden, a new level) only resumes (docs/plans/2026-12-19-mushroom-charge-design.md,
 * sections 1 and 2). In the air, a pointer or key going down turns it, once in each stretch in the air, at once and in silence (section 3);
 * the click that follows is swallowed once that pointer comes up. A pointer down on one, and a double or triple click that chases it just
 * after, select nothing on the banner. Frames run only while something moves and the page shows. The world itself is world.ts's, pure.
 * From the first coin of a game a counter shows the count in the top-right corner, until the game is over (section 14).
 *
 * An Easter egg: nothing names it but its buttons. It sends nothing and keeps nothing.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSound, useWarmSounds } from '../../../../engine/ui/audio/sound.ts';
import type { BannerToyProps } from '../../../../engine/ui/types.ts';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import { BANNER, LIT, block, coin, coinStrip, mushroom, svg, twinkle } from './art.ts';
import { charged, type Body } from './body.ts';
import { makeLevel, type Level } from './level.ts';
import { BODY_H, BODY_W, BUMP_MS, BUMP_PX, DRAW_H, DRAW_W, FLOAT_ROW, MULTI_CLICK_MS, ROWS, TAP_MS, TILE } from './numbers.ts';
import { begin, busy, cancel, counterBox, grab, keepCoinClear, letGo, press, pressable, squashOf, step, type Cell, type Room, type World } from './world.ts';
import './toy.css';

const picture = (doc: string) => `data:image/svg+xml,${encodeURIComponent(doc)}`;
const MUSHROOM = picture(svg(24, 20, mushroom(BANNER)));
/** The same mushroom in the site's lit coloring, flashed over the first while it is charged. */
const FLASH = picture(svg(24, 20, mushroom(LIT)));
/** The coin standing still, as the counter shows it, and the four frames it turns through on the banner (toy.css steps through them). */
const COIN = picture(svg(TILE, TILE, coin()));
const COIN_TURNING = picture(svg(TILE * 4, TILE, coinStrip()));
const TWINKLE = picture(svg(8, 8, twinkle()));
/** Where a sparkle's twinkles show, in px from the coin's tile's bottom left, in the order they twinkle (toy.css staggers them). */
const TWINKLES = [[-3, 10], [11, 12], [9, -2], [-1, 1]] as const;
const LOOSE = { blue: picture(svg(TILE, TILE, block('blue'))), gold: picture(svg(TILE, TILE, block('gold'))), used: picture(svg(TILE, TILE, block('used'))) };
/** How long a sparkle shows (toy.css's animation runs as long). */
const SPARKLE_MS = 450;
/** A rising mushroom's drawing starts at this scale, which fits it inside its block, and grows to its size as it comes out. */
const RISE_SCALE = TILE / DRAW_W;

/** The blocks drawn on their own, not in the level's picture: the floating row, and every `?` block, so each can be nudged or go dim. */
const loose = (l: Level, col: number, row: number) => l.tiles[row]![col] !== 'empty' && (row === FLOAT_ROW || l.tiles[row]![col] === 'question');

/** The level's still part as one picture: the ground and every block but the loose ones. */
function levelPicture(l: Level): string {
  const parts: string[] = [];
  /* The part tile at the left edge, if any, is ground the mushroom never reaches (the edge is its wall), drawn so the strip runs on. */
  parts.push(block('blue', -TILE, (ROWS - 1) * TILE));
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < l.cols; c++) {
      if (l.tiles[r]![c] === 'empty' || loose(l, c, r)) continue;
      parts.push(block('blue', c * TILE, (ROWS - 1 - r) * TILE));
    }
  }
  return picture(svg(l.cols * TILE + TILE, ROWS * TILE, `<g transform='translate(${TILE} 0)'>${parts.join('')}</g>`));
}

/** A body's place on the layer, from its foot at the banner's foot, lowered by `sink` px (a perched one, with the squash under it). */
const transformOf = (l: Level, b: Body, sink = 0) => `translate(${l.offset + b.x * TILE - (DRAW_W - BODY_W * TILE) / 2}px, ${-b.y * TILE + sink}px)`;
/** How far a perched mushroom is drawn below its box: as far as the one under it is squashed (design, section 13). */
const sinkOf = (w: World, m: { readonly perch?: { readonly on: number } }) => (m.perch ? squashOf(w, m.perch.on) * DRAW_H : 0);
/** How much wider a squashed mushroom is drawn for each share of its height it loses. */
const SQUASH_SPREAD = 0.6;
/** A mushroom's drawing: scaled as it rises, squashed from its foot while one is perched on it, else as it is. */
const drawingOf = (w: World, m: { readonly id: number; readonly body: Body }) => {
  const rising = scaleOf(m.body);
  if (rising) return rising;
  const a = squashOf(w, m.id);
  return a > 0 ? `scale(${(1 + SQUASH_SPREAD * a).toFixed(3)}, ${(1 - a).toFixed(3)})` : '';
};
/** A rising mushroom is cut at its block's top, so it shows only as it comes out. */
const clipOf = (b: Body) => (b.mode === 'rising' && b.riseTo !== undefined ? `inset(0 0 ${Math.max(0, (b.riseTo - b.y) * TILE)}px 0)` : 'none');
/**
 * A rising mushroom's drawing: it starts at RISE_SCALE, which fits it inside its block, and grows to its size as it comes out. Scaled at its
 * foot, it is lifted so the part above the block's top is the same share of it as of the body, so it shows from the start of the rise and
 * never comes out wider than it has grown. '' once it walks.
 */
const scaleOf = (b: Body) => {
  if (b.mode !== 'rising' || b.riseTo === undefined) return '';
  const out = Math.min(1, Math.max(0, 1 - (b.riseTo - b.y) / BODY_H));
  const scale = RISE_SCALE + (1 - RISE_SCALE) * out;
  return `translateY(${(-DRAW_H * (1 - out) * (1 - scale)).toFixed(2)}px) scale(${scale.toFixed(3)})`;
};
/** The toy's sounds (sounds.ts: on the interface bus), warmed when it mounts. The rise plays an octave up, twice as fast, so its pulses span about the rise. */
const SOUNDS = ['banner-toy.jump', 'banner-toy.bump', 'banner-toy.rise', 'banner-toy.coin', 'banner-toy.bounce', 'banner-toy.charge', 'banner-toy.over'];
const RISE_RATE = 2;
/** The power-up is the rise at three times its rate, a fifth above the rise a mushroom comes out of a block with. */
const CHARGE_RATE = 3;
const key = (c: Cell) => `${c.col},${c.row}`;

export default function FanSiteToy({ width, height, random, clear, level: given, world: initial }:
  BannerToyProps & { readonly level?: Level; readonly world?: World }) {
  /* One seed for the toy's life, so a new width draws its level from the same chance; the coins draw from a stream of their own. */
  const seed = useMemo(() => String(random()), [random]);
  const level = useMemo(() => given ?? makeLevel(width, seededRng(seed)), [given, width, seed]);
  const chance = useMemo(() => seededRng(`${seed}:coins`), [seed]);
  /* The counter is content the coins keep clear of, as the banner's own is, whether or not it shows yet. */
  const kept = useMemo(() => [...clear, counterBox(width)], [clear, width]);
  const room = useRef<Room>({ level, height, clear: kept, random: chance });
  room.current = { level, height, clear: kept, random: chance };
  const world = useRef<World>(initial ?? begin(level, room.current));
  /* The world's shape (which mushrooms, which blocks spent, where the coin is) is drawn by React; where each mushroom is, by draw(). */
  const [, setShape] = useState(0);
  const reshape = () => setShape((n) => n + 1);
  const [sparkles, setSparkles] = useState<readonly { id: number; cell: Cell }[]>([]);
  const sparkleId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const root = useRef<HTMLDivElement>(null);
  useWarmSounds(SOUNDS);
  const sound = useSound();
  /* The latest sound, read by the frame loop, which outlives a render. */
  const audio = useRef(sound);
  audio.current = sound;
  /* A sound is garnish: one the page cannot play (a key the instance lacks, which throws in development) never stops the toy's frames or its drawing. */
  const sing = (key: string, opts?: { readonly rate?: number }) => {
    try { void audio.current.play(key, opts); } catch (err) { if (import.meta.env.DEV) console.warn('banner toy: a sound did not play', err); }
  };
  const frame = useRef<number | null>(null);
  const last = useRef<number | null>(null);
  const seen = useRef(true);
  /* What is held: a pointer's id, or a key's mushroom as `key:id`, to the mushroom and the moment it was grabbed (event time, ms). */
  const holds = useRef(new Map<number | string, { id: number; at: number }>());
  /* Mushrooms whose next click came from a release already handled. */
  const swallowed = useRef(new Set<number>());
  /* When a pointer last went down on a mushroom (event time), for the multi-click guard. */
  const lastDown = useRef(-Infinity);
  /* The pointers that turned a mushroom in the air, to that mushroom: its click comes at the pointer's release, however long after. */
  const turns = useRef(new Map<number, number>());

  /* Writes each mushroom where it is: its place, its cut while it rises, whether it takes a press, whether it shows. */
  const draw = () => {
    for (const m of world.current.mushrooms) {
      const el = buttons.current.get(m.id);
      if (!el) continue;
      el.style.transform = transformOf(level, m.body, sinkOf(world.current, m));
      el.style.clipPath = clipOf(m.body);
      /* The drawing, not the button, is scaled, so the cut at the block's top stays in the layer's px. */
      const img = el.firstElementChild as HTMLElement | null;
      if (img) img.style.transform = drawingOf(world.current, m);
      const flash = el.querySelector<HTMLElement>('.kb-toy-flash');
      if (flash) flash.style.transform = drawingOf(world.current, m);
      if (m.body.mode === 'held' && charged(m.body)) el.setAttribute('data-kb-charged', ''); else el.removeAttribute('data-kb-charged');
      el.style.pointerEvents = pressable(m, room.current) ? 'auto' : 'none';
      el.style.opacity = m.body.mode === 'gone' ? '0' : '1';
    }
  };

  const bump = (c: Cell) => {
    const el = root.current?.querySelector<HTMLElement>(`.kb-toy-float[data-kb-col="${c.col}"][data-kb-row="${c.row}"]`);
    if (!el) return;
    el.setAttribute('data-kb-bumped', String(Number(el.getAttribute('data-kb-bumped') ?? 0) + 1));
    el.animate?.([{ transform: 'translateY(0)' }, { transform: `translateY(-${BUMP_PX}px)`, offset: 0.4 }, { transform: 'translateY(0)' }], { duration: BUMP_MS, easing: 'ease-out' });
  };

  const shine = (cell: Cell) => {
    const id = sparkleId.current++;
    setSparkles((s) => [...s, { id, cell }]);
    const t = setTimeout(() => { timers.current.delete(t); setSparkles((s) => s.filter((x) => x.id !== id)); }, SPARKLE_MS);
    timers.current.add(t);
  };

  /* Ends a hold: `how` 'tap' is a release within TAP_MS (a press), 'let go' a release after it (a charged one jumps), 'cancel' an end that is no release. True when there was one. */
  const release = (k: number | string, how: 'tap' | 'let go' | 'cancel') => {
    const h = holds.current.get(k);
    if (!h) return false;
    holds.current.delete(k);
    const was = world.current;
    world.current = how === 'cancel' ? cancel(was, h.id) : letGo(was, h.id, level, how === 'tap');
    if (world.current !== was && world.current.mushrooms.find((m) => m.id === h.id)?.body.mode === 'jumping') sing('banner-toy.jump');
    draw();
    run();
    return true;
  };
  /* The click that follows a handled release is not a press. It follows at once, so the mark does not outlast the moment (a key's release makes none). */
  const swallowNext = (id: number) => {
    swallowed.current.add(id);
    const t = setTimeout(() => { timers.current.delete(t); swallowed.current.delete(id); }, 100);
    timers.current.add(t);
  };
  const isHeld = (id: number) => [...holds.current.values()].some((h) => h.id === id);
  /* Holds the mushroom under key `k`, once any hold `k` left behind (a pointer id that never came up) is let go. Nothing is recorded when the grab changes nothing. */
  const grabbed = (k: number | string, id: number, at: number) => {
    release(k, 'cancel');
    const was = world.current;
    world.current = grab(was, id);
    if (world.current === was) return false;
    holds.current.set(k, { id, at });
    swallowed.current.delete(id);
    draw();
    /* A held mushroom needs frames until it is charged. */
    run();
    return true;
  };

  const stop = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    last.current = null;
  };
  const loop = (t: number) => {
    frame.current = null;
    const dt = last.current === null ? 0 : (t - last.current) / 1000;
    last.current = t;
    const was = world.current;
    const { world: now, events } = step(was, room.current, dt);
    world.current = now;
    for (const c of events.bumped) { bump(c); sing('banner-toy.bump'); }
    events.bounced.forEach(() => { sing('banner-toy.bounce'); });
    events.charged.forEach(() => { sing('banner-toy.charge', { rate: CHARGE_RATE }); });
    events.spawned.forEach(() => { sing('banner-toy.rise', { rate: RISE_RATE }); });
    for (const c of events.collected) { shine(c); sing('banner-toy.coin'); }
    events.over.forEach(() => { sing('banner-toy.over'); });
    /* A mushroom taken away while its button has focus hands focus to the first mushroom, which is always there. */
    if (events.removed.some((id) => buttons.current.get(id) === document.activeElement)) buttons.current.get(0)?.focus({ preventScroll: true });
    if (events.spawned.length || events.removed.length || events.relit.length || events.collected.length || events.over.length || now.coin !== was.coin) reshape();
    draw();
    if (busy(world.current)) run();
    else last.current = null;
  };
  const run = () => {
    if (frame.current !== null || !seen.current || document.hidden) return;
    frame.current = requestAnimationFrame(loop);
  };

  /* A new level (a new width) starts the world again. */
  const first = useRef(true);
  useEffect(() => {
    stop();
    if (!first.current) {
      /* The risen mushrooms go with the old level; one that had focus hands it to the first mushroom, which stays. */
      if ([...buttons.current].some(([id, el]) => id !== 0 && el === document.activeElement)) buttons.current.get(0)?.focus({ preventScroll: true });
      holds.current.clear();
      turns.current.clear();
      world.current = begin(level, room.current);
      reshape();
    }
    first.current = false;
    draw();
    /* A world handed in already moving (a test's) runs at once; a level's own starts standing. */
    if (busy(world.current)) run();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  /* The banner's content moved (a font loaded, the name wrapped): the coin moves off it, and what takes a press is judged again. */
  useEffect(() => {
    const was = world.current;
    world.current = keepCoinClear(was, room.current);
    if (world.current !== was) reshape();
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, height]);

  /* Each render may add a mushroom's button: place it before it is painted. */
  useEffect(() => { draw(); });

  /* No frames while the page is hidden or the banner is out of view; on again when it comes back, if anything moves. */
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) { stop(); for (const k of [...holds.current.keys()]) release(k, 'cancel'); } else if (busy(world.current)) run();
    };
    document.addEventListener('visibilitychange', onVisible);
    let watch: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'function' && root.current) {
      watch = new IntersectionObserver(([e]) => {
        seen.current = e?.isIntersecting ?? true;
        if (!seen.current) stop(); else if (busy(world.current)) run();
      });
      watch.observe(root.current);
    }
    return () => { document.removeEventListener('visibilitychange', onVisible); watch?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  useEffect(() => () => { for (const t of timers.current) clearTimeout(t); timers.current.clear(); holds.current.clear(); turns.current.clear(); }, []);

  /* A double or triple click that chases a mushroom lands on the banner beside it and would select a word or a paragraph. Inside the toy's box,
     soon after a pointer went down on a mushroom, it selects nothing; the name and tagline, otherwise, select as they always did. */
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (e.detail < 2 || e.timeStamp - lastDown.current >= MULTI_CLICK_MS) return;
      const r = root.current?.getBoundingClientRect();
      if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) e.preventDefault();
    };
    document.addEventListener('mousedown', onMouseDown, true);
    return () => document.removeEventListener('mousedown', onMouseDown, true);
  }, []);

  const onPress = (id: number) => {
    const was = world.current;
    world.current = press(was, id, level);
    if (world.current === was) return;
    /* A turn in the air leaves the mode as it was and has no sound; only a press that sets it jumping does. */
    const before = was.mushrooms.find((m) => m.id === id)?.body.mode;
    if (before !== 'jumping' && world.current.mushrooms.find((m) => m.id === id)?.body.mode === 'jumping') sing('banner-toy.jump');
    draw();
    run();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>, id: number) => {
    const m = world.current.mushrooms.find((x) => x.id === id);
    /* CSS keeps a press off a mushroom that is not pressable, but the handler is judged here as well. */
    if (e.button !== 0 || !m || !pressable(m, room.current) || m.body.mode === 'held' || isHeld(id)) return;
    e.preventDefault();
    const air = m.body.mode === 'jumping' || m.body.mode === 'falling';
    /* Prevented, the press no longer focuses the button itself, so it is focused here; a pointer's focus shows no ring
       (focusVisible is not yet in TypeScript's DOM types), and a key's still does (design, section 20). */
    e.currentTarget.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    lastDown.current = e.timeStamp;
    /* In the air nothing is held: the press turns it now, and the click that follows does nothing more. */
    if (air) { onPress(id); turns.current.set(e.pointerId, id); return; }
    grabbed(e.pointerId, id, e.timeStamp);
  };
  /* A pointer's end that is no release: its hold resumes, and a turn it made leaves no click to swallow. */
  const ended = (pointerId: number) => { turns.current.delete(pointerId); release(pointerId, 'cancel'); };
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const turned = turns.current.get(e.pointerId);
    if (turned !== undefined) { turns.current.delete(e.pointerId); swallowNext(turned); return; }
    const h = holds.current.get(e.pointerId);
    if (h && release(e.pointerId, e.timeStamp - h.at < TAP_MS ? 'tap' : 'let go')) swallowNext(h.id);
  };
  const isKey = (e: React.KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, id: number) => {
    if (!isKey(e)) return;
    e.preventDefault();
    if (e.repeat || isHeld(id)) return;
    const m = world.current.mushrooms.find((x) => x.id === id);
    /* In the air a key turns it at once and holds nothing; its release then finds no hold and its click is plain. */
    if (m && (m.body.mode === 'jumping' || m.body.mode === 'falling')) { if (pressable(m, room.current)) onPress(id); return; }
    grabbed(`key:${id}`, id, e.timeStamp);
  };
  const onKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>, id: number) => {
    if (!isKey(e)) return;
    e.preventDefault();
    const h = holds.current.get(`key:${id}`);
    if (h && release(`key:${id}`, e.timeStamp - h.at < TAP_MS ? 'tap' : 'let go')) swallowNext(id);
  };
  const onClick = (id: number) => {
    if (swallowed.current.delete(id)) return;
    onPress(id);
  };

  const ground = useMemo(() => levelPicture(level), [level]);
  const w = world.current;
  const spent = new Set(w.spent.map(key));
  const blocks: { col: number; row: number; kind: 'blue' | 'gold' | 'used' }[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (!loose(level, c, r)) continue;
      const q = level.tiles[r]![c] === 'question';
      blocks.push({ col: c, row: r, kind: q ? (spent.has(key({ col: c, row: r })) ? 'used' : 'gold') : 'blue' });
    }
  }

  return (
    <div ref={root} className="kb-toy">
      <img className="kb-toy-level" alt="" src={ground} width={level.cols * TILE + TILE} height={ROWS * TILE} style={{ left: level.offset - TILE }} />
      {w.coin && (
        <img key={key(w.coin)} className="kb-toy-coin" alt="" data-kb-col={w.coin.col} data-kb-row={w.coin.row} src={COIN_TURNING} width={TILE} height={TILE}
          style={{ left: level.offset + w.coin.col * TILE, bottom: w.coin.row * TILE }} />
      )}
      {w.mushrooms.map((m) => (
        <button key={m.id} ref={(el) => { if (el) buttons.current.set(m.id, el); else buttons.current.delete(m.id); }} type="button" className="kb-toy-mushroom"
          aria-label="Mushroom" onClick={() => onClick(m.id)}
          onPointerDown={(e) => onPointerDown(e, m.id)} onPointerUp={onPointerUp}
          onPointerCancel={(e) => ended(e.pointerId)} onLostPointerCapture={(e) => ended(e.pointerId)}
          onKeyDown={(e) => onKeyDown(e, m.id)} onKeyUp={(e) => onKeyUp(e, m.id)} onBlur={() => release(`key:${m.id}`, 'cancel')}
          onContextMenu={(e) => e.preventDefault()}
          style={{ width: DRAW_W, height: DRAW_H, transform: transformOf(level, m.body, sinkOf(w, m)), clipPath: clipOf(m.body), pointerEvents: pressable(m, room.current) ? 'auto' : 'none' }}>
          <img alt="" src={MUSHROOM} width={DRAW_W} height={DRAW_H} style={{ transform: drawingOf(w, m) }} />
          <img className="kb-toy-flash" alt="" src={FLASH} width={DRAW_W} height={DRAW_H} style={{ transform: drawingOf(w, m) }} />
        </button>
      ))}
      {blocks.map((b) => (
        <img key={key(b)} className="kb-toy-float" alt="" data-kb-col={b.col} data-kb-row={b.row} data-kb-spent={b.kind === 'used' ? '' : undefined}
          src={LOOSE[b.kind]} width={TILE} height={TILE} style={{ left: level.offset + b.col * TILE, bottom: b.row * TILE }} />
      ))}
      {/* Always in the page, so a screen reader hears the first coin: a status is announced as it changes. Empty while nothing is counted. */}
      <div className="kb-toy-count" role="status" aria-live="polite">
        {w.coins > 0 && (
          <>
            <img alt="" src={COIN} width={TILE} height={TILE} />
            <span aria-hidden="true">{`\u00d7${w.coins}`}</span>
            <span className="kb-visually-hidden">{`Coins: ${w.coins}`}</span>
          </>
        )}
      </div>
      {sparkles.map((s) => (
        <span key={s.id} className="kb-toy-sparkle" data-kb-col={s.cell.col} data-kb-row={s.cell.row}
          style={{ left: level.offset + s.cell.col * TILE, bottom: s.cell.row * TILE }}>
          {TWINKLES.map(([x, y], i) => <img key={i} className="kb-toy-twinkle" alt="" src={TWINKLE} width={8} height={8} style={{ left: x, bottom: y }} />)}
        </span>
      ))}
    </div>
  );
}
