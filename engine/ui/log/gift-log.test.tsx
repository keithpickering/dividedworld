/**
 * A present's two log lines, end to end on the fake (#1288 and the owner's "name the item"): the giver's "Your present was opened" and the author's "it was {Card}, which could not land".
 * Each is read from what both backends write for real: the giver's own wrap row and the box's open Act (the giver's line), and the author's own line, read from the open Act's `inside`. Nothing here is built by hand.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { Instance, Settings } from '../../rules/types.ts';
import { landsOn, type CardEffect, type CardTarget } from '../../rules/cards.ts';
import type { Fake } from '../data/fake.ts';
import { loadLog, type LogDoc } from '../glass-docs.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { LogScreen } from './Log.tsx';

afterEach(cleanup);

const okv = <T,>(value: T) => ({ ok: true as const, value });
const base = { playPrice: () => 0, validateConfig: (c: unknown) => okv(c ?? {}) };
const blot = { ...base, key: 'blot', name: 'Blot', alignment: 'salty' as const, rarity: 'common' as const, stack: 2, canApply: () => okv(undefined) };
const shield = { ...base, key: 'shield', name: 'Shield', alignment: 'sweet' as const, rarity: 'uncommon' as const, play: 'use' as const, gimmick: { kind: 'ward' as const, upTo: 'uncommon' as const }, lasts: { unit: 'day' as const, count: 7 }, canApply: () => okv(undefined) };
const box = { ...base, key: 'present', name: 'Present For You', alignment: 'sweet' as const, rarity: 'uncommon' as const, wraps: true as const, stack: 1, playPrice: () => 150, canApply: (t: CardTarget, e: readonly CardEffect[], _c: unknown, now?: Date) => landsOn({ key: 'present', stack: 1 }, t, e, now) };
const world: Instance = { ...testInstance, cards: [...testInstance.cards, blot, shield, box], settings: { ...testInstance.settings, economy: {} } as Settings };

function setup() {
  const fake = buildWorld(undefined, world);
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { act: opener } = fake.seed.thread('general', boFace, 'Hello', 'x'.repeat(30));
  fake.seed.cards(ana, { present: 2, blot: 2 });
  fake.seed.cards(bo, { shield: 1 });
  fake.seed.wallet(ana, 600);
  fake.signInAs(ana);
  return { fake, ana, bo, anaFace, boFace, opener };
}
const must = async <T,>(p: Promise<{ ok: true; value: T } | { ok: false; error: string }>): Promise<T> => { const a = await p; if (!a.ok) throw new Error(a.error); return a.value; };
const wrap = (fake: Fake, anaFace: string, opener: string) => must(fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'blot', config: {}, how: 'spring' }));
const logOf = async (fake: Fake) => {
  const boot = await fake.boot();
  const doc = await loadLog({ api: fake, signedIn: () => true }, () => Promise.resolve());
  renderIn(fake, <LogScreen doc={doc as LogDoc} />, { path: '/log', boot, instance: world });
};
const rowText = () => [...document.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');

describe('a present in the log', () => {
  test('the giver is told their present was opened and what landed, from the rows the backend wrote', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = await wrap(fake, anaFace, opener);
    fake.signInAs(bo);
    expect((await must(fake.openGift(wrapped.id))).did).toBe('landed');
    fake.signInAs(ana);
    await logOf(fake);
    await waitFor(() => expect(screen.getByText('Your present was opened')).toBeInTheDocument());
    const row = rowText().find((t) => t.includes('Your present was opened'))!;
    expect(row).toContain('Bo Face opened your Present For You on Bo Face\'s post #1, and your Blot landed.');
  });

  test('the giver of a present still shut is told nothing of an open', async () => {
    const { fake, anaFace, opener } = setup();
    await wrap(fake, anaFace, opener);
    await logOf(fake);
    await screen.findByText('You wrapped Blot in Present For You');
    expect(screen.queryByText('Your present was opened')).toBeNull();
  });

  test('the author of a post is told what was in a gift that went back, and the giver\'s log still says only that it came back', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = await wrap(fake, anaFace, opener);
    fake.signInAs(bo);
    await must(fake.useCard('shield', boFace, opener, {}, ''));
    expect((await must(fake.openGift(wrapped.id))).did).toBe('returned');
    await logOf(fake);
    await waitFor(() => expect(rowText().some((t) => t.includes('it was Blot, which could not land'))).toBe(true));
    expect(rowText().find((t) => t.includes('it was Blot'))).toContain('You opened a present from Ana Face on your post #1: it was Blot, which could not land: this post\'s Shield turns away cards up to uncommon, so it went back to Ana Face.');
    cleanup();
    fake.signInAs(ana);
    await logOf(fake);
    await screen.findByText('Your Blot came back');
    expect(screen.queryByText('Your present was opened')).toBeNull();
  });
});
