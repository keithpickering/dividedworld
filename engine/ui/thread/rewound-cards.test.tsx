/**
 * What a rewind's picture asks of the post's row, its words and its Lens, beyond the acceptance tests (rewound-picture.acceptance.test.tsx): the cards that fold, cover and fill the row, a takeover, a card that writes,
 * one that draws the reactions and one that covers words, each worn off since the point; and the same cards played again after the rewind. The cards are the engine's own test cards.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { stubViewport } from '../cards/cue-view-fake.ts';
import type { Act } from '../data/api.ts';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
type CoverProps = ComponentProps<NonNullable<CardUi['Cover']>>;
const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), lasts: { unit: 'minute', count: 10 }, ...extra,
});
const KEYS = ['bend', 'shade', 'paint', 'hold', 'pen', 'chips', 'mask', 'clock', 'week', 'tale', 'inner', 'outer', 'type', 'wall', 'appeal', 'boon'];
const instance = {
  ...testInstance,
  cards: [
    rules('bend', 'Bend'), rules('shade', 'Shade', { stack: 3 }), rules('paint', 'Paint'), rules('hold', 'Hold'),
    rules('pen', 'Pen', { validateState: (s) => ({ ok: true, value: s }), writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 10, frame: () => ({ prompt: '', stop: [] }) } }),
    rules('chips', 'Chips'), rules('boon', 'Boon', { gimmick: { kind: 'earn', quadrants: ['excitedNegative'], flat: 1 } }), rules('perk', 'Perk'), rules('fall', 'Fall', { discipline: { kind: 'fall' } }), rules('toll', 'Toll', { gimmick: { kind: 'price', flavors: ['pepperoni'], add: 100 } }), rules('mask', 'Mask'), rules('type', 'Type'), rules('tale', 'Tale'), rules('wall', 'Wall', { stack: 1, surface: { limitKey: 'wall.limit', mostLive: 10, coats: { line: 20, most: 40 }, validateDraw: (i) => ({ ok: true, value: { strokes: (i as { strokes: never }).strokes, payload: { box: { w: 60, h: 40 }, groups: [], strokes: (i as { strokes: never }).strokes } } }), validateWash: () => ({ ok: true, value: { cuts: [], payload: {} } }) } }), rules('appeal', 'Appeal', { drive: { lasts: { unit: 'day', count: 7 }, gifts: ['giftSmall'], overhead: 'giftOverhead' } }), ...['inner', 'outer'].map((key) => rules(key, key, { validateState: (s) => ({ ok: true, value: s }), drawsEffect: { cleared: (s) => (s as { clean?: boolean } | null)?.clean === true } })), rules('week', 'Week', { reaches: ['thread'] }),
    rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
  settings: { ...testInstance.settings, cardSettings: { ...testInstance.settings.cardSettings, 'wall.limit': 100 } },
};

const mark = (key: string, p: EffectProps) => ({ 'data-kb-wrap': key, 'data-moment': p.moment === null ? 'live' : String(p.moment.at), 'data-redrawn': String(p.redrawn === true), 'data-handed': p.plays.map((play) => play.handedOut ?? 0).join() });
const Wrap = (key: string) => function Effect(p: EffectProps) { return <div {...mark(key, p)}>{p.children}</div>; };
const Pen = (p: EffectProps) => (
  <div {...mark('pen', p)}>{p.children}{p.plays.map((play) => { const w = p.written.get(play.id); return <span key={play.id} data-kb-tail>{w && 'text' in w ? w.text : ''}</span>; })}</div>
);
/* Says its own words, which its mark and its Lens speak while it is drawn. */
const Tale = (p: EffectProps) => {
  const { show } = p;
  useEffect(() => { show({ state: 'The tale so far', progress: null, controls: [], yours: false, notes: {} }); }, [show]);
  return <div {...mark('tale', p)}>{p.children}</div>;
};
/* Each `drives` the appeal's effect was ever handed. */
const handed = new Set<unknown>();
const Chips = (p: EffectProps) => <div {...mark('chips', p)} data-plays={p.plays.length} data-deck={String(p.reactions !== undefined)}>{p.children}</div>;
/* Covers the whole post's words, and says it is standing. */
const Mask = (p: EffectProps) => {
  const { obscure } = p;
  useEffect(() => { obscure({ at: () => true, version: 1 }); }, [obscure]);
  return <div {...mark('mask', p)}>{p.children}</div>;
};
const Cover = ({ cover, plays, moment, release, released }: CoverProps) => {
  const [answer, setAnswer] = useState('');
  return (
  <div data-testid="cover" data-shut={cover.shut} data-moment={String(moment === true)} data-released={String(released?.has(plays[0]!.id) === true)}>
    <button type="button" onClick={cover.open}>open the curtain</button>
    <button type="button" onClick={() => { void release?.(plays[0]!.id).then((a) => setAnswer(a.ok ? 'let go' : 'kept')); }}>let me go</button>
    <output>{answer}</output>
  </div>
  );
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, Effect: CardUi['Effect'], extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect, ...extra });
/* A wall that says it is near, as a wall on screen does: the live list is read for it from then on. */
let nears = true;
function NearWall(p: EffectProps) {
  const near = nears ? p.surface?.near : undefined;
  useEffect(() => near?.(), [near]);
  return <div {...mark('wall', p)} data-acts={p.surface?.acts?.length ?? 'unread'}>{p.children}</div>;
}
const cards: CardUi[] = [
  ui('bend', Wrap('bend'), { foldsRow: true }), ui('shade', Wrap('shade'), { coversRow: true, Cover }), ui('paint', Wrap('paint'), { fillsRow: true }),
  ui('hold', Wrap('hold'), { takeover: true }), ui('pen', Pen), ui('chips', Chips, { drawsReactions: true }), ui('mask', Mask), ui('type', Wrap('type'), { redraws: true }), ui('tale', Tale), ...['inner', 'outer'].map((key) => ui(key, Wrap(key), { cue: { words: `Clear the ${key}!`, gesture: 'tap' } })), ui('clock', Wrap('clock')), ui('wall', NearWall), ui('appeal', (p: EffectProps) => { handed.add(p.drives); return <div {...mark('appeal', p)}>{p.children}</div>; }),
  /* One that pays and draws, and two that draw nothing: their marks say what they do while they are up. */
  ui('boon', Wrap('boon'), { status: 'Wearing a boon' }), ui('perk', undefined, { status: 'Paid more for votes' }), ui('toll', undefined, { status: 'Charging a toll' }),
  /* One a filing spends, whose words follow what became of it. */
  ui('fall', undefined, { status: (plays) => (plays.length > 0 ? 'Waiting for a filing' : 'Took it') }),
  /* A week on the thread, drawn by the chips' own effect on each post in it. */
  { key: 'week', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'week.', drawnBy: 'chips' },
];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/**
 * Ana's post. Before the point, the cards in `before`, each up for ten minutes (a `hold` and a `clock` of a day), worn off by the time Bo rewinds. After the rewind, the cards in `after`; between the point and the rewind, those in `between`.
 */
type Act_ = (fake: ReturnType<typeof createFake>, old: Record<string, string>, bo: string, boFace: string, post: string) => Promise<void>;
async function world(before: readonly string[], after: readonly string[] = [], upFor = 10, between: readonly string[] = [], beforePoint?: Act_, afterPoint?: Act_) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(boFace, post, card, { message: '', ends: new Date(fake.clock.now() + (card === 'hold' ? 24 * 60 : upFor) * MINUTE).toISOString() });
  const edit = async (words: string) => { fake.signInAs(ana); expect((await fake.edit(post, anaFace, words)).ok).toBe(true); return (await fake.history(post)).at(-1)!; };
  wait(1);
  const old = Object.fromEntries(before.map((c) => [c, play(c)]));
  await beforePoint?.(fake, old, bo, boFace, post);
  wait(3);
  const point = await edit('The second words.');
  if (old.pen !== undefined) fake.seed.text(old.pen, point.id, { text: 'then tail' }, { quiet: true });
  wait(1);
  const third = await edit('The third words.');
  if (old.pen !== undefined) fake.seed.text(old.pen, third.id, { text: 'now tail' }, { quiet: true });
  between.forEach(play);
  await afterPoint?.(fake, old, bo, boFace, post);
  wait(12);
  const rewind = async () => {
    fake.signInAs(bo);
    const played = await fake.playCard('clock', boFace, post, { to: point.id }, '');
    if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
    return played.value.id;
  };
  const clock = await rewind();
  wait(1);
  const later = Object.fromEntries(after.map((c) => [c, play(c)]));
  return { fake, thread, post, ana, bo, cy, boss, anaFace, boFace, old, later, clock, rewind, to: point.id, point: Date.parse(point.createdAt) };
}
type World = Awaited<ReturnType<typeof world>>;

async function open(w: World, account: string = w.cy, change: (doc: NonNullable<Awaited<ReturnType<World['fake']['threadPage']>>>) => NonNullable<Awaited<ReturnType<World['fake']['threadPage']>>> = (d) => d) {
  w.fake.signInAs(account);
  /* The page is read again as the reader joins, so the change is made to every read. */
  const read = w.fake.threadPage.bind(w.fake);
  w.fake.threadPage = async (...asked) => { const page = await read(...asked); return page && change(page); };
  const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
}
const post1 = () => screen.findByRole('article', { name: /^Post 1 /u });
const boxes = (el: HTMLElement, key: string) => [...el.querySelectorAll<HTMLElement>(`[data-kb-wrap="${key}"]`)];
const moments = (el: HTMLElement, key: string) => boxes(el, key).map((b) => b.getAttribute('data-moment') === 'live' ? 'live' : 'then').sort();
const covers = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.kb-row-cover [data-testid="cover"]')];
const present = async (post: HTMLElement) => {
  await userEvent.click(within(post).getByRole('button', { name: /^Clock, /u }));
  await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'Return to present' }));
};

describe('the row of a post under a rewind with a picture', () => {
  test('folds, is covered and is filled by cards worn off since the point', async () => {
    const w = await world(['bend', 'shade', 'paint']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(post.querySelector('.kb-row-layer [data-kb-wrap="paint"]')).not.toBeNull());
    expect(within(post).getByRole('button', { name: /^Show post #/u })).toBeInTheDocument();
    expect(covers(post)).toHaveLength(1);
    expect(covers(post)[0]).toHaveAttribute('data-moment', 'true');
    expect(moments(post, 'paint')).toEqual(['then']);
  });

  test('is neither folded nor covered nor filled by a card played between the point and the rewind (#2385)', async () => {
    const w = await world(['chips'], [], 24 * 60, ['bend', 'shade', 'paint']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'chips')).toEqual(['then']));
    expect(within(post).queryByRole('button', { name: /^Show post #/u })).toBeNull();
    expect(covers(post)).toHaveLength(0);
    expect(boxes(post, 'paint')).toHaveLength(0);
    await present(post);
    await waitFor(() => expect(covers(post)).toHaveLength(1));
    expect(within(post).getByRole('button', { name: /^Show post #/u })).toBeInTheDocument();
  });

  test('a cover in the picture releases nothing; one played after the rewind releases for real', async () => {
    const old = await world(['shade']);
    const release = vi.spyOn(old.fake, 'releaseEffect');
    await open(old);
    await userEvent.click(await within(await post1()).findByRole('button', { name: 'let me go' }));
    expect(await within(await post1()).findByText('kept')).toBeInTheDocument();
    expect(release).not.toHaveBeenCalled();
    cleanup();

    const w = await world([], ['shade', 'bend', 'paint']);
    const real = vi.spyOn(w.fake, 'releaseEffect');
    await open(w);
    const post = await post1();
    await waitFor(() => expect(post.querySelector('.kb-row-layer [data-kb-wrap="paint"]')).not.toBeNull());
    expect(covers(post)[0]).toHaveAttribute('data-moment', 'false');
    await userEvent.click(within(post).getByRole('button', { name: /^Show post #/u }));
    await userEvent.click(within(post).getByRole('button', { name: 'let me go' }));
    await waitFor(() => expect(real).toHaveBeenCalledWith(w.later.shade));
  });

  test('a cover the reader released since is not told so in the picture, and is in the present', async () => {
    const w = await world(['shade'], [], 24 * 60);
    w.fake.signInAs(w.cy);
    expect((await w.fake.releaseEffect(w.old.shade!)).ok).toBe(true);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(covers(post)[0]).toHaveAttribute('data-moment', 'true'));
    expect(covers(post)[0]).toHaveAttribute('data-released', 'false');
    await present(post);
    await waitFor(() => expect(covers(post)[0]).toHaveAttribute('data-moment', 'false'));
    expect(covers(post)[0]).toHaveAttribute('data-released', 'true');
  });

  test('what a reader opened under the rewind is not what they opened in the present', async () => {
    const w = await world(['bend'], ['shade']);
    await open(w);
    const post = await post1();
    await userEvent.click(await within(post).findByRole('button', { name: /^Show post #/u }));
    await userEvent.click(within(post).getByRole('button', { name: 'open the curtain' }));
    await waitFor(() => expect(covers(post)).toHaveLength(0));
    await present(post);
    await waitFor(() => expect(covers(post)).toHaveLength(1));
    expect(within(post).getByRole('button', { name: /^Show post #/u })).toBeInTheDocument();
  });
});

describe('the other cards of a picture', () => {
  test('a takeover still in force at the point wraps the post live', async () => {
    const w = await world(['hold', 'paint']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'hold')).toEqual(['live']));
  });

  test('a writing card’s tail is the one of the version the rewind shows', async () => {
    const w = await world(['pen']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(post.querySelector('[data-kb-tail]')).toHaveTextContent('then tail'));
    expect(moments(post, 'pen')).toEqual(['then']);
  });

  test('a writing card draws no words where the version the rewind shows is one an admin has hidden (#2515)', async () => {
    const w = await world(['pen']);
    w.fake.seed.hide(w.to, 'hideUntilEdited');
    const read = vi.spyOn(w.fake, 'tails');
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'pen').length + post.querySelectorAll('[data-kb-tail]').length).toBeGreaterThan(0));
    await waitFor(() => expect(read).toHaveBeenCalled());
    await new Promise((r) => { setTimeout(r, 20); });
    expect(post).not.toHaveTextContent('then tail');
  });

  test('a card that draws the reactions is given the live deck where it stands in the picture', async () => {
    const w = await world(['chips']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(boxes(post, 'chips')[0]).toHaveAttribute('data-deck', 'true'));
    expect(moments(post, 'chips')).toEqual(['then']);
  });

  test('a press on a word the picture’s card covers does nothing to the word', async () => {
    const w = await world(['mask']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'mask')).toEqual(['then']));
    const heard = vi.fn();
    post.addEventListener('click', heard);
    await userEvent.click(within(post).getByText('The second words.'));
    expect(heard).not.toHaveBeenCalled();
  });

  test('the same card in the picture and played again after the rewind are both drawn, each its own', async () => {
    const w = await world(['mask'], ['mask']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'mask')).toEqual(['live', 'then']));
    const marks = within(post).getByRole('button', { name: /^Mask, /u });
    expect(marks).toHaveTextContent('×2');
  });

  test('an admin’s end heard while the reader is here takes a card out of the picture', async () => {
    /* Still up, as a card must be for an admin to end it. */
    const w = await world(['paint', 'chips'], [], 24 * 60);
    await open(w, w.boss);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'chips')).toEqual(['then']));
    await act(async () => { w.fake.signInAs(w.boss); expect((await w.fake.reverseCard(w.old.chips!)).ok).toBe(true); });
    await waitFor(() => expect(boxes(post, 'chips')).toHaveLength(0));
    expect(within(post).queryByRole('button', { name: /^Chips, /u })).toBeNull();
    expect(moments(post, 'paint')).toEqual(['then']);
  });

  test('a second rewind draws its own picture', async () => {
    const w = await world(['chips']);
    w.fake.signInAs(w.bo);
    w.fake.seed.cardEnd(w.clock);
    await w.rewind();
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'chips')).toEqual(['then']));
    expect(boxes(post, 'clock')).toHaveLength(1);
  });

  test('a card cut since is drawn as it stood, and its Lens row says it ended when the cutting card was played', async () => {
    /* The cutting play names what it ended; the cut card's own time is far off, so the cut is what ended it. */
    const w = await world(['chips'], ['mask'], 24 * 60);
    await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.map((a) => (a.id === w.later.mask ? { ...a, payload: { ...a.payload, cut: { play: w.old.chips!, card: 'chips' } } } : a)) }));
    const post = await post1();
    await waitFor(() => expect(moments(post, 'chips')).toEqual(['then']));
    await userEvent.click(within(post).getByRole('button', { name: /^Chips, /u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    const when = new Date((await w.fake.act(w.later.mask!))!.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    expect(await within(lens).findByText(`Ended ${when}. The rewind is showing it as it was.`)).toBeInTheDocument();
  });

  test('where every play of a kind shown is one that has ended, the Lens says it ended and never that it ends', async () => {
    const w = await world(['chips']);
    await open(w);
    const post = await post1();
    await userEvent.click(await within(post).findByRole('button', { name: /^Chips, /u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await within(lens).findByText(/The rewind is showing it as it was\./u);
    expect(within(lens).getByText(/^Ended [A-Z][a-z]{2} \d/u, { selector: '.kb-lens-ends, .kb-lens-ends *' })).toBeInTheDocument();
    expect(within(lens).queryByText(/^Ends /u)).toBeNull();
  });

  test('a card whose own effect speaks for it keeps its words where the rewind shows it, and its Lens says when it ended (#2549)', async () => {
    const w = await world(['tale']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'tale')).toEqual(['then']));
    await userEvent.click(await within(post).findByRole('button', { name: /^Tale, 1 play, The tale so far\./u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByText('The tale so far')).toBeInTheDocument();
    expect(within(lens).getByText(/^Ended [A-Z][a-z]{2} \d/u, { selector: '.kb-lens-ends' })).toBeInTheDocument();
  });

  test('a thread’s card drawn by another’s effect joins that effect in the picture, or the live one played since, and never makes a second', async () => {
    const ends = (w: World) => new Date(w.fake.clock.now() + 60 * MINUTE).toISOString();
    const week = (w: World): Parameters<typeof open>[2] => (doc) => ({ ...doc, kept: [...doc.kept, {
      play: 'week-play', reach: 'thread', target: w.thread, endsAt: ends(w),
      act: { ...doc.plays.find((a) => a.id === w.old.chips || a.id === w.clock)!, id: 'week-play', targetActId: null, payload: { card: 'week', reach: 'thread', thread: w.thread, layer: 1, ends: ends(w) } },
    }] });
    const old = await world(['chips']);
    await open(old, old.cy, week(old));
    const post = await post1();
    await waitFor(() => expect(boxes(post, 'chips').map((b) => [b.getAttribute('data-moment') === 'live', b.getAttribute('data-plays')])).toEqual([[false, '2']]));
    cleanup();

    const both = await world(['chips'], ['chips']);
    await open(both, both.cy, week(both));
    const again = await post1();
    await waitFor(() => expect(boxes(again, 'chips').map((b) => [b.getAttribute('data-moment') === 'live', b.getAttribute('data-plays')]).sort()).toEqual([[false, '1'], [true, '2']]));
  });

  test('a picture’s card the page did not send is drawn under the rewind and not in the present', async () => {
    /* Its own time is far off, so nothing but the page leaving it out says it is over (a present opened, a card cut before the rewind). */
    const w = await world(['chips', 'shade'], [], 24 * 60);
    await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.filter((a) => a.id !== w.old.chips && a.id !== w.old.shade) }));
    const post = await post1();
    await waitFor(() => expect(moments(post, 'chips')).toEqual(['then']));
    expect(covers(post)).toHaveLength(1);
    await userEvent.click(within(post).getByRole('button', { name: /^Chips, /u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(await within(lens).findByText('Ended earlier. The rewind is showing it as it was.')).toBeInTheDocument();
    expect(within(lens).queryByRole('button', { name: /^React/u })).toBeNull();
    await present(post);
    await waitFor(() => expect(boxes(post, 'chips')).toHaveLength(0));
    expect(covers(post)).toHaveLength(0);
    expect(within(post).queryByRole('button', { name: /^Chips, /u })).toBeNull();
  });

  test('a takeover cut since is not drawn, and nothing says the rewind is showing it', async () => {
    const w = await world(['hold', 'chips'], ['mask'], 24 * 60);
    await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.map((a) => (a.id === w.later.mask ? { ...a, payload: { ...a.payload, cut: { play: w.old.hold!, card: 'hold' } } } : a)) }));
    const post = await post1();
    await waitFor(() => expect(moments(post, 'chips')).toEqual(['then']));
    expect(boxes(post, 'hold')).toHaveLength(0);
    await userEvent.click(within(post).getByRole('button', { name: /^Hold, /u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect((await within(lens).findAllByText(/Ended early/u)).length).toBeGreaterThan(0);
    expect(within(lens).queryByText(/The rewind is showing it/u)).toBeNull();
  });

  test('“The present” marks a card played between the point and the rewind, which the rewind leaves out', async () => {
    const w = await world(['paint'], [], 24 * 60, ['chips']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'paint')).toEqual(['then']));
    expect(within(post).queryByRole('button', { name: /^Chips, /u })).toBeNull();
    await present(post);
    expect(await within(post).findByRole('button', { name: /^Chips, /u })).toBeInTheDocument();
  });

  test('a card on no page of the thread names its caster', async () => {
    const w = await world(['chips']);
    const only = (id: string | null) => id !== w.boFace;
    await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.filter((a) => a.id === w.clock).map((a) => ({ ...a, character: w.anaFace })), people: doc.people.filter((p) => only(p.character.id)) }));
    const post = await post1();
    await userEvent.click(await within(post).findByRole('button', { name: /^Chips, /u }));
    expect((await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findAllByText(/Bo Face/u)).length).toBeGreaterThan(0);
  });

  test('a rewind that lands while the reader is here names the caster of a card it brings back', async () => {
    const w = await world(['chips']);
    w.fake.seed.cardEnd(w.clock);
    const dee = w.fake.seed.account('dee');
    const deeFace = w.fake.seed.character(dee, 'Dee Face', 'face');
    w.fake.seed.cards(dee, { clock: 1 });
    await open(w, w.cy, (doc) => ({ ...doc, plays: [], people: doc.people.filter((p) => p.character.id !== w.boFace) }));
    const post = await post1();
    expect(within(post).queryByRole('button', { name: /^Chips, /u })).toBeNull();
    await act(async () => { w.fake.signInAs(dee); expect((await w.fake.playCard('clock', deeFace, w.post, { to: w.to }, '')).ok).toBe(true); w.fake.signInAs(w.cy); });
    await userEvent.click(await within(post).findByRole('button', { name: /^Chips, /u }));
    expect((await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findAllByText(/Bo Face/u)).length).toBeGreaterThan(0);
  });

  test('a rewind with no picture lowers a mark’s count by the hidden plays of its own kind alone', async () => {
    const w = await world(['chips', 'chips'], [], 24 * 60, ['paint']);
    await open(w, w.cy, (doc) => ({ ...doc, rewinds: doc.rewinds.map((r) => ({ ...r, picture: null })) }));
    const post = await post1();
    expect(await within(post).findByRole('button', { name: /^Chips, /u })).toHaveTextContent('×2');
    expect(within(post).queryByRole('button', { name: /^Paint, /u })).toBeNull();
    expect(moments(post, 'chips')).toEqual(['live']);
  });

  test('a card that redraws the words tells the picture’s other cards so, and not itself', async () => {
    const w = await world(['chips', 'type']);
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'type')).toEqual(['then']));
    expect(boxes(post, 'chips').map((b) => b.getAttribute('data-redrawn'))).toEqual(['true']);
    expect(boxes(post, 'type').map((b) => b.getAttribute('data-redrawn'))).toEqual(['false']);
  });

  test('a kind whose card the page left out says it ended earlier, not when its own time was to come', async () => {
    const w = await world(['chips'], [], 24 * 60);
    await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.filter((a) => a.id !== w.old.chips) }));
    await userEvent.click(await within(await post1()).findByRole('button', { name: /^Chips, /u }));
    expect(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByText('Ended earlier', { selector: '.kb-lens-ends' })).toBeInTheDocument();
  });

  test('a card the page left out speaks its own words from the picture, as one that only timed out does', async () => {
    for (const upFor of [24 * 60, 10]) {
      const w = await world(['tale'], [], upFor);
      await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.filter((a) => a.id !== w.old.tale) }));
      await userEvent.click(await within(await post1()).findByRole('button', { name: /^Tale, /u }));
      expect(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByText('The tale so far')).toBeInTheDocument();
      cleanup();
    }
  });
});

describe('the tips of a post under a rewind with a picture', () => {
  const tip = () => document.querySelector('.kb-cue-words')?.textContent ?? null;
  /** The first tip the post shows once it is in view. */
  const first = async (w: World) => {
    const view = stubViewport();
    await open(w);
    const post = await post1();
    await waitFor(() => { expect(view.watched().length).toBeGreaterThan(0); });
    view.show();
    await waitFor(() => { view.show(); expect(tip()).not.toBeNull(); }, { timeout: 4000 });
    return { post, words: tip() };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  test('go from the outermost effect in, though every card of the picture has worn off since', async () => {
    expect((await first(await world(['inner', 'outer']))).words).toBe('Clear the outer!');
  });

  test('count a card the author cleared since as standing, as the picture draws it, and as finished in the present', async () => {
    const w = await world(['inner', 'outer'], [], 24 * 60);
    w.fake.signInAs(w.ana);
    expect((await w.fake.saveEffect(w.old.outer!, w.anaFace, { clean: true })).ok).toBe(true);
    expect((await first(w)).words).toBe('Clear the outer!');
    cleanup();
    w.fake.seed.cardEnd(w.clock);
    expect((await first(w)).words).toBe('Clear the inner!');
  });

  test('offer none for a card the rewind hides, though it would lie outermost', async () => {
    expect((await first(await world(['inner'], [], 24 * 60, ['outer']))).words).toBe('Clear the inner!');
  });
});

describe('a wall and a drive worn off since the point', () => {
  test('are drawn from the picture, read nothing live, and the wall\'s Lens lists the picture\'s tags and says it is shown again', async () => {
    const dab = (x: number) => ({ strokes: [{ width: 0.04, aspect: 1, points: [[x, 0.5]] }] });
    let first = '';
    let later = '';
    const w = await world(['wall', 'appeal'], [], 10, [], async (fake, old, bo, boFace) => {
      fake.signInAs(bo);
      const a = await fake.draw(old.wall!, boFace, dab(0.1));
      if (!a.ok) throw new Error(a.error);
      first = a.value.id;
      fake.seed.donation(boFace, old.appeal!, 100);
    }, async (fake, old, bo, boFace) => {
      fake.signInAs(bo);
      const b = await fake.draw(old.wall!, boFace, dab(0.9));
      if (!b.ok) throw new Error(b.error);
      later = b.value.id;
    });
    const surfaces = vi.spyOn(w.fake, 'surfaceActs');
    const gifts = vi.spyOn(w.fake, 'driveGifts');
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'wall')).toEqual(['then']));
    expect(moments(post, 'appeal')).toEqual(['then']);
    await userEvent.click(within(post).getByRole('button', { name: /^Wall, /u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await within(lens).findByText(/The rewind is showing it as it was\./u);
    await waitFor(() => expect(lens.querySelectorAll('.kb-lens-draw')).toHaveLength(1));
    expect(first).not.toBe(later);
    expect(surfaces).not.toHaveBeenCalled();
    expect(gifts).not.toHaveBeenCalled();
  });
});

describe('the strokes of a wall under a rewind', () => {
  const dab = { strokes: [{ width: 0.04, aspect: 1, points: [[0.1, 0.5]] }] };
  afterEach(() => { nears = true; });
  const drawn = () => world(['wall'], [], 10, [], async (fake, old, bo, boFace) => { fake.signInAs(bo); expect((await fake.draw(old.wall!, boFace, dab)).ok).toBe(true); });
  const strokes = async () => (await post1()).querySelector('[data-kb-wrap="wall"]')!.getAttribute('data-acts');

  test('are not in the page, and are read once, as the post comes near', async () => {
    const w = await drawn();
    const read = vi.spyOn(w.fake, 'rewindView');
    await open(w);
    await waitFor(async () => expect(await strokes()).toBe('1'));
    expect((await w.fake.threadPage(w.thread, {}, 20, KEYS))!.rewinds[0]!.picture!.layers[0]!.past).toMatchObject({ acts: null, older: 0 });
    expect(read).toHaveBeenCalledTimes(1);
  });

  test('are not read for a post that is not near, until its Lens lists them', async () => {
    nears = false;
    const w = await drawn();
    const read = vi.spyOn(w.fake, 'rewindView');
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'wall')).toEqual(['then']));
    expect(await strokes()).toBe('unread');
    expect(read).not.toHaveBeenCalled();
    await userEvent.click(within(post).getByRole('button', { name: /^Wall, /u }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Cards on this post' }).querySelectorAll('.kb-lens-draw')).toHaveLength(1));
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('a wall\'s rows in the Lens, on a wall played while the page is open', () => {
  const rows = () => screen.getByRole('dialog', { name: 'Cards on this post' }).querySelectorAll('.kb-lens-draw');
  afterEach(() => { nears = true; });
  const opened = async () => {
    const w = await world([]);
    await open(w, w.bo);
    const post = await post1();
    let wall = '';
    act(() => { wall = w.fake.seed.card(w.boFace, w.post, 'wall', { message: '', live: true }); });
    await userEvent.click(await within(post).findByRole('button', { name: /^Wall, /u }));
    expect(rows()).toHaveLength(0);
    return { w, wall };
  };

  test('opens before the page holds anything of the wall', async () => {
    nears = false;
    await opened();
  });

  test('is read again for a draw heard while it is open', async () => {
    const { w, wall } = await opened();
    await act(async () => { expect((await w.fake.draw(wall, w.boFace, { strokes: [{ width: 0.04, aspect: 1, points: [[0.1, 0.5]] }] })).ok).toBe(true); });
    await waitFor(() => expect(rows()).toHaveLength(1));
  });
});

describe('a drive still up, drawn from the picture', () => {
  test('reads no live gifts: they are in the picture, and the effect is handed the same drives however often the post is drawn', async () => {
    /* A card already over the post since the rewind, so another play of it redraws the post without moving anything in the tree. */
    const w = await world(['appeal'], ['chips'], 24 * 60, [], async (fake, old, _bo, boFace) => { fake.seed.donation(boFace, old.appeal!, 100); });
    const gifts = vi.spyOn(w.fake, 'driveGifts');
    await open(w);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'appeal')).toEqual(['then']));
    await waitFor(() => expect(boxes(post, 'chips')[0]).toHaveAttribute('data-plays', '1'));
    handed.clear();
    act(() => { w.fake.seed.card(w.boFace, w.post, 'chips', { message: '', live: true }); });
    await waitFor(() => expect(boxes(post, 'chips')[0]).toHaveAttribute('data-plays', '2'));
    expect(handed.size).toBe(1);
    expect(gifts).not.toHaveBeenCalled();
  });
});

describe('a wall and a drive in a picture whose layers carry no past', () => {
  test('are still drawn live, and the Lens does not say the rewind shows the wall again', async () => {
    const w = await world(['wall', 'appeal'], ['chips']);
    await open(w, w.cy, (doc) => ({ ...doc, rewinds: doc.rewinds.map((r) => ({ ...r, picture: r.picture && { ...r.picture, layers: r.picture.layers.map(({ past: _past, ...layer }) => layer) } })) }));
    const post = await post1();
    /* The words of the point say the rewind is in force, so what is read after is read under it. */
    await within(post).findByText('The second words.');
    await waitFor(() => expect(moments(post, 'wall')).toEqual(['live']));
    expect(moments(post, 'appeal')).toEqual(['live']);
    /* Both wore off before the rewind, and a card the picture cannot draw keeps the end it has today. */
    expect(within(post).getByRole('button', { name: /^Appeal, 1 play, Ended\./u })).toBeInTheDocument();
    await userEvent.click(within(post).getByRole('button', { name: /^Wall, 1 play, Ended\./u }));
    expect(within(screen.getByRole('dialog', { name: 'Cards on this post' })).queryByText(/The rewind is showing it as it was\./u)).toBeNull();
  });
});

describe('a card shown again, in the Lens of a reader with a character', () => {
  test('offers no React, no Spin thread and no As it landed', async () => {
    const w = await world(['chips']);
    await open(w, w.bo);
    const post = await post1();
    await userEvent.click(await within(post).findByRole('button', { name: /^Chips, /u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await within(lens).findByText(/The rewind is showing it as it was\./u);
    expect(within(lens).queryByRole('button', { name: /React/u })).toBeNull();
    expect(within(lens).queryByRole('button', { name: /Spin thread/u })).toBeNull();
    expect(within(lens).queryByRole('button', { name: /As it landed/u })).toBeNull();
  });
});

describe('what a card shown again says of itself', () => {
  const mark = (post: HTMLElement, name: string) => within(post).findByRole('button', { name: new RegExp(`^${name}, `, 'u') });

  test.each([['boon', 'Boon'], ['toll', 'Toll'], ['perk', 'Perk']])('an ended %s says it ended on its mark and in its Lens, and nothing it no longer does', async (key, name) => {
    const w = await world([key]);
    await open(w);
    const post = await post1();
    expect((await mark(post, name)).getAttribute('aria-label')).toMatch(new RegExp(`^${name}, 1 play, Ended\\.`, 'u'));
    await userEvent.click(await mark(post, name));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    await within(lens).findByText(/The rewind is showing it as it was\./u);
    expect(within(lens).getByText('Ended')).toBeInTheDocument();
    expect(within(lens).queryByText(/Pays more|cost .* more here|Charging a toll|Paid more|It counts votes/u)).toBeNull();
  });

  test('one still up says what it does, as with no rewind', async () => {
    const w = await world(['boon', 'toll', 'perk'], [], 24 * 60);
    await open(w);
    const post = await post1();
    expect((await mark(post, 'Boon')).getAttribute('aria-label')).toContain(', Pays more for some reactions.');
    expect((await mark(post, 'Toll')).getAttribute('aria-label')).toContain(' more here.');
    expect((await mark(post, 'Perk')).getAttribute('aria-label')).toContain(', Paid more for votes.');
    await userEvent.click(await mark(post, 'Boon'));
    expect(within(screen.getByRole('dialog', { name: 'Cards on this post' })).getByText(/^It counts votes/u)).toBeInTheDocument();
  });

  test('an ended one beside one played since says what the one played since does', async () => {
    const w = await world(['toll'], ['toll']);
    await open(w);
    expect((await mark(await post1(), 'Toll')).getAttribute('aria-label')).toMatch(/^Toll, 2 plays, .* more here\./u);
  });

  test('an ended one beside one the rewind hides, still up, says what the one still up does and when it ends', async () => {
    const w = await world(['boon'], [], 15, ['boon']);
    await open(w);
    const post = await post1();
    const label = (await mark(post, 'Boon')).getAttribute('aria-label')!;
    expect(label).toContain(', Pays more for some reactions.');
    expect(label).not.toContain('Ended');
    await userEvent.click(await mark(post, 'Boon'));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByText(/^It counts votes/u)).toBeInTheDocument();
    expect(within(lens).getByText(/^Ends /u)).toBeInTheDocument();
  });

  test('one a filing spent keeps saying what became of it', async () => {
    const w = await world(['fall'], [], 24 * 60);
    await open(w, w.cy, (doc) => ({ ...doc, spent: [w.old.fall!] }));
    expect((await mark(await post1(), 'Fall')).getAttribute('aria-label')).toMatch(/^Fall, 1 play, Took it\./u);
  });

  test('an ended one whose effect says its own words keeps them: they are what the rewind draws', async () => {
    const w = await world(['tale']);
    await open(w);
    const post = await post1();
    await waitFor(async () => expect((await mark(post, 'Tale')).getAttribute('aria-label')).toContain(', The tale so far.'));
  });
});

/** Presses As it landed on the one play of this card, in the post's Lens. */
const landed = async (post: HTMLElement, name: string) => {
  await userEvent.click(await within(post).findByRole('button', { name: new RegExp(`^${name}, `, 'u') }));
  const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
  const who = within(lens).getByRole('button', { name: /^\d+ plays? · /u });
  if (who.getAttribute('aria-expanded') !== 'true') await userEvent.click(who);
  if (!within(lens).queryByRole('button', { name: 'As it landed' })) await userEvent.click(lens.querySelector<HTMLElement>('[data-kb-play] button.kb-lens-compact')!);
  await userEvent.click(within(lens).getByRole('button', { name: 'As it landed' }));
  await within(post).findByRole('group', { name: /^As it landed/u });
  return lens;
};
/** A world whose rewind has run out too, so every card on the post is over and none is shown again. */
const afterTheRewind = async (...of: Parameters<typeof world>) => { const w = await world(...of); w.fake.clock.advance(60 * MINUTE); return w; };

describe('how many casts a card shown as it stood had handed back', () => {
  /* Each cast says on its own payload which play handed it back, as the server writes it. */
  const told = (casts: readonly string[], by: string) => (a: Act): Act => (casts.includes(a.id) ? { ...a, payload: { ...a.payload, handedBack: { by, card: 'boon' } } } : a);
  const layersTold = <M extends { readonly layers: readonly { readonly act: Act }[] }>(m: M, tell: (a: Act) => Act): M => ({ ...m, layers: m.layers.map((l) => ({ ...l, act: tell(l.act) })) });
  const openTold = async (w: World, casts: readonly string[]) => {
    const tell = told(casts, w.old.boon!);
    const moment = w.fake.playMoment.bind(w.fake);
    w.fake.playMoment = async (play) => { const m = await moment(play); return m && layersTold(m, tell); };
    await open(w, w.cy, (doc) => ({ ...doc, plays: doc.plays.map(tell), rewinds: doc.rewinds.map((r) => ({ ...r, picture: r.picture && layersTold(r.picture, tell) })) }));
  };
  const given = (post: HTMLElement) => boxes(post, 'boon').map((b) => b.getAttribute('data-handed'));
  /* A cast up for a minute, so over by the point, three minutes on; and one played after the point. */
  const over: string[] = [];
  const since: string[] = [];
  const brief: Act_ = async (fake, _old, _bo, face, post) => { over.splice(0, 1, fake.seed.card(face, post, 'toll', { message: '', ends: new Date(fake.clock.now() + MINUTE).toISOString() })); };
  const late: Act_ = async (fake, _old, _bo, face, post) => { since.splice(0, 1, fake.seed.card(face, post, 'perk', { message: '', ends: new Date(fake.clock.now() + MINUTE).toISOString() })); };

  test('under a rewind it counts every one by the point, whatever it draws and though it was over by then, and none played since', async () => {
    const w = await world(['boon', 'perk', 'chips'], [], 10, [], brief, late);
    await openTold(w, [w.old.perk!, w.old.chips!, over[0]!, since[0]!]);
    const post = await post1();
    await waitFor(() => expect(moments(post, 'boon')).toEqual(['then']));
    expect(given(post)).toEqual(['3']);
  });

  test('in a moment it counts every one by that moment, and none played since', async () => {
    let last = '';
    const w = await afterTheRewind(['boon', 'perk'], [], 10, [], async (...at) => {
      await brief(...at);
      const [fake, , , face, post] = at;
      fake.clock.advance(2 * MINUTE);
      last = fake.seed.card(face, post, 'chips', { message: '', ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() });
    }, late);
    await openTold(w, [w.old.perk!, over[0]!, last, since[0]!]);
    const post = await post1();
    await landed(post, 'Chips');
    await waitFor(() => expect(moments(post, 'boon')).toEqual(['then']));
    expect(given(post)).toEqual(['3']);
  });
});

describe('what a card says of itself in its own moment (As it landed), once it has ended', () => {
  const label = async (post: HTMLElement, name: string) => (await within(post).findByRole('button', { name: new RegExp(`^${name}, `, 'u') })).getAttribute('aria-label')!;

  test('its mark and its Lens say it ended, and nothing it no longer does', async () => {
    const w = await afterTheRewind(['boon']);
    await open(w);
    const post = await post1();
    const lens = await landed(post, 'Boon');
    await waitFor(() => expect(moments(post, 'boon')).toEqual(['then']));
    expect(await label(post, 'Boon')).toMatch(/^Boon, 1 play, Ended\./u);
    expect(within(lens).getByText('Ended')).toBeInTheDocument();
    expect(within(lens).getAllByText(/^Ended [A-Z][a-z]{2} \d/u).length).toBeGreaterThan(0);
    expect(within(lens).queryByText(/Pays more|It counts votes|^Ends /u)).toBeNull();
  });

  test('one an admin ended says so too', async () => {
    const w = await world(['boon'], [], 24 * 60);
    w.fake.clock.advance(60 * MINUTE);
    w.fake.signInAs(w.boss);
    expect((await w.fake.reverseCard(w.old.boon!)).ok).toBe(true);
    await open(w);
    const post = await post1();
    await landed(post, 'Boon');
    await waitFor(() => expect(moments(post, 'boon')).toEqual(['then']));
    expect(await label(post, 'Boon')).toMatch(/^Boon, 1 play, Ended\./u);
  });

  /* The admin's end is an hour after the play; the page is opened when the play's own time, a day, has passed too. */
  test('one an admin ended early says it ended earlier, and never the time it would have ended (#2514, K4)', async () => {
    const w = await world(['boon'], [], 24 * 60);
    w.fake.clock.advance(60 * MINUTE);
    w.fake.signInAs(w.boss);
    expect((await w.fake.reverseCard(w.old.boon!)).ok).toBe(true);
    w.fake.clock.advance(48 * 60 * MINUTE);
    await open(w);
    const lens = await landed(await post1(), 'Boon');
    expect(lens.querySelector('.kb-lens-ends')!.textContent).toBe('Ended earlier');
    expect(lens.textContent).not.toMatch(/End(s|ed) [A-Z][a-z]{2} \d/u);
  });

  test('one still up says what it does', async () => {
    const w = await afterTheRewind(['boon'], [], 24 * 60);
    await open(w);
    const post = await post1();
    const lens = await landed(post, 'Boon');
    expect(await label(post, 'Boon')).toContain(', Pays more for some reactions.');
    expect(within(lens).getByText(/^It counts votes/u)).toBeInTheDocument();
  });

  test('one ended beside one still up says what the one still up does', async () => {
    const w = await afterTheRewind(['boon', 'tale'], ['boon'], 70);
    await open(w);
    const post = await post1();
    await landed(post, 'Tale');
    await waitFor(() => expect(moments(post, 'boon')).toEqual(['then']));
    expect(await label(post, 'Boon')).toContain(', Pays more for some reactions.');
  });

  test('one whose effect says its own words keeps them whole', async () => {
    const w = await afterTheRewind(['tale']);
    await open(w);
    const post = await post1();
    const lens = await landed(post, 'Tale');
    await waitFor(async () => expect(await label(post, 'Tale')).toContain(', The tale so far.'));
    expect(within(lens).queryByText('Ended')).toBeNull();
  });
});
