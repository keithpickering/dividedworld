/**
 * Acceptance, Task 4: what the drive's and the wall's effects show given a moment (docs/plans/2026-12-22-time-machine-moments-plan.md).
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../../../engine/ui/data/fake.ts';
import { renderIn, testInstance } from '../../../engine/ui/test-world.tsx';
import { Effect as Graffiti } from './graffiti/Effect.tsx';
import { JimmyWailsEffect } from './jimmy-wails/Effect.tsx';

type Props = ComponentProps<typeof Graffiti>;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  /* jsdom has no layout and no canvas: every box is given a size, so a wall has somewhere to be drawn. */
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 });
  HTMLCanvasElement.prototype.getContext = (() => null) as HTMLCanvasElement['getContext'];
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-kb-motion');
  delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
  delete (HTMLElement.prototype as { clientHeight?: unknown }).clientHeight;
  vi.restoreAllMocks();
});

async function world() {
  const fake = createFake({ instance: testInstance });
  const ana = fake.seed.account('ana');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const { act: id } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.signInAs(ana);
  return { fake, post: (await fake.act(id))! };
}

function propsOf(post: Props['post'], card: string, extra: Partial<Props>): Props {
  return {
    post, plays: [{ id: `play-${card}`, card, layer: 1, caster: 'caster', message: 'Please give.', config: {}, playedAt: post.createdAt, post: post.id }],
    states: {}, released: new Set(), written: new Map(), tally: null, covered: false, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, holdScreen: () => {}, holdLandings: () => {}, marks: null,
    nameOf: (character) => (character === 'donor' ? 'Toad' : 'Somebody'), give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: { balance: 500, cap: 1000 },
    ink: { claim: () => () => {}, topAt: () => false }, children: <p>The words.</p>, ...extra,
  };
}

describe('given a moment', () => {
  test('Jimmy Wails shows the banner, the total and the donors, and no give button', async () => {
    const { fake, post } = await world();
    const base = propsOf(post, 'jimmy-wails', { moment: { at: Date.parse(post.createdAt) } });
    const drive = { id: 'd1', plays: base.plays, closes: '2026-11-20T10:00:00.000Z', open: true, total: 420, count: 11, more: false, gifts: [{ id: 'g1', character: 'donor', name: null, amount: 25, at: post.createdAt }] };
    const economy = { 'jimmyWails.gift1': 10, 'jimmyWails.gift2': 25, 'jimmyWails.gift3': 50, 'jimmyWails.gift4': 100, 'jimmyWails.overhead': 25 };
    renderIn(fake, <JimmyWailsEffect {...base} drives={[drive]} />, { settings: { cardEconomy: economy } });
    const aside = await screen.findByRole('complementary', { name: 'Donation drive' });
    expect(within(aside).getByRole('figure', { name: 'Appeal from Somebody' })).toBeInTheDocument();
    expect(aside).toHaveTextContent(/420|4\.20/u);
    expect(within(aside).getByRole('list', { name: 'Donors, latest first' })).toHaveTextContent('Toad');
    expect(screen.queryByRole('button', { name: /^Give /u })).toBeNull();
  });

  test.each([['a reader', false], ['the post’s author', true]] as const)('Graffiti shows no Draw tile and no Wash control, for %s', async (_who, author) => {
    const { fake, post } = await world();
    const controls: Record<'live' | 'then', string[]> = { live: [], then: [] };
    const wall = (which: 'live' | 'then') => {
      const props = propsOf(post, 'graffiti', {
        reader: { author, caster: false }, ...(which === 'then' ? { moment: { at: Date.parse(post.createdAt) } } : {}),
        surface: { covered: 0, most: 4000, acts: [], near: () => {}, draw: async () => ({ ok: false, error: 'no' }), wash: async () => ({ ok: false, error: 'no' }) },
        show: (view) => { if (view) controls[which] = view.controls.map((c) => ('label' in c ? String(c.label) : '')); },
      });
      return <div role="group" aria-label={which}><Graffiti {...props} /></div>;
    };
    renderIn(fake, <>{wall('live')}{wall('then')}</>);
    /* The wall as it is now shows both, so their absence from the moment's wall is not a page still loading. */
    await within(screen.getByRole('group', { name: 'live' })).findByRole('button', { name: 'Draw' });
    if (author) await waitFor(() => expect(controls.live).toContain('Wash'));
    expect(within(screen.getByRole('group', { name: 'then' })).queryByRole('button', { name: 'Draw' })).toBeNull();
    expect(controls.then).not.toContain('Wash');
  });
});
