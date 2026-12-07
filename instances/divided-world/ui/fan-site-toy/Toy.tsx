/**
 * Fan Site's banner toy (docs/plans/2026-12-07-fan-site-banner-design.md, sections 4 and 5; the plan's Task 4): the level along the
 * banner's foot, drawn once as a picture of art.ts's blocks, each floating block a picture of its own so a bump can nudge it, and the
 * mushroom, a button. Pressed, it walks; pressed again while walking, it jumps. It takes presses only while it stands on something, so in
 * the air a press reaches what is under it. Frames run only while it moves and the page shows.
 *
 * An Easter egg: nothing names it but its button. It sends nothing and keeps nothing.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { BannerToyProps } from '../../../../engine/ui/types.ts';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import { BANNER, block, mushroom, svg } from './art.ts';
import { press, start, step, type Body } from './body.ts';
import { makeLevel, type Level } from './level.ts';
import { BODY_SCALE, BODY_W, BUMP_MS, BUMP_PX, FLOAT_ROW, ROWS, TILE } from './numbers.ts';
import './toy.css';

const picture = (doc: string) => `data:image/svg+xml,${encodeURIComponent(doc)}`;
const MUSHROOM = picture(svg(24, 20, mushroom(BANNER)));
/** The drawing is wider than the box; it is centered over it. */
const DRAW_W = 24 * BODY_SCALE;
const DRAW_H = 20 * BODY_SCALE;

/** The level's still part as one picture: the ground and every block but the floating ones. */
function levelPicture(l: Level): string {
  const parts: string[] = [];
  /* The part tile at the left edge, if any, is ground the mushroom never reaches (the edge is its wall), drawn so the strip runs on. */
  parts.push(block('blue', -TILE, (ROWS - 1) * TILE));
  for (let r = 0; r < ROWS; r++) {
    if (r === FLOAT_ROW) continue;
    for (let c = 0; c < l.cols; c++) {
      const t = l.tiles[r]![c];
      if (t === 'empty') continue;
      parts.push(block(t === 'question' ? 'gold' : 'blue', c * TILE, (ROWS - 1 - r) * TILE));
    }
  }
  return picture(svg(l.cols * TILE + TILE, ROWS * TILE, `<g transform='translate(${TILE} 0)'>${parts.join('')}</g>`));
}

/** The body's place on the layer, from its foot at the banner's foot. */
const transformOf = (l: Level, b: Body) => `translate(${l.offset + b.x * TILE - (DRAW_W - BODY_W * TILE) / 2}px, ${-b.y * TILE}px)`;
const pressable = (b: Body) => b.mode === 'standing' || b.mode === 'walking';

export default function FanSiteToy({ width, random, level: given }: BannerToyProps & { readonly level?: Level }) {
  /* One seed for the toy's life, so a new width draws its level from the same chance. */
  const seed = useMemo(() => String(random()), [random]);
  const level = useMemo(() => given ?? makeLevel(width, seededRng(seed)), [given, width, seed]);
  const body = useRef<Body>(start(level));
  const button = useRef<HTMLButtonElement>(null);
  const floats = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const last = useRef<number | null>(null);
  const seen = useRef(true);

  /* Writes the body where it stands: its place, whether it can be pressed, whether it shows. */
  const draw = () => {
    const el = button.current;
    if (!el) return;
    const b = body.current;
    el.style.transform = transformOf(level, b);
    el.style.pointerEvents = pressable(b) ? 'auto' : 'none';
    el.style.opacity = b.mode === 'gone' ? '0' : '1';
  };

  const bump = (col: number, row: number) => {
    const el = floats.current?.querySelector<HTMLElement>(`[data-kb-col="${col}"][data-kb-row="${row}"]`);
    if (!el) return;
    el.setAttribute('data-kb-bumped', String(Number(el.getAttribute('data-kb-bumped') ?? 0) + 1));
    el.animate?.([{ transform: 'translateY(0)' }, { transform: `translateY(-${BUMP_PX}px)`, offset: 0.4 }, { transform: 'translateY(0)' }], { duration: BUMP_MS, easing: 'ease-out' });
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
    const r = step(body.current, level, dt);
    body.current = r.body;
    if (r.bumped) bump(r.bumped.col, r.bumped.row);
    draw();
    if (body.current.mode !== 'standing') run();
    else last.current = null;
  };
  const run = () => {
    if (frame.current !== null || !seen.current || document.hidden) return;
    frame.current = requestAnimationFrame(loop);
  };

  /* A new level (a new width) starts the mushroom again. */
  useEffect(() => {
    stop();
    body.current = start(level);
    draw();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  /* No frames while the page is hidden or the banner is out of view; on again when it comes back, if the mushroom moves. */
  useEffect(() => {
    const onVisible = () => { if (document.hidden) stop(); else if (body.current.mode !== 'standing') run(); };
    document.addEventListener('visibilitychange', onVisible);
    let watch: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'function' && button.current?.parentElement) {
      watch = new IntersectionObserver(([e]) => {
        seen.current = e?.isIntersecting ?? true;
        if (!seen.current) stop(); else if (body.current.mode !== 'standing') run();
      });
      watch.observe(button.current.parentElement);
    }
    return () => { document.removeEventListener('visibilitychange', onVisible); watch?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const onPress = () => {
    const was = body.current;
    body.current = press(was, level);
    if (body.current !== was) { draw(); run(); }
  };

  const floating: { col: number; kind: 'blue' | 'gold' }[] = [];
  for (let c = 0; c < level.cols; c++) {
    const t = level.tiles[FLOAT_ROW]![c];
    if (t !== 'empty') floating.push({ col: c, kind: t === 'question' ? 'gold' : 'blue' });
  }

  return (
    <div className="kb-toy">
      <img className="kb-toy-level" alt="" src={levelPicture(level)} width={level.cols * TILE + TILE} height={ROWS * TILE} style={{ left: level.offset - TILE }} />
      <div ref={floats}>
        {floating.map((f) => (
          <img key={f.col} className="kb-toy-float" alt="" data-kb-col={f.col} data-kb-row={FLOAT_ROW} src={picture(svg(TILE, TILE, block(f.kind)))}
            width={TILE} height={TILE} style={{ left: level.offset + f.col * TILE, bottom: FLOAT_ROW * TILE }} />
        ))}
      </div>
      <button ref={button} type="button" className="kb-toy-mushroom" aria-label="Mushroom" onClick={onPress}
        style={{ width: DRAW_W, height: DRAW_H, transform: transformOf(level, body.current), pointerEvents: 'auto' }}>
        <img alt="" src={MUSHROOM} width={DRAW_W} height={DRAW_H} />
      </button>
    </div>
  );
}
