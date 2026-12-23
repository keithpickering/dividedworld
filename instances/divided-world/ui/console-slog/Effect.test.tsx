/**
 * Console Slog's terminal on a post (docs/plans/2026-11-27-season-two-cards-design.md, section 3; plan Task 8): a fresh key press or a tap types out the
 * next characters, a held key's repeats count for nothing, a steady rhythm makes each press worth more, the place is kept in the reader's browser and
 * survives a remount, the last character out releases the reader, and a released reader reads the post as written. Time is the test's own: `Date` is faked
 * and every pause is advanced, so a press's rhythm is exactly what the test says.
 */
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { CoversCtx, createCovers, type Covers } from '../../../../engine/ui/cards/obscure.ts';
import { WordsBox } from '../../../../engine/ui/cards/Effects.tsx';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { TextLayer, type TextRun } from '../../../../engine/ui/bbcode/layers.tsx';
import { GroundLayer, type Sparkle } from '../../../../engine/ui/cards/ground.tsx';
import { markBrightInk } from '../../../../engine/ui/cards/body.ts';
import { contrast } from './forms.ts';
import { MONITOR } from './monitor.ts';
import { ConsoleSlogEffect } from './Effect.tsx';

const NAME = 'Console Slog: press any key or tap to type out this post';
const postOf = (body: string): Act => ({ id: 'p1', character: 'author', kind: 'post', thread: 't1', targetActId: null, seq: 4471, createdAt: '2026-11-28T10:00:00Z', payload: { body }, currentPayload: { body }, editedAt: null } as unknown as Act);
/* Each test its own play: reader memory is the page's, so a play's place would otherwise carry from one test to the next. */
let n = 0;
let play: CardPlay;
const SIXTY = 'abcdefghij'.repeat(12);

beforeEach(() => {
  n++;
  play = { id: `s${n}`, card: 'console-slog', layer: 1, caster: 'caster', message: '', config: {}, playedAt: '2026-11-28T10:01:00.000Z', post: 'p1' };
  try { localStorage.clear(); } catch { /* the test's own storage */ }
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-28T12:00:00Z'));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** jsdom has no layout: a word of the terminal's text is 10px a character at its place in the text, and any other word (the prompt's) sits at 0 to 100, as does the prompt bar's own box. Restored after each test. */
let unmeasure: (() => void) | null = null;
function measure(): void {
  const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value(this: Range) {
      const out = document.querySelector('[data-kb-slog-out]');
      const word = this.toString();
      if (!out || !out.contains(this.startContainer)) return [{ left: 0, right: 100, top: 0, bottom: 10, width: 100, height: 10, x: 0, y: 0 }];
      let at = 0;
      const walk = document.createTreeWalker(out, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n && n !== this.startContainer; n = walk.nextNode()) at += (n.nodeValue ?? '').length;
      at += this.startOffset;
      return [{ left: at * 10, right: (at + word.length) * 10, top: 0, bottom: 10, width: word.length * 10, height: 10, x: at * 10, y: 0 }];
    },
  });
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const w = this.classList.contains('dw-slog-bar') ? 100 : 0;
    return { left: 0, right: w, top: 0, bottom: w ? 10 : 0, width: w, height: w ? 10 : 0, x: 0, y: 0, toJSON: () => ({}) };
  });
  unmeasure = () => { rect.mockRestore(); if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
}
afterEach(() => { unmeasure?.(); unmeasure = null; });

interface Options { readonly releaseWith?: () => Promise<{ ok: boolean }>; readonly body?: string; readonly released?: boolean; readonly still?: boolean; readonly bands?: number; readonly area?: boolean; readonly reader?: { author: boolean; caster: boolean }; readonly rewound?: string; readonly runs?: readonly TextRun[]; readonly inks?: readonly string[]; readonly sparkle?: Sparkle; readonly covers?: Covers; readonly moment?: { readonly at: number }; readonly followed?: EffectProps['followed'] }
function mount(o: Options = {}) {
  const release = vi.fn(async (id: string) => (o.releaseWith ? o.releaseWith() : { ok: true as const, value: { play: id, releasedAt: '2026-11-28T12:00:00.000Z' } }));
  const show = vi.fn<(view: CardView | null) => void>();
  const props = (body: string, released: boolean, rewound: string | null): EffectProps => ({
    covered: false, settling: () => {}, obscure: () => {}, post: postOf(body), plays: [play], states: {}, released: released ? new Set([play.id]) : new Set(), written: new Map(), tally: null, reader: o.reader ?? { author: false, caster: false }, place: 'thread', reach: 'post',
    still: o.still ?? false, moment: o.moment ?? null, show, followed: o.followed ?? (() => {}), ink: NO_INK, holdScreen: () => {}, holdLandings: () => {}, marks: null, save: async () => ({ ok: false, error: 'no' }), release: release as unknown as EffectProps['release'],
    nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null, ...(rewound !== null ? { body: rewound } : {}), children: <p data-words>{rewound ?? 'As the author wrote it.'}</p>,
  });
  const settings = { cardSettings: { 'consoleSlog.rhythmMs': 450, 'consoleSlog.perStep': 5, 'consoleSlog.mostPerPress': 8, 'consoleSlog.drain': 12, 'consoleSlog.bands': o.bands ?? 16 } };
  /* The post is edited, and the play released, from outside: a host holds both, as the engine does. */
  const runs = o.runs ?? [];
  let set: (next: { body: string; released: boolean; rewound: string | null }) => void = () => {};
  function Host() {
    const [now, setNow] = useState<{ body: string; released: boolean; rewound: string | null }>({ body: o.body ?? SIXTY, released: o.released ?? false, rewound: o.rewound ?? null });
    set = setNow;
    return (
      <TextLayer runs={runs}>
        <GroundLayer {...(o.inks ? { inks: o.inks } : {})} {...(o.sparkle ? { sparkle: o.sparkle } : {})}><ConsoleSlogEffect {...props(now.body, now.released, now.rewound)} /></GroundLayer>
      </TextLayer>
    );
  }
  const inside = o.covers ? <CoversCtx.Provider value={o.covers}><WordsBox covers={o.covers}><Host /></WordsBox></CoversCtx.Provider> : <Host />;
  /* The post's content area, with the engine's own "+ React" chip in it beside the words. */
  const world = renderInWorld(o.area ? <div data-kb-content-area="" data-testid="area">{inside}<button type="button" className="kb-react-button">+ React</button></div> : inside, { settings });
  return { ...world, release, show, again: (body: string, released = false) => act(() => set({ body, released, rewound: null })), rewind: (body: string | null, current = o.body ?? SIXTY) => act(() => set({ body: current, released: false, rewound: body })) };
}
const PROMPT = /^C:\\DW\\POSTS> type /u;
const region = () => screen.getByRole('button', { name: PROMPT, description: NAME });
const typed = () => document.querySelector('[data-kb-slog-shown]')?.textContent ?? '';
const press = (key = 'a', init: KeyboardEventInit = {}) => fireEvent.keyDown(region(), { key, ...init });
/** A slow mash: a pause past the rhythm before each press, so each is worth one character. */
const slow = (times: number, key = 'a') => { for (let i = 0; i < times; i++) { act(() => { vi.advanceTimersByTime(1000); }); press(key); } };
/** A fast mash: each press 100 ms after the last, in rhythm. */
const fast = (times: number): number[] => {
  const lengths: number[] = [];
  for (let i = 0; i < times; i++) { act(() => { vi.advanceTimersByTime(100); }); press(); lengths.push(typed().length); }
  return lengths;
};

describe('Console Slog: followed', () => {
  test('the first character typed follows the cue once; mounting and the prompt shown follow nothing', () => {
    const followed = vi.fn();
    mount({ followed });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(followed).not.toHaveBeenCalled();
    slow(1);
    expect(typed().length).toBeGreaterThan(0);
    expect(followed).toHaveBeenCalledTimes(1);
    slow(3);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a key that types nothing follows nothing', () => {
    const followed = vi.fn();
    mount({ followed });
    press('ArrowDown');
    press('Tab');
    press('a', { ctrlKey: true });
    expect(followed).not.toHaveBeenCalled();
  });

  test('a moment follows nothing', () => {
    const followed = vi.fn();
    mount({ followed, moment: { at: 1 } });
    slow(2);
    expect(typed().length).toBeGreaterThan(0);
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('Console Slog', () => {
  test('under a live rewind it types the words the reader would see, and a released reader sees those same words', () => {
    const { rewind } = mount({ rewound: 'older words' });
    slow(3);
    expect(typed()).toBe('old');
    for (let i = 0; i < 20; i++) { act(() => { vi.advanceTimersByTime(1000); }); press(); }
    expect(typed()).toBe('older words');
    expect(rewind).toBeTypeOf('function');
  });

  test('a rewind that starts or ends keeps the count valid, trimmed as an edit trims it', () => {
    const { rewind } = mount({ body: SIXTY });
    for (let i = 0; i < 30; i++) { act(() => { vi.advanceTimersByTime(1000); }); press(); }
    expect(typed().length).toBe(30);
    rewind('short');
    expect(typed()).toBe('short');
    rewind(null);
    expect(typed(), 'the five units kept are the first five of the words now').toBe('abcde');
  });

  test('is an empty command prompt with the post\'s number, a cursor and a button the page can name', () => {
    mount();
    expect(typed()).toBe('');
    expect(screen.getByText('C:\\DW\\POSTS> type 4471.txt')).toBeInTheDocument();
    expect(document.querySelector('[data-kb-cursor]')).not.toBeNull();
    expect(region()).toHaveAttribute('tabindex', '0');
    expect(screen.queryByText('As the author wrote it.')).toBeNull();
  });

  test('a key press reveals one character, and a held key\'s repeats reveal none', () => {
    mount();
    slow(1, 'x');
    expect(typed()).toBe('a');
    act(() => { vi.advanceTimersByTime(1000); });
    press('q', { repeat: true });
    press('q', { repeat: true });
    expect(typed()).toBe('a');
    slow(1);
    expect(typed()).toBe('ab');
  });

  test('only typing keys press: a shortcut, a modifier, Tab, function keys, arrows, paging, Escape and a composing key are left alone', () => {
    mount();
    const left = [{ key: 'Shift' }, { key: 'Control' }, { key: 'Tab' }, { key: 'Escape' }, { key: 'F5' }, { key: 'ArrowDown' }, { key: 'PageDown' }, { key: 'Home' }, { key: 'End' },
      { key: 'c', ctrlKey: true }, { key: 'r', metaKey: true }, { key: 'a', isComposing: true }, { key: 'Process' }];
    for (const init of left) {
      const notPrevented = fireEvent.keyDown(region(), init);
      expect(notPrevented, `${init.key} is not prevented`).toBe(true);
    }
    expect(typed()).toBe('');
    for (const key of [' ', 'Enter', 'Backspace', 'é']) {
      act(() => { vi.advanceTimersByTime(1000); });
      expect(fireEvent.keyDown(region(), { key }), `${key} is a press and is prevented`).toBe(false);
    }
    expect(typed().length).toBe(4);
  });

  test('a real tap (pointer down, then its click) reveals once, and a click with no pointer reveals once', () => {
    mount();
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.pointerDown(region());
    fireEvent.click(region(), { detail: 1 });
    expect(typed()).toBe('a');
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(region(), { detail: 0 });
    expect(typed()).toBe('ab');
  });

  test('a release that did not land (refused, or rejected) is tried again on the next press, once', async () => {
    for (const fail of [async () => ({ ok: false }), async () => { throw new Error('offline'); }]) {
      let calls = 0;
      const { release, unmount } = mount({ body: 'abc', releaseWith: async () => (calls++ === 0 ? fail() : { ok: true }) });
      slow(3);
      await act(async () => {});
      expect(release).toHaveBeenCalledTimes(1);
      slow(1);
      await act(async () => {});
      expect(release).toHaveBeenCalledTimes(2);
      slow(2);
      await act(async () => {});
      expect(release, 'once it landed it is not asked again').toHaveBeenCalledTimes(2);
      unmount();
      play = { ...play, id: `${play.id}-f` };
    }
  });

  test('what is stored under a reader\'s key that is no count reads as a fresh start, and a count past the post is clamped', () => {
    for (const stored of ['{"shown":-3}', '{"shown":"4"}', '{"shown":null}', '{"shown":1.5}', 'NaN', 'not json', '[]']) {
      play = { ...play, id: `${play.id}-g` };
      localStorage.setItem(`kb-reader:${play.id}`, stored);
      const { unmount } = mount();
      expect(typed(), stored).toBe('');
      unmount();
    }
    play = { ...play, id: `${play.id}-h` };
    localStorage.setItem(`kb-reader:${play.id}`, '{"shown":9999}');
    mount();
    expect(typed().length).toBe(SIXTY.length);
  });

  test('a tap or a click reveals the same, and a click that is no pointer (an assistive press) too', () => {
    mount();
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.pointerDown(region());
    expect(typed()).toBe('a');
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(region(), { detail: 0 });
    expect(typed()).toBe('ab');
  });

  test('twenty quick presses reveal more each as the streak builds, to the most, and a pause starts again at one', () => {
    mount();
    const lengths = fast(20);
    const each = lengths.map((l, i) => l - (lengths[i - 1] ?? 0));
    expect(each[0]).toBe(1);
    expect(each.at(-1)).toBeGreaterThan(each[0]!);
    expect(each).toEqual([...each].sort((a, b) => a - b));
    expect(Math.max(...each)).toBeLessThanOrEqual(8);
    expect(lengths.at(-1)).toBe(50);
    act(() => { vi.advanceTimersByTime(10_000); });
    press();
    expect(typed().length - 50).toBe(1);
  });

  test('the place survives a remount, from the reader\'s memory', () => {
    const first = mount();
    slow(7);
    expect(typed()).toBe('abcdefg');
    first.unmount();
    mount();
    expect(typed()).toBe('abcdefg');
    slow(1);
    expect(typed()).toBe('abcdefgh');
  });

  test('another play keeps its own place', () => {
    const first = mount();
    slow(4);
    first.unmount();
    play = { ...play, id: `${play.id}-other` };
    mount();
    expect(typed()).toBe('');
  });

  test('an edit keeps a reader\'s count, trimmed to the new length', () => {
    const { again, release } = mount();
    slow(30);
    again('abcdefghij abcdefghij');
    expect(typed()).toBe('abcdefghij abcdefghij');
    expect(release).toHaveBeenCalledWith(play.id);
    again(SIXTY);
    expect(typed().length).toBe(21);
  });

  test('the last unit out calls release, once', () => {
    const { release } = mount({ body: 'abc' });
    slow(2);
    expect(release).not.toHaveBeenCalled();
    slow(1);
    expect(typed()).toBe('abc');
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(play.id);
    slow(3);
    expect(release).toHaveBeenCalledTimes(1);
  });

  test('a released play draws the post as written, for the author and the caster too', () => {
    for (const reader of [{ author: false, caster: false }, { author: true, caster: false }, { author: false, caster: true }]) {
      const { unmount } = mount({ released: true, reader });
      expect(screen.getByText('As the author wrote it.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: PROMPT })).toBeNull();
      unmount();
    }
  });

  test('the same mash for the author and the caster: neither starts further along', () => {
    for (const reader of [{ author: true, caster: false }, { author: false, caster: true }]) {
      const { unmount } = mount({ reader });
      expect(typed()).toBe('');
      slow(1);
      expect(typed()).toBe('a');
      unmount();
      try { localStorage.clear(); } catch { /* */ }
      play = { ...play, id: `${play.id}-r` };
    }
  });

  test('a link works once all of it is out, text and address', () => {
    mount({ body: 'go [url=https://e.test/x]here[/url]' });
    slow(25);
    expect(typed()).toBe('go here [https://e.test/x');
    expect(screen.queryByRole('link')).toBeNull();
    slow(1);
    expect(typed()).toBe('go here [https://e.test/x]');
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://e.test/x');
  });

  test('a quote prints behind "> "', () => {
    mount({ body: '[quote=0f8fad5b-d9cb-469f-a165-70867728950e]hm[/quote]yes' });
    slow(9);
    expect(typed()).toBe('> hm\nyes');
  });

  test('an image prints its name line, then loads in green phosphor a band a press, and nothing reads a pixel of it', () => {
    mount({ body: '[img]https://e.test/pics/p.png[/img]', bands: 4 });
    slow(12);
    expect(typed()).toBe('[IMG] p.png\n');
    const box = () => document.querySelector<HTMLElement>('[data-kb-slog-image]');
    expect(box(), 'its box is laid out from the first press, hidden, so the post does not grow').not.toBeNull();
    expect(box()).toHaveAttribute('data-kb-bands-out', '0');
    expect(box()!.querySelector('.dw-slog-mask')).toHaveStyle({ top: '0%' });
    slow(2);
    expect(box()).toHaveAttribute('data-kb-bands-out', '2');
    expect(box()!.querySelector('img')).toHaveAttribute('src', 'https://e.test/pics/p.png');
    expect(box()!.querySelector('img')).toHaveAttribute('alt', '');
    expect(document.querySelector('canvas')).toBeNull();
    slow(2);
    expect(box()).toHaveAttribute('data-kb-bands-out', '4');
  });

  test('only a writing card reads `still`: Console Slog draws the same markup with it true or false, and blinks its cursor off by CSS alone', () => {
    const html = (still: boolean) => { const { container, unmount } = mount({ still, body: 'abc def' }); const h = container.innerHTML.replace(/_r_\d+_/gu, 'id'); unmount(); return h; };
    expect(html(true)).toBe(html(false));
  });

  test('the Lens is told how far it has gone, in words that are true', () => {
    const { show } = mount({ body: 'abcdefghij' });
    slow(5);
    const view = show.mock.calls.filter((c) => c[0] !== null).at(-1)![0]!;
    expect(view.progress).toBeCloseTo(0.5);
    expect(view.state).toBe('5 of 10 typed for you');
    expect(view.yours).toBe(true);
    expect(viewProblems(view, { holds: false, covers: false })).toEqual([]);
  });
});


/* ---- The forms ---- */

const run = (start: number, end: number, plain: NonNullable<TextRun['plain']>, mode: TextRun['mode'] = 'wrap', key = `r${start}`): TextRun => ({ start, end, key, z: 0, mode, render: () => null, plain });
/** The terminal measured: a character is 8 px wide, the terminal's text `columns` of them. */
function measured(columns: number, bandRows = 0): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const width = this.tagName === 'SPAN' && this.textContent === 'M'.repeat(50) ? 400 : this.classList.contains('dw-slog-out') ? columns * 8 : 0;
    /* A line is 20 px; a probe of four lines is 80; an image box is `bandRows` lines less its margins' third of a line. */
    const height = this.tagName === 'DIV' && this.textContent === 'M\nM\nM\nM' ? 80 : this.classList.contains('dw-slog-image') ? bandRows * 20 - 20 / 3 : 0;
    return { width, height, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  });
}
/** The lines typed so far, as the page draws them: a break where the terminal wrapped or the art begins, and no label for a reader of the page. */
const lines = (): string[] => {
  const shown = document.querySelector('[data-kb-slog-shown]')!.cloneNode(true) as HTMLElement;
  shown.querySelectorAll('.dw-slog-sr').forEach((e) => e.remove());
  shown.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return (shown.textContent ?? '').split('\n');
};
const mash = (times: number) => { for (let i = 0; i < times; i++) { act(() => { vi.advanceTimersByTime(1000); }); press(); } };
const THIS = (column: number, columns: number, label: string): string[] => {
  const pad = (n: number) => ' '.repeat(Math.max(0, n));
  if (column + 5 + label.length <= columns) return [`${pad(column)}^`, `${pad(column)}|`, `${pad(column)}|___ ${label}`];
  if (column >= label.length + 4) return [`${pad(column)}^`, `${pad(column)}|`, `${pad(column - label.length - 4)}${label} ___|`];
  return [`${pad(column)}^`, `${pad(column)}|`, `${pad(column)}|`, label];
};

describe('Console Slog, with the forms the cards around it lend', () => {
  afterEach(() => { vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

  test('a replace form\'s characters are typed and cost presses, the words it stands for cost none, and the kept place counts only the post\'s own', () => {
    const runs = [run(2, 3, { text: '[B]' }, 'replace')];
    const first = mount({ body: 'a b c', runs });
    mash(2);
    expect(typed()).toBe('a ');
    mash(3);
    expect(typed(), 'three presses typed the form, and the ghost of the word it replaces was stepped over').toBe('a [B]');
    expect(JSON.parse(localStorage.getItem(`kb-reader:${play.id}`) ?? '{}')).toEqual({ shown: 3 });
    first.unmount();
    mount({ body: 'a b c', runs });
    expect(typed(), 'the form before the place is drawn whole').toBe('a [B]');
    mash(1);
    expect(typed()).toBe('a [B] ');
  });

  test('an inverse form on a post with no line colors is drawn on the phosphor ink, and the ghosts of the words it stands for draw no empty piece', () => {
    mount({ body: 'a bb', runs: [run(2, 4, { text: '[B]', ink: 'inverse' }, 'replace')] });
    mash(6);
    expect(typed()).toBe('a [B]');
    const form = document.querySelector<HTMLElement>('[data-kb-slog-shown] .dw-slog-inverse')!;
    expect(form.textContent).toBe('[B]');
    expect(form.getAttribute('style')).toContain('var(--dw-slog-ink)');
    const empty = [...document.querySelectorAll('[data-kb-slog-out] [data-kb-slog-at]')].filter((e) => e.textContent === '' && e.childNodes.length === 0);
    expect(empty).toHaveLength(0);
  });

  test('a play landing before the cursor keeps the place: the same words of the post are out, and the form before them is drawn', () => {
    const first = mount({ body: 'a b c d' });
    mash(4);
    expect(typed()).toBe('a b ');
    first.unmount();
    mount({ body: 'a b c d', runs: [run(0, 1, { before: '<<' })] });
    expect(typed()).toBe('<<a b ');
  });

  test('below art goes under the line its run ends on, at a wide width and a narrow one, and a screen reader reads its label once', () => {
    const below = { art: THIS, label: 'THIS: x' };
    for (const [columns, expected] of [
      [40, ['aa bb THIS cc', '         ^', '         |', '         |___ THIS: x']],
      [12, ['aa bb THIS ', '         ^', '         |', '         |', 'THIS: x', 'cc']],
    ] as const) {
      measured(columns);
      const { unmount } = mount({ body: 'aa bb THIS cc', runs: [run(6, 10, { below })] });
      mash(40);
      expect(lines(), `${columns} columns`).toEqual([...expected]);
      expect(document.querySelectorAll('[data-kb-slog-shown] .dw-slog-sr')).toHaveLength(1);
      expect(document.querySelector('[data-kb-slog-shown] .dw-slog-sr')).toHaveTextContent('THIS: x');
      expect(document.querySelectorAll('[data-kb-slog-shown] [aria-hidden="true"]').length).toBeGreaterThan(0);
      unmount();
      localStorage.clear();
      play = { ...play, id: `${play.id}-w` };
    }
  });

  test('near rises as the cursor closes on a run\'s end, and typed fires once on the press that passes it, never on a load with the place already past it', () => {
    const calls: string[] = [];
    const cue = run(6, 8, { near: (n) => calls.push(`near ${n}`), typed: () => calls.push('typed') });
    const first = mount({ body: 'abcdefghij', runs: [cue] });
    mash(5);
    expect(calls.at(-1)).toMatch(/^near 0\./);
    expect(calls).not.toContain('typed');
    const rising = calls.map((c) => Number(c.split(' ')[1]));
    expect(rising).toEqual([...rising].sort((a, b) => a - b));
    mash(3);
    expect(calls.filter((c) => c === 'typed')).toHaveLength(1);
    expect(calls.slice(-2)).toEqual(['near 0', 'typed']);
    mash(2);
    expect(calls.filter((c) => c === 'typed'), 'once').toHaveLength(1);
    first.unmount();
    calls.length = 0;
    mount({ body: 'abcdefghij', runs: [cue] });
    expect(typed()).toBe('abcdefghij'.slice(0, 10));
    expect(calls, 'a place only loaded tells no one').toEqual([]);
  });

  test('an appendix is a blank line, a dimmed prompt line, then its text typed', () => {
    measured(60);
    mount({ body: 'the post.', runs: [run(9, 9, { appendix: { name: 'continued.txt', text: 'the rest' } }, 'mark')] });
    mash(9 + 31 + 8);
    expect(lines()).toEqual(['the post.', '', 'C:\\DW\\POSTS> type continued.txt', 'the rest']);
    expect(document.querySelector('.dw-slog-dim')).toHaveTextContent('C:\\DW\\POSTS> type continued.txt');
  });

  test('the dimmed appendix prompt still reads at 7:1 on the ground, whatever ink the line has', () => {
    measured(60);
    mount({ body: 'ab', inks: ['#223344'], runs: [run(2, 2, { appendix: { name: 'c.txt', text: 'z' } }, 'mark')] });
    mash(2 + 22 + 1);
    const prompt = document.querySelector<HTMLElement>('.dw-slog-dim')!;
    const hex = (c: string) => `#${c.match(/\d+/gu)!.map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
    const css = readFileSync('instances/divided-world/ui/console-slog/slog.css', 'utf8');
    expect(css.match(/\.dw-slog-dim\s*\{[^}]*\}/u)?.[0], 'dimming by opacity would drop a lifted ink under 7:1').not.toMatch(/opacity/u);
    expect(prompt.style.color).not.toBe('');
    expect(contrast(hex(prompt.style.color), '#050805')).toBeGreaterThanOrEqual(7);
  });

  test('a line ink under 7:1 on the ground is lifted until it reads, one that reads is left alone', () => {
    mount({ body: 'one\ntwo', inks: ['#223344', '#33ff66'] });
    mash(8);
    const colors = [...document.querySelectorAll<HTMLElement>('[data-kb-slog-shown] span')].map((e) => e.style.color).filter(Boolean);
    expect(colors).toHaveLength(2);
    const hex = (c: string) => `#${c.match(/\d+/gu)!.map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
    expect(contrast(hex(colors[0]!), '#050805')).toBeGreaterThanOrEqual(7);
    expect(hex(colors[0]!)).not.toBe('#223344');
    expect(hex(colors[1]!)).toBe('#33ff66');
  });

  test('the sparkle twinkles, and holds still under reduced motion and when it is still', () => {
    const sparkle = { glyphs: '*+.', density: 0.4, seed: 5, still: false };
    const frames = (o: { still?: boolean; motion?: 'reduce' }): string[] => {
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      if (o.motion) document.documentElement.setAttribute('data-kb-motion', o.motion); else document.documentElement.removeAttribute('data-kb-motion');
      measured(30);
      const { unmount } = mount({ body: 'some words here', sparkle: { ...sparkle, still: o.still ?? false } });
      const seen: string[] = [];
      for (let i = 0; i < 4; i++) { seen.push(document.querySelector('[data-kb-slog-sparkle]')?.textContent ?? ''); act(() => { vi.advanceTimersByTime(700); }); }
      expect(document.querySelector('[data-kb-slog-sparkle]')).toHaveAttribute('aria-hidden', 'true');
      unmount();
      return seen;
    };
    expect(new Set(frames({})).size, 'it twinkles').toBeGreaterThan(1);
    expect(frames({ motion: 'reduce' }).every((f) => f !== '' && f === frames({ motion: 'reduce' })[0])).toBe(true);
    expect(new Set(frames({ still: true })).size).toBe(1);
  });

  test('a reader who turns motion off while the terminal is up stills the sparkle at once', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    measured(30);
    mount({ body: 'some words here', sparkle: { glyphs: '*+.', density: 0.4, seed: 5, still: false } });
    const now = () => document.querySelector('[data-kb-slog-sparkle]')?.textContent ?? '';
    const before = now();
    act(() => { vi.advanceTimersByTime(700); });
    expect(now(), 'it twinkles').not.toBe(before);
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
    const still = now();
    act(() => { vi.advanceTimersByTime(2100); });
    expect(now()).toBe(still);
  });

  test('the sparkle has a row for each row of text, and past an image it counts the rows the image renders: cells below it line up with the text, none over it', () => {
    const sparkle = { glyphs: '*', density: 1, seed: 5, still: true };
    measured(30);
    const first = mount({ body: 'one\ntwo', sparkle });
    expect(document.querySelector('[data-kb-slog-sparkle]')!.textContent!.split('\n')).toHaveLength(2);
    first.unmount();
    play = { ...play, id: `${play.id}-i` };
    vi.restoreAllMocks();
    measured(30, 3);
    mount({ body: 'one\n[img]https://e.test/p.png[/img]two\nthree', sparkle });
    const rows = document.querySelector('[data-kb-slog-sparkle]')!.textContent!.split('\n');
    /* one, [IMG] p.png, three rows of picture, two, three. */
    expect(rows).toHaveLength(7);
    expect(rows.map((r) => r.trim() !== '')).toEqual([true, true, false, false, false, true, true]);
    expect(rows[0]!.slice(0, 3).trim(), 'the words\' own cells stay clear').toBe('');
    expect(rows[5]!.slice(0, 3).trim()).toBe('');
  });

  /* A post opened from a fold is first measured while the fold swings its row (thread/fold.tsx), and what lies lower in the row is drawn narrower and flatter: the probes and what they are held against are read with the row laid flat (#2438). */
  test('in a row a fold is turning, the terminal wraps, and an image counts its rows, as in a row at rest', () => {
    measured(30, 3);
    const flat = vi.mocked(Element.prototype.getBoundingClientRect).getMockImplementation()!;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const r = flat.call(this);
      if (document.body.style.transform === 'none') return r;
      const probe = /^M/u.test(this.textContent ?? '');
      return { ...r, width: r.width * (probe ? 0.7 : 0.9), height: r.height * (probe ? 0.02 : 0.05) };
    });
    document.body.setAttribute('data-kb-post-row', '');
    document.body.style.transform = 'rotateX(-87deg)';
    try {
      mount({ body: 'one\n[img]https://e.test/p.png[/img]two\nthree', sparkle: { glyphs: '*', density: 1, seed: 5, still: true } });
      const rows = document.querySelector('[data-kb-slog-sparkle]')!.textContent!.split('\n');
      expect(Math.max(...rows.map((r) => r.length)), 'the terminal is 30 columns').toBe(30);
      expect(rows, 'one, [IMG] p.png, three rows of picture, two, three').toHaveLength(7);
    } finally { document.body.removeAttribute('data-kb-post-row'); document.body.style.transform = ''; }
  });

  test('a rewound post types the rewound words, forms and all', () => {
    mount({ rewound: 'older words', runs: [run(0, 5, { before: '>' })] });
    mash(3);
    expect(typed()).toBe('>ol');
  });
});

describe('Console Slog under a cover', () => {
  /** Smoke over the viewport's x from `from` up to `to` (default no end). */
  const over = (from: number, to = Infinity): Covers => { const covers = createCovers(); covers.set('smoke', { at: (x) => x >= from && x < to, version: 0 }); return covers; };
  /** A whole press at a point, as a mouse makes it (pointer down, mouse down, up, click). */
  const tap = (x: number) => {
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: 5 };
    const target = region();
    for (const [type, extra] of [['pointerdown', {}], ['mousedown', { detail: 1 }], ['pointerup', {}], ['mouseup', { detail: 1 }], ['click', { detail: 1 }]] as const) fireEvent(target, new MouseEvent(type, { ...init, ...extra }));
  };

  test('a press the gate judged covered types nothing, and one on open ground types', () => {
    measure();
    mount({ covers: over(150) });
    act(() => { vi.advanceTimersByTime(1000); });
    tap(200);
    expect(typed()).toBe('');
    act(() => { vi.advanceTimersByTime(1000); });
    tap(50);
    expect(typed()).toBe('a');
  });

  test('typed words under a cover are drawn covered, hidden from a reader and a selection, and the open half is not', () => {
    measure();
    const covers = createCovers();
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    expect(typed()).toBe('ab '.repeat(10));
    expect(document.querySelector('[data-kb-covered]')).toBeNull();
    act(() => { covers.set('smoke', { at: (x) => x >= 150, version: 0 }); });
    const held = [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-covered]')];
    expect(held.map((e) => e.textContent).join('')).toBe('ab '.repeat(5));
    for (const el of held) {
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.getAttribute('data-kb-quotable')).toBe('hidden');
    }
    expect(typed()).toBe('ab '.repeat(10));
    const open = [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-slog-at]:not([data-kb-covered])')].map((e) => e.textContent).join('');
    expect(open).toBe('ab '.repeat(5));
    expect(document.querySelector('[data-kb-slog-term]')?.hasAttribute('inert')).toBe(false);
    /* The cover goes: the words are drawn open again. */
    act(() => { covers.set('smoke', null); });
    expect(document.querySelector('[data-kb-covered]')).toBeNull();
  });

  test('more typed under a standing cover is judged too, and nothing is judged for a pointer move', () => {
    measure();
    const covers = createCovers();
    covers.set('smoke', { at: (x) => x >= 150, version: 0 });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    const held = () => [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-covered]')].map((e) => e.textContent).join('');
    expect(held()).toBe('ab '.repeat(5));
    slow(12);
    expect(held()).toBe('ab '.repeat(9));
    const spy = vi.spyOn(Range.prototype, 'getClientRects');
    fireEvent.pointerMove(region(), { clientX: 10, clientY: 5 });
    expect(spy).not.toHaveBeenCalled();
  });

  test('typing under a standing cover moves no word, so it is not judged again, and the covered spans still follow the typed text', () => {
    measure();
    const covers = createCovers();
    covers.set('smoke', { at: (x) => x >= 150, version: 0 });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    const spy = vi.spyOn(Range.prototype, 'getClientRects');
    const before = spy.mock.calls.length;
    slow(6);
    expect(spy.mock.calls.length).toBe(before);
    const held = [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-covered]')].map((e) => e.textContent).join('');
    expect(held).toBe('ab '.repeat(7));
  });

  /*
   * Every report is judged, the observer's first among them, as the engine judges a post's words box (judged.ts): that first report comes after the page has laid out, and a cover whose picture settles with it (Hot Box's
   * smoke) is judged then. A report of an unchanged size was once skipped here; on the words box that left Hot Box's words open (#1990's e2e run).
   */
  test('a resize of the terminal that leaves its columns as they were is judged again, and so is the observer\'s first report', () => {
    measure();
    const watchers: { cb: () => void; target: Element }[] = [];
    vi.stubGlobal('ResizeObserver', class { cb: () => void; constructor(cb: () => void) { this.cb = cb; } observe(target: Element) { watchers.push({ cb: this.cb, target }); } unobserve() {} disconnect() {} });
    try {
      const covers = createCovers();
      covers.set('smoke', { at: (x) => x >= 150, version: 0 });
      mount({ body: 'ab '.repeat(40), covers });
      const spy = vi.spyOn(Range.prototype, 'getClientRects');
      const pre = document.querySelector<HTMLElement>('[data-kb-slog-out]')!;
      const report = () => act(() => { for (const w of watchers) if (w.target === pre) w.cb(); });
      /* The observer's first report, at the size the mount judged. */
      let before = spy.mock.calls.length;
      report();
      expect(spy.mock.calls.length).toBeGreaterThan(before);
      /* A report after the terminal's box changed. */
      Object.defineProperty(pre, 'offsetWidth', { configurable: true, value: 333 });
      before = spy.mock.calls.length;
      report();
      expect(spy.mock.calls.length).toBeGreaterThan(before);
    } finally { vi.unstubAllGlobals(); }
  });

  test('the prompt bar leaves the Tab order while its center is covered, and has its own back once open', () => {
    measure();
    const covers = createCovers();
    mount({ covers });
    /* The engine hides the prompt's words from a reader as it takes the bar out of the Tab order, so it is found by its class. */
    const bar = () => document.querySelector('.dw-slog-bar')!;
    expect(bar().getAttribute('tabindex')).toBe('0');
    act(() => { covers.set('smoke', { at: (x) => x < 100, version: 0 }); });
    expect(bar().getAttribute('tabindex')).toBe('-1');
    act(() => { covers.set('smoke', null); });
    expect(bar().getAttribute('tabindex')).toBe('0');
    expect(bar().hasAttribute('aria-hidden')).toBe(false);
  });
});

/*
 * Issue #1951: the words Console Slog redraws are judged as the engine judges a post's (#1936, #1949; judged.ts's `useJudgedWords`): `covered` by `at` for a selection and a quote, `unread` by `reading` for Tab and a screen
 * reader, a press noted with its stamp while it is down, a selection's start judged again, and the pieces a selection lies on held. Under Hot Box, the typed words in a pointer's clearing can be selected.
 */
/*
 * Issue #2005: a rewrap moves the terminal's words without changing its text or, at times, its number of lines, so the engine's judging (judged.ts) is told of it as a layout change (`JudgeOptions.layout`) and judges again
 * once the new wrapping is drawn.
 */
describe('Console Slog under a cover, rewrapped', () => {
  test('a narrower terminal that keeps its number of lines judges the words that moved under the cover, and those that moved out', () => {
    /* A character is 8 px; a line 20 px. Each word is placed at its column and row, counting the terminal's own breaks. */
    let columns = 30;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const width = this.tagName === 'SPAN' && this.textContent === 'M'.repeat(50) ? 400 : this.classList.contains('dw-slog-out') ? columns * 8 : 0;
      const height = this.tagName === 'DIV' && this.textContent === 'M\nM\nM\nM' ? 80 : 0;
      return { width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) {
        const out = document.querySelector('[data-kb-slog-out]');
        if (!out || !out.contains(this.startContainer)) return [];
        let row = 0, col = 0;
        const walk = document.createTreeWalker(out, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let n = walk.nextNode(); n && n !== this.startContainer; n = walk.nextNode()) {
          if (n.nodeName === 'BR') { row++; col = 0; } else if (n.nodeType === Node.TEXT_NODE) col += (n.nodeValue ?? '').length;
        }
        col += this.startOffset;
        const w = this.toString().length * 8;
        return [{ left: col * 8, right: col * 8 + w, top: row * 20, bottom: row * 20 + 20, width: w, height: 20, x: col * 8, y: row * 20 }];
      },
    });
    const watchers: { cb: () => void; target: Element }[] = [];
    vi.stubGlobal('ResizeObserver', class { cb: () => void; constructor(cb: () => void) { this.cb = cb; } observe(target: Element) { watchers.push({ cb: this.cb, target }); } unobserve() {} disconnect() {} });
    try {
      /* The smoke lies over the second line. */
      const covers = createCovers();
      covers.set('smoke', { at: (_x, y) => y >= 20 && y < 40, version: 0 });
      mount({ body: 'abcd '.repeat(8), covers });
      mash(60);
      const unread = () => [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-unread]')].map((e) => e.textContent).join('').trim();
      expect(lines(), '30 columns: two lines').toHaveLength(2);
      expect(unread()).toBe(lines()[1]!.trim());
      const before = unread();
      /* The terminal narrows: its observers report, the columns are measured again and the words rewrap, still on two lines. */
      columns = 25;
      act(() => { for (const w of watchers) w.cb(); });
      expect(lines(), '25 columns: still two lines').toHaveLength(2);
      expect(lines()[1]!.trim(), 'a word moved down onto the smoke').not.toBe(before);
      expect(unread(), 'the words now on the second line are the ones unread').toBe(lines()[1]!.trim());
      expect([...document.querySelectorAll('[data-kb-slog-shown] [data-kb-slog-at]:not([data-kb-unread])')].map((e) => e.textContent).join('').trim(), 'the first line is open').toBe(lines()[0]!.trim());
    } finally {
      vi.unstubAllGlobals();
      if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    }
  });
});

describe('Console Slog under a cover that reads differently from its press (Hot Box)', () => {
  /**
   * Hot Box's cover, as a model: `reading` is the sweep (x ≥ `sweep`, 120 by default), `at` the sweep less a clearing (`clear`), and a press stamped `openedBy` is judged as the cover stood before it opened that clearing. `faster` says
   * the `reading` is only a faster `at` (Whoops!'s). `again` says the cover anew, as a card does when it changes.
   */
  const hot = (o: { sweep?: number; clear?: readonly [number, number] | null; openedBy?: number | null; faster?: boolean } = {}) => {
    const covers = createCovers();
    const t = { sweep: o.sweep ?? 120, clear: o.clear ?? null, openedBy: o.openedBy ?? null, faster: o.faster ?? false };
    let version = 0;
    const again = () => covers.set('hot', {
      at: (x, _y, press) => x >= t.sweep && !(t.clear && x >= t.clear[0] && x < t.clear[1] && (press === undefined || press !== t.openedBy)),
      reading: (x) => x >= t.sweep,
      ...(t.faster ? { readingIsFasterAt: true as const } : null),
      version: version++,
    });
    again();
    return { covers, t, again: () => act(() => again()) };
  };
  const shownText = (sel: string) => [...document.querySelectorAll(`[data-kb-slog-shown] ${sel}`)].map((e) => e.textContent).join('').trim();
  const selectstart = (from: EventTarget = document.body) => act(() => { from.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
  const letGo = () => { window.getSelection()!.removeAllRanges(); act(() => { document.dispatchEvent(new Event('selectionchange')); }); };

  test('the words in a clearing are open to a selection and a quote, and still unread by Tab and a screen reader; past it they are covered for both', () => {
    measure();
    const { covers } = hot({ clear: [120, 210] });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    /* Words of 'ab ' at 10 px a character: those starting at 120 to 180 are in the clearing, 210 on past it. */
    expect(shownText('[data-kb-covered]')).toBe('ab ab ab');
    expect(shownText('[data-kb-unread]')).toBe('ab ab ab ab ab ab');
    const clearing = [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-unread]:not([data-kb-covered])')];
    expect(clearing.map((e) => e.textContent).join('').trim()).toBe('ab ab ab');
    for (const el of clearing) {
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.getAttribute('data-kb-quotable')).toBe('shown');
    }
    for (const el of document.querySelectorAll('[data-kb-slog-shown] [data-kb-covered]')) {
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.getAttribute('data-kb-quotable')).toBe('hidden');
    }
  });

  test('a cover whose reading is only a faster `at` is judged once, by its reading, for a selection too', () => {
    measure();
    const { covers } = hot({ clear: [120, 210], faster: true });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    expect(shownText('[data-kb-covered]')).toBe('ab ab ab ab ab ab');
    expect(shownText('[data-kb-unread]')).toBe('ab ab ab ab ab ab');
  });

  test('a clearing a press opens stays out of the selection that press starts while it is down, and is open once it is up', () => {
    measure();
    const { covers, t, again } = hot();
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    expect(shownText('[data-kb-covered]')).toBe('ab ab ab ab ab ab');
    /* The press goes down; the card opens its clearing for it and says so. */
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 150, clientY: 5 });
    act(() => { region().dispatchEvent(down); });
    t.clear = [120, 210]; t.openedBy = down.timeStamp;
    again();
    expect(shownText('[data-kb-covered]'), 'judged with the press\'s stamp while it is down').toBe('ab ab ab ab ab ab');
    act(() => { region().dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 150, clientY: 5 })); });
    again();
    expect(shownText('[data-kb-covered]'), 'judged with no stamp once it is up').toBe('ab ab ab');
  });

  test('a selection starting judges the words again by `at`, though the cover said nothing new', () => {
    measure();
    const { covers, t } = hot({ clear: [120, 210] });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    expect(shownText('[data-kb-covered]')).toBe('ab ab ab');
    /* The clearing closes by itself, with no new version. */
    t.clear = null;
    selectstart();
    expect(shownText('[data-kb-covered]')).toBe('ab ab ab ab ab ab');
  });

  test('the words a selection lies on keep their pieces while the cover changes under them, and are drawn anew once it lets go', () => {
    measure();
    const { covers, t, again } = hot({ clear: [120, 210] });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    const first = [...document.querySelectorAll('[data-kb-slog-shown] [data-kb-unread]:not([data-kb-covered])')][0]!;
    const node = first.firstChild!;
    window.getSelection()!.setBaseAndExtent(node, 0, node, 2);
    t.clear = null;
    again();
    expect(first.isConnected, 'the piece the selection lies on is kept').toBe(true);
    expect(first.firstChild).toBe(node);
    expect(first.hasAttribute('data-kb-covered')).toBe(false);
    letGo();
    expect(shownText('[data-kb-covered]')).toBe('ab ab ab ab ab ab');
  });

  test('a held piece stays its own though the words beside it come to look as it does, and a cut it needed goes once the selection moves on', () => {
    measure();
    const { covers, t, again } = hot({ clear: [120, 210] });
    mount({ body: 'ab '.repeat(40), covers });
    slow(30);
    const piece = document.querySelector<HTMLElement>('[data-kb-slog-shown] [data-kb-slog-at="12"]')!;
    expect(piece.hasAttribute('data-kb-unread') && !piece.hasAttribute('data-kb-covered')).toBe(true);
    const node = piece.firstChild!;
    window.getSelection()!.setBaseAndExtent(node, 0, node, 2);
    /* The sweep and the clearing now start at the left edge: the words before the held piece become unread and selectable, as it is. */
    t.sweep = 0; t.clear = [0, 210];
    again();
    expect(piece.isConnected).toBe(true);
    expect(piece.getAttribute('data-kb-slog-at'), 'the held piece is not merged into the words before it').toBe('12');
    expect(piece.textContent).toBe('ab ab ab ');
    expect(piece.firstChild).toBe(node);
    const before = document.querySelector('[data-kb-slog-shown] [data-kb-slog-at="0"]')!;
    expect(before.hasAttribute('data-kb-unread') && !before.hasAttribute('data-kb-covered')).toBe(true);
    /* The selection moves to the covered words past the clearing: the held edge at 12 is no longer needed, and the words from 0 are one piece. */
    const past = document.querySelector('[data-kb-slog-shown] [data-kb-slog-at="21"]')!.firstChild!;
    window.getSelection()!.setBaseAndExtent(past, 0, past, 2);
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    expect(document.querySelector('[data-kb-slog-shown] [data-kb-slog-at="12"]')).toBeNull();
    expect(document.querySelector('[data-kb-slog-shown] [data-kb-slog-at="0"]')!.textContent).toBe('ab '.repeat(7));
  });

  test('an edit to the post under a standing cover judges the new words', async () => {
    measure();
    const { covers } = hot();
    /* Nine characters, all short of the sweep: nothing is held, so nothing is cut. */
    const { again } = mount({ body: 'ab '.repeat(3), covers });
    slow(9);
    expect(document.querySelector('[data-kb-slog-out] [data-kb-unread]')).toBeNull();
    again('ab '.repeat(40));
    /* The terminal's text changed: the words are judged again once the change is heard, the untyped ones past the sweep among them. */
    await act(async () => { await Promise.resolve(); });
    const rest = [...document.querySelectorAll('[data-kb-slog-rest] [data-kb-unread]')].map((e) => e.textContent).join('');
    expect(rest.startsWith('ab ab ')).toBe(true);
    expect(document.querySelector('[data-kb-slog-rest] [data-kb-slog-at="9"]')?.hasAttribute('data-kb-unread')).toBe(false);
  });

  test('a resize judges at once each time, while no more than four come in a tenth of a second', () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
    measure();
    const watchers: { cb: () => void; target: Element }[] = [];
    vi.stubGlobal('ResizeObserver', class { cb: () => void; constructor(cb: () => void) { this.cb = cb; } observe(target: Element) { watchers.push({ cb: this.cb, target }); } unobserve() {} disconnect() {} });
    try {
      const { covers } = hot();
      mount({ body: 'ab '.repeat(40), covers });
      const pre = document.querySelector<HTMLElement>('[data-kb-slog-out]')!;
      const spy = vi.spyOn(Range.prototype, 'getClientRects');
      for (let width = 300; width < 306; width++) {
        act(() => { vi.advanceTimersByTime(150); });
        Object.defineProperty(pre, 'offsetWidth', { configurable: true, value: width });
        const before = spy.mock.calls.length;
        act(() => { for (const w of watchers) if (w.target === pre) w.cb(); });
        expect(spy.mock.calls.length, `the resize to ${width} px is judged at once`).toBeGreaterThan(before);
      }
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('Console Slog in its monitor', () => {
  /** Smoke over the viewport's x from `from` (the gate judges a tap there covered). */
  const over = (from: number): Covers => { const covers = createCovers(); covers.set('smoke', { at: (x) => x >= from, version: 0 }); return covers; };
  const tap = (x: number) => {
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: 5 };
    for (const [type, extra] of [['pointerdown', {}], ['mousedown', { detail: 1 }], ['pointerup', {}], ['mouseup', { detail: 1 }], ['click', { detail: 1 }]] as const) fireEvent(region(), new MouseEvent(type, { ...init, ...extra }));
  };
  /** The terminal is 400 by 200 px and has no area, so its box is the host's. */
  const sized = (): void => {
    measure();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const [w, h] = this.classList.contains('dw-slog') ? [400, 200] : this.classList.contains('dw-slog-bar') ? [100, 10] : [0, 0];
      return { left: 0, right: w, top: 0, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) };
    });
  };
  const layer = (name: string) => document.querySelector<HTMLElement>(`.dw-slog-${name}`)!;
  const lit = () => layer('drive').hasAttribute('data-kb-lit');
  /** Timers are the test's own: `setTimeout` too, so the lamp's one timer can be counted and advanced. */
  const timed = (): void => { vi.useRealTimers(); vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }); vi.setSystemTime(new Date('2026-11-28T12:00:00Z')); };
  afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); });

  test('the case is eight layers, each hidden from a reader and taking no pointer, in the order the words sit between them', () => {
    sized();
    mount();
    const names = ['ground', 'corners', 'glow', 'scan', 'glass', 'bezel', 'badge', 'drive'];
    for (const n of names) {
      expect(layer(n), n).not.toBeNull();
      expect(layer(n), n).toHaveAttribute('aria-hidden', 'true');
      expect(layer(n).children.length, `${n} holds nothing a reader could reach`).toBe(0);
    }
    const name = (c: Element) => [...c.classList].find((k) => /^dw-slog-(ground|corners|glow|term|scan|glass|bezel|badge|drive)$/u.test(k))?.slice(8);
    /* The ground, the corners and the glow are the terminal's own layers under the redrawn words: they lie in one slot of the `ground` band (the host's first child where there is no area), in that order. The words (the terminal) stand in the flow, and the layers over them stay in the host. */
    const host = [...document.querySelector('.dw-slog')!.children];
    expect(host.map((c) => c.getAttribute('data-kb-band') ?? name(c))).toEqual(['ground', 'term', 'scan', 'glass', 'bezel', 'badge', 'drive']);
    expect([...host[0]!.querySelectorAll('[data-kb-band-slot] > *')].map(name)).toEqual(['ground', 'corners', 'glow']);
  });

  test('the ground slot is the play\'s: it names the play, so a later play\'s terminal lies over an earlier one\'s', () => {
    sized();
    mount({ area: true });
    const slot = document.querySelector('[data-kb-band="ground"] > [data-kb-band-slot]')!;
    expect(slot).toHaveAttribute('data-kb-play', play.id);
  });

  test('the terminal\'s ground, corners and glow lie in the ground band of the content area, the layers over the words stay in the host, and the post makes no other band', () => {
    sized();
    mount({ area: true });
    const area = document.querySelector('[data-kb-content-area]') as HTMLElement;
    const ground = area.querySelector(':scope > [data-kb-band="ground"]')!;
    for (const n of ['ground', 'corners', 'glow']) expect(ground.contains(layer(n)), n).toBe(true);
    const host = document.querySelector('.dw-slog')!;
    for (const n of ['scan', 'glass', 'bezel', 'badge', 'drive']) expect(host.contains(layer(n)), n).toBe(true);
    expect(area.querySelectorAll('[data-kb-band]')).toHaveLength(1);
    expect(host).toHaveAttribute('data-kb-bleed');
  });

  /* A post opened from a fold is first measured while the fold swings its row, nearly edge on (thread/fold.tsx): the host is read with the row laid flat, as the area is, or the words lose the room the case's foot takes (#2438). */
  test('in a row a fold is turning, the terminal\'s paddings are the ones it has at rest', () => {
    sized();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const h = document.body.style.transform === 'none' ? 200 : 10;
      return { left: 0, right: 400, top: 0, bottom: h, width: 400, height: h, x: 0, y: 0, toJSON: () => ({}) };
    });
    document.body.setAttribute('data-kb-post-row', '');
    document.body.style.transform = 'rotateX(-87deg)';
    try {
      mount({ area: true });
      const host = document.querySelector<HTMLElement>('.dw-slog')!;
      expect(['top', 'right', 'bottom', 'left'].map((s) => host.style.getPropertyValue(`--dw-slog-pad-${s}`))).toEqual(['22px', '26px', '38px', '26px']);
    } finally { document.body.removeAttribute('data-kb-post-row'); document.body.style.transform = ''; }
  });

  test('a terminal that is no longer drawn gives its slot and layer back', () => {
    sized();
    const view = mount({ area: true });
    expect(document.querySelector('[data-kb-band="ground"]')).not.toBeNull();
    view.unmount();
    expect(document.querySelector('[data-kb-band]')).toBeNull();
  });

  test('the terminal\'s four paddings are set from screenPads, and the layers are placed by the same measure: the bezel on the whole box, the screen\'s layers inside it, the badge centered on the box, the lamp on its well', () => {
    sized();
    mount();
    const host = document.querySelector<HTMLElement>('.dw-slog')!;
    expect(['top', 'right', 'bottom', 'left'].map((s) => host.style.getPropertyValue(`--dw-slog-pad-${s}`))).toEqual(['22px', '26px', '38px', '26px']);
    const at = (n: string) => ['left', 'top', 'width', 'height'].map((k) => layer(n).style[k as 'left']);
    expect(at('ground')).toEqual(['0px', '0px', '400px', '200px']);
    expect(at('bezel')).toEqual(['0px', '0px', '400px', '200px']);
    expect(at('scan')).toEqual(['0px', '0px', '400px', '200px']);
    /* Inside the bezel (16, 16, 16, 30), and the glass two px further out. */
    expect(at('corners')).toEqual(['16px', '16px', '368px', '154px']);
    expect(at('glow')).toEqual(['16px', '16px', '368px', '154px']);
    expect(at('glass')).toEqual(['14px', '14px', '372px', '158px']);
    /* The badge's picture is 56 by 24 px, centered on the area's width (400), its middle 13 from the bottom border (200). */
    expect(at('badge')).toEqual(['172px', '175px', '56px', '24px']);
    /* The lamp's picture is 24 px, its middle 58 from the right and 13 from the bottom. */
    expect(at('drive')).toEqual(['330px', '175px', '24px', '24px']);
  });

  test('in a content area that lies off the host\'s corner, the ground, corners and glow are placed from the band slot\'s own corner, and the layers over the words from the host\'s', () => {
    measure();
    /* The host is 400 x 200; the area is 380 x 150 with its corner at (10, 40) in the host. */
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const [l, t, w, h] = this.classList.contains('dw-slog') ? [0, 0, 400, 200] : this.hasAttribute('data-kb-content-area') ? [10, 40, 380, 150] : this.classList.contains('dw-slog-bar') ? [0, 0, 100, 10] : [0, 0, 0, 0];
      return { left: l, right: l + w, top: t, bottom: t + h, width: w, height: h, x: l, y: t, toJSON: () => ({}) };
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-content-area') ? 380 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-content-area') ? 150 : 0; });
    mount({ area: true });
    const at = (n: string) => ['left', 'top', 'width', 'height'].map((k) => layer(n).style[k as 'left']);
    /* The slot fills the area, so its own corner is (0, 0); the corners and the glow lie inside the bezel (16, 16, 16, 30). */
    expect(at('ground')).toEqual(['0px', '0px', '380px', '150px']);
    expect(at('corners')).toEqual(['16px', '16px', '348px', '104px']);
    expect(at('glow')).toEqual(['16px', '16px', '348px', '104px']);
    /* The layers over the words are the host's children, so they carry the area's offset in it. */
    expect(at('bezel')).toEqual(['10px', '40px', '380px', '150px']);
    expect(at('scan')).toEqual(['10px', '40px', '380px', '150px']);
  });

  test('a press that types lights the drive lamp for 90 ms and no longer', () => {
    timed();
    sized();
    mount();
    expect(lit()).toBe(false);
    act(() => { vi.advanceTimersByTime(1000); });
    press();
    expect(lit()).toBe(true);
    act(() => { vi.advanceTimersByTime(89); });
    expect(lit()).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(lit()).toBe(false);
  });

  test('a held streak of presses restarts one timer, never one for each press, and the lamp goes out 90 ms after the last', () => {
    timed();
    sized();
    mount();
    for (let i = 0; i < 6; i++) { act(() => { vi.advanceTimersByTime(40); }); press(); }
    expect(vi.getTimerCount(), 'one timer').toBe(1);
    expect(lit()).toBe(true);
    act(() => { vi.advanceTimersByTime(89); });
    expect(lit(), 'still lit 89 ms after the last press').toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(lit()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('the lamp\'s timer is cleared when the terminal goes', () => {
    timed();
    sized();
    const { unmount } = mount();
    act(() => { vi.advanceTimersByTime(1000); });
    press();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a press the gate judged covered lights nothing, and one on open ground does', () => {
    timed();
    sized();
    mount({ covers: over(150) });
    act(() => { vi.advanceTimersByTime(1000); });
    tap(200);
    expect(lit()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(1000); });
    tap(50);
    expect(lit()).toBe(true);
  });

  test('a press that types nothing because the post is done lights nothing', () => {
    timed();
    sized();
    mount({ body: 'ab', releaseWith: () => new Promise(() => {}) });
    slow(2);
    expect(typed()).toBe('ab');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(lit()).toBe(false);
    press();
    expect(lit()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('under reduced motion the lamp holds for 400 ms, and the same press types the same character', () => {
    timed();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    sized();
    mount();
    act(() => { vi.advanceTimersByTime(1000); });
    press();
    expect(typed()).toBe('a');
    act(() => { vi.advanceTimersByTime(399); });
    expect(lit()).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(lit()).toBe(false);
  });

  test('in forced colors the corners, glow, glass, bezel, badge and lamp are not drawn, and the pads are not applied', () => {
    const css = readFileSync('instances/divided-world/ui/console-slog/slog.css', 'utf8');
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(forced.startsWith('@media (forced-colors: active)')).toBe(true);
    for (const n of ['corners', 'glow', 'glass', 'bezel', 'badge', 'drive']) expect(forced, n).toMatch(new RegExp(`\\.dw-slog-${n}\\b[^}]*display:\\s*none`, 'u'));
    /* Over the bezel's foot, in the shared rule that takes no pointer. */
    const shared = css.match(/((?:\.dw-slog-[a-z]+,\s*)+\.dw-slog-drive)\s*\{[^}]*pointer-events:\s*none/u);
    expect(shared?.[1], 'the badge shares the layers\' rule that takes no pointer').toContain('.dw-slog-badge');
    expect(forced).toMatch(/\.dw-slog-term\s*\{[^}]*padding:\s*0\.4em 0\.5em 0\.6em/u);
    /* The reset has the base rule's specificity, so it wins only by coming after it: a block moved above the padded rule would leave the pads on. */
    const base = css.search(/^\.dw-slog-term\s*\{[^}]*--dw-slog-pad-/mu);
    expect(base).toBeGreaterThanOrEqual(0);
    expect(css.indexOf('@media (forced-colors: active)')).toBeGreaterThan(base);
  });

  test('before any picture loads the terminal is the same one: its ground, its words and its pads need no picture', () => {
    const css = readFileSync('instances/divided-world/ui/console-slog/slog.css', 'utf8');
    expect(css).toMatch(/\.dw-slog-ground\s*\{[^}]*background:\s*var\(--dw-slog-ground\)/u);
    expect(css).not.toMatch(/\.dw-slog-(ground|term|out)\s*\{[^}]*url\(/u);
    expect(css).not.toMatch(/mix-blend-mode/u);
  });
});

describe('Console Slog, room for the post\'s other words (issue #1806)', () => {
  const area = () => screen.getByTestId('area');
  const css = () => readFileSync('instances/divided-world/ui/console-slog/slog.css', 'utf8');
  /** A resize observer the test fires by hand, as the monitor's own tests do. */
  const watched = (): { fire: (target: Element) => void } => {
    const watchers: { cb: () => void; target: Element }[] = [];
    vi.stubGlobal('ResizeObserver', class { cb: () => void; constructor(cb: () => void) { this.cb = cb; } observe(target: Element) { watchers.push({ cb: this.cb, target }); } unobserve() {} disconnect() {} });
    return { fire: (target) => act(() => { for (const w of watchers) if (w.target === target) w.cb(); }) };
  };
  afterEach(() => { vi.unstubAllGlobals(); document.querySelectorAll('[data-testid="other"]').forEach((e) => e.remove()); });

  test('while the terminal is drawn the content area carries the room\'s mark, and it goes with it (a release, an unmount)', () => {
    measure();
    const view = mount({ area: true });
    expect(area(), 'the room is marked').toHaveAttribute('data-dw-slog-room');
    expect(area(), 'the ink is slog.css\'s own, scoped to the room: the engine\'s shared mark is not Console Slog\'s to set').not.toHaveAttribute('data-kb-bright-ink');
    view.again(SIXTY, true);
    expect(area(), 'a released reader sees the post as written: no room').not.toHaveAttribute('data-dw-slog-room');
    cleanup();
    measure();
    mount({ area: true }).unmount();
    expect(document.querySelector('[data-dw-slog-room]'), 'an unmount leaves no mark').toBeNull();
  });

  test('the engine\'s bright-ink mark has one owner, Feelin\' Fab: its marking and unmarking leave the room alone, and the room\'s release leaves its mark alone', () => {
    measure();
    const view = mount({ area: true });
    const on = area();
    markBrightInk(on, true);
    markBrightInk(on, false);
    expect(on, 'Fab\'s release (or a board change) does not take the room').toHaveAttribute('data-dw-slog-room');
    markBrightInk(on, true);
    view.again(SIXTY, true);
    expect(on, 'the room goes with the release').not.toHaveAttribute('data-dw-slog-room');
    expect(on, 'and Fab\'s mark is still Fab\'s').toHaveAttribute('data-kb-bright-ink');
    view.unmount();
    expect(on, 'an unmount leaves it too').toHaveAttribute('data-kb-bright-ink');
  });

  test('a terminal with no content area (a moment, History) marks nothing', () => {
    measure();
    mount();
    expect(document.querySelector('[data-dw-slog-room]')).toBeNull();
    expect(document.querySelector('[data-kb-bright-ink]')).toBeNull();
  });

  test('the room is marked before the area is first measured, so the layers and the pads see the area as it will stand', () => {
    measure();
    const seen: boolean[] = [];
    /* `measure()` spied on the box already: the same spy, its own answer kept and the area's state at each call noted. */
    const was = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    const inner = was.getMockImplementation()!;
    was.mockImplementation(function (this: HTMLElement) { if (this.hasAttribute('data-kb-content-area')) seen.push(this.hasAttribute('data-dw-slog-room')); return inner.call(this); });
    mount({ area: true });
    expect(seen.length, 'the area was measured').toBeGreaterThan(0);
    expect(seen.every(Boolean), 'each time with the room already on it').toBe(true);
  });

  test('the area is observed, so the room\'s height changes the measure the layers are placed by', () => {
    measure();
    const seen: Element[] = [];
    vi.stubGlobal('ResizeObserver', class { cb: () => void; constructor(cb: () => void) { this.cb = cb; } observe(target: Element) { seen.push(target); } unobserve() {} disconnect() {} });
    mount({ area: true });
    expect(seen).toContain(area());
  });

  test('when the area the terminal is in changes, the mark moves to the new one and leave the old', () => {
    measure();
    const dog = watched();
    mount({ area: true });
    const first = area();
    const second = document.createElement('div');
    second.setAttribute('data-kb-content-area', '');
    second.setAttribute('data-testid', 'other');
    document.body.append(second);
    second.append(document.querySelector('.dw-slog')!);
    dog.fire(document.querySelector('.dw-slog')!);
    expect(second).toHaveAttribute('data-dw-slog-room');
    expect(first, 'the old one lost the mark').not.toHaveAttribute('data-dw-slog-room');
  });

  test('the room is the foot and its inset tall, the last block of the marked area; the terminal\'s own words keep their green, and the bright ink is the instance\'s white on black', () => {
    const rule = (sel: string) => css().match(new RegExp(`${sel.replace(/[.[\]()*+?^${}|\\]/gu, '\\$&')}\\s*\\{([^}]*)\\}`, 'u'))?.[1] ?? '';
    const after = rule('[data-dw-slog-room]::after');
    expect(after).toMatch(/content:\s*''/u);
    expect(after).toMatch(/display:\s*block/u);
    expect(after, 'the bezel\'s foot and the room the terminal\'s own words keep from it').toMatch(new RegExp(`height:\\s*calc\\(${MONITOR.edge.foot}px \\+ ${MONITOR.inset.foot}px\\)`, 'u'));
    expect(after).toMatch(/pointer-events:\s*none/u);
    expect(rule('.dw-slog'), 'the engine\'s outline is not drawn around the terminal\'s own words').toMatch(/text-shadow:\s*none/u);
  });

  test('the ink is the engine\'s bright ink, restated under the room\'s own mark from thread.css\'s rule, outside forced colors; the two variables are declared once, in the instance\'s shared sheet', () => {
    const bare = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const sheet = css().replace(/\/\*[\s\S]*?\*\//gu, '');
    const media = sheet.slice(sheet.indexOf('@media not (forced-colors: active)'));
    const engine = bare('engine/ui/thread/thread.css');
    /* The engine's rule is the source: its declarations are the room's, with only the selector changed. */
    const ink = engine.match(/\[data-kb-content-area\]\[data-kb-bright-ink\]\s*\{([^}]*)\}/u)![1]!.replace(/\s+/gu, ' ').trim();
    const out = engine.match(/\[data-kb-content-area\]\[data-kb-bright-ink\] (:is\([^{]*\))\s*\{([^}]*)\}/u)!;
    const norm = (t: string) => t.replace(/\s+/gu, ' ').trim();
    const own = media.match(/\[data-kb-content-area\]\[data-dw-slog-room\]\s*\{([^}]*--kb-fg[^}]*)\}/u);
    expect(own, 'a rule on the marked area that draws the ink').not.toBeNull();
    expect(norm(own![1]!)).toContain(ink);
    const exempt = media.match(/\[data-kb-content-area\]\[data-dw-slog-room\] (:is\([^{]*\))\s*\{([^}]*)\}/u);
    expect(exempt, 'and the same exemptions').not.toBeNull();
    expect(norm(exempt![1]!)).toBe(norm(out[1]!));
    expect(norm(exempt![2]!)).toBe(norm(out[2]!));
    expect(sheet, 'the terminal itself keeps its own green').toMatch(/\.dw-slog\s*\{[^}]*text-shadow:\s*none/u);
    const shared = bare('instances/divided-world/ui/ink/bright-ink.css');
    expect(shared).toMatch(/:root\s*\{[^}]*--kb-bright-ink:\s*#ffffff;[^}]*--kb-bright-outline:\s*#000000;/u);
    for (const file of ['instances/divided-world/ui/console-slog/slog.css', 'instances/divided-world/ui/feelin-fab/fab.css']) expect(bare(file), `${file} declares neither`).not.toMatch(/--kb-bright-(?:ink|outline):\s*[^v\s]/u);
    for (const file of ['console-slog/Effect.tsx', 'feelin-fab/Effect.tsx']) expect(readFileSync(`instances/divided-world/ui/${file}`, 'utf8'), `${file} loads the shared sheet`).toMatch(/import '\.\.\/ink\/bright-ink\.css';/u);
  });

  test('the room has the case\'s sides too: the other words keep the bezel\'s width and the inset the terminal\'s own words keep, at a higher specificity than the engine\'s padding', () => {
    const side = css().match(/(\[data-kb-content-area\]\[data-dw-slog-room\])\s*\{([^}]*)\}/u);
    expect(side, 'a rule on the marked area (two attributes, to win over the engine\'s own padding whichever sheet loads last)').not.toBeNull();
    const want = MONITOR.edge.side + MONITOR.inset.side;
    expect(side![2]).toMatch(new RegExp(`padding-left:\\s*max\\(1%,\\s*${want}px\\)`, 'u'));
    expect(side![2]).toMatch(new RegExp(`padding-right:\\s*max\\(1%,\\s*${want}px\\)`, 'u'));
  });

  test('in forced colors there is no room (the case is not drawn): the room\'s rules are all inside a block for the other colors, and the terminal\'s own forced block is unchanged', () => {
    const text = css();
    const at = text.indexOf('@media not (forced-colors: active)');
    expect(at, 'a block for colors that are not forced').toBeGreaterThanOrEqual(0);
    const block = text.slice(at, text.indexOf('@media (forced-colors: active)'));
    for (const rule of ['[data-kb-content-area][data-dw-slog-room] {', '[data-dw-slog-room]::after {']) expect(block, rule).toContain(rule);
    /* Outside it the room is nowhere: no rule of it is a base rule. */
    const outside = text.replace(block, '');
    expect(outside).not.toMatch(/\[data-dw-slog-room\]::after\s*\{/u);
    expect(outside).not.toMatch(/\[data-kb-content-area\]\[data-dw-slog-room\]\s*\{/u);
  });
});

describe('Console Slog, pressed anywhere on the monitor', () => {
  const area = () => screen.getByTestId('area');
  const down = (target: Element, init: PointerEventInit = {}) => fireEvent.pointerDown(target, { pointerType: 'mouse', button: 0, clientX: 5, clientY: 5, ...init });

  test('a press on the area outside the terminal (the case\'s foot, its edge) types one character', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    down(area());
    expect(typed()).toBe('a');
    expect(document.activeElement).toBe(region());
    act(() => { vi.advanceTimersByTime(1000); });
    down(document.querySelector('.dw-slog')!);
    expect(typed()).toBe('ab');
  });

  test('a press on the terminal itself types once, not twice', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    down(region());
    expect(typed()).toBe('a');
    /* The terminal's own words are the terminal too: the area's listener must refuse them, or the press types twice. */
    act(() => { vi.advanceTimersByTime(1000); });
    down(document.querySelector('[data-kb-slog-out]')!);
    expect(typed()).toBe('ab');
  });

  test('a press inside the monitor types once; words in the area the monitor does not own (signature, Last edited) press, select and copy as on any post', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    const sig = document.createElement('div');
    sig.className = 'kb-sig';
    sig.textContent = 'words';
    area().append(sig);
    down(sig);
    expect(typed()).toBe('');
    expect(fireEvent.mouseDown(sig, { button: 0, clientX: 5, clientY: 5 }), 'its mousedown keeps its default').toBe(true);
    expect(fireEvent.mouseDown(area(), { button: 0, clientX: 5, clientY: 5 }), 'the bare area is prevented').toBe(false);
    down(area());
    expect(typed()).toBe('a');
    act(() => { vi.advanceTimersByTime(1000); });
    down(document.querySelector('.dw-slog')!);
    expect(typed()).toBe('ab');
  });

  test('a press on the empty space of a box of the post\'s other words (the case under the badge) types; one on a word of it does not', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    const sig = document.createElement('div');
    sig.className = 'kb-sig';
    sig.textContent = 'words';
    area().append(sig);
    /* The words' own boxes: the layout the page draws, which jsdom does not. */
    const rects = vi.fn(() => [{ left: 0, right: 40, top: 0, bottom: 10 }] as unknown as DOMRectList);
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: rects });
    try {
      down(sig, { clientX: 20, clientY: 5 });
      expect(typed(), 'on a word').toBe('');
      down(sig, { clientX: 200, clientY: 5 });
      expect(typed(), 'past the words, in the box').toBe('a');
      expect(fireEvent.mouseDown(sig, { button: 0, clientX: 20, clientY: 5 }), 'a word keeps its mousedown default').toBe(true);
      expect(fireEvent.mouseDown(sig, { button: 0, clientX: 200, clientY: 5 }), 'the empty space is prevented').toBe(false);
    } finally { delete (Range.prototype as { getClientRects?: unknown }).getClientRects; }
  });

  test('a press on the engine\'s chip, and on any control or link in the area, is the control\'s own and types nothing', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    down(screen.getByRole('button', { name: '+ React' }));
    const link = document.createElement('a');
    link.href = '#x';
    link.textContent = 'x';
    area().append(link);
    down(link);
    expect(typed()).toBe('');
  });

  test('a press under a cover, and a non-primary press, type nothing', () => {
    measure();
    const covers = createCovers();
    covers.set('smoke', { at: (x) => x >= 150, version: 0 });
    mount({ area: true, covers });
    act(() => { vi.advanceTimersByTime(1000); });
    down(area(), { clientX: 200 });
    down(area(), { button: 2 });
    expect(typed()).toBe('');
    down(area(), { clientX: 50 });
    expect(typed()).toBe('a');
  });

  test('where the environment draws no layout to judge words by, any text in a box is its words; where it does and a point is over none, the box is empty space (the two answers differ)', () => {
    const own = (): Element => { const box = document.createElement('div'); box.textContent = 'words'; area().append(box); return box; };
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    const restore = (): void => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
    /* A throw in a listener does not fail a press by itself: it is reported to the window, and the case reads that none was. */
    const thrown: unknown[] = [];
    const heard = (e: ErrorEvent): void => { thrown.push(e.error ?? e.message); e.preventDefault(); };
    window.addEventListener('error', heard);
    try {
      /* No Range boxes at all: a block with text is the post's words, a press on it is its own; one on a block with none types. */
      delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
      expect(typeof document.createRange().getClientRects).toBe('undefined');
      mount({ area: true });
      act(() => { vi.advanceTimersByTime(1000); });
      down(own());
      expect(typed(), 'text and no layout: the words').toBe('');
      expect(thrown, 'judged without asking for boxes that are not there').toEqual([]);
      const bare = document.createElement('div');
      area().append(bare);
      down(bare);
      expect(typed(), 'no text: empty space').toBe('a');
      cleanup();
      /* Range boxes that exist and name no word under the point: the same block is empty space. */
      Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
      mount({ area: true });
      act(() => { vi.advanceTimersByTime(1000); });
      down(own());
      expect(typed(), 'text, layout, and no word under the point: it types one more (the place is kept across the remount)').toBe('ab');
    } finally { restore(); window.removeEventListener('error', heard); }
  });

  test('a press on something lifted over the area, and one inside a nested content area, type nothing', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    const lifted = document.createElement('div');
    lifted.setAttribute('data-kb-over-ink', '');
    area().append(lifted);
    down(lifted);
    const nested = document.createElement('div');
    nested.setAttribute('data-kb-content-area', '');
    const inner = document.createElement('span');
    nested.append(inner);
    area().append(nested);
    down(inner);
    down(nested);
    expect(typed()).toBe('');
  });

  test('the default mousedown, which would move focus off the bar, is stopped where the press would type, and only there', () => {
    measure();
    mount({ area: true });
    act(() => { vi.advanceTimersByTime(1000); });
    const mouseDown = (target: Element, init: MouseEventInit = {}) => fireEvent.mouseDown(target, { button: 0, clientX: 5, clientY: 5, ...init });
    /* fireEvent returns false when the event was canceled. */
    expect(mouseDown(area()), 'the area outside the terminal').toBe(false);
    expect(mouseDown(document.querySelector('.dw-slog')!), 'the monitor\'s own box').toBe(false);
    expect(mouseDown(screen.getByRole('button', { name: '+ React' })), 'a control').toBe(true);
    const link = document.createElement('a');
    link.href = '#x';
    link.textContent = 'x';
    area().append(link);
    expect(mouseDown(link), 'a link').toBe(true);
    const lifted = document.createElement('div');
    lifted.setAttribute('data-kb-over-ink', '');
    area().append(lifted);
    expect(mouseDown(lifted), 'a lifted thing').toBe(true);
    const nested = document.createElement('div');
    nested.setAttribute('data-kb-content-area', '');
    area().append(nested);
    expect(mouseDown(nested), 'a nested content area').toBe(true);
    expect(mouseDown(region()), 'the terminal itself').toBe(true);
    expect(mouseDown(area(), { button: 2 }), 'a non-primary button').toBe(true);
  });

  test('the press is heard on the area only while the terminal is drawn, and is let go on unmount', () => {
    measure();
    const added = vi.spyOn(HTMLElement.prototype, 'addEventListener');
    const removed = vi.spyOn(HTMLElement.prototype, 'removeEventListener');
    const view = mount({ area: true });
    const heard = (spy: typeof added) => spy.mock.calls.filter((c) => c[0] === 'pointerdown' && (spy.mock.contexts[spy.mock.calls.indexOf(c)] as Element).hasAttribute('data-kb-content-area')).length;
    expect(heard(added)).toBe(1);
    const heardDown = (spy: typeof added) => spy.mock.calls.filter((c) => c[0] === 'mousedown' && (spy.mock.contexts[spy.mock.calls.indexOf(c)] as Element).hasAttribute('data-kb-content-area')).length;
    expect(heardDown(added)).toBe(1);
    view.unmount();
    expect(heard(removed)).toBe(1);
    expect(heardDown(removed)).toBe(1);
    added.mockRestore();
    removed.mockRestore();
  });
});
