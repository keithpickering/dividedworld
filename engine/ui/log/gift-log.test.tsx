/**
 * A present's log lines on both sides, end to end on the fake (#1288 and the owner's "name the item"): wrap as the giver, open as the author with `openGift`, and render both `logRows`. Nothing here is built by hand.
 * Each of the four outcomes (landed, returned, a card given, a gear given) says the same thing to both players, from what both backends write: the giver's own wrap row and the box's open Act (which names what was inside),
 * and the author's own line from the same Act. A third account's log holds no row about the box.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Instance, Settings } from '../../rules/types.ts';
import type { Gift } from '../../rules/cards.ts';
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
const world: Instance = { ...testInstance, gear: [{ key: 'hat', name: 'Top Hat', line: 'Tall.', rarity: 'common' }], cards: [...testInstance.cards, blot, shield, box], settings: { ...testInstance.settings, economy: {} } as Settings };

function setup() {
  const fake = buildWorld(undefined, world);
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { act: opener } = fake.seed.thread('general', boFace, 'Hello', 'x'.repeat(30));
  fake.seed.cards(ana, { present: 2, blot: 2 });
  fake.seed.cards(bo, { shield: 1 });
  fake.seed.gear(ana, { hat: 1 });
  const carol = fake.seed.account('carol');
  fake.seed.wallet(ana, 600);
  fake.signInAs(ana);
  return { fake, ana, bo, carol, anaFace, boFace, opener };
}
const must = async <T,>(p: Promise<{ ok: true; value: T } | { ok: false; error: string }>): Promise<T> => { const a = await p; if (!a.ok) throw new Error(a.error); return a.value; };
const wrapGift = (fake: Fake, anaFace: string, opener: string, gift: Gift) => must(fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
const wrap = (fake: Fake, anaFace: string, opener: string) => wrapGift(fake, anaFace, opener, { kind: 'card', card: 'blot', config: {}, how: 'spring' });
const logOf = async (fake: Fake) => {
  const boot = await fake.boot();
  const doc = await loadLog({ api: fake, signedIn: () => true }, () => Promise.resolve());
  renderIn(fake, <LogScreen doc={doc as LogDoc} />, { path: '/log', boot, instance: world });
};
const rowText = () => [...document.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');

const row = (text: string) => rowText().find((t) => t.includes(text));
const OPENED = 'Your present was opened';

describe('a present in the log', () => {
  test('landed: the giver is told what landed, and the author that they opened it', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = await wrap(fake, anaFace, opener);
    fake.signInAs(bo);
    expect((await must(fake.openGift(wrapped.id))).did).toBe('landed');
    await logOf(fake);
    await waitFor(() => expect(row('You opened a present')).toBeDefined());
    expect(row('You opened a present')).toContain('You opened a present from Ana Face on your post #1: it was Blot.');
    cleanup();
    fake.signInAs(ana);
    await logOf(fake);
    await waitFor(() => expect(screen.getByText(OPENED)).toBeInTheDocument());
    expect(row(OPENED)).toContain("Bo Face opened your present on Bo Face's post #1: Blot landed.");
    expect(screen.getByText('You wrapped Blot in Present For You')).toBeInTheDocument();
  });

  test('returned: the author is told what was inside and that it went back; the giver\'s log says only that it came back', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = await wrap(fake, anaFace, opener);
    fake.signInAs(bo);
    await must(fake.useCard('shield', boFace, opener, {}, ''));
    expect((await must(fake.openGift(wrapped.id))).did).toBe('returned');
    await logOf(fake);
    await waitFor(() => expect(rowText().some((t) => t.includes('it was Blot, which could not land'))).toBe(true));
    expect(row('it was Blot')).toContain('You opened a present from Ana Face on your post #1: it was Blot, which could not land: this post\'s Shield turns away cards up to uncommon, so it went back to Ana Face.');
    cleanup();
    fake.signInAs(ana);
    await logOf(fake);
    await screen.findByText('Your Blot came back');
    expect(screen.queryByText(OPENED)).toBeNull();
  });

  test('a card given: the author is told it is in their hand, once, and the giver is told who got it', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = await wrapGift(fake, anaFace, opener, { kind: 'card', card: 'blot', config: {}, how: 'give' });
    fake.signInAs(bo);
    expect((await must(fake.openGift(wrapped.id))).did).toBe('given');
    await logOf(fake);
    await waitFor(() => expect(row('You opened a present')).toBeDefined());
    expect(row('You opened a present')).toContain("You opened a present from Ana Face on your post #1: it was Blot, and it's in your hand now.");
    /* The opener's own `given` ledger row is that line, not a second one. */
    expect(rowText().filter((t) => t.includes('Blot'))).toHaveLength(1);
    cleanup();
    fake.signInAs(ana);
    await logOf(fake);
    await waitFor(() => expect(screen.getByText(OPENED)).toBeInTheDocument());
    expect(row(OPENED)).toContain("Bo Face opened your present on Bo Face's post #1: Bo Face got your Blot.");
    expect(screen.getByText('You wrapped Blot to give in Present For You')).toBeInTheDocument();
    expect(row('You wrapped Blot to give')).toContain('If an admin ends the box, it comes back to you. Nothing comes back for a box left unopened.');
  });

  test('a gear given: the author is told it is in their wardrobe, and the giver is told who got it', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = await wrapGift(fake, anaFace, opener, { kind: 'gear', gear: 'hat' });
    fake.signInAs(bo);
    expect((await must(fake.openGift(wrapped.id))).did).toBe('given');
    await logOf(fake);
    await waitFor(() => expect(row('You opened a present')).toBeDefined());
    expect(row('You opened a present')).toContain("You opened a present from Ana Face on your post #1: it was Top Hat, and it's in your wardrobe now.");
    cleanup();
    fake.signInAs(ana);
    await logOf(fake);
    await waitFor(() => expect(screen.getByText(OPENED)).toBeInTheDocument());
    expect(row(OPENED)).toContain("Bo Face opened your present on Bo Face's post #1: Bo Face got your Top Hat.");
    expect(screen.getByText('You wrapped Top Hat in Present For You')).toBeInTheDocument();
    expect(row('You wrapped Top Hat')).toContain('If an admin ends the box, it comes back to your wardrobe. Nothing comes back for a box left unopened.');
    /* A gear's wrap has no Aura of its own beyond the box's. */
    expect(rowText().filter((t) => t.includes('Top Hat'))).toHaveLength(2);
  });

  test('a third account\'s log holds no row about the box', async () => {
    const { fake, bo, carol, anaFace, opener } = setup();
    const { act: other } = fake.seed.thread('general', fake.seed.character(bo, 'Bo Alt', 'face'), 'Again', 'y'.repeat(30));
    const wrapped = await wrap(fake, anaFace, opener);
    const gear = await wrapGift(fake, anaFace, other, { kind: 'gear', gear: 'hat' });
    fake.signInAs(bo);
    await must(fake.openGift(wrapped.id));
    await must(fake.openGift(gear.id));
    fake.signInAs(carol);
    await logOf(fake);
    await new Promise((r) => setTimeout(r, 30));
    expect(rowText().filter((t) => /present|Present For You|Blot|Top Hat/u.test(t))).toEqual([]);
  });

  test('before any open, the giver\'s log names a gear wrap and a card to give, and a third account sees nothing', async () => {
    const { fake, ana, bo, carol, anaFace, opener } = setup();
    const { act: other } = fake.seed.thread('general', fake.seed.character(bo, 'Bo Alt', 'face'), 'Again', 'y'.repeat(30));
    await wrapGift(fake, anaFace, opener, { kind: 'gear', gear: 'hat' });
    await wrapGift(fake, anaFace, other, { kind: 'card', card: 'blot', config: {}, how: 'give' });
    await logOf(fake);
    await screen.findByText('You wrapped Top Hat in Present For You');
    await screen.findByText('You wrapped Blot to give in Present For You');
    expect(row('You wrapped Top Hat')).toContain('If an admin ends the box, it comes back to your wardrobe. Nothing comes back for a box left unopened.');
    expect(row('You wrapped Blot to give')).toContain('If an admin ends the box, it comes back to you. Nothing comes back for a box left unopened.');
    expect(screen.queryByText(OPENED)).toBeNull();
    cleanup();
    fake.signInAs(carol);
    await logOf(fake);
    await new Promise((r) => setTimeout(r, 30));
    expect(rowText().filter((t) => /present|Present For You|Blot|Top Hat/u.test(t))).toEqual([]);
    cleanup();
    fake.signInAs(bo);
    await logOf(fake);
    await new Promise((r) => setTimeout(r, 30));
    expect(rowText().filter((t) => /wrapped|Top Hat/u.test(t))).toEqual([]);
    void ana;
  });

  test('the giver of presents still shut is told nothing of an open', async () => {
    const { fake, anaFace, opener } = setup();
    await wrap(fake, anaFace, opener);
    await logOf(fake);
    await screen.findByText('You wrapped Blot in Present For You');
    expect(screen.queryByText(OPENED)).toBeNull();
  });

  test('the opens of a page of boxes are read in one call, not one for each box', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const a = await wrap(fake, anaFace, opener);
    const { act: other } = fake.seed.thread('general', fake.seed.character(bo, 'Bo Alt', 'face'), 'Again', 'y'.repeat(30));
    const b = await wrapGift(fake, anaFace, other, { kind: 'card', card: 'blot', config: {}, how: 'give' });
    fake.signInAs(bo);
    await must(fake.openGift(a.id));
    await must(fake.openGift(b.id));
    fake.signInAs(ana);
    const spy = vi.spyOn(fake, 'cardEnds');
    await logOf(fake);
    await waitFor(() => expect(screen.getAllByText(OPENED)).toHaveLength(2));
    const asked = spy.mock.calls.filter(([ids]) => ids.includes(a.id) || ids.includes(b.id));
    expect(asked).toHaveLength(1);
    expect([...asked[0]![0]].sort()).toEqual([a.id, b.id].sort());
  });

  test('an older page names what its unopened boxes hold: the gear and its wardrobe line, and a card to give', async () => {
    const { fake, anaFace, bo, opener } = setup();
    await wrapGift(fake, anaFace, opener, { kind: 'gear', gear: 'hat' });
    const { act: other } = fake.seed.thread('general', fake.seed.character(bo, 'Bo Alt', 'face'), 'Again', 'y'.repeat(30));
    await wrapGift(fake, anaFace, other, { kind: 'card', card: 'blot', config: {}, how: 'give' });
    /* The first page as the document holds it, with the boxes left for the next page; the older page brings what the boxes hold with it. */
    const page = await fake.logPage(null);
    vi.spyOn(fake, 'logPage').mockImplementation(async (before) => (before === null ? { ...page, gives: [], log: { ...page.log, cards: [], playsOnMine: [], before: '2999-01-01T00:00:00.000Z' } } : page));
    const boot = await fake.boot();
    const doc = await loadLog({ api: fake, signedIn: () => true }, () => Promise.resolve());
    /* On All, where the older page is read by a press and not by the tab itself. */
    renderIn(fake, <LogScreen doc={doc as LogDoc} />, { path: '/log', state: { character: 'all' }, boot, instance: world });
    await userEvent.click(await screen.findByRole('button', { name: 'Show older lines' }));
    await screen.findByText('You wrapped Top Hat in Present For You');
    expect(row('You wrapped Top Hat in Present For You')).toContain('comes back to your wardrobe');
    expect(screen.getByText('You wrapped Blot to give in Present For You')).toBeInTheDocument();
  });
  test('a card given whose box is on an older page: the opener\'s own ledger row stays, plain, and folds when the box row is there', async () => {
    const { fake, anaFace, bo, opener } = setup();
    const wrapped = await wrapGift(fake, anaFace, opener, { kind: 'card', card: 'blot', config: {}, how: 'give' });
    fake.signInAs(bo);
    expect((await must(fake.openGift(wrapped.id))).did).toBe('given');
    /* The first page as the document holds it, with the box's own row left for an older page: the `given` row is on this one, and nothing else says the card came. */
    const page = await fake.logPage(null);
    vi.spyOn(fake, 'logPage').mockResolvedValue({ ...page, log: { ...page.log, playsOnMine: [] } });
    await logOf(fake);
    await waitFor(() => expect(row('You got Blot from a present')).toBeDefined());
    expect(row('You got Blot from a present')).toContain("You opened a present on your post #1 and Blot is in your hand now.");
    expect(rowText().filter((t) => t.includes('Blot'))).toHaveLength(1);
    expect(row('You opened a present from')).toBeUndefined();
  });

  test('a gear given whose box is on an older page: the opener\'s own row says it came, and it folds into the open line when the box row is there', async () => {
    const { fake, anaFace, bo, opener } = setup();
    const wrapped = await wrapGift(fake, anaFace, opener, { kind: 'gear', gear: 'hat' });
    fake.signInAs(bo);
    expect((await must(fake.openGift(wrapped.id))).did).toBe('given');
    const page = await fake.logPage(null);
    const spy = vi.spyOn(fake, 'logPage').mockResolvedValue({ ...page, log: { ...page.log, playsOnMine: [] } });
    await logOf(fake);
    await waitFor(() => expect(row('You got Top Hat from a present')).toBeDefined());
    expect(row('You got Top Hat from a present')).toContain("You opened a present on your post #1 and Top Hat is in your wardrobe now.");
    expect(rowText().filter((t) => t.includes('Top Hat'))).toHaveLength(1);
    cleanup();
    spy.mockRestore();
    await logOf(fake);
    await waitFor(() => expect(row('You opened a present from')).toBeDefined());
    expect(rowText().filter((t) => t.includes('Top Hat'))).toHaveLength(1);
    expect(row('You got Top Hat from a present')).toBeUndefined();
  });

  test('an admin ending a gear box tells the giver once, in the ended row, and no one else', async () => {
    const { fake, ana, bo, carol, anaFace, opener } = setup();
    const wrapped = await wrapGift(fake, anaFace, opener, { kind: 'gear', gear: 'hat' });
    fake.signInAs(fake.seed.account('boss', { admin: true }));
    expect((await fake.reverseCard(wrapped.id)).ok).toBe(true);
    fake.signInAs(ana);
    await logOf(fake);
    await waitFor(() => expect(row('Your Present For You was ended')).toBeDefined());
    expect(row('Your Present For You was ended')).toContain("Top Hat is back in your wardrobe; the box's cost is not refunded.");
    expect(rowText().filter((t) => t.includes('back in your wardrobe'))).toHaveLength(1);
    expect(row('A present came back')).toBeUndefined();
    for (const other of [bo, carol]) {
      cleanup();
      fake.signInAs(other);
      await logOf(fake);
      await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(0));
      expect(rowText().filter((t) => /came back|Top Hat/u.test(t))).toEqual([]);
    }
  });

  test('an admin ending a gear box whose ended row is not on the page: the plain "A present came back" row stays', async () => {
    const { fake, ana, anaFace, opener } = setup();
    const wrapped = await wrapGift(fake, anaFace, opener, { kind: 'gear', gear: 'hat' });
    fake.signInAs(fake.seed.account('boss', { admin: true }));
    expect((await fake.reverseCard(wrapped.id)).ok).toBe(true);
    fake.signInAs(ana);
    const page = await fake.logPage(null);
    vi.spyOn(fake, 'logPage').mockResolvedValue({ ...page, log: { ...page.log, ended: [] } });
    await logOf(fake);
    await waitFor(() => expect(row('A present came back')).toBeDefined());
    expect(row('A present came back')).toContain("An admin ended your present on Bo Face's post #1, and Top Hat is back in your wardrobe.");
    expect(row('Your Present For You was ended')).toBeUndefined();
  });

  test('a landed open written before it named what was inside: the giver\'s line names the gift from the wrap\'s own read', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = await wrap(fake, anaFace, opener);
    fake.signInAs(bo);
    await must(fake.openGift(wrapped.id));
    fake.signInAs(ana);
    const boxes = await fake.cardEnds([wrapped.id]);
    const open = boxes.find((a) => a.kind === 'open_gift')!;
    const { inside: _inside, ...payload } = open.payload as Record<string, unknown>;
    vi.spyOn(fake, 'cardEnds').mockResolvedValue(boxes.map((a) => (a.id === open.id ? { ...a, payload } : a)));
    await logOf(fake);
    await waitFor(() => expect(screen.getByText(OPENED)).toBeInTheDocument());
    expect(row(OPENED)).toContain("Bo Face opened your present on Bo Face's post #1: Blot landed.");
  });

  /* An admin's end of a box: the giver's "ended" row says what came back and what did not, true of each kind of box (a card to spring, a card to give, a gear). */
  describe('an admin ending a box, the giver\'s ended row', () => {
    const ended = async (gift: Gift) => {
      const { fake, ana, anaFace, opener } = setup();
      const wrapped = await wrapGift(fake, anaFace, opener, gift);
      fake.signInAs(fake.seed.account('boss', { admin: true }));
      expect((await fake.reverseCard(wrapped.id)).ok).toBe(true);
      fake.signInAs(ana);
      await logOf(fake);
      await waitFor(() => expect(row('Your Present For You was ended')).toBeDefined());
      return row('Your Present For You was ended')!;
    };
    test('a spring box: the card is back in the hand, and no cost is refunded', async () => {
      const text = await ended({ kind: 'card', card: 'blot', config: {}, how: 'spring' });
      expect(text).toContain("An admin ended your Present For You on Bo Face's post #1. Blot is back in your hand; the box's cost, and the cost of a Move in it, are not refunded.");
      expect(text).not.toContain('the card are not refunded');
    });
    test('a give box: the card is back in the hand, and the box cost is not refunded', async () => {
      const text = await ended({ kind: 'card', card: 'blot', config: {}, how: 'give' });
      expect(text).toContain("An admin ended your Present For You on Bo Face's post #1. Blot is back in your hand; the box's cost is not refunded.");
    });
    test('a gear box: the gear is back in the wardrobe, and the line never says a card is not refunded', async () => {
      const text = await ended({ kind: 'gear', gear: 'hat' });
      expect(text).toContain("An admin ended your Present For You on Bo Face's post #1. Top Hat is back in your wardrobe; the box's cost is not refunded.");
      expect(text).not.toContain('the card');
    });
  });
});
