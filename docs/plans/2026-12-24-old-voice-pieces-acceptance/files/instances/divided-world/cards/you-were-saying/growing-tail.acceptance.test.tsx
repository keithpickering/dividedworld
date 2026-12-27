/**
 * Acceptance tests for Task 6 of the old voice in pieces: the dots at the end of a tail that is still being written, and the words that type
 * on after the ones before them (docs/plans/2026-12-24-old-voice-pieces-plan.md). Written from the Spec before the code; laid in unchanged by
 * the build. The observer is faked and the timers are the test's own, so every second here is advanced.
 */
import { act, cleanup, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import type { CardPlay, EffectProps, Written } from '../../../../engine/ui/cards/types.ts';
import type { Act, EffectState } from '../../../../engine/ui/data/api.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { YouWereSayingEffect } from './Effect.tsx';

const post = { id: 'p1', character: 'author', kind: 'post', thread: 't1', targetActId: null, seq: 3, createdAt: '2026-12-24T10:00:00Z', payload: { body: 'The old voice' }, currentPayload: { body: 'The old voice' }, editedAt: null } as unknown as Act;
const playOf = (n: number): CardPlay => ({ id: `y${n}`, card: 'you-were-saying', layer: n, caster: `c${n}`, message: '', config: { steps: 0 }, playedAt: `2026-12-24T10:0${n}:00.000Z`, post: 'p1' });
/* 60 characters type in a second and a half at 40 a second, and erase in ten at 6 a second. */
const SIXTY = '0123456789'.repeat(6);
const MORE = 'abcdefghij'.repeat(2);
const STILL_WRITING = 'You Were Saying? is still writing.';
const growing = (text: string): Written => ({ text, waiting: true });

let observers: { cb: IntersectionObserverCallback; seen: Set<Element> }[] = [];
class FakeObserver {
  readonly entry = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>() };
  constructor(cb: IntersectionObserverCallback) { this.entry.cb = cb; observers.push(this.entry); }
  observe(el: Element) { this.entry.seen.add(el); }
  unobserve(el: Element) { this.entry.seen.delete(el); }
  disconnect() { this.entry.seen.clear(); }
  takeRecords() { return []; }
}
/** The tail comes into view (or leaves it). */
const see = (showing: boolean) => act(async () => {
  for (const o of observers) for (const el of [...o.seen]) o.cb([{ target: el, isIntersecting: showing, intersectionRatio: showing ? 1 : 0 } as IntersectionObserverEntry], o as unknown as IntersectionObserver);
});
const tick = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

interface Live { readonly written: Record<string, Written>; readonly states: Record<string, EffectState>; readonly covered: boolean }
interface Options { readonly plays?: CardPlay[]; readonly author?: boolean; readonly still?: boolean; readonly moment?: boolean; readonly covered?: boolean }
function mount(written: Record<string, Written>, o: Options = {}) {
  const save = vi.fn((async (play: string) => ({ ok: true as const, value: { play, savedAt: '2026-12-24T11:00:00.000Z' } })) as unknown as EffectProps['save']);
  let set: (next: Partial<Live>) => void = () => {};
  function Host() {
    const [live, setLive] = useState<Live>({ written, states: {}, covered: o.covered ?? false });
    set = (next) => setLive((was) => ({ ...was, ...next }));
    return (
      <YouWereSayingEffect
        covered={live.covered} settling={() => {}}
        post={post} plays={o.plays ?? [playOf(1)]} states={live.states} released={new Set()} written={new Map(Object.entries(live.written))} version="v1"
        tally={null} reader={{ author: o.author ?? false, caster: false }} place="thread" reach="post" still={o.still ?? false} moment={o.moment ? { at: Date.parse('2026-12-24T10:30:00Z') } : null} save={save}
        release={async (play) => ({ ok: true, value: { play, releasedAt: '' } })} show={() => {}} obscure={() => {}} followed={() => {}} ink={NO_INK} holdScreen={() => {}} holdLandings={() => {}} marks={null} nameOf={() => 'Spritey'} give={async () => ({ ok: false, error: 'no' })} moreGifts={async () => {}} wallet={null}
      >
        <p data-words>The old voice</p>
      </YouWereSayingEffect>
    );
  }
  renderInWorld(<Host />, { settings: { cardSettings: { 'youWereSaying.eraseCps': 6, 'youWereSaying.retypeMs': 2000, 'youWereSaying.typeCps': 40 } } });
  return { save, write: (next: Record<string, Written>) => act(async () => set({ written: next })), saved: (states: Record<string, EffectState>) => act(async () => set({ states })), cover: (covered: boolean) => act(async () => set({ covered })) };
}
const block = () => document.querySelector<HTMLElement>('[data-kb-tail]');
const shownText = () => [...document.querySelectorAll<HTMLElement>('[data-kb-tail] [data-play]')].map((s) => s.textContent).join('');
const dots = () => document.querySelector<HTMLElement>('[data-kb-dots]');
/** How many dots stand; null where the dots' element is not drawn. */
const count = () => { const el = dots(); return el === null ? null : (el.textContent ?? '').split('.').length - 1; };
/** From here the dots are as if they had just come to stand: none, then one after 450 ms. */
const beginAgain = async () => { expect(count()).toBe(0); await tick(500); expect(count()).toBe(1); };
const press = { pointer: () => fireEvent.pointerDown(block()!, { button: 0, pointerType: 'mouse' }), key: () => { block()!.focus(); fireEvent.keyDown(block()!, { key: 'Backspace' }); } };
const lift = { pointer: () => fireEvent.pointerUp(block()!, { button: 0, pointerType: 'mouse' }), key: () => fireEvent.keyUp(block()!, { key: 'Backspace' }) };
const note = () => document.querySelector<HTMLElement>('[role="status"][data-kb-report]')!;

beforeEach(() => {
  vi.useFakeTimers();
  observers = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  document.documentElement.setAttribute('data-kb-motion', 'full');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('waiting with no words yet', () => {
  test('the dots come one at a time up to five and go back, with the cursor inside them and no word drawn', async () => {
    mount({ y1: { waiting: true } });
    await see(true);
    expect(count()).toBe(0);
    expect(dots()!.querySelector('[data-kb-cursor]')).not.toBeNull();
    /* Each reading is a little after its change, so a timer of any fine step has made it. */
    await tick(500);
    expect(count()).toBe(1);
    await tick(1800);
    expect(count()).toBe(5);
    await tick(450);
    expect(count()).toBe(4);
    expect(dots()!.querySelector('[data-kb-cursor]')).not.toBeNull();
    expect(shownText()).toBe('');
  });

  test('they begin from none each time the post comes into view', async () => {
    mount({ y1: { waiting: true } });
    await see(true);
    await tick(1500);
    expect(count()).toBe(3);
    await see(false);
    await tick(1000);
    await see(true);
    await beginAgain();
  });
});

describe('waiting with words', () => {
  test('the words type in at the card\'s rate, and the dots come when the last character has', async () => {
    mount({ y1: growing(SIXTY) });
    await see(true);
    expect(dots()).toBeNull();
    await tick(250);
    expect(shownText()).toBe(SIXTY.slice(0, 10));
    expect(dots()).toBeNull();
    await tick(1150);
    expect(shownText()).toBe(SIXTY.slice(0, 56));
    expect(dots()).toBeNull();
    await tick(200);
    expect(shownText()).toBe(SIXTY);
    expect(dots()).not.toBeNull();
  });

  test('a longer text takes the dots away, keeps what was shown, and types only its new words; then the dots begin again from none', async () => {
    const { write } = mount({ y1: growing(SIXTY) });
    await see(true);
    await tick(3000);
    expect(dots()).not.toBeNull();
    await write({ y1: growing(SIXTY + MORE) });
    expect(dots()).toBeNull();
    expect(shownText()).toBe(SIXTY);
    await tick(250);
    expect(shownText()).toBe(SIXTY + MORE.slice(0, 10));
    expect(dots()).toBeNull();
    /* The twenty new characters take half a second. */
    await tick(300);
    expect(shownText()).toBe(SIXTY + MORE);
    await beginAgain();
  });

  test('the last text types on after what was shown, and the dots do not come back', async () => {
    const { write } = mount({ y1: growing(SIXTY) });
    await see(true);
    await tick(3000);
    expect(dots()).not.toBeNull();
    await write({ y1: { text: SIXTY + MORE } });
    expect(dots()).toBeNull();
    expect(shownText()).toBe(SIXTY);
    await tick(250);
    expect(shownText()).toBe(SIXTY + MORE.slice(0, 10));
    for (let i = 0; i < 4; i++) {
      await tick(1000);
      expect(shownText()).toBe(SIXTY + MORE);
      expect(dots()).toBeNull();
    }
  });
});

describe('reduced motion', () => {
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });

  test('the words show at once, and three dots stand and do not change', async () => {
    mount({ y1: growing(SIXTY) });
    await see(true);
    expect(shownText()).toBe(SIXTY);
    expect(count()).toBe(3);
    for (let i = 0; i < 6; i++) { await tick(450); expect(count()).toBe(3); }
  });

  test('with no words yet the same three dots stand', async () => {
    mount({ y1: { waiting: true } });
    await see(true);
    expect(count()).toBe(3);
    for (let i = 0; i < 6; i++) { await tick(450); expect(count()).toBe(3); }
  });
});

describe('the status', () => {
  test('holds that it is still writing, unchanged as pieces land and dots move, until the last text comes, and is then empty', async () => {
    const { write } = mount({ y1: { waiting: true } });
    await see(true);
    expect(note().textContent).toBe(STILL_WRITING);
    let changes = 0;
    const watch = new MutationObserver((records) => { changes += records.length; });
    watch.observe(note(), { subtree: true, childList: true, characterData: true });
    for (const text of [SIXTY, SIXTY + MORE]) {
      await write({ y1: growing(text) });
      await tick(3000);
      expect(note().textContent).toBe(STILL_WRITING);
    }
    expect(changes).toBe(0);
    watch.disconnect();
    await write({ y1: { text: `${SIXTY}${MORE}.` } });
    expect(note().textContent).toBe('');
    await tick(3000);
    expect(note().textContent).toBe('');
  });

  test('says it where the page opens on a tail with words already there, until the last text comes', async () => {
    const { write } = mount({ y1: growing(SIXTY) });
    await see(true);
    expect(note().textContent).toBe(STILL_WRITING);
    await tick(4000);
    expect(note().textContent).toBe(STILL_WRITING);
    await write({ y1: { text: SIXTY + MORE } });
    expect(note().textContent).toBe('');
  });
});

describe('the control', () => {
  test('[holds] it is the button a finished tail is, named with the words so far', async () => {
    const facts = () => ({ role: block()!.getAttribute('role'), tab: block()!.getAttribute('tabindex'), name: block()!.getAttribute('aria-label') });
    mount({ y1: { text: SIXTY } });
    const finished = facts();
    cleanup();
    const { write } = mount({ y1: growing(SIXTY) });
    expect(facts()).toEqual(finished);
    expect(finished.role).toBe('button');
    expect(finished.name).toContain(SIXTY);
    await write({ y1: growing(SIXTY + MORE) });
    expect(facts().name).toContain(SIXTY + MORE);
  });

  test.each(['pointer', 'key'] as const)('while it is held by the %s there are no dots', async (how) => {
    mount({ y1: growing(SIXTY) });
    await see(true);
    await tick(3000);
    expect(dots()).not.toBeNull();
    press[how]();
    for (let i = 0; i < 3; i++) { await tick(1000); expect(dots()).toBeNull(); }
    expect(shownText()).toBe(SIXTY.slice(0, 42));
  });

  test.each(['pointer', 'key'] as const)('let go of by the %s, it has no dots until it has typed back, and then they stand again from none', async (how) => {
    mount({ y1: growing(SIXTY) });
    await see(true);
    await tick(3000);
    expect(dots()).not.toBeNull();
    press[how]();
    await tick(1000);
    expect(shownText()).toBe(SIXTY.slice(0, 54));
    lift[how]();
    /* It waits two seconds, then types its six characters back in 150 ms. */
    for (let i = 0; i < 4; i++) { expect(dots()).toBeNull(); await tick(500); }
    expect(shownText().length).toBeLessThan(60);
    expect(dots()).toBeNull();
    await tick(300);
    expect(shownText()).toBe(SIXTY);
    await beginAgain();
  });

  test('[holds] a piece that lands during a hold adds nothing to what shows while the hold lasts', async () => {
    const { write } = mount({ y1: growing(SIXTY) });
    await see(true);
    await tick(3000);
    press.pointer();
    await tick(1000);
    expect(shownText()).toBe(SIXTY.slice(0, 54));
    await write({ y1: growing(SIXTY + MORE) });
    expect(shownText()).toBe(SIXTY.slice(0, 54));
    for (const left of [48, 42, 36]) {
      await tick(1000);
      expect(shownText()).toBe(SIXTY.slice(0, left));
      expect(dots()).toBeNull();
    }
  });

  test('[holds] an author\'s erase to the end is saved once for the play, and words that come after it are not drawn', async () => {
    const { save, write, saved } = mount({ y1: growing(SIXTY) }, { author: true });
    await see(true);
    await tick(3000);
    fireEvent.pointerDown(block()!, { button: 0, pointerType: 'mouse' });
    await tick(11_000);
    expect(save.mock.calls).toEqual([['y1', { cleared: 'v1' }]]);
    const nothing = () => { expect(shownText()).toBe(''); expect(dots()).toBeNull(); expect(document.querySelector('[data-kb-cursor]')).toBeNull(); };
    nothing();
    await write({ y1: growing(SIXTY + MORE) });
    await tick(3000);
    nothing();
    await saved({ y1: { state: { cleared: 'v1' }, savedAt: '2026-12-24T11:00:00.000Z' } });
    await write({ y1: { text: `${SIXTY}${MORE}.` } });
    await see(true);
    await tick(3000);
    nothing();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('where the dots hold still or are not drawn', () => {
  /** The dots stand at one of these numbers (none is no dot, drawn or not) and stay there. */
  const unmoved = async (at: readonly number[]) => {
    const left = count();
    expect(at).toContain(left ?? 0);
    for (let i = 0; i < 6; i++) { await tick(450); expect(count()).toBe(left); }
  };

  test('out of view no dot moves', async () => {
    mount({ y1: { waiting: true } });
    await see(true);
    await tick(1000);
    expect(count()).toBe(2);
    await see(false);
    await unmoved([0, 2]);
  });

  test('on a covered post no dot moves, and they begin from none when it is uncovered', async () => {
    const { cover } = mount({ y1: { waiting: true } }, { covered: true });
    await see(true);
    await unmoved([0]);
    await cover(false);
    await beginAgain();
    await tick(450);
    expect(count()).toBe(2);
    await cover(true);
    await unmoved([0, 2]);
  });

  test.each([['History', { still: true }], ['a moment', { moment: true }]] as const)('[holds] %s draws no dots', async (_where, o) => {
    for (const written of [{ waiting: true } as const, growing(SIXTY)]) {
      mount({ y1: written }, o);
      await see(true);
      for (let i = 0; i < 4; i++) { expect(dots()).toBeNull(); await tick(1000); }
      cleanup();
      observers = [];
    }
  });
});

test('two plays, the second still waiting: the first\'s words, then the dots, once', async () => {
  mount({ y1: { text: 'First words.' }, y2: { waiting: true } }, { plays: [playOf(1), playOf(2)] });
  await see(true);
  await tick(3000);
  expect(shownText()).toBe('First words.');
  expect(document.querySelectorAll('[data-kb-dots]')).toHaveLength(1);
  const words = document.querySelector<HTMLElement>('[data-kb-tail] [data-play="y1"]')!;
  expect(words.compareDocumentPosition(dots()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
