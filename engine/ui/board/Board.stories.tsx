import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Fake } from '../data/fake.ts';
import type { Instance } from '../../rules/types.ts';
import type { World } from '../story.tsx';
import { useEffect } from 'react';
import { userEvent, within } from 'storybook/test';
import { LoadedBoard } from '../loaded.tsx';
import { usePlayer } from '../player.tsx';

const meta: Meta<typeof LoadedBoard> = { title: 'Board/Thread list', component: LoadedBoard, args: { slug: 'general' } };
export default meta;

type Story = StoryObj<typeof LoadedBoard>;

const T0 = Date.UTC(2026, 9, 20, 12);
const HOUR = 3_600_000;

const players = (fake: Fake, instance: Instance, withCharacter = true) => {
  const me = fake.seed.account('story-player');
  const mine = withCharacter ? fake.seed.character(me, 'Pipewrench', instance.classes[0]!.key, { at: T0 }) : null;
  const spritey = fake.seed.character(fake.seed.account('story-other'), 'Spritey', instance.classes[0]!.key, { at: T0 });
  const general = instance.boards.find((b) => !b.system)!.slug;
  fake.signInAs(me);
  return { me, mine, spritey, general, system: instance.boards.find((b) => b.system)!.slug };
};

const threads: World = (fake, instance) => {
  const w = players(fake, instance);
  const a = fake.seed.thread(w.general, w.spritey, 'The Crimson Incident', 'It began.', { at: T0 });
  for (let i = 0; i < 30; i++) fake.seed.post(a.thread, w.mine, `Reply ${i + 1}`, { at: T0 + (i + 1) * HOUR });
  void fake.markRead(a.thread, 12, null);
  const b = fake.seed.thread(w.general, w.mine, 'Sitcom Room discourse', 'Discuss.', { at: T0 + 2 * HOUR });
  for (let i = 0; i < 6; i++) fake.seed.post(b.thread, w.spritey, `Take ${i + 1}`, { at: T0 + 3 * HOUR + i * HOUR });
  fake.seed.views(b.thread, 44);
  fake.seed.thread(w.general, w.spritey, 'post your desk', 'Go.', { at: T0 + 4 * HOUR });
};

export const Threads: Story = { parameters: { world: threads, path: '/b/general' } };
export const Empty: Story = { parameters: { world: ((fake, instance) => { players(fake, instance); }) satisfies World, path: '/b/general' } };
export const NoCharacterYet: Story = { parameters: { world: ((fake, instance) => { players(fake, instance, false); }) satisfies World, path: '/b/general' } };
export const ManyThreadsPageTwo: Story = {
  parameters: {
    world: ((fake, instance) => {
      const w = players(fake, instance);
      for (let i = 0; i < 100; i++) fake.seed.thread(w.general, w.spritey, `Thread ${i + 1}`, 'x', { at: T0 + i * 60_000 });
    }) satisfies World,
    path: '/b/general?page=2',
  },
};
export const TheSystemsBoard: Story = {
  args: { slug: 'announcements' },
  parameters: {
    world: ((fake, instance) => {
      const w = players(fake, instance);
      fake.seed.thread(w.system, null, 'The Bulletin', 'Tonight.', { at: T0 });
    }) satisfies World,
    path: '/b/announcements',
  },
};
export const SignedOut: Story = { parameters: { world: (() => {}) satisfies World, path: '/b/general' } };

/** Start a thread while its form is open: the Chrome button drawn pressed in (aria-expanded), the form's primary button beneath. */
export const StartAThreadOpen: Story = {
  parameters: { world: threads, path: '/b/general' },
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Start a thread' })); },
};

/** A thread was moved to another board a few days ago: its old board lists a stub under its own threads, saying where it went. */
export const MovedAwayStub: Story = {
  parameters: {
    world: ((fake, instance) => {
      const w = players(fake, instance);
      fake.seed.board('off-topic', 'Off Topic', 'Elsewhere.');
      const a = fake.seed.thread(w.general, w.spritey, 'The Crimson Incident', 'It began.', { at: T0 });
      const b = fake.seed.thread(w.general, w.spritey, 'Best bread, ranked', 'Discuss.', { at: T0 + 2 * HOUR });
      fake.seed.moveThread(b.thread, 'off-topic', { at: fake.clock.now() - 2 * 86_400_000 });
      void fake.markRead(a.thread, 1, null);
    }) satisfies World,
    path: '/b/general',
  },
};

/** A board merged into another: one plain line that links to where its threads went, and nothing to do here. */
export const ClosedMerged: Story = {
  args: { slug: 'off-topic' },
  parameters: {
    world: ((fake, instance) => {
      const w = players(fake, instance);
      fake.seed.board('off-topic', 'Off Topic', 'Elsewhere.');
      fake.seed.thread('off-topic', w.spritey, 'Best bread, ranked', 'Discuss.', { at: T0 });
      fake.seed.closeBoard('off-topic', { mergedInto: w.general });
    }) satisfies World,
    path: '/b/off-topic',
  },
};

/** A board whose making was reversed: closed, and says where its threads are. */
export const ClosedNotMerged: Story = {
  args: { slug: 'short-lived' },
  parameters: {
    world: ((fake, instance) => {
      const w = players(fake, instance);
      fake.seed.board('short-lived', 'Short Lived', 'Briefly.');
      fake.seed.closeBoard('short-lived', { fallback: w.general });
    }) satisfies World,
    path: '/b/short-lived',
  },
};

/** The staff board with two pinned announcements: each a row with "Sticky:" in bold, oldest pin first, above the rest. */
export const StaffStickies: Story = {
  args: { slug: 'announcements' },
  parameters: {
    world: ((fake, instance) => {
      const w = players(fake, instance);
      const first = fake.seed.thread(w.system, null, 'Improvement Initiative #1: World -1 (please read)', 'Per the board.', { at: T0 });
      const second = fake.seed.thread(w.system, null, 'Improvement Initiative #FINAL: Everything is World -1', 'Circling back.', { at: T0 + HOUR });
      fake.seed.thread(w.system, null, 'The Bulletin', 'Tonight.', { at: T0 + 2 * HOUR });
      fake.seed.stickyPin(first.thread, { at: T0 + 1000 });
      fake.seed.stickyPin(second.thread, { at: T0 + HOUR + 1000 });
    }) satisfies World,
    path: '/b/announcements',
  },
};

/*
 * A thread started with no answer (docs/plans/2026-12-24-one-press-plan.md, Task 5): the fake loses the next answer, `went` saying whether the thread was made first.
 * "Did not go through" is the page asking again, as it does when the browser is online again.
 */
const losing = (went: boolean): World => (fake, instance) => { threads(fake, instance); fake.seed.loseNextAnswer(went); };
const said = (canvas: ReturnType<typeof within>, words: RegExp) => canvas.findByText(words, {}, { timeout: 5000 });
const startLost = async (canvas: ReturnType<typeof within>) => {
  await userEvent.click(await canvas.findByRole('button', { name: 'Start a thread' }));
  await userEvent.type(await canvas.findByRole('textbox', { name: 'Title' }), 'A new one');
  await userEvent.type(canvas.getByRole('textbox', { name: 'First post' }), 'Its first words.');
  await userEvent.click(canvas.getByRole('button', { name: 'Start thread' }));
  await said(canvas, /^No answer came back/u);
};
export const StartNoAnswer: Story = { parameters: { world: losing(false), path: '/b/general' }, play: async ({ canvasElement }) => { await startLost(within(canvasElement)); } };
export const StartDidNotGoThrough: Story = {
  parameters: { world: losing(false), path: '/b/general' },
  play: async ({ canvasElement }) => { const c = within(canvasElement); await startLost(c); window.dispatchEvent(new Event('online')); await said(c, /^Your thread didn't go through/u); },
};
export const StartMakesASecond: Story = {
  parameters: { world: losing(true), path: '/b/general' },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await startLost(c);
    await userEvent.type(c.getByRole('textbox', { name: 'Title' }), ', again');
    await userEvent.click(c.getByRole('button', { name: 'Start thread' }));
    await said(c, /^That thread was posted/u);
  },
};

/** The HUD's swap to the player's other character, when the story says so. */
const SWAP = 'story-swap';
function OnSwap() {
  const { actingCharacters, hudCharacter, setHudCharacter } = usePlayer();
  useEffect(() => {
    const swap = () => { const other = actingCharacters.find((c) => c.id !== hudCharacter?.id); if (other) setHudCharacter(other.id); };
    window.addEventListener(SWAP, swap);
    return () => window.removeEventListener(SWAP, swap);
  }, [actingCharacters, hudCharacter?.id, setHudCharacter]);
  return null;
}
/** Words started as one character, with another in the HUD: the first press only confirms. */
export const StartAsAnotherCharacter: Story = {
  parameters: {
    world: ((fake, instance) => { const w = players(fake, instance); fake.seed.thread(w.general, w.spritey, 'post your desk', 'Go.', { at: T0 }); fake.seed.character(w.me, 'Zed', instance.classes[0]!.key, { at: T0 }); fake.seed.loseNextAnswer(false); }) satisfies World,
    path: '/b/general',
  },
  render: (args) => <><LoadedBoard {...args} /><OnSwap /></>,
  play: async ({ canvasElement }) => { const c = within(canvasElement); await startLost(c); window.dispatchEvent(new Event(SWAP)); await said(c, /^now posting as/u); },
};
