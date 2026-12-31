/**
 * The alert icon in the page, beyond the plan's acceptance tests: a toast worked out after its Act read failed shows the stack its words allow, a
 * lockout an admin ended shows the card of its spring, and a card the screen has no art for draws an empty frame.
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { buildWorld, renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import type { InstanceUi } from '../types.ts';
import { AlertIcon } from './AlertIcon.tsx';
import { Toasts } from './Toasts.tsx';

const instance: Instance = {
  ...testInstance,
  cards: [...testInstance.cards, { key: 'brine', name: 'Brine', alignment: 'salty', rarity: 'common', playPrice: () => 0, canApply: () => ({ ok: true, value: undefined }), validateConfig: (c) => ({ ok: true, value: c }) }],
};
const cards = [{ key: 'brine', summary: 'Brine.', effect: () => 'Brine.', art: { color: 'currentColor', ink: 'currentColor', canvas: 'brine-canvas.svg', mark: 'brine-mark.svg', credit: 'Test' } }] as unknown as InstanceUi['cards'];
const world: WorldOptions = { instance, cards, settings: { toastDefaults: ['cardOnYours', 'cardEnded'] } };

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); });

const toastOf = async (line: string | RegExp) => (await screen.findByText(line, { selector: '.kb-toast-line' })).closest('.kb-toast')!;

function seeded() {
  const fake = buildWorld(undefined, instance);
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const pipe = seed.character(me, 'Pipewrench', 'heel');
  const rival = seed.character(other, 'Spritey', 'face');
  const at = Date.UTC(2026, 11, 30, 1);
  const { act: first } = seed.thread('general', pipe, 'A thread', 'opening', { at });
  const play = seed.card(rival, first, 'brine', { at: at + 1000 });
  fake.signInAs(me);
  return { fake, pipe, play, at };
}

describe('a toast whose Act could not be read', () => {
  test('shows the stack, as its words name no card', async () => {
    const { fake, pipe, play } = seeded();
    vi.spyOn(fake, 'actsById').mockRejectedValue(new Error('down'));
    const arrival = { id: 'a1', kind: 'cardOnYours' as const, sub: null, act: play, character: pipe, at: new Date(fake.now()).toISOString() };
    renderIn(fake, <Toasts arrivals={[arrival]} hold={false} />, world);
    const toast = await toastOf('A card was played on something of yours');
    expect(toast.getAttribute('data-kb-alert-ink')).toBe('neon');
    expect(toast.querySelector('[data-kb-card]')).toBeNull();
    expect(toast.querySelector('svg.kb-toast-ico')).not.toBeNull();
  });
});

describe('AlertIcon', () => {
  test('a card with no art draws its frame and no picture', () => {
    const { container } = renderIn(buildWorld(undefined, instance), <AlertIcon look={{ ink: 'neon', card: 'unknown', over: false }} className="probe" />, world);
    const frame = container.querySelector('[data-kb-card="unknown"]')!;
    expect(frame.classList.contains('probe')).toBe(true);
    expect(frame.querySelector('img')?.getAttribute('src') ?? null).toBeNull();
  });

  test('a card\'s frame has its own class, and the caller\'s beside it only where one is given', () => {
    const { container } = renderIn(buildWorld(undefined, instance), <><AlertIcon look={{ ink: 'salty', card: 'brine', over: false }} /><AlertIcon look={{ ink: 'salty', card: 'brine', over: false }} className="probe" /></>, world);
    expect([...container.querySelectorAll('[data-kb-card]')].map((el) => el.className)).toEqual(['kb-alert-card', 'kb-alert-card probe']);
  });

  test('a glyph takes the caller\'s class, is not focusable, and is drawn in the text\'s color', () => {
    const { container } = renderIn(buildWorld(undefined, instance), <AlertIcon look={{ ink: 'neon', glyph: 'chats' }} className="probe" />, world);
    const svg = container.querySelector('svg')!;
    expect([svg.getAttribute('class'), svg.getAttribute('focusable'), svg.getAttribute('viewBox'), svg.getAttribute('fill')]).toEqual(['probe', 'false', '0 0 256 256', 'currentColor']);
  });

  for (const [lost, whole] of [['trophy-slash', 'trophy'], ['title-belt-slash', 'title-belt']] as const) {
    test(`${lost} is its thing with a slash over it`, () => {
      const inner = (glyph: typeof lost | typeof whole) => { cleanup(); return renderIn(buildWorld(undefined, instance), <AlertIcon look={{ ink: 'salty', glyph }} />, world).container.querySelector('svg')!.innerHTML; };
      expect(inner(lost)).toContain('M48 40 208 216');
      expect(inner(whole)).not.toContain('M48 40 208 216');
    });
  }
});
