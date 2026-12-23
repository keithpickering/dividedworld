/**
 * Acceptance, Task 3: a thread's post under a live rewind draws the picture, the cards as they stood at the point
 * (docs/plans/2026-12-22-time-machine-moments-plan.md). The page is loaded after the rewind landed. The cards are the engine's own test cards.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), ...extra,
});
const instance = {
  ...testInstance,
  cards: [
    rules('mud', 'Mud'), rules('note', 'Note'), rules('hall', 'Hall', { reaches: ['thread'] }), rules('brief', 'Brief', { lasts: { unit: 'minute', count: 10 } }), rules('late', 'Late'), rules('after', 'After'),
    rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
};
const KEYS = instance.cards.map((c) => c.key);

/* Each effect wraps the words in a box that says what it was given, and has a press that saves. */
const probe = (key: string) => function Effect({ children, plays, states, moment, reader, save }: EffectProps) {
  const [said, setSaid] = useState('nothing');
  const id = plays[0]!.id;
  return (
    <div data-kb-wrap={key} data-state={JSON.stringify(states[id]?.state ?? null)} data-moment={moment === null ? 'live' : String(moment.at)} data-reader={`${reader.author}/${reader.caster}`}>
      <button type="button" onClick={() => { void save(id, { washed: 'now' }).then((a) => setSaid(a.ok ? 'saved' : 'refused')); }}>Save {key}</button>
      <output>{key} save: {said}</output>
      {children}
    </div>
  );
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cards: CardUi[] = KEYS.map((key) => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: probe(key) }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.useRealTimers(); vi.restoreAllMocks(); });

/**
 * Ana's post. Before the point: `mud` (saved as "then"), and `brief`, up for ten minutes. The point is the first edit. After it: the mud is saved as
 * "now", `late` is played, the post is edited again and `brief` wears off. Then Bo rewinds, and `after` is played once the rewind is up.
 */
async function world(early?: (seeded: { fake: ReturnType<typeof createFake>; post: string; thread: string; anaFace: string; boFace: string }) => void) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(boFace, post, card, { message: '', ...(card === 'brief' ? { ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() } : {}) });
  const save = async (card: string, washed: string) => { fake.signInAs(ana); expect(await fake.saveEffect(card, anaFace, { washed })).toMatchObject({ ok: true }); };
  const edit = async (words: string) => { fake.signInAs(ana); expect((await fake.edit(post, anaFace, words)).ok).toBe(true); return (await fake.history(post)).at(-1)!; };
  wait(1);
  const mud = play('mud');
  const brief = play('brief');
  await save(mud, 'then');
  early?.({ fake, post, thread, anaFace, boFace });
  wait(2);
  const point = await edit('The second words.');
  wait(1);
  await save(mud, 'now');
  const late = play('late');
  wait(1);
  await edit('The third words.');
  wait(10);
  fake.signInAs(bo);
  const played = await fake.playCard('clock', boFace, post, { to: point.id }, '');
  if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
  wait(1);
  const after = play('after');
  return { fake, thread, post, ana, bo, cy, boss, anaFace, boFace, cyFace, mud, brief, late, after, clock: played.value.id, point: Date.parse(point.createdAt), briefEnds: new Date(Date.parse((await fake.act(brief))!.payload.ends as string)) };
}
type World = Awaited<ReturnType<typeof world>>;

async function open(w: World, account: string = w.cy) {
  w.fake.signInAs(account);
  const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
  return doc;
}
const post1 = () => screen.findByRole('article', { name: /^Post 1 /u });
const box = (el: HTMLElement, key: string) => el.querySelector<HTMLElement>(`[data-kb-wrap="${key}"]`);
const wraps = (el: HTMLElement) => [...el.querySelectorAll('[data-kb-wrap]')].map((w) => w.getAttribute('data-kb-wrap')).sort();
const markNames = (el: HTMLElement) => within(el).queryAllByRole('button', { name: /cards on this post\.$/u }).map((m) => m.getAttribute('aria-label')!.replace(/,.*$/u, '')).sort();
/** The post once the picture is drawn: the card that wore off is in it, standing in a moment. */
async function pictured() {
  const post = await post1();
  await waitFor(() => expect(box(post, 'brief')?.getAttribute('data-moment')).toMatch(/^\d+$/u));
  return post;
}
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });

describe('a post under a live rewind with a picture', () => {
  test('draws each card of the picture in the state it stood in: one cleaned since is uncleaned, one worn off since is there', async () => {
    const w = await world();
    await open(w);
    const post = await pictured();
    expect(post).toHaveTextContent('The second words.');
    expect(wraps(post)).toEqual(['after', 'brief', 'clock', 'mud']);
    expect(box(post, 'mud')).toHaveAttribute('data-state', JSON.stringify({ washed: 'then' }));
    expect(box(post, 'late')).toBeNull();
  });

  test.each(['ana', 'bo', 'cy'] as const)('gives the picture’s effects the moment of the point and no reader, for %s too', async (who) => {
    const w = await world();
    await open(w, w[who]);
    const post = await pictured();
    for (const key of ['mud', 'brief']) {
      expect(box(post, key)).toHaveAttribute('data-moment', String(w.point));
      expect(box(post, key)).toHaveAttribute('data-reader', 'false/false');
    }
  });

  test('a save from a card of the picture is refused and sends nothing', async () => {
    const w = await world();
    await open(w, w.ana);
    const post = await pictured();
    const save = vi.spyOn(w.fake, 'saveEffect');
    await userEvent.click(within(post).getByRole('button', { name: 'Save mud' }));
    expect(await within(post).findByText('mud save: refused')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect((await w.fake.effectStates([w.mud]))[w.mud]?.state).toEqual({ washed: 'now' });
  });

  test('draws the rewind’s own effect around the picture, and a card played after it, both live', async () => {
    const w = await world();
    await open(w);
    const post = await pictured();
    for (const key of ['clock', 'after']) {
      expect(box(post, key)).toHaveAttribute('data-moment', 'live');
      for (const inner of ['mud', 'brief']) expect(box(post, key)).toContainElement(box(post, inner));
    }
  });

  test('marks the picture’s cards, the rewind’s and the one played after it, and no other', async () => {
    const w = await world();
    await open(w);
    const post = await pictured();
    await waitFor(() => expect(markNames(post)).toEqual(['After', 'Brief', 'Clock', 'Mud']));
  });

  test('a mark counts what is drawn: two worn-off plays of a card are two, and one played after the point is not counted', async () => {
    const w = await world();
    /* A second `brief` from before the point, and a `mud` from between the point and the rewind. */
    w.fake.seed.card(w.boFace, w.post, 'brief', { message: '', at: w.point - MINUTE, ends: w.briefEnds.toISOString() });
    w.fake.seed.card(w.boFace, w.post, 'mud', { message: '', at: w.point + MINUTE });
    /* The picture was taken as the rewind landed, so it is taken again. */
    w.fake.signInAs(w.bo);
    w.fake.seed.cardEnd(w.clock);
    const played = await w.fake.playCard('clock', w.boFace, w.post, { to: (await w.fake.history(w.post))[1]!.id }, '');
    expect(played.ok).toBe(true);
    await open(w);
    const post = await pictured();
    await waitFor(() => expect(within(post).getByRole('button', { name: /^Brief, /u })).toHaveTextContent('×2'));
    expect(within(post).getByRole('button', { name: /^Mud, /u })).not.toHaveTextContent('×2');
  });

  test('the ORIGIN box of a thread spun from the post draws the same words and the same picture', async () => {
    const w = await world();
    w.fake.signInAs(w.cy);
    const spun = await w.fake.spin(w.post, w.cyFace, 'Spun off', 'Over here.');
    if (!spun.ok) throw new Error(spun.error);
    const thread = spun.value.thread.id;
    const doc = (await w.fake.threadPage(thread, {}, 20, KEYS))!;
    renderIn(w.fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards });
    const post = await pictured();
    expect(post).toHaveTextContent('The second words.');
    expect(post).not.toHaveTextContent('The third words.');
    expect(box(post, 'mud')).toHaveAttribute('data-state', JSON.stringify({ washed: 'then' }));
    expect(box(post, 'mud')).toHaveAttribute('data-moment', String(w.point));
    expect(box(post, 'brief')).toHaveAttribute('data-reader', 'false/false');
    expect(box(post, 'clock')).toHaveAttribute('data-moment', 'live');
    expect(box(post, 'late')).toBeNull();
  });

  test('lets a reader react, and shows the totals as they are now', async () => {
    const w = await world();
    w.fake.seed.react(w.bo, w.boFace, w.post, 'fire');
    await open(w);
    const post = await pictured();
    expect(within(post).getByRole('list', { name: 'Reactions' })).toHaveTextContent('1');
    expect(await within(post).findByRole('button', { name: 'React' })).toBeEnabled();
  });

  test('a card back and a thread’s card played before the point are drawn and marked as today [holds]', async () => {
    const w = await world(({ fake, post, thread, anaFace, boFace }) => {
      fake.seed.set(anaFace, post, 'note');
      fake.seed.reach(boFace, 'thread', thread, 'hall', { message: '' });
    });
    await open(w);
    const post = await post1();
    await waitFor(() => expect(box(post, 'hall')).toHaveAttribute('data-moment', 'live'));
    expect(post).toHaveTextContent('The second words.');
    await waitFor(() => expect(within(post).getByRole('button', { name: /face down.*cards on this post\.$/iu })).toBeInTheDocument());
  });

  test('“Return to present” draws each card as with no rewind, with what is saved now', async () => {
    const w = await world();
    await open(w);
    const post = await pictured();
    await userEvent.click(within(post).getByRole('button', { name: /^Clock, /u }));
    await userEvent.click(await within(lens()).findByRole('button', { name: 'Return to present' }));
    await waitFor(() => expect(post).toHaveTextContent('The third words.'));
    /* As with no rewind: a card that has worn off may still be handed to its effect. */
    await waitFor(() => expect(wraps(post)).toEqual(expect.arrayContaining(['after', 'late', 'mud'])));
    expect(box(post, 'mud')).toHaveAttribute('data-state', JSON.stringify({ washed: 'now' }));
    for (const el of post.querySelectorAll('[data-kb-wrap]')) expect(el).toHaveAttribute('data-moment', 'live');
  });

  test('at the rewind’s end, with no read, the post draws as it would have with no rewind', async () => {
    const w = await world();
    vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
    await open(w);
    const post = await pictured();
    const read = vi.spyOn(w.fake, 'rewindView');
    await act(async () => { w.fake.clock.advance(31 * MINUTE); await vi.advanceTimersByTimeAsync(31 * MINUTE); });
    await waitFor(() => expect(post).toHaveTextContent('The third words.'));
    expect(wraps(post)).toEqual(expect.arrayContaining(['after', 'late', 'mud']));
    expect(box(post, 'mud')).toHaveAttribute('data-state', JSON.stringify({ washed: 'now' }));
    for (const el of post.querySelectorAll('[data-kb-wrap]')) expect(el).toHaveAttribute('data-moment', 'live');
    expect(read).not.toHaveBeenCalled();
  });

  test('in the Lens a play the rewind shows again says when it ended, with no React and no end button', async () => {
    const w = await world();
    await open(w, w.boss);
    const post = await pictured();
    await userEvent.click(await within(post).findByRole('button', { name: /^Brief, /u }));
    const line = await within(lens()).findByText(`Ended ${w.briefEnds.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/\s+/gu, ' ')}. The rewind is showing it as it was.`);
    expect(line).toHaveTextContent(w.briefEnds.toLocaleString('en-US', { month: 'short', day: 'numeric' }));
    expect(line).toHaveTextContent(w.briefEnds.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/gu, ' '));
    const row = within(line.closest('li')!);
    expect(row.queryByRole('button', { name: 'React' })).toBeNull();
    expect(row.queryByRole('button', { name: 'End this card' })).toBeNull();
    /* A play of the picture that is still in force keeps its usual row. */
    await userEvent.click(within(post).getByRole('button', { name: /^Mud, /u }));
    expect(await within(lens()).findByRole('button', { name: 'End this card' })).toBeInTheDocument();
    expect(within(lens()).queryByText(/The rewind is showing it as it was\./u)).toBeNull();
  });

  test('a picture with no card in it draws the old words under the rewind’s own effect [holds]', async () => {
    const fake = createFake({ instance });
    const ana = fake.seed.account('ana');
    const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
    const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
    fake.seed.cards(ana, { clock: 1 });
    fake.signInAs(ana);
    fake.clock.advance(3 * MINUTE);
    expect((await fake.edit(post, anaFace, 'The second words.')).ok).toBe(true);
    expect((await fake.playCard('clock', anaFace, post, { to: post }, '')).ok).toBe(true);
    const doc = (await fake.threadPage(thread, {}, 20, KEYS))!;
    renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards });
    const shown = await post1();
    await waitFor(() => expect(wraps(shown)).toEqual(['clock']));
    expect(shown).toHaveTextContent('The first words.');
  });

  test('a rewind with no picture draws as before [holds]', async () => {
    const w = await world();
    w.fake.signInAs(w.cy);
    const read = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
    const doc = { ...read, rewinds: read.rewinds.map((r) => ({ ...r, picture: null, standIn: null })) };
    renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
    const post = await post1();
    /* As before this plan: the plays up at the point, live, with what is saved now; a card that has worn off is still handed to its effect. */
    await waitFor(() => expect(wraps(post)).toEqual(['after', 'brief', 'clock', 'mud']));
    expect(post).toHaveTextContent('The second words.');
    expect(box(post, 'mud')).toHaveAttribute('data-state', JSON.stringify({ washed: 'now' }));
    expect(box(post, 'mud')).toHaveAttribute('data-moment', 'live');
  });
});
