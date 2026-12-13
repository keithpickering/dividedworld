/**
 * A screen's entrance (enter.ts): head, then rows, in that order, at most MAX_ROWS rows however long the page, the last of them
 * starting within the feel's screen duration; nothing under Off.
 */
import { frame } from 'motion/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { MAX_ROWS, delaysFor, enterRows, enterScreen, entrants } from './enter.ts';
import { feelTokens, type ActiveFeel } from './motion.ts';

const played: Array<{ el: Element; delay: number }> = [];
/* What an animation does when it ends, as motion does it: the promise settles first, and the last frame is written to the element on the frame's render step after. */
const ends: Array<{ settle: () => void; commit: () => void }> = [];
vi.mock('motion/react', async (orig) => ({
  ...(await orig<typeof import('motion/react')>()),
  animate: (el: HTMLElement, frames: Record<string, unknown[]>, t: { delay?: number }) => {
    played.push({ el, delay: t.delay ?? 0 });
    const last = () => { for (const [k, v] of Object.entries(frames)) el.style.setProperty(k, String(v[v.length - 1])); };
    last();
    let settle: () => void = () => {};
    ends.push({ settle: () => settle(), commit: last });
    return { then: (done: () => void) => { settle = done; }, stop: () => {} };
  },
}));
/** Every animation ends: the promises settle, the frame renders, and a frame after that has passed. */
async function endAll() {
  ends.forEach((e) => e.settle());
  frame.render(() => ends.forEach((e) => e.commit()));
  await new Promise((done) => setTimeout(done, 100));
}

const feel: ActiveFeel = { name: 'smooth', ...feelTokens('smooth') };
let host: HTMLElement;
afterEach(() => { host?.remove(); played.length = 0; ends.length = 0; });

function screenOf(rows: number): HTMLElement {
  host = document.createElement('div');
  host.innerHTML = `<div class="kb-page-head"></div><section class="kb-glass-pane"></section>
    <table><tbody>${'<tr><td>row</td></tr>'.repeat(rows)}</tbody></table><nav><ul><li>menu</li></ul></nav>`;
  document.body.append(host);
  return host;
}

describe('a screen\'s entrance', () => {
  test('the head first, then the rows, and a menu\'s items are not rows; a pane stands where it is (the retired panel class entered, and nothing draws it now)', () => {
    const got = entrants(screenOf(3));
    expect(got.map((e) => e.className || e.tagName)).toEqual(['kb-page-head', 'TR', 'TR', 'TR']);
    host.innerHTML = '<div class="kb-page-head"></div><section class="kb-glass-cut-panel"></section>';
    expect(entrants(host).map((e) => e.className)).toEqual(['kb-page-head']);
  });
  test('500 rows: at most MAX_ROWS enter and the last starts within the screen duration', () => {
    const got = entrants(screenOf(500));
    expect(got).toHaveLength(1 + MAX_ROWS);
    const delays = delaysFor(feel, got.length);
    expect(Math.max(...delays) * 1000).toBeLessThanOrEqual(feel.screen);
  });
  test('computed once for the count: the same list for the same count, and none under Off', () => {
    expect(delaysFor(feel, 62)).toEqual(delaysFor(feel, 62));
    expect(delaysFor(null, 62)).toEqual([]);
    const stop = enterScreen(null, screenOf(5));
    expect(host.querySelector<HTMLElement>('tr')!.style.opacity).toBe('');
    stop();
  });
  test('rows below the fold are not measured: a 2000-row log costs a bounded number of reads', () => {
    const screen = screenOf(2000);
    const rows = Array.from(screen.querySelectorAll('tr'));
    const reads = vi.fn();
    rows.forEach((tr, i) => {
      tr.getBoundingClientRect = () => { reads(); const top = i * 40; return { top, bottom: top + 40 } as DOMRect; };
    });
    const got = entrants(screen, 800);
    expect(got.length).toBeLessThanOrEqual(1 + 21);
    expect(reads.mock.calls.length).toBeLessThanOrEqual(25);
  });
  test('a head with its own inline transform keeps it when its entrance is stopped', () => {
    const screen = screenOf(1);
    const head = screen.querySelector<HTMLElement>('.kb-page-head')!;
    head.style.transform = 'rotate(3deg)';
    const stop = enterScreen(feel, screen);
    stop();
    expect(head.style.transform).toBe('rotate(3deg)');
  });
});

describe('what an entrance leaves behind', () => {
  const worn = (el: HTMLElement) => ['opacity', 'transform', 'filter'].map((k) => el.style.getPropertyValue(k));
  test('nothing: the inline opacity, transform and filter it wrote are gone when it ends, motion\'s last write to the element included', async () => {
    const row = screenOf(1).querySelector<HTMLElement>('tr')!;
    enterRows(feel, [row]);
    expect(worn(row).some((v) => v !== '')).toBe(true);
    await endAll();
    expect(worn(row)).toEqual(['', '', '']);
  });
  test('nothing, when a second entrance starts on the row while the first is still playing', async () => {
    /* A row that is on a screen's entrance and in the rows a press brought: the second finds the first's inline frames on it, which are not the row's own. */
    const row = screenOf(1).querySelector<HTMLElement>('tr')!;
    enterRows(feel, [row]);
    enterRows(feel, [row]);
    await endAll();
    expect(worn(row)).toEqual(['', '', '']);
  });
  test('a transform the row wore itself is still there after two entrances', async () => {
    const row = screenOf(1).querySelector<HTMLElement>('tr')!;
    row.style.transform = 'rotate(3deg)';
    enterRows(feel, [row]);
    enterRows(feel, [row]);
    await endAll();
    expect(row.style.transform).toBe('rotate(3deg)');
    expect(row.style.opacity).toBe('');
  });
});

describe('the rows a press brought', () => {
  test('only the rows given enter, in order, each after the one before', () => {
    const screen = screenOf(6);
    const rows = Array.from(screen.querySelectorAll<HTMLElement>('tr')).slice(3);
    enterRows(feel, rows);
    expect(played.map((p) => p.el)).toEqual(rows);
    const delays = played.map((p) => p.delay);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(delays[2]!).toBeGreaterThan(delays[0]!);
  });
  test('at most MAX_ROWS, and none below the window', () => {
    const screen = screenOf(500);
    const rows = Array.from(screen.querySelectorAll<HTMLElement>('tr'));
    enterRows(feel, rows);
    expect(played).toHaveLength(MAX_ROWS);
    played.length = 0;
    rows.forEach((tr, i) => { tr.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40 }) as DOMRect; });
    enterRows(feel, rows, 100);
    expect(played.length).toBeLessThanOrEqual(3);
  });
  test('nothing under Off', () => {
    const rows = Array.from(screenOf(3).querySelectorAll<HTMLElement>('tr'));
    enterRows(null, rows)();
    expect(played).toHaveLength(0);
  });
});
