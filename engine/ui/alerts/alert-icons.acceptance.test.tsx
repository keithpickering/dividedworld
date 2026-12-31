/**
 * Acceptance (the alert icons plan, Task 1, spec 8 to 10): `AlertIcon` draws a look, a row on the Alerts page and a toast carry the look's ink as
 * `data-kb-alert-ink`, and a card on the player's post shows that card's own mark. The cards here are the test's own.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { buildWorld, renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import type { InstanceUi } from '../types.ts';
import { AlertIcon } from './AlertIcon.tsx';
import { AlertsScreen } from './Alerts.tsx';
import { ALERT_GLYPHS, type AlertLook } from './icons.ts';
import { Toasts } from './Toasts.tsx';

type Rules = Instance['cards'][number];
const rules = (key: string, name: string, alignment: Rules['alignment']): Rules => ({
  key, name, alignment, rarity: 'common', playPrice: () => 0,
  canApply: () => ({ ok: true, value: undefined }), validateConfig: (config) => ({ ok: true, value: config }),
});
const instance: Instance = { ...testInstance, cards: [...testInstance.cards, rules('sugar', 'Sugar Rush', 'sweet'), rules('brine', 'Brine', 'salty')] };
const cardUi = (key: string) => ({
  key, summary: `${key}.`, effect: () => `${key}.`,
  art: { color: 'currentColor', ink: 'currentColor', canvas: `${key}-canvas.svg`, mark: `${key}-mark.svg`, credit: 'Test' },
});
const cards = [cardUi('sugar'), cardUi('brine')] as unknown as InstanceUi['cards'];
const world: WorldOptions = { instance, cards };

afterEach(() => { cleanup(); });

/** One `AlertIcon` of a look, alone: its outermost element. */
function drawn(look: AlertLook): Element {
  cleanup();
  const { container } = renderIn(buildWorld(undefined, instance), <AlertIcon look={look} className="probe" />, world);
  return container.firstElementChild!;
}

describe('AlertIcon (spec 8)', () => {
  test('every glyph is a hidden svg with a drawing of its own', () => {
    const seen = new Map<string, string>();
    for (const glyph of ALERT_GLYPHS) {
      const svg = drawn({ ink: 'neon', glyph });
      expect(svg.tagName.toLowerCase(), glyph).toBe('svg');
      expect(svg.getAttribute('aria-hidden'), glyph).toBe('true');
      expect(svg.innerHTML, glyph).not.toBe('');
      expect(seen.get(svg.innerHTML), `${glyph} is drawn like another`).toBeUndefined();
      seen.set(svg.innerHTML, glyph);
    }
    expect(seen.size).toBe(ALERT_GLYPHS.length);
  });

  for (const over of [false, true]) {
    test(`a card ${over ? 'that is over' : 'in play'} is a hidden frame holding its mark`, () => {
      const icon = drawn({ ink: over ? 'pale' : 'salty', card: 'brine', over });
      expect(icon.getAttribute('data-kb-card')).toBe('brine');
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      const img = icon.querySelector('img');
      expect(img?.getAttribute('src')).toBe('brine-mark.svg');
      expect(img?.getAttribute('alt')).toBe('');
      expect(icon.hasAttribute('data-kb-over')).toBe(over);
    });
  }
});

/** The player's Pipewrench with two posts, another's Sugar Rush on one and Brine on the other, and a warning. */
function seeded() {
  const fake = buildWorld(undefined, instance);
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const pipe = seed.character(me, 'Pipewrench', 'heel');
  const rival = seed.character(other, 'Spritey', 'face');
  const at = Date.UTC(2026, 11, 30, 1);
  const { thread, act: first } = seed.thread('general', pipe, 'A thread', 'opening', { at });
  const second = seed.post(thread, pipe, 'more', { at: at + 1000 });
  const sweet = seed.card(rival, first, 'sugar', { at: at + 2000 });
  seed.card(rival, second, 'brine', { at: at + 3000 });
  seed.alert(me, { kind: 'ruling', sub: 'warning', act: first, character: pipe, at: at + 4000 });
  fake.signInAs(me);
  return { fake, pipe, sweet };
}

async function alertsPage() {
  const { fake } = seeded();
  const doc = await fake.alertsPage(null);
  const boot = await fake.boot();
  renderIn(fake, <AlertsScreen doc={doc} />, { ...world, path: '/alerts', boot });
}
/** The row that says `line`, which the page draws in parts. */
const rowOf = (line: string) => waitFor(() => {
  const found = [...document.querySelectorAll('.kb-alerts-line')].find((p) => p.textContent === line);
  expect(found?.textContent).toBe(line);
  return found!.closest('li')!;
});

describe('the Alerts page (spec 9)', () => {
  for (const [card, name, ink] of [['sugar', 'Sugar Rush', 'neon'], ['brine', 'Brine', 'salty']] as const) {
    test(`a row for ${name} on the player's post is ${ink} and shows that card's mark`, async () => {
      await alertsPage();
      const row = await rowOf(`${name} was played on Pipewrench's post #${card === 'sugar' ? 1 : 2}`);
      expect(row.getAttribute('data-kb-alert-ink')).toBe(ink);
      const icon = row.querySelector(`[data-kb-card="${card}"]`);
      expect(icon).not.toBeNull();
      expect(icon!.getAttribute('aria-hidden')).toBe('true');
      expect(icon!.querySelector('img')?.getAttribute('src')).toBe(`${card}-mark.svg`);
      expect(icon!.querySelector('img')?.getAttribute('alt')).toBe('');
      expect(icon!.textContent).toBe('');
    });
  }

  test('a warning is salty, with the warning sign, and adds no words to the row', async () => {
    const sign = drawn({ ink: 'salty', glyph: 'warning' }).innerHTML;
    cleanup();
    await alertsPage();
    const row = await waitFor(() => {
      const li = document.querySelector('.kb-alerts-row[data-kb-kind="ruling"]');
      expect(li).not.toBeNull();
      return li!;
    });
    expect(row.getAttribute('data-kb-alert-ink')).toBe('salty');
    const icon = [...row.querySelectorAll('svg')].find((svg) => svg.innerHTML === sign);
    expect(icon).toBeDefined();
    expect(icon!.getAttribute('aria-hidden')).toBe('true');
    expect(icon!.textContent).toBe('');
  });
});

describe('the toasts (spec 10)', () => {
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
  afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); });
  const toastOf = async (line: string) => (await screen.findByText(line, { selector: '.kb-toast-line' })).closest('.kb-toast')!;

  test('a Sweet card on the player\'s post is neon and shows that card\'s mark', async () => {
    const { fake, pipe, sweet } = seeded();
    const arrival = { id: 'a1', kind: 'cardOnYours' as const, sub: null, act: sweet, character: pipe, at: new Date(fake.now()).toISOString() };
    renderIn(fake, <Toasts arrivals={[arrival]} hold={false} />, { ...world, settings: { toastDefaults: ['cardOnYours'] } });
    const toast = await toastOf('Sugar Rush was played on Pipewrench\'s post #1');
    expect(toast.getAttribute('data-kb-alert-ink')).toBe('neon');
    expect(toast.querySelector('[data-kb-card="sugar"] img')?.getAttribute('src')).toBe('sugar-mark.svg');
  });

  for (const [outcome, ink, glyph] of [['worked', 'neon', 'check-circle'], ['didNot', 'salty', 'x-circle'], ['unknown', 'ready', 'question']] as const) {
    test(`a notice whose press ${outcome === 'worked' ? 'worked' : outcome === 'didNot' ? 'did not work' : 'got no answer'} is ${ink}, with the ${glyph} drawing`, async () => {
      const sign = drawn({ ink, glyph }).innerHTML;
      cleanup();
      renderIn(buildWorld(undefined, instance), <Toasts arrivals={[]} hold={false} notices={[{ id: 'n1', outcome, line: 'A press', detail: '' }]} />, world);
      const toast = await toastOf('A press');
      expect(toast.getAttribute('data-kb-alert-ink')).toBe(ink);
      expect([...toast.querySelectorAll('svg')].map((svg) => svg.innerHTML)).toContain(sign);
    });
  }
});
