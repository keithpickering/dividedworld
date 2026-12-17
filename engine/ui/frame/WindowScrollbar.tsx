/**
 * The window's own scrollbar (the board-window design, section 3): while the board is a window on the desktop the browser's bar is not
 * drawn, so this one is, in the window's right frame, working as a scrollbar does: the thumb drags; a press on the track pages toward the
 * pointer and repeats while held until the thumb reaches it; an arrow steps a line and repeats while held. It is for a pointer: aria-hidden
 * with no tab stop, since keyboard and screen-reader scrolling are the document's, untouched. Every number is scrollbar-model's, none is
 * held here; the scroll is read through a ScrollSource, at most once a frame, and a held press uses what the last frame read.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { REPEAT_DELAY_MS, REPEAT_EVERY_MS, scrollAt, step, thumb, trackSide, type Bar } from './scrollbar-model.ts';
import type { ScrollSource } from './scroll-source.ts';
import { useWindowed } from './windowed.ts';

type Part = 'up' | 'down' | 'track' | 'thumb';
interface Snap { readonly view: number; readonly content: number; readonly scroll: number; readonly track: number; readonly page: number }
const EMPTY: Snap = { view: 0, content: 0, scroll: 0, track: 0, page: 0 };
const same = (a: Snap, b: Snap) => a.view === b.view && a.content === b.content && a.scroll === b.scroll && a.track === b.track && a.page === b.page;
const barOf = (s: Snap): Bar => s;

export function WindowScrollbar({ source }: { readonly source: ScrollSource }) {
  const windowed = useWindowed();
  const root = useRef<HTMLDivElement>(null);
  const trackEl = useRef<HTMLSpanElement>(null);
  const [snap, setSnap] = useState<Snap>(EMPTY);
  /* What the last frame read: what a drag and a held press act on. */
  const latest = useRef<Snap>(EMPTY);
  const [pressed, setPressed] = useState<Part | null>(null);
  const hold = useRef<{ stop: () => void } | null>(null);
  const grab = useRef<number | null>(null);
  /* Where the pointer is while a track press is held. */
  const pointerY = useRef(0);

  useEffect(() => {
    if (!windowed) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = source.read();
      const next: Snap = { view: r.view, content: r.content, scroll: r.scroll, track: trackEl.current?.clientHeight ?? 0, page: root.current?.clientHeight ?? 0 };
      if (same(next, latest.current)) return;
      latest.current = next;
      /* A drag outlives neither its thumb nor the page's scrolling. */
      if (thumb(barOf(next)) === null) { grab.current = null; setPressed((p) => (p === 'thumb' ? null : p)); }
      setSnap(next);
    };
    const schedule = () => { if (frame === 0) frame = requestAnimationFrame(measure); };
    const unsubscribe = source.subscribe(schedule);
    /* The bar's height follows the HUD's band, which the source does not know. */
    const watch = typeof ResizeObserver === 'function' && root.current ? new ResizeObserver(schedule) : null;
    if (root.current) watch?.observe(root.current);
    measure();
    return () => {
      unsubscribe();
      watch?.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      hold.current?.stop();
      grab.current = null;
      latest.current = EMPTY;
      setPressed(null);
    };
  }, [windowed, source]);

  if (!windowed) return null;

  const t = thumb(barOf(snap));

  /** Does `act` now, and again after REPEAT_DELAY_MS and every REPEAT_EVERY_MS until it says stop, or the press ends. */
  const startHold = (part: Part, act: () => boolean, onStop?: () => void) => {
    hold.current?.stop();
    let timer = 0;
    let interval = 0;
    const stop = () => {
      clearTimeout(timer);
      clearInterval(interval);
      onStop?.();
      if (hold.current?.stop === stop) hold.current = null;
      setPressed((p) => (p === part ? null : p));
    };
    hold.current = { stop };
    setPressed(part);
    if (!act()) { stop(); return; }
    timer = window.setTimeout(() => {
      interval = window.setInterval(() => { if (!act()) stop(); }, REPEAT_EVERY_MS);
      if (!act()) stop();
    }, REPEAT_DELAY_MS);
  };

  const primary = (e: ReactPointerEvent) => e.button === 0;
  const lineStep = (dir: -1 | 1) => () => { source.scrollTo(step(barOf(latest.current), 'line', dir)); return true; };
  const onArrow = (dir: -1 | 1, part: 'up' | 'down') => (e: ReactPointerEvent) => {
    if (!primary(e) || t === null) return;
    startHold(part, lineStep(dir));
  };
  const end = () => hold.current?.stop();

  const onTrackDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!primary(e)) return;
    pointerY.current = e.clientY;
    const track = e.currentTarget;
    /* The pointer's place follows it while held; the press stops where it is over the thumb. */
    const move = (ev: PointerEvent) => { pointerY.current = ev.clientY; };
    track.addEventListener('pointermove', move);
    startHold('track', () => {
      const bar = barOf(latest.current);
      const side = trackSide(bar, pointerY.current - track.getBoundingClientRect().top);
      if (side === 0) return false;
      source.scrollTo(step(bar, 'page', side));
      return true;
    }, () => track.removeEventListener('pointermove', move));
  };

  const onThumbDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!primary(e) || t === null) return;
    e.stopPropagation();
    hold.current?.stop();
    grab.current = e.clientY - e.currentTarget.parentElement!.getBoundingClientRect().top - t.offset;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setPressed('thumb');
  };
  const onThumbMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    /* No button held means the release was missed: the drag is over. */
    if (grab.current === null) return;
    if ((e.buttons & 1) === 0) { onThumbEnd(); return; }
    const room = e.currentTarget.parentElement!.getBoundingClientRect().top;
    source.scrollTo(scrollAt(barOf(latest.current), e.clientY - room - grab.current));
  };
  const onThumbEnd = () => {
    grab.current = null;
    setPressed((p) => (p === 'thumb' ? null : p));
  };

  const mark = (part: Part) => (pressed === part ? '' : undefined);
  return (
    <div ref={root} className="kb-wsb" aria-hidden="true" data-kb-empty={t === null ? '' : undefined}>
      <span className="kb-wsb-arrow kb-wsb-up" data-kb-pressed={mark('up')} onPointerDown={onArrow(-1, 'up')} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} />
      <span ref={trackEl} className="kb-wsb-track" data-kb-pressed={mark('track')} onPointerDown={onTrackDown} onPointerUp={end} onPointerCancel={end} onPointerLeave={end}>
        {t && (
          <span
            className="kb-wsb-thumb"
            data-kb-pressed={mark('thumb')}
            style={{ top: t.offset, height: t.length }}
            onPointerDown={onThumbDown}
            onPointerMove={onThumbMove}
            onPointerUp={onThumbEnd}
            onPointerCancel={onThumbEnd}
            onLostPointerCapture={onThumbEnd}
          />
        )}
      </span>
      <span className="kb-wsb-arrow kb-wsb-down" data-kb-pressed={mark('down')} onPointerDown={onArrow(1, 'down')} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} />
    </div>
  );
}
