/**
 * The label (Label.tsx; docs/plans/2026-12-21-effects-deck-plan.md, Task 8): where it sits (its foot 16 px above the HUD's top edge, read from the HUD's
 * box at mount) and the color each alignment gives it. What it says and hides is held by Label.acceptance.test.tsx.
 */
import { act, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { Label } from './Label.tsx';

afterEach(() => { cleanup(); document.querySelectorAll('[data-test-hud]').forEach((n) => { n.remove(); }); });

const draw = (card: string) => renderIn(buildWorld(undefined, instance), <Label card={card} phase="in" />, { instance });
const rootOf = () => document.querySelector<HTMLElement>('[data-phase]')!;

function hudAt(top: number) {
  const hud = document.createElement('section');
  hud.setAttribute('aria-label', 'Game HUD');
  hud.setAttribute('data-test-hud', '');
  hud.getBoundingClientRect = () => ({ top, bottom: window.innerHeight, left: 0, right: 0, width: 0, height: window.innerHeight - top, x: 0, y: top, toJSON: () => ({}) });
  document.body.append(hud);
}

describe('where it sits', () => {
  test('its foot is 16 px above the HUD\'s top edge, read from the HUD\'s box at mount', () => {
    hudAt(window.innerHeight - 100);
    draw('whoops');
    expect(rootOf().style.bottom).toBe('116px');
  });

  test('the foot is read once, at mount: a HUD that moves after leaves the label where it stood', () => {
    hudAt(window.innerHeight - 100);
    let turn: (p: 'in' | 'out') => void = () => {};
    function Turning() {
      const [phase, setPhase] = useState<'in' | 'out'>('in');
      turn = setPhase;
      return <Label card="whoops" phase={phase} />;
    }
    renderIn(buildWorld(undefined, instance), <Turning />, { instance });
    document.querySelectorAll('[data-test-hud]').forEach((n) => { n.remove(); });
    hudAt(window.innerHeight - 300);
    act(() => { turn('out'); });
    expect(rootOf().getAttribute('data-phase')).toBe('out');
    expect(rootOf().style.bottom).toBe('116px');
  });

  test('with no HUD on the page its foot is 16 px above the window\'s foot', () => {
    draw('whoops');
    expect(rootOf().style.bottom).toBe('16px');
  });
});

describe('the alignment\'s color', () => {
  const colorOf = () => rootOf().style.getPropertyValue('--kb-deck-a');
  for (const [alignment, token] of [['salty', '--kb-glass-salty'], ['sweet', '--kb-glass-sweet'], ['pepperoni', '--kb-pepperoni']] as const) {
    test(`${alignment} is ${token}`, () => {
      const rules = instance.cards.find((c) => c.alignment === alignment);
      expect(rules, `the instance holds a ${alignment} card`).toBeDefined();
      if (!rules) return;
      draw(rules.key);
      expect(colorOf()).toBe(`var(${token})`);
    });
  }
});

test('Pepperoni\'s line is a lighter tint of its color, and its color mark stays --kb-pepperoni (the owner, #2172)', () => {
  const rules = instance.cards.find((c) => c.alignment === 'pepperoni')!;
  draw(rules.key);
  const text = rootOf().style.getPropertyValue('--kb-deck-a-text');
  expect(rootOf().style.getPropertyValue('--kb-deck-a')).toBe('var(--kb-pepperoni)');
  expect(text).not.toBe('var(--kb-pepperoni)');
  expect(text).toMatch(/^color-mix\(.*var\(--kb-pepperoni\).*#fff/);
});

describe('the card\'s mark', () => {
  test('it carries the mark the card\'s screens draw (its `mark.svg`), as an image with no words', () => {
    for (const key of ['whoops', 'autocorrect', 'feelin-fab']) {
      const mark = instanceUi.cards.find((c) => c.key === key)?.art?.mark;
      expect(mark, `${key} has a mark`).toBeTruthy();
      const drawn = renderIn(buildWorld(undefined, instance), <Label card={key} phase="in" />, { instance, cards: instanceUi.cards });
      const img = rootOf().querySelector('img');
      expect(img?.getAttribute('src')).toBe(mark);
      expect(img?.getAttribute('alt')).toBe('');
      drawn.unmount();
    }
  });

  test('a card whose screens give no mark is labeled without one', () => {
    draw('whoops');
    expect(rootOf().querySelector('img')).toBeNull();
  });
});

test('a card whose alignment has no color throws, naming the alignment', () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const odd = { ...instance, cards: [...instance.cards, { ...instance.cards.find((c) => c.key === 'whoops')!, key: 'odd-one', alignment: 'umami' }] } as typeof instance;
    expect(() => renderIn(buildWorld(undefined, odd), <Label card="odd-one" phase="in" />, { instance: odd })).toThrow(/umami/);
  } finally { console.error = quiet; }
});
