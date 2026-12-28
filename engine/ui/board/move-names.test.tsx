/**
 * Every place that draws a move of the three kinds that build the board names what it moved, by current names (the fangame split, Task 3): the admin queue (waiting and in force),
 * a Boss's moderation log, and the overlay on a move's notice. A merge names the board that closes and the board that takes its threads, each as itself; a thread move names the
 * thread, the board it left and the board it went to; a sentence never names the wrong board.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { LoadedProfile, LoadedQueue } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { MoveNotice } from './MoveNotice.tsx';
import { MoveSentence } from './MoveSentence.tsx';
import { seedMoves, type MoveWorld } from './move-world.ts';

beforeEach(() => localStorage.clear());

/** The first board is called "Pointless Toast Palace" now (its rename is in force), the second "Off Topic"; a third board, "Minus World", and a thread on the first, "Best bread, ranked". */
function world(options: { readonly signIn?: 'player' | 'admin' } = {}) {
  const fake = buildWorld();
  const w = seedMoves(fake, testInstance, { signIn: options.signIn ?? 'admin' });
  fake.seed.board('minus-world', 'Minus World');
  const thread = fake.seed.thread(w.general, w.spritey, 'Best bread, ranked', 'Discuss.').thread;
  return { fake, w, thread };
}
const landed = (fake: Fake, w: MoveWorld, thread: string) => {
  /* A thread moved from the first board to Minus World, and the second board merged into the first: both in force, both the Director's. */
  fake.seed.moveThread(thread, 'minus-world');
  const move = fake.seed.move('director', { board: '', name: '', lasting: { kind: 'moveThread', params: { thread, board: 'minus-world' } } });
  const merge = fake.seed.move('director', { board: '', name: '', lasting: { kind: 'mergeBoard', params: { board: w.second, into: w.general } } });
  return { move, merge };
};
const sentence = (h: HTMLElement) => h.textContent?.replace(/\s+/gu, ' ').trim();

describe('the admin queue', () => {
  test('a waiting thread move names the thread, the board it leaves and the board it goes to; a waiting merge names the board that closes and the one that takes its threads', async () => {
    const { fake, w, thread } = world();
    fake.seed.queueMove('director', { board: '', name: '', goLiveAt: fake.clock.now() + 3_600_000, lasting: { kind: 'moveThread', params: { thread, board: 'minus-world' } } });
    fake.seed.queueMove('director', { board: '', name: '', goLiveAt: fake.clock.now() + 7_200_000, lasting: { kind: 'mergeBoard', params: { board: w.second, into: w.general } } });
    renderIn(fake, <LoadedQueue now={fake.clock.now()} />, { path: '/admin/queue' });
    const waiting = await screen.findByRole('region', { name: /^Waiting to land/u });
    const heads = within(waiting).getAllByRole('heading', { level: 3 });
    expect(await within(waiting).findByText(/^Move Best bread, ranked from$/u)).toBeInTheDocument();
    expect(heads.map(sentence)).toContain('Move Best bread, ranked from Pointless Toast Palace to Minus World');
    expect(heads.map(sentence)).toContain('Merge Off Topic into Pointless Toast Palace');
  });

  test('a move in force names them the same way', async () => {
    const { fake, w, thread } = world();
    landed(fake, w, thread);
    renderIn(fake, <LoadedQueue now={fake.clock.now()} />, { path: '/admin/queue' });
    const inForce = await screen.findByRole('region', { name: /^In force/u });
    await within(inForce).findByText(/^Moved Best bread, ranked from$/u);
    const heads = within(inForce).getAllByRole('heading', { level: 3 }).map(sentence);
    expect(heads).toContain('Moved Best bread, ranked from Pointless Toast Palace to Minus World');
    expect(heads).toContain('Merged Off Topic into Pointless Toast Palace');
  });
});

describe('a Boss\'s moderation log', () => {
  test('names the thread and both boards of a thread move, and both boards of a merge', async () => {
    const { fake, w, thread } = world();
    landed(fake, w, thread);
    renderIn(fake, <LoadedProfile id={w.director} />, { path: `/c/${w.director}` });
    const log = await screen.findByRole('table', { name: 'Moderation log' });
    await within(log).findByText(/^Moved Best bread, ranked from$/u);
    const cells = within(log).getAllByRole('cell').map(sentence);
    expect(cells).toContain('Moved Best bread, ranked from Pointless Toast Palace to Minus World');
    expect(cells).toContain('Merged Off Topic into Pointless Toast Palace');
  });
});

describe('the overlay on a move\'s notice', () => {
  test('a merge says which board closed and which took its threads, never the one twice', async () => {
    const { fake, w, thread } = world();
    const { merge } = landed(fake, w, thread);
    renderIn(fake, <MoveNotice act={merge} />, { path: '/' });
    await userEvent.click(await screen.findByRole('button', { name: /^WAY OUT:/u }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('The Boss merged Off Topic into Pointless Toast Palace.');
  });

  test('a thread move names the thread and the boards', async () => {
    const { fake, w, thread } = world();
    const { move } = landed(fake, w, thread);
    renderIn(fake, <MoveNotice act={move} />, { path: '/' });
    await userEvent.click(await screen.findByRole('button', { name: /^WAY OUT:/u }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog).toHaveTextContent('The Boss moved Best bread, ranked from Pointless Toast Palace to Minus World.'));
  });
});

describe('the names of moved threads are read once for a page', () => {
  test('the queue and the log read a page of thread moves with one call, not one for each row', async () => {
    const { fake, w, thread } = world();
    const other = fake.seed.thread(w.general, w.spritey, 'Another thread', 'x').thread;
    for (const t of [thread, other]) {
      fake.seed.moveThread(t, 'minus-world');
      fake.seed.move('director', { board: '', name: '', lasting: { kind: 'moveThread', params: { thread: t, board: 'minus-world' } } });
      fake.seed.queueMove('director', { board: '', name: '', goLiveAt: fake.clock.now() + 3_600_000, lasting: { kind: 'moveThread', params: { thread: t, board: 'minus-world' } } });
    }
    const spy = vi.spyOn(fake, 'moveThreadNames');
    renderIn(fake, <LoadedQueue now={fake.clock.now()} />, { path: '/admin/queue' });
    await screen.findByText(/^Moved Best bread, ranked from$/u);
    await screen.findByText(/^Moved Another thread from$/u);
    await screen.findByText(/^Move Best bread, ranked from$/u);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toHaveLength(4);
  });

  test('a sentence whose move changes reads the new move\'s thread, not the one before', async () => {
    const { fake, w, thread } = world();
    const other = fake.seed.thread(w.general, w.spritey, 'Another thread', 'x').thread;
    fake.seed.moveThread(thread, 'minus-world');
    fake.seed.moveThread(other, 'minus-world');
    const boards = await fake.boardNames();
    const to = boards.find((b) => b.slug === 'minus-world')!.id;
    function Swap() {
      const [t, setT] = useState(thread);
      return <><button type="button" onClick={() => setT(other)}>swap</button><MoveSentence kind="moveThread" params={{ thread: t, board: to }} boards={boards} tense="plan" /></>;
    }
    renderIn(fake, <Swap />, { path: '/' });
    await screen.findByText(/^Move Best bread, ranked from$/u);
    await userEvent.click(screen.getByRole('button', { name: 'swap' }));
    await screen.findByText(/^Move Another thread from$/u);
    expect(screen.queryByText(/Best bread/u)).toBeNull();
  });
});

describe('the slots of machine moves', () => {
  const slotOf = async (fake: Fake) => (await fake.machine()).find((s) => 'card' in s.item && s.item.card === 'whoops')!.id;
  const machineMove = (fake: Fake, kind: string, params: Record<string, unknown>) => fake.seed.move('director', { board: '', name: '', lasting: { kind, params } });
  const said = (h: HTMLElement) => sentence(h);
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 50); });

  test('the queue and the log each read a page of machine moves with one call', async () => {
    const { fake, w } = world();
    const slot = await slotOf(fake);
    machineMove(fake, 'flashSale', { slot, hours: 24 });
    machineMove(fake, 'pullSlot', { slot });
    fake.seed.queueMove('director', { board: '', name: '', goLiveAt: fake.clock.now() + 3_600_000, lasting: { kind: 'repriceSlot', params: { slot, percent: 50 } } });
    const spy = vi.spyOn(fake, 'moveSlots');
    const queue = renderIn(fake, <LoadedQueue now={fake.clock.now()} />, { path: '/admin/queue' });
    await screen.findByText(/^Opened a flash sale on$/u);
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toHaveLength(3);
    queue.unmount();
    spy.mockClear();
    renderIn(fake, <LoadedProfile id={w.director} />, { path: `/c/${w.director}` });
    const log = await screen.findByRole('table', { name: 'Moderation log' });
    await waitFor(() => expect(within(log).getAllByRole('cell').map(sentence)).toContain('Pulled Whoops! from the machine'));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test('more than 50 moves take a second call', async () => {
    const { fake } = world();
    const slot = await slotOf(fake);
    const acts = Array.from({ length: 51 }, () => machineMove(fake, 'pullSlot', { slot }));
    const spy = vi.spyOn(fake, 'moveSlots');
    const view = renderIn(fake, <>{acts.map((act) => <p key={act}><MoveSentence kind="pullSlot" params={{ slot }} boards={[]} tense="done" act={act} /></p>)}</>);
    await waitFor(() => expect([...view.container.querySelectorAll('p')].map(said)).toEqual(acts.map(() => 'Pulled Whoops! from the machine')));
    expect(spy.mock.calls.map((c) => c[0].length)).toEqual([50, 1]);
  });

  for (const failing of ['moveSlots', 'moveThreadNames'] as const) {
    test(`${failing} failing, even at once, leaves the other read's answer`, async () => {
      const { fake, w, thread } = world();
      const slot = await slotOf(fake);
      const { move } = landed(fake, w, thread);
      const pull = machineMove(fake, 'pullSlot', { slot });
      const boards = await fake.boardNames();
      const to = boards.find((b) => b.slug === 'minus-world')!.id;
      vi.spyOn(fake, failing).mockImplementation(() => { throw new Error('refused'); });
      const ofThread = <p key="thread"><MoveSentence kind="moveThread" params={{ thread, board: to }} boards={boards} tense="done" act={move} /></p>;
      const ofSlot = <p key="slot"><MoveSentence kind="pullSlot" params={{ slot }} boards={[]} tense="done" act={pull} /></p>;
      /* The read that fails is asked first, so a failure that reached the other would show. */
      const view = renderIn(fake, <>{failing === 'moveSlots' ? [ofSlot, ofThread] : [ofThread, ofSlot]}</>);
      await waitFor(() => expect([...view.container.querySelectorAll('p')].map(said)).toEqual(failing === 'moveSlots'
        ? ['Pulled a slot from the machine', 'Moved Best bread, ranked from Pointless Toast Palace to Minus World']
        : ['Moved a thread to Minus World', 'Pulled Whoops! from the machine']));
    });
  }

  test('a sentence handed another move never shows the slot of the one before', async () => {
    const { fake } = world();
    const slot = await slotOf(fake);
    const one = machineMove(fake, 'pullSlot', { slot });
    const two = machineMove(fake, 'pullSlot', { slot: '00000000-0000-4000-9000-0000000000ff' });
    function Swap() {
      const [n, setN] = useState(0);
      return <><button type="button" onClick={() => setN(1)}>swap</button><p><MoveSentence kind="pullSlot" params={{ slot: n === 0 ? slot : '00000000-0000-4000-9000-0000000000ff' }} boards={[]} tense="done" act={n === 0 ? one : two} /></p></>;
    }
    const view = renderIn(fake, <Swap />, { path: '/' });
    await waitFor(() => expect(said(view.container.querySelector('p')!)).toBe('Pulled Whoops! from the machine'));
    await userEvent.click(screen.getByRole('button', { name: 'swap' }));
    expect(said(view.container.querySelector('p')!)).toBe('Pulled a slot from the machine');
    await settle();
    expect(said(view.container.querySelector('p')!)).toBe('Pulled a slot from the machine');
  });

  describe('a sentence handed a second move of the same slot', () => {
    type Answers = Awaited<ReturnType<Fake['moveSlots']>>;
    async function swapped() {
      const { fake } = world();
      const slot = await slotOf(fake);
      const [one, two] = [50, 200].map((percent) => machineMove(fake, 'repriceSlot', { slot, percent })) as [string, string];
      const answers = { [one]: { card: 'whoops', pack: null, was: 100, price: 50 }, [two]: { card: 'whoops', pack: null, was: 100, price: 200 } };
      const held = new Map<string, () => void>();
      vi.spyOn(fake, 'moveSlots').mockImplementation((items) => new Promise<Answers>((resolve) => { held.set(items[0]!.act!, () => resolve(answers)); }) as never);
      function Swap() {
        const [n, setN] = useState(0);
        return <><button type="button" onClick={() => setN(1)}>swap</button><p><MoveSentence kind="repriceSlot" params={{ slot, percent: n === 0 ? 50 : 200 }} boards={[]} tense="done" act={n === 0 ? one : two} /></p></>;
      }
      const view = renderIn(fake, <Swap />, { path: '/' });
      const answer = async (act: string) => { await waitFor(() => expect(held.has(act)).toBe(true)); held.get(act)!(); await settle(); };
      return { one, two, answer, swap: () => userEvent.click(screen.getByRole('button', { name: 'swap' })), text: () => said(view.container.querySelector('p')!) };
    }

    test('says nothing of the first one\'s price, and comes to say its own', async () => {
      const { one, two, answer, swap, text } = await swapped();
      await answer(one);
      expect(text()).toBe('Repriced Whoops! to 50% of its price, from 1.00 to 0.50 orbs');
      await swap();
      expect(text()).toBe('Repriced a slot to 200% of its price');
      await answer(two);
      expect(text()).toBe('Repriced Whoops! to 200% of its price, from 1.00 to 2.00 orbs');
    });

    test('keeps its own when the first one\'s answer comes late', async () => {
      const { one, two, answer, swap, text } = await swapped();
      await waitFor(() => expect(text()).toBe('Repriced a slot to 50% of its price'));
      await settle();
      await swap();
      await answer(two);
      await answer(one);
      expect(text()).toBe('Repriced Whoops! to 200% of its price, from 1.00 to 2.00 orbs');
    });
  });

  test('a card or a pack this build does not list is a slot, with no price', async () => {
    const { fake } = world();
    const slot = await slotOf(fake);
    const act = machineMove(fake, 'repriceSlot', { slot, percent: 50 });
    for (const item of [{ card: 'gone', pack: null }, { card: null, pack: 'gone' }]) {
      const spy = vi.spyOn(fake, 'moveSlots').mockResolvedValue({ [act]: { ...item, was: 100, price: 50 } });
      const view = renderIn(fake, <p><MoveSentence kind="repriceSlot" params={{ slot, percent: 50 }} boards={[]} tense="done" act={act} /></p>);
      await waitFor(() => expect(spy).toHaveBeenCalled());
      await settle();
      expect(said(view.container)).toBe('Repriced a slot to 50% of its price');
      view.unmount();
      spy.mockRestore();
    }
  });

  test('a move from before the stamp names the card and says no price', async () => {
    const { fake } = world();
    const slot = await slotOf(fake);
    const act = machineMove(fake, 'flashSale', { slot, hours: 24 });
    vi.spyOn(fake, 'moveSlots').mockResolvedValue({ [act]: { card: 'whoops', pack: null, was: null, price: null } });
    const view = renderIn(fake, <p><MoveSentence kind="flashSale" params={{ slot, hours: 24 }} boards={[]} tense="done" act={act} /></p>);
    await waitFor(() => expect(said(view.container)).toBe('Opened a flash sale on Whoops! for 24 hours'));
  });
});
