/**
 * The reveal's animations, asked of the browser's own list (`document.getAnimations()`): under Off no element of the reveal has a running animation after any
 * input (the design's amendment "The reveal's motion", Off; booster packs plan, Task 10).
 *
 * jsdom has no Web Animations, so the browser's list is stood in for by one that records every `Element.animate` and answers `document.getAnimations()` with the
 * ones still running. It is installed before anything runs (Motion decides once whether the browser has them), and it is proved first on the full motion, where
 * the same inputs do start animations, so an empty answer under Off is a finding and not a blind spot.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardRules } from '../../rules/cards.ts';
import { facesOf } from '../cards/faces.ts';
import type { CardUi } from '../cards/types.ts';
import { Layers } from '../glass/layer.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { PackOpening } from './PackOpening.tsx';

const ok = { ok: true as const, value: undefined };
const rule = (key: string, name: string, rarity: CardRules['rarity'], alignment: CardRules['alignment'] = 'sweet'): CardRules => ({
  key, name, alignment, rarity, playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }),
});
const rules = [rule('stick', 'Stick Around', 'common'), rule('whoops', 'Whoops!', 'common', 'salty'), rule('dud', 'Dud', 'common', 'pepperoni'), rule('trap', 'Card Collector', 'uncommon'), rule('main', 'Main Event', 'rare')];
const art = { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' };
const uis: CardUi[] = rules.map((r) => ({ key: r.key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${r.name} does a thing.` }));
const faces = facesOf(rules, uis, testInstance.settings);
const face = (key: string) => faces.find((f) => f.key === key)!;
/* Four commons, then the hit: in the order the answer gave them. */
const pulled = ['whoops', 'stick', 'dud', 'stick', 'main'].map(face);
const packArt = { color: '#ffd93d', ink: '#1a1403', canvas: '', mark: '', credit: 'Test' };


interface Stand { playState: string; finished: Promise<unknown>; target: Element; keyframes: unknown }
const started: Stand[] = [];
const hadAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
const hadGet = Object.getOwnPropertyDescriptor(document, 'getAnimations');

beforeAll(() => {
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: Element, keyframes: unknown) {
      const a = {
        target: this, keyframes,
        playState: 'running', finished: new Promise(() => {}), currentTime: 0, startTime: null as number | null, playbackRate: 1, onfinish: null, oncancel: null, timeline: null,
        effect: { updateTiming() {}, getComputedTiming: () => ({}) },
        cancel() { a.playState = 'idle'; }, finish() { a.playState = 'finished'; }, play() {}, pause() {}, commitStyles() {}, persist() {}, updatePlaybackRate() {},
        addEventListener() {}, removeEventListener() {},
      };
      started.push(a);
      return a;
    },
  });
  Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => started.filter((a) => a.playState === 'running') });
});
afterAll(() => {
  if (hadAnimate) Object.defineProperty(Element.prototype, 'animate', hadAnimate); else delete (Element.prototype as { animate?: unknown }).animate;
  if (hadGet) Object.defineProperty(document, 'getAnimations', hadGet); else delete (document as { getAnimations?: unknown }).getAnimations;
});
beforeEach(() => { started.length = 0; });
afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); document.documentElement.removeAttribute('data-kb-motion-feel'); vi.restoreAllMocks(); });

function open() {
  return renderIn(buildWorld(), <Layers><PackOpening hit name="Booster" art={packArt} cards={pulled} note={null} onClose={vi.fn()} /></Layers>);
}

const inputs = () => {
  fireEvent.keyDown(screen.getByRole('dialog'), { key: ' ' });
  fireEvent.click(screen.getByRole('button', { name: 'Turn the next card' }));
  fireEvent.click(screen.getByRole('button', { name: 'Turn all' }));
};

describe('animations running', () => {
  test('the same inputs start animations under a feel (the stand-in sees them)', () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    open();
    inputs();
    expect(document.getAnimations().length).toBeGreaterThan(0);
  });

  test('under Off no element of the reveal has a running animation after any input', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    open();
    expect(document.getAnimations()).toEqual([]);
    inputs();
    expect(document.getAnimations()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(document.getAnimations()).toEqual([]);
  });
});

describe('where the pack rises from', () => {
  test('under a feel the entrance measures `from` and not the slot; under Off neither is measured', () => {
    const slot = document.createElement('button');
    const sealed = document.createElement('button');
    const slotRect = vi.spyOn(slot, 'getBoundingClientRect');
    const sealedRect = vi.spyOn(sealed, 'getBoundingClientRect');
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const view = renderIn(buildWorld(), <Layers><PackOpening hit={false} name="Starter" art={packArt} cards={pulled} note={null} onClose={vi.fn()} returnFocusTo={() => slot} riseFrom={() => sealed} /></Layers>);
    expect(sealedRect).toHaveBeenCalled();
    expect(slotRect).not.toHaveBeenCalled();
    view.unmount();
    sealedRect.mockClear();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    renderIn(buildWorld(), <Layers><PackOpening hit={false} name="Starter" art={packArt} cards={pulled} note={null} onClose={vi.fn()} returnFocusTo={() => slot} riseFrom={() => sealed} /></Layers>);
    expect(sealedRect).not.toHaveBeenCalled();
  });
});

describe('the exit', () => {
  /*
   * An input that ends the entrance (Esc, as the exit begins) finishes it, which sets the head landed. The words' own `animate` must not follow: Motion
   * would take their opacity from the exit's fades, which the exit waits on, and a reveal whose exit never settles stays up, inert, for good
   * (e2e/pack-reveal.spec.ts's Esc at once; "No player is ever stuck"). So after the exit has begun, nothing is started that shows the words.
   */
  test('Esc before the head has landed starts no animation that shows the words', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    document.documentElement.setAttribute('data-kb-motion-feel', 'smooth');
    function Host() {
      const [on, setOn] = useState(true);
      return <Layers>{on && <PackOpening hit name="Booster" art={packArt} cards={pulled} note={null} onClose={() => setOn(false)} />}</Layers>;
    }
    renderIn(buildWorld(), <Host />);
    const words = Array.from(document.querySelectorAll('.kb-opening-title, .kb-opening-count, .kb-opening-actions, .kb-opening-hint'));
    expect(words.length).toBeGreaterThan(0);
    const before = started.length;
    act(() => { screen.getByRole('dialog').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((done) => setTimeout(done, 50)); });
    const shown = (a: Stand) => JSON.stringify(a.keyframes).includes('"opacity":1') || /"opacity":\[[^\]]*1\]/u.test(JSON.stringify(a.keyframes));
    const showing = started.slice(before).filter((a) => words.includes(a.target) && shown(a));
    expect(showing.map((a) => JSON.stringify(a.keyframes))).toEqual([]);
  });
});
