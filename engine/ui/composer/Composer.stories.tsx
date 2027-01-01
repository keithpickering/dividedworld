import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useKayfa } from '../context.tsx';
import { hudKey } from '../player.tsx';
import type { World } from '../story.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';
import { LoadedThread } from '../loaded.tsx';

function ShortThread() {
  const { api } = useKayfa();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      for (const board of await api.boards()) {
        const found = (await api.threads(board.id, { offset: 0, limit: 50 })).threads.find((t) => t.title === 'Reply here');
        if (found) { setId(found.id); return; }
      }
    })();
  }, [api]);
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}

const meta: Meta<typeof ShortThread> = { title: 'Composer/Quick reply', component: ShortThread };
export default meta;
type Story = StoryObj<typeof ShortThread>;

const world: World = (fake, instance) => {
  const me = fake.seed.account('story-player');
  const mine = fake.seed.character(me, 'Pipewrench', instance.classes[0]!.key);
  fake.seed.character(me, 'Mrs. Hooligan', (instance.classes[1] ?? instance.classes[0]!).key);
  const other = fake.seed.character(fake.seed.account('story-other'), 'Spritey', instance.classes[0]!.key);
  const general = instance.boards.find((b) => !b.system)!.slug;
  const t = fake.seed.thread(general, other, 'Reply here', 'A post to answer, or to spin a thread from.');
  fake.seed.post(t.thread, mine, 'My own post, which I can edit.');
  fake.signInAs(me);
};

/** The reply box at the foot, with its toolbar and preview toggle. */
export const QuickReply: Story = { parameters: { world } };

/**
 * Pipewrench barred from General by the Boss's move: the barred box where the reply box would be, with the way out. The same player's other mask, Mrs. Hooligan, posts freely
 * (swap in the HUD). `state` is where Pipewrench's apology stands.
 */
const barred = (state: 'none' | 'waiting' | 'rejected'): World => (fake, instance) => {
  const me = fake.seed.account('story-player');
  const mine = fake.seed.character(me, 'Pipewrench', instance.classes[0]!.key);
  fake.seed.character(me, 'Mrs. Hooligan', (instance.classes[1] ?? instance.classes[0]!).key);
  const other = fake.seed.character(fake.seed.account('story-other'), 'Spritey', instance.classes[0]!.key);
  const general = instance.boards.find((b) => !b.system)!.slug;
  fake.seed.thread(general, other, 'Reply here', 'A post to answer.');
  fake.seed.staff('story-boss', 'The Director', 'boss');
  const group = instance.groups.conferred.find((g) => g.tone === 'punishment')!.key;
  const move = fake.seed.groupMove('story-boss', { character: mine, group, board: general, at: Date.now() - 3_600_000, expiresAt: Date.now() + 3 * 86_400_000 });
  if (state === 'waiting') fake.seed.apology(mine, move, 'pending');
  if (state === 'rejected') fake.seed.apology(mine, move, 'rejected', { at: Date.now() - 3_600_000 });
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  /* The HUD starts on the first of the player's characters by name (Mrs. Hooligan); the story is about Pipewrench, so the HUD is set to it as a player's choice is kept. */
  try { globalThis.localStorage?.setItem(hudKey(me), mine); } catch { /* the default holds */ }
};

export const BarredBox: Story = { parameters: { world: barred('none') } };
export const BarredApologyWaiting: Story = { parameters: { world: barred('waiting') } };
export const BarredApologyRejected: Story = { parameters: { world: barred('rejected') } };

/** The barred box's Appeal opened: the appeal form on the move, with the staff member who hears it, the price, and what each ruling does. */
export const BarredAppealForm: Story = {
  parameters: { world: barred('none') },
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: /^Appeal to the Boss/u })); },
};

/** The reply world with a second character whose name begins as Pipewrench's does, so `@pi` lists more than one. */
const withNames: World = (fake, instance) => {
  world(fake, instance);
  const other = fake.seed.account('story-other-two');
  fake.seed.character(other, 'Pipewrench II', instance.classes[0]!.key);
  fake.seed.character(other, 'Pippa Pipe', instance.classes[1]?.key ?? instance.classes[0]!.key);
};

const typeMention = async (canvasElement: HTMLElement) => {
  const box = await within(canvasElement).findByRole('textbox', { name: 'Your reply' });
  await userEvent.click(box);
  await userEvent.type(box, 'Thanks, @pi');
  await within(canvasElement.ownerDocument.body).findByRole('listbox');
};

/** The `@` list open under the caret near the top of the box: a row for each character that has debuted and matches. */
export const MentionListBelow: Story = { parameters: { world: withNames }, play: async ({ canvasElement }) => { await typeMention(canvasElement); } };

/**
 * The same list where the box sits at the foot of the screen (the thread is pinned to the bottom of the viewport), so there is no room under the caret's line: the list flips above it.
 */
export const MentionListAbove: Story = {
  parameters: { world: withNames },
  decorators: [(Render) => <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0 }}><Render /></div>],
  play: async ({ canvasElement }) => { await typeMention(canvasElement); },
};

/*
 * A press with no answer (docs/plans/2026-12-24-one-press-plan.md, Task 5), for a reply, an edit and an apology. The fake loses the next answer: `went` says whether the
 * write reached the server first. "Did not go through" is the page asking again, as it does when the browser is online again; "second" is the words changed after a press
 * that had landed.
 */
const losing = (went: boolean, from: World = world): World => (fake, instance) => { from(fake, instance); fake.seed.loseNextAnswer(went); };
type Canvas = ReturnType<typeof within>;
/** The form's line saying `words`. */
const said = (canvas: Canvas, words: RegExp) => canvas.findByText(words, {}, { timeout: 5000 });
const askAgain = () => { window.dispatchEvent(new Event('online')); };

const replyLost = async (canvas: Canvas) => {
  await userEvent.type(await canvas.findByRole('textbox', { name: 'Your reply' }), 'My answer to that.');
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
  await said(canvas, /^No answer came back/u);
};
export const ReplyNoAnswer: Story = { parameters: { world: losing(false) }, play: async ({ canvasElement }) => { await replyLost(within(canvasElement)); } };
export const ReplyDidNotGoThrough: Story = {
  parameters: { world: losing(false) },
  play: async ({ canvasElement }) => { const c = within(canvasElement); await replyLost(c); askAgain(); await said(c, /^Your reply didn't go through/u); },
};
export const ReplyMakesASecond: Story = {
  parameters: { world: losing(true) },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await replyLost(c);
    await userEvent.type(c.getByRole('textbox', { name: 'Your reply' }), ' And more.');
    await userEvent.click(c.getByRole('button', { name: 'Send' }));
    await said(c, /^That reply was posted/u);
  },
};

const editLost = async (canvas: Canvas) => {
  await userEvent.click(await canvas.findByRole('button', { name: 'Edit' }));
  await userEvent.type(canvas.getByRole('textbox', { name: 'Your edit' }), ' Changed.');
  await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
  await said(canvas, /^No answer came back/u);
};
export const EditNoAnswer: Story = { parameters: { world: losing(false) }, play: async ({ canvasElement }) => { await editLost(within(canvasElement)); } };
export const EditDidNotGoThrough: Story = {
  parameters: { world: losing(false) },
  play: async ({ canvasElement }) => { const c = within(canvasElement); await editLost(c); askAgain(); await said(c, /^Your edit didn't go through/u); },
};
export const EditMakesASecond: Story = {
  parameters: { world: losing(true) },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await editLost(c);
    await userEvent.type(c.getByRole('textbox', { name: 'Your edit' }), ' Again.');
    await userEvent.click(c.getByRole('button', { name: 'Save' }));
    await said(c, /^That edit was saved/u);
  },
};

const apologyLost = async (canvas: Canvas) => {
  await userEvent.click(await canvas.findByRole('button', { name: 'Write an apology' }));
  await userEvent.type(canvas.getByRole('textbox', { name: 'Thread title' }), 'About the other day');
  await userEvent.type(canvas.getByRole('textbox', { name: 'Your apology' }), 'I am sorry.');
  const send = canvas.getByRole('button', { name: 'Send apology' });
  await waitFor(() => expect(send).toBeEnabled());
  await userEvent.click(send);
  await said(canvas, /^No answer came back/u);
};
export const ApologyNoAnswer: Story = { parameters: { world: losing(false, barred('none')) }, play: async ({ canvasElement }) => { await apologyLost(within(canvasElement)); } };
export const ApologyDidNotGoThrough: Story = {
  parameters: { world: losing(false, barred('none')) },
  play: async ({ canvasElement }) => { const c = within(canvasElement); await apologyLost(c); askAgain(); await said(c, /^Your apology didn't go through/u); },
};
export const ApologyWasPosted: Story = {
  parameters: { world: losing(true, barred('none')) },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await apologyLost(c);
    await userEvent.type(c.getByRole('textbox', { name: 'Your apology' }), ' Truly.');
    await userEvent.click(c.getByRole('button', { name: 'Send apology' }));
    await said(c, /^That apology was posted/u);
  },
};

/** "Describe your pictures" under the reply box, for a draft holding `files` (pictures the instance's site serves, /intro/); the second starts with words of its own. */
const describing = (files: readonly string[], open: boolean): Story => ({
  parameters: { world },
  play: async ({ canvasElement }) => {
    const box = await within(canvasElement).findByRole('textbox', { name: 'Your reply' });
    const draft = files.map((file, i) => `[img${i === 1 ? '=Gabe waving from an island' : ''}]${location.origin}/intro/${file}[/img]`).join('\n');
    /* The box may start with a reply kept from before. */
    await userEvent.clear(box);
    await userEvent.paste(draft);
    const heading = await within(canvasElement).findByText('Describe your pictures');
    if (open) await userEvent.click(heading);
  },
});
const FIVE = ['gif-masks.gif', 'gabe-island.png', 'gif-whoops.gif', 'gif-boos.gif', 'gif-adflock.gif'];

export const OnePictureFolded: Story = describing(FIVE.slice(0, 1), false);
export const OnePictureOpen: Story = describing(FIVE.slice(0, 1), true);
export const FivePicturesFolded: Story = describing(FIVE, false);
export const FivePicturesOpen: Story = describing(FIVE, true);
