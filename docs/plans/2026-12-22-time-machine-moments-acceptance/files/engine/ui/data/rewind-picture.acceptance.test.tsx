/**
 * Acceptance, Task 2: the fake answers `rewindPoints` and a rewind's picture as the server does for the same history, and takes a rewind to a
 * landing (docs/plans/2026-12-22-time-machine-moments-plan.md, Tasks 1 and 2). The cards are the engine's own test cards, never an instance's.
 */
import { describe, expect, test } from 'vitest';
import { testInstance } from '../test-world.tsx';
import { createFake } from './fake.ts';

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
const rules = (key: string, extra: Partial<Rules> = {}): Rules => ({
  key, name: key, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), ...extra,
});
const instance = {
  ...testInstance,
  anonymous: { name: 'Nobody', tagline: '' },
  cards: [
    rules('note'),
    rules('brief', { lasts: { unit: 'minute', count: 10 } }),
    rules('wide', { reaches: ['thread'], lasts: { unit: 'day', count: 1 } }),
    rules('mask', { rarity: 'rare', lasts: { unit: 'minute', count: 10 }, veil: 'author' }),
    rules('clock', { rarity: 'rare', lasts: { unit: 'day', count: 1 }, rewind: { upTo: 'rare' } }),
  ],
};

const PICK = 'pick a point from this post\'s History';
const IN_GRACE = 'that version was saved in the edit grace window, so it is part of the post as first posted';
const SAME = 'this post shows the same at that point as it does now';

function world() {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 20, mask: 2 });
  fake.signInAs(bo);
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  /* A seeded play ends only where it is told when; `brief` is up for ten minutes, as its rules say. */
  const play = (card: string, options?: Parameters<typeof fake.seed.card>[3]) => fake.seed.card(boFace, post, card, { message: '', ...(card === 'brief' ? { ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() } : {}), ...options });
  const edit = async (words: string): Promise<string> => {
    fake.signInAs(ana);
    const done = await fake.edit(post, anaFace, words);
    expect(done.ok).toBe(true);
    fake.signInAs(bo);
    return (await fake.history(post)).at(-1)!.id;
  };
  const save = async (card: string, state: Record<string, unknown>): Promise<void> => {
    fake.signInAs(ana);
    const done = await fake.saveEffect(card, anaFace, state);
    expect(done).toMatchObject({ ok: true });
    fake.signInAs(bo);
  };
  const rewindTo = (to: string) => fake.playCard('clock', boFace, post, { to }, '');
  /** Play the rewind and read its view: its picture's layers as [play id, saved state]. */
  const rewound = async (to: string) => {
    const done = await rewindTo(to);
    if (!done.ok) throw new Error(`the rewind was refused: ${done.error}`);
    const view = (await fake.rewindView(done.value.id))!;
    return { id: done.value.id, view };
  };
  const createdAt = async (id: string) => (await fake.act(id))!.createdAt;
  const moments = async () => (await fake.rewindPoints(post)).map((m) => m.act);
  return { fake, ana, bo, boss, anaFace, boFace, thread, post, wait, play, edit, save, rewindTo, rewound, createdAt, moments };
}
const layersOf = (view: { picture?: { layers: readonly { act: { id: string }; state: { state: unknown } | null }[] } | null }) =>
  view.picture?.layers.map((l) => [l.act.id, l.state?.state ?? null]) ?? null;

describe('rewindPoints', () => {
  test('answers the moments oldest first: the post as first posted, each landing with its card, and each edit', async () => {
    const w = world();
    const posted = await w.createdAt(w.post);
    w.wait(3);
    const a = w.play('brief');
    w.wait(2);
    const e = await w.edit('The second words.');
    w.wait(2);
    const b = w.play('note');
    w.wait(20);
    expect(await w.fake.rewindPoints(w.post)).toEqual([
      { act: w.post, at: new Date(Date.parse(posted) + 2 * MINUTE).toISOString(), kind: 'first', card: null },
      { act: a, at: await w.createdAt(a), kind: 'play', card: 'brief' },
      { act: e, at: await w.createdAt(e), kind: 'edit', card: null },
      { act: b, at: await w.createdAt(b), kind: 'play', card: 'note' },
    ]);
  });

  test('a landing is offered once its card has worn off', async () => {
    const w = world();
    w.wait(5);
    const a = w.play('brief');
    w.wait(1);
    expect(await w.moments()).toEqual([w.post]);
    w.wait(20);
    expect(await w.moments()).toEqual([a]);
  });

  test('a landing is offered once what its card draws has changed since', async () => {
    const w = world();
    w.wait(5);
    const a = w.play('note');
    w.wait(1);
    expect(await w.moments()).toEqual([w.post]);
    await w.save(a, { v: 1 });
    expect(await w.moments()).toEqual([w.post, a]);
  });

  test('a caught, instant, admin-ended, thread-wide or rewinding card, and a back set or sprung, are never moments', async () => {
    const w = world();
    w.wait(3);
    const real = w.play('note');
    w.wait(1);
    const caught = w.play('note', { caught: 'a-set' });
    const instant = w.play('note', { instant: true });
    const pulled = w.play('note');
    w.fake.seed.cardEnd(pulled);
    const wide = w.fake.seed.reach(w.boFace, 'thread', w.thread, 'wide', { message: '' });
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.edit('The third words.');
    w.wait(1);
    const before = await w.moments();
    expect(before).toEqual([w.post, real, e]);
    const back = w.fake.seed.set(w.anaFace, w.post, 'note');
    expect(await w.moments()).toEqual(before);
    w.wait(1);
    const spring = w.fake.seed.spring(back);
    w.wait(1);
    const rewind = await w.rewindTo(e);
    expect(rewind.ok).toBe(true);
    w.wait(1);
    const after = await w.moments();
    expect(after).toContain(real);
    for (const id of [caught, instant, pulled, wide, back, spring, rewind.ok ? rewind.value.id : '']) expect(after).not.toContain(id);
  });

  test('keeps the newest 100 where more are offered, and a moment left out by the cap can still be rewound to', async () => {
    const w = world();
    const plays: string[] = [];
    w.wait(3);
    for (let i = 0; i < 102; i++) {
      plays.push(w.play('brief'));
      w.wait(1);
    }
    w.wait(20);
    expect(await w.moments()).toEqual(plays.slice(2));
    expect(await w.rewindTo(plays[0]!)).toMatchObject({ ok: true });
  });
});

describe('a rewind to a moment', () => {
  test('takes a landing’s play: the view is at its time, with the words saved by then', async () => {
    const w = world();
    w.wait(3);
    await w.edit('The second words.');
    w.wait(1);
    const a = w.play('brief');
    w.wait(1);
    await w.edit('The third words.');
    const { view } = await w.rewound(a);
    expect(view.at).toBe(await w.createdAt(a));
    expect(view.version.currentPayload.body).toBe('The second words.');
  });

  test('refuses in three sentences: no version or eligible play of the post, an edit inside the grace, and a moment that shows the same', async () => {
    const w = world();
    w.wait(1);
    const quick = await w.edit('Quick fix.');
    w.wait(5);
    const wide = w.fake.seed.reach(w.boFace, 'thread', w.thread, 'wide', { message: '' });
    w.wait(1);
    const last = w.play('note');
    w.wait(1);
    const other = w.fake.seed.post(w.thread, w.boFace, 'Another post.');
    expect(await w.rewindTo(wide)).toMatchObject({ ok: false, error: PICK });
    expect(await w.rewindTo(other)).toMatchObject({ ok: false, error: PICK });
    expect(await w.rewindTo(quick)).toMatchObject({ ok: false, error: IN_GRACE });
    expect(await w.rewindTo(last)).toMatchObject({ ok: false, error: SAME });
    await w.save(last, { v: 1 });
    expect(await w.rewindTo(last)).toMatchObject({ ok: true });
  });
});

describe('the picture', () => {
  test('holds the eligible plays up at the point, each with its newest state saved by then, and is the rewind’s own version and time', async () => {
    const w = world();
    w.wait(3);
    const gone = w.play('brief');
    w.wait(15);
    const kept = w.play('note');
    await w.save(kept, { v: 1 });
    w.wait(1);
    const worn = w.play('brief');
    w.wait(1);
    await w.save(kept, { v: 2 });
    const pulled = w.play('note');
    w.fake.seed.cardEnd(pulled);
    const caught = w.play('note', { caught: 'a-set' });
    const wide = w.fake.seed.reach(w.boFace, 'thread', w.thread, 'wide', { message: '' });
    const back = w.fake.seed.set(w.anaFace, w.post, 'note');
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.save(kept, { v: 3 });
    w.wait(1);
    const late = w.play('note');
    w.wait(20);
    const { view } = await w.rewound(e);
    expect(layersOf(view)).toEqual([[kept, { v: 2 }], [worn, null]]);
    expect(view.picture).toMatchObject({ version: view.version, at: view.at, above: [], recorded: true });
    expect(view.picture!.layers.map((l) => l.act)).toEqual([await w.fake.act(kept), await w.fake.act(worn)]);
    expect(view.standIn).toBeNull();
    for (const id of [gone, pulled, caught, wide, back, late]) expect(view.picture!.layers.map((l) => l.act.id)).not.toContain(id);
  });

  test('keeps a state saved over after a later card landed', async () => {
    const w = world();
    w.wait(3);
    const a = w.play('note');
    w.wait(1);
    await w.save(a, { v: 1 });
    w.wait(1);
    const b = w.play('note');
    w.wait(1);
    await w.save(a, { v: 2 });
    const { view } = await w.rewound(b);
    expect(layersOf(view)).toEqual([[a, { v: 1 }], [b, null]]);
  });

  test('has neither a state nor a save time for a card nothing was saved on by the point', async () => {
    const w = world();
    w.wait(3);
    const a = w.play('note');
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.save(a, { v: 1 });
    const { view } = await w.rewound(e);
    expect(view.picture?.layers.map((l) => l.state)).toEqual([null]);
  });

  test('orders the plays by played time, then by id', async () => {
    const w = world();
    w.wait(3);
    const t = w.fake.clock.now();
    const b = w.play('note', { at: t, id: 'bbbbbbbb-0000-4000-8000-000000000000' });
    const a = w.play('note', { at: t, id: 'aaaaaaaa-0000-4000-8000-000000000000' });
    const older = w.play('note', { at: t - MINUTE, id: 'cccccccc-0000-4000-8000-000000000000' });
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.edit('The third words.');
    const { view } = await w.rewound(e);
    expect(layersOf(view)?.map(([id]) => id)).toEqual([older, a, b]);
  });

  test('is fixed as the rewind lands: a save after changes the saved state and not the picture, and the rewind writes no state', async () => {
    const w = world();
    w.wait(3);
    const a = w.play('note');
    await w.save(a, { v: 1 });
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.edit('The third words.');
    const before = await w.fake.effectStates([a]);
    const { id, view } = await w.rewound(e);
    expect(await w.fake.effectStates([a])).toEqual(before);
    w.wait(1);
    await w.save(a, { v: 9 });
    expect((await w.fake.effectStates([a]))[a]?.state).toEqual({ v: 9 });
    expect(layersOf((await w.fake.rewindView(id))!)).toEqual([[a, { v: 1 }]]);
    expect(view.picture?.layers[0]?.state?.savedAt).toBe(before[a]!.savedAt);
  });

  test('loses a play an admin ends after the rewind landed', async () => {
    const w = world();
    w.wait(3);
    const a = w.play('note');
    const b = w.play('note');
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.edit('The third words.');
    const { id, view } = await w.rewound(e);
    expect(layersOf(view)?.map(([x]) => x).sort()).toEqual([a, b].sort());
    w.wait(1);
    w.fake.seed.cardEnd(a);
    expect(layersOf((await w.fake.rewindView(id))!)?.map(([x]) => x)).toEqual([b]);
  });

  test('names the anonymous stand-in where it holds a card with an author veil, after the veil has ended too', async () => {
    const w = world();
    w.wait(3);
    const veil = await w.fake.playCard('mask', w.boFace, w.post, {}, '');
    expect(veil.ok).toBe(true);
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.edit('The third words.');
    w.wait(20);
    const { view } = await w.rewound(e);
    expect(view.standIn).toEqual(expect.any(String));
    expect(await w.fake.characters([view.standIn!])).toMatchObject([{ name: 'Nobody' }]);
  });

  test('comes with the thread’s page as the rewind’s view has it', async () => {
    const w = world();
    w.wait(3);
    w.play('note');
    w.wait(1);
    const e = await w.edit('The second words.');
    w.wait(1);
    await w.edit('The third words.');
    const { view } = await w.rewound(e);
    expect(view.picture?.layers).toHaveLength(1);
    const page = await w.fake.threadPage(w.thread, {}, 20, ['note', 'clock']);
    expect(page!.rewinds).toEqual([view]);
  });
});
