/**
 * A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 1, spec 1, 2, 4, 6, 8, 9 and 10 in the fake).
 */
import { describe, expect, test } from 'vitest';
import { buildWorld, testInstance } from '../test-world.tsx';
import type { TrophyItem } from './api.ts';
import type { Fake } from './fake.ts';

const belted: typeof testInstance = {
  ...testInstance,
  trophies: { kinds: [...testInstance.trophies.kinds, { key: 'belt', name: 'Test Belt', belt: true, line: 'One at a time.' }], seasonPlaces: ['p1', 'p2', 'p3'], boss: ['belt'], demandMet: 'met' },
};

const day = (d: number) => Date.UTC(2026, 9, d, 12);

function world() {
  const fake = buildWorld(undefined, belted);
  const ann = fake.seed.account('ann');
  const a = fake.seed.character(ann, 'Ann', 'face');
  const b = fake.seed.character(fake.seed.account('bob'), 'Bob', 'heel');
  const c = fake.seed.character(fake.seed.account('cam'), 'Cam', 'face');
  const admin = fake.seed.account('boss', { admin: true });
  fake.signInAs(ann);
  return { fake, ann, admin, a, b, c };
}

async function item(fake: Fake, character: string, award: string): Promise<TrophyItem> {
  const found = (await fake.trophies(character)).awards.find((t) => t.award === award);
  expect(found, 'setup: the award is in the character\'s trophies').toBeDefined();
  return found!;
}
const shelf = async (fake: Fake, character: string) => (await fake.characters([character]))[0]!.trophies.map((t) => t.award);

async function takeBack(w: ReturnType<typeof world>, award: string) {
  w.fake.signInAs(w.admin);
  expect((await w.fake.reverseAward(award)).ok).toBe(true);
  w.fake.signInAs(w.ann);
}

describe('a reign\'s end in the fake', () => {
  test('a held belt has ended null, then ends at the next award of it, as the lineage says; a trophy that is no belt has ended null throughout', async () => {
    const { fake, a, b } = world();
    const first = fake.seed.award(a, 'belt', { at: day(18) });
    const pet = fake.seed.award(a, 'p1', { at: day(19) });
    expect(await item(fake, a, first)).toMatchObject({ ended: null, held: true });
    expect(await item(fake, a, pet)).toHaveProperty('ended', null);
    const next = fake.seed.award(b, 'belt', { at: day(24) });
    fake.seed.award(b, 'p1', { at: day(25) });
    const lost = await item(fake, a, first);
    const lineage = await fake.beltLineage('belt');
    if (!lineage.ok) throw new Error('setup: the lineage is read');
    expect(lost.ended).toBe((await item(fake, b, next)).at);
    expect(lost.ended).toBe(lineage.value.reigns.find((r) => r.award === first)!.ended);
    expect(lost.held).toBe(false);
    expect(await item(fake, b, next)).toHaveProperty('ended', null);
    expect(await item(fake, a, pet)).toHaveProperty('ended', null);
  });

  test('A, B, A in turn: the first reign of A ends at B\'s award and the second has no end', async () => {
    const { fake, a, b } = world();
    const first = fake.seed.award(a, 'belt', { at: day(18) });
    const between = fake.seed.award(b, 'belt', { at: day(20) });
    const second = fake.seed.award(a, 'belt', { at: day(24) });
    expect((await item(fake, a, first)).ended).toBe((await item(fake, b, between)).at);
    expect(await item(fake, a, second)).toMatchObject({ ended: null, held: true });
  });

  test('after the next award is taken back, with none later, the reign has no end again', async () => {
    const w = world();
    const first = w.fake.seed.award(w.a, 'belt', { at: day(18) });
    const next = w.fake.seed.award(w.b, 'belt', { at: day(24) });
    expect((await item(w.fake, w.a, first)).ended).toBe((await item(w.fake, w.b, next)).at);
    await takeBack(w, next);
    expect(await item(w.fake, w.a, first)).toMatchObject({ ended: null, held: true });
  });

  test('after the next award is taken back, the reign ends at the award after it', async () => {
    const w = world();
    const first = w.fake.seed.award(w.a, 'belt', { at: day(18) });
    const next = w.fake.seed.award(w.b, 'belt', { at: day(20) });
    const last = w.fake.seed.award(w.c, 'belt', { at: day(24) });
    await takeBack(w, next);
    expect((await item(w.fake, w.a, first)).ended).toBe((await item(w.fake, w.c, last)).at);
  });
});

describe('the words of an award of a belt', () => {
  test('a lost award given with no words has none', async () => {
    const { fake, a, b } = world();
    const first = fake.seed.award(a, 'belt', { at: day(18) });
    fake.seed.award(b, 'belt', { at: day(24) });
    expect((await item(fake, a, first)).line).toBeNull();
  });

  test('[holds] a lost award keeps its own words, and a held one with none has the kind\'s', async () => {
    const { fake, a, b } = world();
    const first = fake.seed.award(a, 'belt', { at: day(18), line: 'For the longest feud.' });
    const next = fake.seed.award(b, 'belt', { at: day(24) });
    expect((await item(fake, a, first)).line).toBe('For the longest feud.');
    expect((await item(fake, b, next)).line).toBe('One at a time.');
  });
});

/** A character with a held belt and a pet after it saved, in that order. */
async function chosen() {
  const w = world();
  const belt = w.fake.seed.award(w.a, 'belt', { at: day(18) });
  const pet = w.fake.seed.award(w.a, 'p1', { at: day(19) });
  const answer = await w.fake.showTrophies(w.a, [belt, pet]);
  expect(answer.ok, 'setup: a held belt is taken').toBe(true);
  return { ...w, belt, pet };
}

describe('a saved choice of a belt since lost', () => {
  test('[holds] a held belt is taken into the choice and is on the character', async () => {
    const { fake, a, belt, pet } = await chosen();
    expect(await shelf(fake, a)).toEqual([belt, pet]);
  });

  test('once lost, the belt is off the character and not shown, and the pet stays', async () => {
    const { fake, a, b, belt, pet } = await chosen();
    fake.seed.award(b, 'belt', { at: day(24) });
    expect(await shelf(fake, a)).toEqual([pet]);
    expect((await item(fake, a, belt)).shown).toBe(false);
    expect((await item(fake, a, pet)).shown).toBe(true);
  });

  test('[holds] after the next award is taken back the belt is on the character again, held and shown', async () => {
    const w = await chosen();
    const next = w.fake.seed.award(w.b, 'belt', { at: day(24) });
    await takeBack(w, next);
    expect(await shelf(w.fake, w.a)).toEqual([w.belt, w.pet]);
    expect(await item(w.fake, w.a, w.belt)).toMatchObject({ held: true, shown: true });
  });

  test('a lost belt is refused, and the saved choice stays', async () => {
    const { fake, a, b } = world();
    const belt = fake.seed.award(a, 'belt', { at: day(18) });
    const pet = fake.seed.award(a, 'p1', { at: day(19) });
    expect((await fake.showTrophies(a, [pet])).ok).toBe(true);
    fake.seed.award(b, 'belt', { at: day(24) });
    expect(await fake.showTrophies(a, [belt])).toMatchObject({ ok: false, error: 'a belt is shown only while it is held' });
    expect((await item(fake, a, pet)).shown).toBe(true);
  });

  test('[holds] a lost belt that was also taken back is refused as taken back', async () => {
    const w = world();
    const belt = w.fake.seed.award(w.a, 'belt', { at: day(18) });
    w.fake.seed.award(w.b, 'belt', { at: day(24) });
    await takeBack(w, belt);
    expect(await w.fake.showTrophies(w.a, [belt])).toMatchObject({ ok: false, error: 'that trophy has been taken back' });
  });
});
