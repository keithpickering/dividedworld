/**
 * Acceptance tests for Task 2 of the move announcement voice plan: a machine move's sentence names what the slot sells and its price, read with `moveSlots`, and a nominee is named by name.
 * Written from the Spec before the code.
 */
import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { MoveSentence } from './MoveSentence.tsx';

beforeEach(() => localStorage.clear());

/** The test instance's machine sells one card, Whoops!, at 1.00. */
async function machineWorld() {
  const fake = buildWorld();
  fake.seed.staff('director', 'The Director', 'boss');
  const admin = fake.seed.account('slot-admin', { admin: true });
  fake.signInAs(admin);
  const slot = (await fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!.id;
  return { fake, slot };
}
const machineMove = (fake: Fake, kind: string, params: Record<string, unknown>) => fake.seed.move('director', { board: '', name: '', lasting: { kind, params } });
const said = (h: HTMLElement) => h.textContent?.replace(/\s+/gu, ' ').trim();
const settle = () => new Promise((resolve) => { setTimeout(resolve, 50); });

describe('the fake\'s moveSlots', () => {
  test('a flash sale answers what the slot sells and the price it was, keyed by the Act', async () => {
    const { fake, slot } = await machineWorld();
    const act = machineMove(fake, 'flashSale', { slot, hours: 24 });
    expect((await fake.moveSlots([{ act, slot }]))[act]).toEqual({ card: 'whoops', pack: null, was: 100, price: 100 });
  });

  test('a reprice answers the price it was and the price it became', async () => {
    const { fake, slot } = await machineWorld();
    const act = machineMove(fake, 'repriceSlot', { slot, percent: 50 });
    expect((await fake.moveSlots([{ act, slot }]))[act]).toEqual({ card: 'whoops', pack: null, was: 100, price: 50 });
  });

  test('a slot asked for by itself answers an admin with no prices, keyed by the slot', async () => {
    const { fake, slot } = await machineWorld();
    expect((await fake.moveSlots([{ act: null, slot }]))[slot]).toEqual({ card: 'whoops', pack: null, was: null, price: null });
  });

  test('[holds] a slot asked for by itself answers anyone else with no entry', async () => {
    const { fake, slot } = await machineWorld();
    fake.signInAs(fake.seed.account('slot-other'));
    expect(await fake.moveSlots([{ act: null, slot }])).toEqual({});
  });
});

describe('a machine move\'s sentence', () => {
  test('a landed flash sale comes to name the card and its price', async () => {
    const { fake, slot } = await machineWorld();
    const act = machineMove(fake, 'flashSale', { slot, hours: 24 });
    const view = renderIn(fake, <MoveSentence kind="flashSale" params={{ slot, hours: 24 }} boards={[]} tense="done" act={act} />);
    await waitFor(() => expect(said(view.container)).toBe('Opened a flash sale on Whoops! at 1.00 orbs for 24 hours'));
  });

  test('a waiting move asks by the slot, and names it with no price', async () => {
    const { fake, slot } = await machineWorld();
    const view = renderIn(fake, <MoveSentence kind="flashSale" params={{ slot, hours: 24 }} boards={[]} tense="plan" />);
    await waitFor(() => expect(said(view.container)).toBe('Open a flash sale on Whoops! for 24 hours'));
  });

  test('a slot that sells a pack is named by the pack\'s name', async () => {
    /* A machine that also sells a pack at 3.00; the pack's name is the one the instance's screens draw it by (`ui.packs`). */
    const instance = { ...testInstance, packs: [{ key: 'booster', contents: ['whoops'] }], machine: [...testInstance.machine, { item: { pack: 'booster' }, availability: 'onSale' as const, price: 300 }] };
    const fake = buildWorld(undefined, instance);
    fake.seed.staff('director', 'The Director', 'boss');
    fake.signInAs(fake.seed.account('slot-admin', { admin: true }));
    const slot = (await fake.machine()).find((s) => 'pack' in s.item && s.item.pack === 'booster')!.id;
    const act = machineMove(fake, 'repriceSlot', { slot, percent: 50 });
    const packs = { booster: { name: 'Booster' } } as unknown as NonNullable<Parameters<typeof renderIn>[2]>['packs'];
    const view = renderIn(fake, <MoveSentence kind="repriceSlot" params={{ slot, percent: 50 }} boards={[]} tense="done" act={act} />, { instance, packs });
    await waitFor(() => expect(said(view.container)).toBe('Repriced Booster to 50% of its price, from 3.00 to 1.50 orbs'));
  });

  test('two machine moves drawn together are read with one call that carries both', async () => {
    const { fake, slot } = await machineWorld();
    const sale = machineMove(fake, 'flashSale', { slot, hours: 24 });
    const reprice = machineMove(fake, 'repriceSlot', { slot, percent: 50 });
    const spy = vi.spyOn(fake, 'moveSlots');
    renderIn(fake, <>
      <p><MoveSentence kind="flashSale" params={{ slot, hours: 24 }} boards={[]} tense="done" act={sale} /></p>
      <p><MoveSentence kind="repriceSlot" params={{ slot, percent: 50 }} boards={[]} tense="done" act={reprice} /></p>
    </>);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0].map((i) => i.act).sort()).toEqual([sale, reprice].sort());
    expect(spy.mock.calls[0]![0].map((i) => i.slot)).toEqual([slot, slot]);
  });

  test('[holds] a move that is not of the machine reads no slot', async () => {
    const { fake } = await machineWorld();
    const spy = vi.spyOn(fake, 'moveSlots');
    const view = renderIn(fake, <MoveSentence kind="renameBoard" params={{ board: 'b', name: 'Toast Palace' }} boards={[]} tense="done" />);
    await settle();
    expect(said(view.container)).toBe('Renamed a board to Toast Palace');
    expect(spy).not.toHaveBeenCalled();
  });

  test('[holds] when moveSlots is refused the sentence says a slot', async () => {
    const { fake, slot } = await machineWorld();
    const act = machineMove(fake, 'flashSale', { slot, hours: 24 });
    vi.spyOn(fake, 'moveSlots').mockRejectedValue(new Error('refused'));
    const view = renderIn(fake, <MoveSentence kind="flashSale" params={{ slot, hours: 24 }} boards={[]} tense="done" act={act} />);
    await settle();
    expect(said(view.container)).toBe('Opened a flash sale on a slot for 24 hours');
  });
});

describe('the band of a landed nomination in its thread', () => {
  const KEY = 'zz-next-boss';
  async function band(debuted: boolean) {
    const fake = buildWorld();
    fake.seed.staff('director', 'The Director', 'boss');
    fake.seed.staff(KEY, 'Grand Toaster', 'mod', { debuted });
    fake.signInAs(fake.seed.account('slot-player'));
    const act = fake.seed.move('director', { board: '', name: '', lasting: { kind: 'nameSuccessor', params: { boss: KEY } } });
    const thread = (await fake.movesNow([act]))[0]!.thread;
    const view = renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    const found = await waitFor(() => {
      const el = view.container.querySelector<HTMLElement>('[data-kb-move]');
      expect(el).not.toBeNull();
      return el!;
    });
    return found;
  }

  test('a nominee who has debuted is said by name and never by key', async () => {
    const el = await band(true);
    await waitFor(() => expect(said(el)).toContain('Named Grand Toaster as the next Boss'));
    expect(said(el)).not.toContain(KEY);
  });

  test('a nominee who has not debuted is said as a Boss who has not been introduced', async () => {
    const el = await band(false);
    await waitFor(() => expect(said(el)).toContain('Named a Boss who has not been introduced as the next Boss'));
    expect(said(el)).not.toContain(KEY);
    expect(said(el)).not.toContain('Grand Toaster');
  });
});
