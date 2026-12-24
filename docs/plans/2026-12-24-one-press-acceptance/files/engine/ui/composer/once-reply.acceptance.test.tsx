/**
 * Acceptance (docs/plans/2026-12-24-one-press-plan.md, Task 5): a reply, an edit and a spun thread whose answer never came keep what was
 * written and say that sending again is safe; the next press never writes twice, and the page settles them when it is online again.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedBoard } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function page() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A short thread', 'post 1');
  const mine = fake.seed.post(thread, pipe, 'post 2');
  fake.signInAs(me);
  const doc = (await fake.threadPage(thread, { page: null, seq: null }, null, []))!;
  renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}` });
  await screen.findByRole('article', { name: /^Post 2 /u });
  return { fake, me, pipe, thread, mine, user: userEvent.setup() };
}
type Page = Awaited<ReturnType<typeof page>>;

const article = (seq: number) => screen.getByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const online = () => act(async () => { window.dispatchEvent(new Event('online')); });
const unanswered = (what: string, verb: string) => new RegExp(`No answer came back\\. Your ${what} is kept\\. Sending it again is safe: it won[’']t ${verb} twice\\.`, 'u');
const EDIT_SAID = /No answer came back\. Your edit is kept\. Saving it again is safe: it won[’']t save twice\./u;
const SPIN_SAID = /No answer came back\. Your thread is kept\. Spinning it again is safe: it won[’']t make two threads\./u;
const START_SAID = /No answer came back\. Your thread is kept\. Starting it again is safe: it won[’']t make two threads\./u;
const didNot = (what: string) => new RegExp(`Your ${what} didn[’']t go through\\. It is kept\\.`, 'u');
const says = (where: () => HTMLElement, words: RegExp) => waitFor(() => expect(where()).toHaveTextContent(words));

const WHEN = [['had landed', true], ['had not landed', false]] as const;

/* ---- the reply ---- */
const box = () => screen.getByRole('textbox', { name: 'Your reply' });
const reply = () => box().closest('form')!;
const send = () => within(reply()).getByRole('button', { name: /^Send/u });
/** The bodies of the thread's posts after its first two. */
const replies = async (p: Page) => (await p.fake.acts(p.thread, 3, 20)).filter((a) => a.kind === 'post').map((a) => a.payload.body);

async function lostReply(went: boolean) {
  const p = await page();
  await p.user.type(await screen.findByRole('textbox', { name: 'Your reply' }), 'first words');
  p.fake.seed.loseNextAnswer(went);
  await p.user.click(send());
  await says(reply, unanswered('reply', 'post'));
  return p;
}

describe('a reply with no answer', () => {
  test.each(WHEN)('keeps the words, says it is safe to send again, and its button says Send, when the reply %s', async (_what, went) => {
    await lostReply(went);
    expect(box()).toHaveValue('first words');
    expect(send()).toHaveAccessibleName('Send');
    expect(send()).toBeEnabled();
  });

  test.each(WHEN)('sent again unchanged, is in the thread once and leaves the box empty, when the first %s', async (_what, went) => {
    const p = await lostReply(went);
    await p.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(await replies(p)).toEqual(['first words']);
    await waitFor(() => expect(article(3)).toHaveTextContent('first words'));
  });

  test('sent again after a change, where the first had landed, sends nothing; the next Send posts the new words', async () => {
    const p = await lostReply(true);
    await p.user.type(box(), ' and more');
    await p.user.click(send());
    await says(reply, /That reply was posted, so sending this makes a second one\./u);
    await waitFor(() => expect(article(3)).toHaveTextContent('first words'));
    await waitFor(() => expect(send()).toBeEnabled());
    expect(send()).toHaveAccessibleName('Send');
    expect(await replies(p)).toEqual(['first words']);
    expect(box()).toHaveValue('first words and more');
    await p.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(await replies(p)).toEqual(['first words', 'first words and more']);
  });

  test('sent again after a change, where the first had not landed, posts the changed reply once', async () => {
    const p = await lostReply(false);
    await p.user.type(box(), ' and more');
    await p.user.click(send());
    await waitFor(() => expect(box()).toHaveValue(''));
    expect(await replies(p)).toEqual(['first words and more']);
  });

  test('that had landed leaves the box and is in the thread at the online event', async () => {
    const p = await lostReply(true);
    await online();
    await waitFor(() => expect(box()).toHaveValue(''));
    await waitFor(() => expect(article(3)).toHaveTextContent('first words'));
    expect(await replies(p)).toEqual(['first words']);
  });

  test('that had not landed stays in the box at the online event, and the line says so', async () => {
    const p = await lostReply(false);
    await online();
    await says(reply, didNot('reply'));
    expect(box()).toHaveValue('first words');
    expect(await replies(p)).toEqual([]);
  });
});

/* ---- the edit ---- */
const editForm = () => screen.getByRole('form', { name: /^Edit post 2/u });
const editBox = () => within(editForm()).getByRole('textbox', { name: 'Your edit' });
const save = () => within(editForm()).getByRole('button', { name: /^Save/u });
const versions = async (p: Page) => (await p.fake.history(p.mine)).map((v) => v.payload.body);
const noEditForm = () => waitFor(() => expect(screen.queryByRole('form', { name: /^Edit post 2/u })).toBeNull());

async function lostEdit(went: boolean) {
  const p = await page();
  await p.user.click(await within(article(2)).findByRole('button', { name: 'Edit' }));
  await p.user.type(editBox(), ' changed');
  p.fake.seed.loseNextAnswer(went);
  await p.user.click(save());
  await says(editForm, EDIT_SAID);
  return p;
}

describe('an edit with no answer', () => {
  test.each(WHEN)('keeps the words and says it is safe to send again, when the edit %s', async (_what, went) => {
    await lostEdit(went);
    expect(editBox()).toHaveValue('post 2 changed');
    expect(save()).toHaveAccessibleName('Save');
    expect(save()).toBeEnabled();
  });

  test.each(WHEN)('saved again unchanged, is one version and the form closes, when the first %s', async (_what, went) => {
    const p = await lostEdit(went);
    await p.user.click(save());
    await noEditForm();
    expect(await versions(p)).toEqual(['post 2', 'post 2 changed']);
    await waitFor(() => expect(article(2)).toHaveTextContent('post 2 changed'));
  });

  test('saved again after a change, where the first had landed, saves nothing; the next Save writes the new words', async () => {
    const p = await lostEdit(true);
    await p.user.type(editBox(), ' twice');
    await p.user.click(save());
    await says(editForm, /That edit was saved, so saving this makes a second one\./u);
    await waitFor(() => expect(save()).toBeEnabled());
    expect(save()).toHaveAccessibleName('Save');
    expect(await versions(p)).toEqual(['post 2', 'post 2 changed']);
    expect(editBox()).toHaveValue('post 2 changed twice');
    await p.user.click(save());
    await noEditForm();
    expect(await versions(p)).toEqual(['post 2', 'post 2 changed', 'post 2 changed twice']);
  });

  test('saved again after a change, where the first had not landed, saves the changed words once', async () => {
    const p = await lostEdit(false);
    await p.user.type(editBox(), ' twice');
    await p.user.click(save());
    await noEditForm();
    expect(await versions(p)).toEqual(['post 2', 'post 2 changed twice']);
  });

  test('that had landed leaves the box and is on the post at the online event', async () => {
    const p = await lostEdit(true);
    await online();
    await noEditForm();
    await waitFor(() => expect(article(2)).toHaveTextContent('post 2 changed'));
    expect(await versions(p)).toEqual(['post 2', 'post 2 changed']);
  });

  test('that had not landed stays in the box at the online event, and the line says so', async () => {
    const p = await lostEdit(false);
    await online();
    await says(editForm, didNot('edit'));
    expect(editBox()).toHaveValue('post 2 changed');
    expect(await versions(p)).toHaveLength(1);
  });
});

/* ---- the spun thread ---- */
const spinForm = () => screen.getByRole('form', { name: 'Spin a thread from post 2' });
const title = () => within(spinForm()).getByRole('textbox', { name: 'Thread title' });
const spin = () => within(spinForm()).getByRole('button', { name: /^(Spin|Send)/u });
const spun = async (p: Page) => (await p.fake.spunFrom(p.mine)).map((t) => t.title);

async function lostSpin(went: boolean) {
  const p = await page();
  await p.user.click(within(article(2)).getByRole('button', { name: 'Spin thread' }));
  await p.user.type(title(), 'A spun one');
  p.fake.seed.loseNextAnswer(went);
  await waitFor(() => expect(spin()).toBeEnabled());
  await p.user.click(spin());
  await says(spinForm, SPIN_SAID);
  return p;
}
/** The player is on the one thread spun from the post. */
const wentThere = (p: Page) => waitFor(async () => expect(window.location.pathname).toBe(`/t/${(await p.fake.spunFrom(p.mine))[0]?.id}`));

describe('a spun thread with no answer', () => {
  test.each(WHEN)('keeps the words and says it is safe to send again, when the thread %s', async (_what, went) => {
    await lostSpin(went);
    expect(title()).toHaveValue('A spun one');
    expect(spin()).toHaveAccessibleName('Spin thread');
    expect(spin()).toBeEnabled();
  });

  test.each(WHEN)('spun again unchanged, is one thread and the player goes to it, when the first %s', async (_what, went) => {
    const p = await lostSpin(went);
    await p.user.click(spin());
    await wentThere(p);
    expect(await spun(p)).toEqual(['A spun one']);
  });

  test('spun again after a change, where the first had landed, spins nothing; the next press spins the new words', async () => {
    const p = await lostSpin(true);
    await p.user.type(title(), ' more');
    await p.user.click(spin());
    await says(spinForm, /That thread was posted, so spinning this makes a second one\./u);
    await waitFor(() => expect(spin()).toBeEnabled());
    expect(spin()).toHaveAccessibleName('Spin thread');
    expect(await spun(p)).toEqual(['A spun one']);
    expect(title()).toHaveValue('A spun one more');
    await p.user.click(spin());
    await waitFor(async () => expect(await spun(p)).toHaveLength(2));
    expect((await spun(p)).sort()).toEqual(['A spun one', 'A spun one more']);
  });

  test('spun again after a change, where the first had not landed, spins the changed words once', async () => {
    const p = await lostSpin(false);
    await p.user.type(title(), ' more');
    await p.user.click(spin());
    await wentThere(p);
    expect(await spun(p)).toEqual(['A spun one more']);
  });

  test('that had landed leaves the box at the online event', async () => {
    const p = await lostSpin(true);
    await online();
    /* The words are gone from the page, or the player has been taken to the thread they made. */
    await waitFor(async () => {
      const there = window.location.pathname === `/t/${(await p.fake.spunFrom(p.mine))[0]?.id}`;
      expect(there || screen.queryByDisplayValue('A spun one') === null).toBe(true);
    });
    expect(await spun(p)).toEqual(['A spun one']);
  });

  test('that had not landed stays in the box at the online event, and the line says so', async () => {
    const p = await lostSpin(false);
    await online();
    await says(spinForm, didNot('thread'));
    expect(title()).toHaveValue('A spun one');
    expect(await spun(p)).toEqual([]);
  });
});

/* ---- the thread started from a board ---- */
async function board() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.signInAs(me);
  const id = (await fake.board('general'))!.id;
  renderIn(fake, <LoadedBoard slug="general" />, { path: '/b/general' });
  return { fake, id, user: userEvent.setup() };
}
type Started = Awaited<ReturnType<typeof board>>;
const startForm = () => screen.getByRole('form', { name: 'Start a thread' });
const startTitle = () => within(startForm()).getByRole('textbox', { name: 'Title' });
const start = () => within(startForm()).getByRole('button', { name: /^Start (thread|again)/u });
const threads = async (b: Started) => (await b.fake.threads(b.id, { offset: 0, limit: 20 })).threads;
const titles = async (b: Started) => (await threads(b)).map((t) => t.title);
/** The player is on the one thread started. */
const startedThere = (b: Started) => waitFor(async () => expect(window.location.pathname).toBe(`/t/${(await threads(b))[0]?.id}`));

async function lostStart(went: boolean) {
  const b = await board();
  await b.user.click(await screen.findByRole('button', { name: 'Start a thread' }));
  await screen.findByRole('form', { name: 'Start a thread' });
  await b.user.type(startTitle(), 'A new one');
  await b.user.type(within(startForm()).getByRole('textbox', { name: 'First post' }), 'its first words');
  b.fake.seed.loseNextAnswer(went);
  await waitFor(() => expect(start()).toBeEnabled());
  await b.user.click(start());
  await says(startForm, START_SAID);
  return b;
}

describe('a thread started from a board with no answer', () => {
  test.each(WHEN)('keeps the words and says it is safe to start again, when the thread %s', async (_what, went) => {
    await lostStart(went);
    expect(startTitle()).toHaveValue('A new one');
    expect(within(startForm()).getByRole('textbox', { name: 'First post' })).toHaveValue('its first words');
    expect(start()).toHaveAccessibleName('Start thread');
    expect(start()).toBeEnabled();
  });

  test.each(WHEN)('started again unchanged, is one thread and the player goes to it, when the first %s', async (_what, went) => {
    const b = await lostStart(went);
    await b.user.click(start());
    await startedThere(b);
    expect(await titles(b)).toEqual(['A new one']);
  });

  test('started again after a change, where the first had landed, starts nothing; the next press starts the new words', async () => {
    const b = await lostStart(true);
    await b.user.type(startTitle(), ' more');
    await b.user.click(start());
    await says(startForm, /That thread was posted, so starting this makes a second one\./u);
    await waitFor(() => expect(start()).toBeEnabled());
    expect(await titles(b)).toEqual(['A new one']);
    expect(startTitle()).toHaveValue('A new one more');
    await b.user.click(start());
    await waitFor(async () => expect((await titles(b)).sort()).toEqual(['A new one', 'A new one more']));
  });

  test('started again after a change, where the first had not landed, starts the changed words once', async () => {
    const b = await lostStart(false);
    await b.user.type(startTitle(), ' more');
    await b.user.click(start());
    await startedThere(b);
    expect(await titles(b)).toEqual(['A new one more']);
  });

  test('that had landed leaves the box at the online event', async () => {
    const b = await lostStart(true);
    await online();
    /* The words are gone from the page, or the player has been taken to the thread they made. */
    await waitFor(async () => {
      const there = window.location.pathname === `/t/${(await threads(b))[0]?.id}`;
      expect(there || screen.queryByDisplayValue('A new one') === null).toBe(true);
    });
    expect(await titles(b)).toEqual(['A new one']);
  });

  test('that had not landed stays in the box at the online event, and the line says so', async () => {
    const b = await lostStart(false);
    await online();
    await says(startForm, didNot('thread'));
    expect(startTitle()).toHaveValue('A new one');
    expect(await titles(b)).toEqual([]);
  });
});
