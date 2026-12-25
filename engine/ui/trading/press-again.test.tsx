/**
 * A trade's press with no answer, pressed again (docs/plans/2026-12-24-one-press-plan.md, Task 6): what changed between the two presses, what the
 * page finds by asking on its own, a dialog closed or a page loaded again meanwhile, and a sign-out. vending/once-buy.acceptance.test.tsx holds the
 * plain cases.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { LoadedTrading } from '../loaded.tsx';
import { didNotGo, SAFE_AGAIN, SECOND_OFFER, wentThrough } from '../once-words.ts';
import { secondTab } from '../test-tabs.ts';
import { renderIn } from '../test-world.tsx';
import { PostOffer } from './PostOffer.tsx';
import { card1, FACES, PACKS, players, post, wantCard, type Players } from './test-trading.tsx';

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

const show = (p: Players, fake: Fake = p.fake) => renderIn(fake, <LoadedTrading />, { instance: p.instance, cards: FACES, packs: PACKS as never, path: '/trading' });
const has = (text: string | RegExp) => waitFor(() => expect(document.body).toHaveTextContent(text));
const POSTED = /Posted\. It stays open until /u;
const held = async (p: Players) => Object.fromEntries((await p.fake.myCards()).map((c) => [c.card, c.held]));
const open = async (p: Players) => (await p.fake.tradingPage('mine', null, false, null)).rows.length;
const click = (el: HTMLElement) => userEvent.click(el);
/** The page asks by itself, as it does when the browser is online again. */
const online = () => act(async () => { window.dispatchEvent(new Event('online')); await new Promise((r) => { setTimeout(r, 20); }); });
function hold(fake: Fake, name: 'settle') {
  const run = fake[name].bind(fake) as (...a: unknown[]) => Promise<unknown>;
  let go!: () => void;
  const held_ = new Promise<void>((r) => { go = r; });
  vi.spyOn(fake, name).mockImplementationOnce((async (...a: unknown[]) => { await held_; return run(...a); }) as never);
  return () => act(async () => { go(); await new Promise((r) => { setTimeout(r, 30); }); });
}

/* ---- posting ---- */
const composer = () => screen.findByRole('dialog', { name: 'Post an offer' });
async function choose(n: string) {
  await click(await screen.findByRole('button', { name: 'Post an offer' }));
  const d = await composer();
  const field = await within(d).findByRole('textbox', { name: 'Whoops!' });
  await userEvent.clear(field);
  await userEvent.type(field, n);
  await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
  return d;
}
const postIt = (d: HTMLElement) => click(within(d).getByRole('button', { name: 'Post offer' }));
async function lostPost(went: boolean, n = '1', p = players()) {
  show(p);
  const d = await choose(n);
  p.fake.seed.loseNextAnswer(went);
  await postIt(d);
  await has(SAFE_AGAIN);
  return { p, d };
}
const count = (d: HTMLElement) => within(d).getByRole('textbox', { name: 'Whoops!' });

describe('an offer posted with no answer', () => {
  test('changed after the first landed: nothing is posted, it says a second one, and the next press posts it', async () => {
    const { p, d } = await lostPost(true);
    await click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    const posts = vi.spyOn(p.fake, 'postOffer');
    await postIt(d);
    await has(SECOND_OFFER);
    expect(posts).not.toHaveBeenCalled();
    expect(count(d)).toHaveValue('2');
    await postIt(d);
    await has(POSTED);
    expect(await open(p)).toBe(2);
  });

  test('changed after all the hand was given and landed: the cards no longer held stay chosen and are said, and nothing less is posted', async () => {
    const { p, d } = await lostPost(true, '6');
    await click(within(d).getAllByRole('button', { name: 'One more Stick Around' })[0]!);
    const posts = vi.spyOn(p.fake, 'postOffer');
    await postIt(d);
    await has(SECOND_OFFER);
    expect(count(d)).toHaveValue('6');
    await has('You typed 6 Whoops!, but you hold 0.');
    await postIt(d);
    expect(posts).not.toHaveBeenCalled();
    await userEvent.clear(count(d));
    await userEvent.type(count(d), '0');
    await postIt(d);
    await has(POSTED);
    expect(posts).toHaveBeenCalledTimes(1);
  });

  test.each([['a pack', 'pack'], ['gear', 'gear']] as const)('changed after %s was given and landed: it stays chosen until it is taken off', async (_what, kind) => {
    const p = players();
    /* A new character's account gets the welcome pack. */
    if (kind === 'gear') p.fake.seed.gear(p.ana, { tall: 1 });
    else expect((await p.fake.createCharacter('Zed', 'face')).ok).toBe(true);
    show(p);
    const d = await choose('1');
    const pick = kind === 'pack' ? await within(d).findByRole('checkbox') : await within(d).findByRole('button', { name: 'One more Tall Hat' });
    await click(pick);
    p.fake.seed.loseNextAnswer(true);
    await postIt(d);
    await has(SAFE_AGAIN);
    await click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    const posts = vi.spyOn(p.fake, 'postOffer');
    await postIt(d);
    await has(SECOND_OFFER);
    await has(kind === 'pack' ? 'You do not hold that pack.' : 'You typed 1 Tall Hat, but only 0 are free.');
    await postIt(d);
    expect(posts).not.toHaveBeenCalled();
    await click(kind === 'pack' ? within(d).getByRole('checkbox') : within(d).getByRole('button', { name: 'One fewer Tall Hat' }));
    await postIt(d);
    await has(POSTED);
    expect(posts).toHaveBeenCalledTimes(1);
  });

  test('a chosen pack opened in another tab before any press is left out, and the offer can still be posted', async () => {
    const p = players();
    expect((await p.fake.createCharacter('Zed', 'face')).ok).toBe(true);
    show(p);
    const d = await choose('1');
    await click(await within(d).findByRole('checkbox'));
    const [sealed] = await p.fake.sealedPacks();
    await act(async () => { expect((await p.fake.openPack(sealed!.pack)).ok).toBe(true); });
    await waitFor(() => expect(within(d).queryByRole('checkbox')).toBeNull());
    expect(screen.queryByText('You do not hold that pack.')).toBeNull();
    await postIt(d);
    await has(POSTED);
  });

  test('all the hand given and landed: what was chosen stays, the button stays on, and pressing shows it posted', async () => {
    const { p, d } = await lostPost(true, '6');
    expect(count(d)).toHaveValue('6');
    expect(within(d).getByRole('button', { name: 'Post offer' })).not.toHaveAttribute('aria-disabled');
    await postIt(d);
    await has(POSTED);
    expect(await open(p)).toBe(1);
  });

  test('opened again with the book now full and the page still unable to ask: Post offer stays on, and shows it posted', async () => {
    const p = players({}, 1);
    const onPosted = vi.fn();
    const at = (open: number) => <PostOffer open={open} openMost={1} onClose={() => {}} onPosted={onPosted} />;
    const world = { instance: p.instance, cards: FACES, packs: PACKS as never };
    const fill = async () => {
      const d = await composer();
      await click(await within(d).findByRole('button', { name: 'One more Whoops!' }));
      await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
      return d;
    };
    renderIn(p.fake, at(0), world);
    const first = await fill();
    p.fake.seed.loseNextAnswer(true);
    await postIt(first);
    await has(SAFE_AGAIN);
    cleanup();
    renderIn(p.fake, at(1), world);
    const again = await fill();
    expect(within(again).getByRole('button', { name: 'Post offer' })).not.toHaveAttribute('aria-disabled');
    await postIt(again);
    await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
    expect(await open(p)).toBe(1);
  });

  test('the book is full once the first landed: pressing again still asks', async () => {
    const { p, d } = await lostPost(true, '1', players({}, 1));
    await postIt(d);
    await has(POSTED);
    expect(await open(p)).toBe(1);
  });

  test('not landed and the cards gone since: it says it did not go through, and posts nothing', async () => {
    const { p, d } = await lostPost(false, '6');
    p.fake.seed.cards(p.ana, { whoops: 2, stick: 4 });
    await postIt(d);
    await has(didNotGo('offer'));
    expect(await open(p)).toBe(0);
    expect(count(d)).toHaveValue('6');
  });

  test.each([['landed', true], ['not landed', false]] as const)('the page finds it by itself with the dialog open: %s', async (_w, went) => {
    const { p, d } = await lostPost(went);
    const posts = vi.spyOn(p.fake, 'postOffer');
    await online();
    if (went) { await has(POSTED); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); }
    else { await has(didNotGo('offer')); expect(count(d)).toHaveValue('1'); }
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
    expect(posts).not.toHaveBeenCalled();
  });

  test('the page finds it landed after the choice changed: it says a second one', async () => {
    const { d } = await lostPost(true);
    await click(within(d).getByRole('button', { name: 'One more Whoops!' }));
    await online();
    await has(SECOND_OFFER);
    expect(count(d)).toHaveValue('2');
  });

  test.each([['landed', true], ['not landed', false]] as const)('closed and opened again while asked after, sends once: %s', async (_w, went) => {
    const { p, d } = await lostPost(went);
    const posts = vi.spyOn(p.fake, 'postOffer');
    const go = hold(p.fake, 'settle');
    await postIt(d);
    await click(within(d).getByRole('button', { name: 'Cancel' }));
    const again = await choose('1');
    await postIt(again);
    await go();
    await has(POSTED);
    expect(posts).toHaveBeenCalledTimes(went ? 0 : 1);
    expect(await open(p)).toBe(1);
  });

  test.each([['landed', true], ['not landed', false]] as const)('a page loaded again says what came of it, and reads the lists: %s', async (_w, went) => {
    const { p } = await lostPost(went);
    cleanup();
    const later: Fake = { ...p.fake };
    const posts = vi.spyOn(later, 'postOffer');
    show(p, later);
    await has(went ? wentThrough('offer') : didNotGo('offer'));
    if (went) await screen.findByRole('list', { name: 'Your offers' });
    expect(posts).not.toHaveBeenCalled();
  });

  test.each([['landed', true], ['not landed', false]] as const)('closed with no answer: the page asks then, and says what came of it: %s', async (_w, went) => {
    const { p, d } = await lostPost(went);
    const posts = vi.spyOn(p.fake, 'postOffer');
    await click(within(d).getByRole('button', { name: 'Cancel' }));
    await has(went ? wentThrough('offer') : didNotGo('offer'));
    expect(posts).not.toHaveBeenCalled();
  });

  test('a second press on a dialog still there once it was posted posts nothing more', async () => {
    const p = players();
    renderIn(p.fake, <PostOffer open={0} openMost={null} onClose={() => {}} onPosted={() => {}} />, { instance: p.instance, cards: FACES, packs: PACKS as never });
    const d = await composer();
    await click(await within(d).findByRole('button', { name: 'One more Whoops!' }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await postIt(d);
    await waitFor(async () => expect(await open(p)).toBe(1));
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
    await postIt(d);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
    expect(await open(p)).toBe(1);
  });

  test('signed out while asked after: nothing is said and nothing sent', async () => {
    const { p, d } = await lostPost(false);
    const posts = vi.spyOn(p.fake, 'postOffer');
    const go = hold(p.fake, 'settle');
    await postIt(d);
    await act(async () => { await p.fake.signOut(); });
    await go();
    await act(async () => { p.as('bo'); });
    await screen.findByRole('button', { name: 'Post an offer' });
    for (const text of [SAFE_AGAIN, didNotGo('offer'), wentThrough('offer')]) expect(document.body).not.toHaveTextContent(text);
    expect(posts).not.toHaveBeenCalled();
  });
});

describe('an offer another tab posted with no answer, with the same one made up here', () => {
  async function besideAnother(went: boolean) {
    const { p } = await lostPost(went);
    const tab = secondTab(p.fake, p.ana);
    show(p, tab.page);
    const d = await choose('1');
    await tab.loses();
    await has(SAFE_AGAIN);
    return { p, d, tab, posts: vi.spyOn(tab.page, 'postOffer') };
  }

  test.each([['landed', true], ['not landed', false]] as const)('it is said here too once that tab learns of it: %s', async (_w, went) => {
    const { tab, posts } = await besideAnother(went);
    await tab.learns();
    await has(went ? POSTED : didNotGo('offer'));
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
    expect(posts).not.toHaveBeenCalled();
  });

  test('posted again there once the first came to nothing: it is shown as posted here', async () => {
    const { p, tab, posts } = await besideAnother(false);
    await tab.learns();
    await tab.pressesAgain(() => p.fake.postOffer([card1('whoops')], [wantCard('stick', 1)]));
    await has(POSTED);
    expect(document.body).not.toHaveTextContent(didNotGo('offer'));
    expect(posts).not.toHaveBeenCalled();
    expect(await open(p)).toBe(1);
  });

  test('posted again there with no answer once the first came to nothing: this one says trying again is safe', async () => {
    const { p, tab } = await besideAnother(false);
    await tab.learns();
    await has(didNotGo('offer'));
    p.fake.seed.loseNextAnswer(true);
    await tab.pressesAgain(() => p.fake.postOffer([card1('whoops')], [wantCard('stick', 1)]));
    await has(SAFE_AGAIN);
    expect(document.body).not.toHaveTextContent(didNotGo('offer'));
  });

  test('learned there to have landed while this one cannot ask: the line stays, and pressing here posts no second one', async () => {
    const { p, d, tab, posts } = await besideAnother(true);
    vi.spyOn(tab.page, 'settle').mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    await tab.learns();
    expect(document.body).toHaveTextContent(SAFE_AGAIN);
    await postIt(d);
    await has(POSTED);
    expect(posts).not.toHaveBeenCalled();
    expect(await open(p)).toBe(1);
  });
});

/* ---- taking ---- */
const takeDialog = () => screen.findByRole('dialog', { name: 'Take this offer' });
const takeIt = (d: HTMLElement) => click(within(d).getByRole('button', { name: 'Take' }));
async function offered(p = players()) {
  const id = await post(p, 'bo', [card1('whoops', 2)], [wantCard('stick', 1)]);
  p.as('ana');
  show(p);
  return { p, id };
}
async function openTake() {
  await click(await screen.findByRole('button', { name: /^Take: /u }));
  const d = await takeDialog();
  await within(d).findByText(/in hand/u);
  return d;
}
async function lostTake(went: boolean, p = players()) {
  const o = await offered(p);
  const d = await openTake();
  o.p.fake.seed.loseNextAnswer(went);
  await takeIt(d);
  await has(SAFE_AGAIN);
  return { ...o, d };
}
const TOOK = /You took the offer\./u;

describe('an offer taken with no answer', () => {
  test('the hand is short once it landed: pressing again shows it as taken', async () => {
    const { p, d } = await lostTake(true, players({ ana: { stick: 1 } }));
    expect(within(d).getByRole('button', { name: 'Take' })).not.toHaveAttribute('aria-disabled');
    await takeIt(d);
    await has(TOOK);
    expect(await held(p)).toEqual({ whoops: 2 });
  });

  test('opened again with the hand short and the page still unable to ask: Take stays on, and shows it as taken', async () => {
    const { p, d } = await lostTake(true, players({ ana: { stick: 1 } }));
    const settle = vi.spyOn(p.fake, 'settle').mockResolvedValue({ ok: false, error: 'lost', uncertain: true });
    await click(within(d).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(settle).toHaveBeenCalled());
    const again = await openTake();
    await waitFor(() => expect(within(again).getByRole('button', { name: 'Take' })).not.toHaveAttribute('aria-disabled'));
    settle.mockRestore();
    await takeIt(again);
    await has(TOOK);
    expect(await held(p)).toEqual({ whoops: 2 });
  });

  test('taken again in another tab with no answer once the first came to nothing: this one says trying again is safe', async () => {
    const { p, id } = await lostTake(false);
    const tab = secondTab(p.fake, p.ana);
    show(p, tab.page);
    await openTake();
    await tab.loses();
    await has(SAFE_AGAIN);
    await tab.learns();
    await has(didNotGo('trade'));
    p.fake.seed.loseNextAnswer(true);
    await tab.pressesAgain(() => p.fake.takeOffer(id, [[{ item: 'card', card: 'stick', n: 1 }]]));
    await has(SAFE_AGAIN);
    expect(document.body).not.toHaveTextContent(didNotGo('trade'));
  });

  test('a take that answers after its dialog closed leaves a newer dialog open', async () => {
    const { p, d } = await lostTake(true);
    const go = hold(p.fake, 'settle');
    await takeIt(d);
    await click(within(d).getByRole('button', { name: 'Cancel' }));
    const composing = await choose('2');
    await go();
    await has(TOOK);
    expect(composing.isConnected).toBe(true);
    expect(count(composing)).toHaveValue('2');
  });

  test('not landed and taken by someone else since: the offer is no longer open', async () => {
    const { p, id, d } = await lostTake(false);
    p.fake.seed.cards(p.cy, { stick: 1 });
    /* In one batch, so the screen never sees the other account, which would be a sign-out of this one. */
    await act(async () => {
      p.as('cy');
      const taken = p.fake.takeOffer(id, [[{ item: 'card', card: 'stick', n: 1 }]]);
      p.as('ana');
      expect((await taken).ok).toBe(true);
    });
    await takeIt(d);
    await has('This offer is no longer open.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body).not.toHaveTextContent(TOOK);
    expect((await held(p))['whoops']).toBe(6);
  });

  test.each([['landed', true], ['not landed', false]] as const)('the page finds it by itself with the dialog open: %s', async (_w, went) => {
    const { d } = await lostTake(went);
    await online();
    if (went) { await has(TOOK); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); }
    else { await has(didNotGo('trade')); expect(d.isConnected).toBe(true); }
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
  });

  test.each([['landed', true], ['not landed', false]] as const)('closed and opened again while asked after, sends once: %s', async (_w, went) => {
    const { p, d } = await lostTake(went);
    const takes = vi.spyOn(p.fake, 'takeOffer');
    const go = hold(p.fake, 'settle');
    await takeIt(d);
    await click(within(d).getByRole('button', { name: 'Cancel' }));
    const again = await openTake();
    await takeIt(again);
    await go();
    await has(TOOK);
    expect(takes).toHaveBeenCalledTimes(went ? 0 : 1);
    expect((await held(p))['whoops']).toBe(8);
  });

  test.each([['landed', true], ['not landed', false]] as const)('a page loaded again says what came of it: %s', async (_w, went) => {
    const { p } = await lostTake(went);
    cleanup();
    const later: Fake = { ...p.fake };
    const takes = vi.spyOn(later, 'takeOffer');
    show(p, later);
    await has(went ? wentThrough('trade') : didNotGo('trade'));
    expect(takes).not.toHaveBeenCalled();
  });

  test('signed out while asked after: nothing is said and nothing sent', async () => {
    const { p, d } = await lostTake(false);
    const takes = vi.spyOn(p.fake, 'takeOffer');
    const go = hold(p.fake, 'settle');
    await takeIt(d);
    await act(async () => { await p.fake.signOut(); });
    await go();
    await act(async () => { p.as('cy'); });
    await screen.findByRole('button', { name: 'Post an offer' });
    for (const text of [SAFE_AGAIN, didNotGo('trade'), wentThrough('trade')]) expect(document.body).not.toHaveTextContent(text);
    expect(takes).not.toHaveBeenCalled();
  });
});

/* ---- withdrawing ---- */
async function withdraw() {
  if (screen.queryByRole('button', { name: 'Withdraw it' }) === null) await click(await screen.findByRole('button', { name: /^Withdraw:/u }));
  await click(screen.getByRole('button', { name: 'Withdraw it' }));
}
async function lostWithdraw(went: boolean) {
  const p = players();
  await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
  show(p);
  await screen.findByRole('button', { name: /^Withdraw:/u });
  p.fake.seed.loseNextAnswer(went);
  await withdraw();
  await has(SAFE_AGAIN);
  return p;
}
const WITHDRAWN = 'Withdrawn. 2 Whoops! are back in your hand.';

describe('an offer withdrawn with no answer', () => {
  test('another tab is still sending it and it cannot be asked after: it says so, and sends nothing', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const [offer] = (await p.fake.tradingPage('mine', null, false, null)).rows;
    show(p);
    await screen.findByRole('button', { name: /^Withdraw:/u });
    /* What that tab keeps on this device while its press is on its way. */
    localStorage.setItem(`kb-draft:${p.ana}:press:r1`, JSON.stringify({ kind: 'withdraw', about: offer!.id, said: 'withdraw', note: null, press: { request: 'r1', action: 'withdrawOffer', at: Date.now() }, out: true }));
    vi.spyOn(p.fake, 'settle').mockResolvedValue({ ok: false, error: 'offline', uncertain: true });
    const withdraws = vi.spyOn(p.fake, 'withdrawOffer');
    await withdraw();
    await has(SAFE_AGAIN);
    expect(withdraws).not.toHaveBeenCalled();
  });

  test('pressed again on a row still on its way out, a withdrawn offer is asked for once', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    show(p);
    await screen.findByRole('button', { name: /^Withdraw:/u });
    const withdraws = vi.spyOn(p.fake, 'withdrawOffer');
    /* The list is not read again yet, so the row stays. */
    vi.spyOn(p.fake, 'tradingPage').mockImplementation(() => new Promise(() => {}));
    await withdraw();
    await has(WITHDRAWN);
    await withdraw();
    expect(withdraws).toHaveBeenCalledTimes(1);
  });

  test('keeps saying trying again is safe after "Keep it open" and asking again', async () => {
    const p = await lostWithdraw(false);
    await click(screen.getByRole('button', { name: 'Keep it open' }));
    await click(screen.getByRole('button', { name: /^Withdraw:/u }));
    expect(screen.getByRole('alert')).toHaveTextContent(SAFE_AGAIN);
    await withdraw();
    await has(WITHDRAWN);
    expect((await held(p))['whoops']).toBe(6);
  });

  test.each([['landed', true], ['not landed', false]] as const)('the page finds it by itself: %s', async (_w, went) => {
    const p = await lostWithdraw(went);
    const withdraws = vi.spyOn(p.fake, 'withdrawOffer');
    await online();
    await has(went ? wentThrough('withdrawal') : didNotGo('withdrawal'));
    expect(document.body).not.toHaveTextContent(SAFE_AGAIN);
    expect(withdraws).not.toHaveBeenCalled();
  });

  test.each([['landed', true], ['not landed', false]] as const)('a page loaded again says what came of it: %s', async (_w, went) => {
    const p = await lostWithdraw(went);
    cleanup();
    const later: Fake = { ...p.fake };
    show(p, later);
    await has(went ? wentThrough('withdrawal') : didNotGo('withdrawal'));
  });

  test('signed out while asked after: nothing is said and nothing sent', async () => {
    const p = await lostWithdraw(false);
    const withdraws = vi.spyOn(p.fake, 'withdrawOffer');
    const go = hold(p.fake, 'settle');
    await withdraw();
    await act(async () => { await p.fake.signOut(); });
    await go();
    await act(async () => { p.as('bo'); });
    await screen.findByRole('button', { name: 'Post an offer' });
    for (const text of [SAFE_AGAIN, didNotGo('withdrawal'), wentThrough('withdrawal')]) expect(document.body).not.toHaveTextContent(text);
    expect(withdraws).not.toHaveBeenCalled();
  });
});
