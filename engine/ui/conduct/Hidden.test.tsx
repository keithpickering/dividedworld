/**
 * The hidden note (docs/plans/2026-11-02-conduct-plan.md, Task 6; the boards in docs/research/2026-11-02-conduct/): one calm strip in place of a hidden version's words, in a post, in
 * a History row and inside a quote's frame. A hidden version's words reach no one but its author, who sees them under the note, with Edit, while the version is hidden until they
 * edit it; after a second hide until edited and their edit, they read that an admin will look at the edit.
 *
 * The poison: a hidden post whose words reach the DOM for a non-author. The thread is handed an Act that says it is hidden and still carries the words (a server that forgot to empty
 * them), and the page must draw the note and never the words, since a version's words are drawn by its `hidden` flag and not by whether a body happens to be there.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import type { Act } from '../data/api.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, tapThread } from '../test-world.tsx';
import { MAX_DEPTH } from '../../bbcode/parse.ts';
import { BbCode } from '../bbcode/render.tsx';
import { RouterProvider } from '../router.tsx';

const NOTE = 'Hidden by an admin: it broke the code of conduct.';
const NO_EDIT = "You can't edit this post. Only an admin can bring it back.";
const WORDS = 'the words that must reach no one else';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function world(settings?: Parameters<typeof buildWorld>[0]) {
  const fake = buildWorld(settings);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread, act: first } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const theirs = fake.seed.post(thread, spritey, WORDS);
  const mine = fake.seed.post(thread, pipe, `${WORDS}, from me`);
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, thread, first, theirs, mine };
}
type World = ReturnType<typeof world>;
const open = (w: World) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}` });
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });

describe('a hidden post', () => {
  test('shows the note in place of the words, and keeps the postbit, the author, the date and the footer', async () => {
    const w = world();
    w.fake.seed.hide(w.theirs, 'hide');
    open(w);
    const art = await article(2);
    const note = within(art).getByRole('note');
    expect(note).toHaveTextContent(NOTE);
    expect(note.closest('.kb-act-main')).not.toBeNull();
    expect(within(note).getByRole('link', { name: 'Read the code' })).toHaveAttribute('href', '/conduct');
    expect(art).not.toHaveTextContent(WORDS);
    expect(within(art).getByRole('group', { name: 'About Spritey' })).toBeInTheDocument();
    expect(art.querySelector('time')).not.toBeNull();
    expect(within(art).getByRole('button', { name: 'History' })).toBeInTheDocument();
    expect(within(art).getByRole('button', { name: 'Quote' })).toBeInTheDocument();
  });

  test('a post that shows has no note', async () => {
    open(world());
    const art = await article(2);
    expect(within(art).queryByRole('note')).toBeNull();
    expect(art).toHaveTextContent(WORDS);
  });

  test('POISON: a hidden Act that still carries its words never draws them for a non-author', async () => {
    const w = world();
    const tapped = tapThread(w.fake);
    open(w);
    await article(2);
    const original = (await w.fake.acts(w.thread, 2, 2))[0]!;
    const leaked: Act = { ...original, hidden: true, payload: { body: WORDS }, currentPayload: { body: WORDS } };
    act(() => { tapped().onAct?.(leaked); });
    await waitFor(() => expect(within(document.getElementById('post-2')!).getByRole('note')).toHaveTextContent(NOTE));
    expect(document.getElementById('post-2')).not.toHaveTextContent(WORDS);
  });

  test('never asks for anyone\'s words but its own author\'s: a reader who does not play the post\'s mask makes no read', async () => {
    const w = world();
    w.fake.seed.hide(w.theirs, 'hideUntilEdited');
    const asked = vi.spyOn(w.fake, 'myHiddenVersion');
    open(w);
    await article(2);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(asked).not.toHaveBeenCalledWith(w.theirs);
  });

  test('has no axe violations', async () => {
    const w = world();
    w.fake.seed.hide(w.theirs, 'hide');
    open(w);
    expect(describeViolations(await axeViolations(await article(2)))).toBe('');
  });
});

describe('a hidden version in History', () => {
  test('the row shows the one-line note instead of its words and offers no Report to admins; the other rows keep theirs', async () => {
    const w = world();
    w.fake.signInAs(w.other);
    w.fake.clock.advance(10 * 60_000);
    await w.fake.edit(w.theirs, w.spritey, 'first fix');
    w.fake.clock.advance(10 * 60_000);
    await w.fake.edit(w.theirs, w.spritey, 'second fix');
    w.fake.signInAs(w.me);
    w.fake.seed.hide((await w.fake.history(w.theirs))[1]!.id, 'hide');
    open(w);
    const art = await article(2);
    await userEvent.click(within(art).getByRole('button', { name: 'History' }));
    const list = await within(art).findByRole('list', { name: 'Versions of this post, oldest first' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByRole('note')).toHaveTextContent(NOTE);
    expect(within(rows[1]!).queryByRole('button')).toBeNull();
    expect(rows[1]).not.toHaveTextContent('first fix');
    expect(within(rows[0]!).getByRole('button', { name: 'Report to admins: post #2, original' })).toBeInTheDocument();
    expect(within(rows[2]!).getByRole('button', { name: 'Report to admins: post #2, edit 2' })).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('second fix');
  });

  test('a hidden original is the note too, whatever the post shows now', async () => {
    const w = world();
    w.fake.signInAs(w.other);
    w.fake.clock.advance(10 * 60_000);
    await w.fake.edit(w.theirs, w.spritey, 'a fix');
    w.fake.signInAs(w.me);
    w.fake.seed.hide(w.theirs, 'hide');
    open(w);
    const art = await article(2);
    await userEvent.click(within(art).getByRole('button', { name: 'History' }));
    const rows = within(await within(art).findByRole('list', { name: 'Versions of this post, oldest first' })).getAllByRole('listitem');
    expect(within(rows[0]!).getByRole('note')).toHaveTextContent(NOTE);
    expect(rows[0]).not.toHaveTextContent(WORDS);
  });
});

describe('a quote of a hidden version', () => {
  test('shows the note inside the quote\'s frame and keeps the cite and its links', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    /* Quoted while the post showed (a quote of a post already hidden is forged: no version of it can be read), and hidden after: the case the conceal layer is for. */
    w.fake.seed.hide(w.theirs, 'hide');
    expect(quoting).toBeDefined();
    open(w);
    const art = await article(4);
    const quote = art.querySelector('blockquote.kb-quote') as HTMLElement;
    expect(quote).not.toBeNull();
    expect(await within(quote.querySelector('.kb-quote-body') as HTMLElement).findByRole('note')).toHaveTextContent(NOTE);
    expect(within(quote.querySelector('cite') as HTMLElement).getByRole('link', { name: 'Post #2' })).toBeInTheDocument();
    expect(art).not.toHaveTextContent(WORDS);
    expect(art).toHaveTextContent('I answer that.');
  });

  test('a quote of a post with an older version hidden shows the note too, though the post itself shows', async () => {
    const w = world();
    w.fake.signInAs(w.other);
    w.fake.clock.advance(10 * 60_000);
    await w.fake.edit(w.theirs, w.spritey, 'a fix');
    w.fake.signInAs(w.me);
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    open(w);
    const art = await article(4);
    expect(await within(art.querySelector('.kb-quote-body') as HTMLElement).findByRole('note')).toHaveTextContent(NOTE);
    expect(await article(2)).not.toHaveTextContent(NOTE.slice(0, 6));
  });

  test('an empty quote a player typed by hand, of a post that is not hidden, is drawn as an empty quote and never claims an admin hid it', async () => {
    const w = world();
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}][/quote]Nothing quoted.`);
    open(w);
    const art = await article(4);
    expect(art.querySelector('blockquote.kb-quote')).not.toBeNull();
    await waitFor(() => expect(art.querySelector('cite a, cite')).not.toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(within(art).queryByRole('note')).toBeNull();
  });

  test('a quote of a post that shows is drawn as it was', async () => {
    const w = world();
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    open(w);
    const art = await article(4);
    expect(within(art).queryByRole('note')).toBeNull();
    expect(art.querySelector('.kb-quote-body')).toHaveTextContent(WORDS);
  });
});

describe('a post that quotes a hidden post, before the conceal job has written its layer', () => {
  const CONCEALING = 'Part of this post quotes a post an admin hid. It will show again within a few minutes.';

  test('shows the plain note in place of its words, which is not the hidden note, and none of the hidden words', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    w.fake.seed.concealing(quoting);
    open(w);
    const art = await article(4);
    const note = within(art).getByRole('note');
    expect(note).toHaveTextContent(CONCEALING);
    expect(note).not.toHaveTextContent(NOTE);
    expect(art).not.toHaveTextContent(WORDS);
    expect(art).not.toHaveTextContent('I answer that.');
    expect(within(art).getByRole('group', { name: 'About Pipewrench' })).toBeInTheDocument();
    expect(within(art).getByRole('button', { name: 'History' })).toBeInTheDocument();
  });

  test('past the conceal job\'s bound it adds that the job has not run since its last run; running, only the promise', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    w.fake.seed.concealing(quoting);
    open(w);
    const art = await article(4);
    expect(within(art).getAllByRole('note')).toHaveLength(1);
    cleanup();
    const stopped = world();
    const q2 = stopped.fake.seed.post(stopped.thread, stopped.pipe, `[quote=${stopped.theirs}]${WORDS}[/quote]I answer that.`);
    stopped.fake.seed.hide(stopped.theirs, 'hide');
    stopped.fake.seed.concealing(q2);
    stopped.fake.seed.job('kayfabb-conceal', { lastOkAt: new Date(stopped.fake.clock.now() - 3 * 3_600_000).toISOString() });
    open(stopped);
    const late = await article(4);
    await waitFor(() => expect(within(late).getAllByRole('note')).toHaveLength(2));
    const [promise, lateNote] = within(late).getAllByRole('note');
    expect(promise).toHaveTextContent(CONCEALING);
    expect(lateNote).toHaveTextContent(/^This is taking longer than it should: the job that hides it has not run since .+\. Nothing is lost, and it catches up as soon as the job runs again\.$/u);
  });

  test('shows the words, with the hidden quote emptied, once the job has run (the note ends by itself)', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    w.fake.seed.concealing(quoting);
    w.fake.seed.concealed(quoting);
    open(w);
    const art = await article(4);
    expect(within(art).queryByText(CONCEALING)).toBeNull();
    expect(art).toHaveTextContent('I answer that.');
    expect(art).not.toHaveTextContent(WORDS);
  });

  test('POISON: a withheld Act that still carries a body never draws it', async () => {
    const w = world();
    const tapped = tapThread(w.fake);
    open(w);
    await article(2);
    const original = (await w.fake.acts(w.thread, 2, 2))[0]!;
    const leaked: Act = { ...original, concealing: true, payload: { body: WORDS }, currentPayload: { body: WORDS } };
    act(() => { tapped().onAct?.(leaked); });
    await waitFor(() => expect(within(document.getElementById('post-2')!).getByRole('note')).toHaveTextContent(CONCEALING));
    expect(document.getElementById('post-2')).not.toHaveTextContent(WORDS);
  });

  test('an edit that is withheld is the plain note in History, and the original beside it keeps its words', async () => {
    const w = world();
    w.fake.seed.hide(w.theirs, 'hide');
    const edit = w.fake.seed.edit(w.mine, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]now`, { at: Date.now() + 10 * 60_000 });
    w.fake.seed.concealing(edit);
    open(w);
    const art = await article(3);
    expect(within(art).getByRole('note')).toHaveTextContent(CONCEALING);
    await userEvent.click(within(art).getByRole('button', { name: 'History' }));
    const rows = within(await within(art).findByRole('list', { name: 'Versions of this post, oldest first' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(`${WORDS}, from me`);
    expect(within(rows[1]!).getByRole('note')).toHaveTextContent(CONCEALING);
    expect(within(rows[1]!).queryByText(NOTE)).toBeNull();
  });

  test('an original that quotes a hidden post, under a current edit that does not, is the plain note in History, never "hidden by an admin"', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    w.fake.seed.concealing(quoting);
    w.fake.seed.edit(quoting, w.pipe, 'a clean rewrite', { at: Date.now() + 10 * 60_000 });
    open(w);
    const art = await article(4);
    await userEvent.click(within(art).getByRole('button', { name: 'History' }));
    const rows = within(await within(art).findByRole('list', { name: 'Versions of this post, oldest first' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByRole('note')).toHaveTextContent(CONCEALING);
    expect(within(rows[0]!).queryByText(NOTE)).toBeNull();
    expect(rows[1]).toHaveTextContent('a clean rewrite');
  });

  test('with the conceal job stopped, a post with two concealing versions in History carries one late note, and the History rows only the promise', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    w.fake.seed.concealing(quoting);
    const edit = w.fake.seed.edit(quoting, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]and again`, { at: Date.now() + 10 * 60_000 });
    w.fake.seed.concealing(edit);
    w.fake.seed.job('kayfabb-conceal', { lastOkAt: new Date(w.fake.clock.now() - 3 * 3_600_000).toISOString() });
    open(w);
    const art = await article(4);
    await waitFor(() => expect(within(art).getAllByText(/^This is taking longer than it should/u)).toHaveLength(1));
    await userEvent.click(within(art).getByRole('button', { name: 'History' }));
    const rows = within(await within(art).findByRole('list', { name: 'Versions of this post, oldest first' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(within(row).getByRole('note')).toHaveTextContent(CONCEALING);
    expect(within(art).getAllByText(/^This is taking longer than it should/u)).toHaveLength(1);
  });

  test('has no axe violations', async () => {
    const w = world();
    const quoting = w.fake.seed.post(w.thread, w.pipe, `[quote=${w.theirs}]${WORDS}[/quote]I answer that.`);
    w.fake.seed.hide(w.theirs, 'hide');
    w.fake.seed.concealing(quoting);
    open(w);
    expect(describeViolations(await axeViolations(await article(4)))).toBe('');
  });
});

describe('the author of a version hidden until they edit it', () => {
  test('sees their own words under the note, "No other player sees this", with Edit, which opens the editor on those words', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hideUntilEdited');
    open(w);
    const art = await article(3);
    const own = await within(art).findByText('No other player sees this');
    const panel = own.closest('.kb-hidden-own') as HTMLElement;
    expect(within(art).getByRole('note')).toHaveTextContent(NOTE);
    expect(panel).toHaveTextContent(`${WORDS}, from me`);
    await userEvent.click(within(panel).getByRole('button', { name: 'Edit' }));
    expect(await within(art).findByRole('textbox')).toHaveValue(`${WORDS}, from me`);
  });

  test('their own words are drawn with the hidden version\'s own verdict, not the current one\'s', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hideUntilEdited');
    /* The version's words quote a post, and its verdict (not the Act's current payload, which carries none) says that quote is forged. */
    vi.spyOn(w.fake, 'myHiddenVersion').mockResolvedValue({ status: 'hiddenUntilEdited', version: w.mine, words: `[quote=${w.theirs}]never said[/quote]mine`, forged: [w.theirs] });
    open(w);
    const art = await article(3);
    const panel = (await within(art).findByText('No other player sees this')).closest('.kb-hidden-own') as HTMLElement;
    expect(panel.querySelector('blockquote')).toHaveAttribute('data-kb-counterfeit');
  });

  test('the edit is saved as the post\'s own edit', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hideUntilEdited');
    const edit = vi.spyOn(w.fake, 'edit');
    open(w);
    const art = await article(3);
    const panel = (await within(art).findByText('No other player sees this')).closest('.kb-hidden-own') as HTMLElement;
    await userEvent.click(within(panel).getByRole('button', { name: 'Edit' }));
    const box = await within(art).findByRole('textbox');
    await userEvent.clear(box);
    await userEvent.type(box, 'kinder words');
    await userEvent.click(within(art).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit).toHaveBeenCalledWith(w.mine, w.pipe, 'kinder words'));
  });

  test('after a second hide and their edit reads that an admin will look at the edit, and no words', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'waiting');
    open(w);
    const art = await article(3);
    expect(await within(art).findByText('You edited this post. An admin will look at your edit before it shows again.')).toBeInTheDocument();
    expect(within(art).getByRole('note')).toHaveTextContent(NOTE);
    expect(art).not.toHaveTextContent(WORDS);
    expect(within(art).queryByText('No other player sees this')).toBeNull();
  });

  test('a version an admin hid outright shows its author the note and nothing more', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hide');
    open(w);
    const art = await article(3);
    expect(within(art).getByRole('note')).toHaveTextContent(NOTE);
    expect(await within(art).findByText(NO_EDIT)).toBeInTheDocument();
    expect(within(art).queryByText('No other player sees this')).toBeNull();
    expect(art).not.toHaveTextContent(WORDS);
  });

  test('a post hidden until edited, read by the character\'s next player: the note, that they can\'t edit it, no Edit, no words, and nothing of who wrote it (#2467)', async () => {
    const w = world({ systemEnabled: true });
    w.fake.seed.hide(w.theirs, 'hideUntilEdited');
    w.fake.signInAs(w.other);
    expect((await w.fake.giveUp(w.spritey)).ok).toBe(true);
    w.fake.signInAs(w.me);
    w.fake.seed.wallet(w.me, 500);
    expect((await w.fake.writeLetter(w.spritey, 'heel', 'I would look after it.')).ok).toBe(true);
    w.fake.clock.advance(60_000);
    w.fake.closeFile(w.spritey, 'placed', w.me);
    open(w);
    const art = await article(2);
    expect(await within(art).findByText(NO_EDIT)).toBeInTheDocument();
    expect(within(art).getByRole('note')).toHaveTextContent(NOTE);
    expect(within(art).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(art).not.toHaveTextContent(WORDS);
    expect(art).not.toHaveTextContent(/adopt|used to|before you|another player|changed hands/iu);
    expect(describeViolations(await axeViolations(art))).toBe('');
  });

  test('a reader who does not play the character is told nothing of editing', async () => {
    const w = world();
    w.fake.seed.hide(w.theirs, 'hide');
    open(w);
    const art = await article(2);
    await new Promise((r) => setTimeout(r, 30));
    expect(within(art).queryByText(NO_EDIT)).toBeNull();
  });

  test('has no axe violations', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hideUntilEdited');
    open(w);
    const art = await article(3);
    await within(art).findByText('No other player sees this');
    expect(describeViolations(await axeViolations(art))).toBe('');
  });
});

describe('Edit on a hidden post of the reader\'s own', () => {
  const footer = (art: HTMLElement) => art.querySelector('.kb-act-links') as HTMLElement;

  test('the footer offers no Edit while the author\'s words are not read, nor for a post an admin hid outright', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hide');
    open(w);
    const art = await article(3);
    await waitFor(() => expect(art).toHaveTextContent(NOTE));
    await new Promise((r) => setTimeout(r, 30));
    expect(within(footer(art)).queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  test('no Edit shows until the words arrive, and then the footer\'s Edit opens the editor already filled, never blank', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hideUntilEdited');
    let release!: () => void;
    const real = w.fake.myHiddenVersion.bind(w.fake);
    vi.spyOn(w.fake, 'myHiddenVersion').mockImplementation((...a) => new Promise((resolve) => { release = () => resolve(real(...a)); }));
    open(w);
    const art = await article(3);
    await waitFor(() => expect(art).toHaveTextContent(NOTE));
    expect(within(footer(art)).queryByRole('button', { name: 'Edit' })).toBeNull();
    release();
    await userEvent.click(await within(footer(art)).findByRole('button', { name: 'Edit' }));
    expect(await within(art).findByRole('textbox')).toHaveValue(`${WORDS}, from me`);
  });

  test('an edit whose answer was lost, and which an admin\'s second hide then holds, is still found by the next Save and not saved again', async () => {
    const w = world();
    w.fake.seed.hide(w.mine, 'hideUntilEdited');
    const real = w.fake.edit.bind(w.fake);
    const edit = vi.spyOn(w.fake, 'edit').mockImplementation(async (...a) => {
      w.fake.seed.loseNextAnswer(true);
      const answer = real(...a);
      await answer;
      const latest = (await w.fake.history(w.mine)).at(-1)!;
      w.fake.seed.hide(latest.id, 'waiting');
      return answer;
    });
    open(w);
    const art = await article(3);
    await userEvent.click(await within(footer(art)).findByRole('button', { name: 'Edit' }));
    const box = await within(art).findByRole('textbox');
    await userEvent.clear(box);
    await userEvent.type(box, 'softer words');
    await userEvent.click(within(art).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(art.querySelector('.kb-composer-once')).toHaveTextContent('Saving it again is safe'));
    await userEvent.click(within(art).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(art).queryByRole('textbox')).toBeNull());
    expect(edit).toHaveBeenCalledTimes(1);
  });

});

/*
 * A hidden post's words are in no document at any depth of quoting ("A quote past the cap is cut, never text", docs/plans/2026-11-13-quote-cut-plan.md; #567). Each depth is written from
 * the parser's MAX_DEPTH, so these follow the cap; a quote of the hidden post, at any depth, shows none of its words.
 */
describe('a post that quotes a hidden post, nested at any depth', () => {
  const DEEP = 'zqxjkvdeepwords';
  /** `around` quotes of a visible post, each holding the next, and innermost the quote of the hidden post. */
  const pyramid = (w: World, wrap: string, around: number) => `${wrap.repeat(around)}[quote=${w.theirs}]${DEEP}[/quote]I answer that.${'[/quote]'.repeat(around)}`;
  /** What the article must hold besides the absence: the author's own words after the quote where they stand outside any cut, the cut's note where the hidden quote is cut. */
  const shapes: [string, (w: World) => string, 'words' | 'note'][] = [
    ['1', (w) => pyramid(w, `[quote=${w.first}]`, 0), 'words'],
    ['MAX_DEPTH', (w) => pyramid(w, `[quote=${w.first}]`, MAX_DEPTH - 1), 'words'],
    ['MAX_DEPTH + 1', (w) => pyramid(w, `[quote=${w.first}]`, MAX_DEPTH), 'note'],
    ['MAX_DEPTH + 8', (w) => pyramid(w, `[quote=${w.first}]`, MAX_DEPTH + 7), 'note'],
    ['200', (w) => pyramid(w, `[quote=${w.first}]`, 199), 'note'],
    ['MAX_DEPTH levels of [b], then the quote of the hidden post', (w) => `${'[b]'.repeat(MAX_DEPTH)}[quote=${w.theirs}]${DEEP}[/quote]${'[/b]'.repeat(MAX_DEPTH)}I answer that.`, 'words'],
  ];
  for (const [label, body, holds] of shapes) {
    test(`depth ${label}: a non-author's document holds none of the hidden words`, async () => {
      // The fake's default postMaxLength is 200; the real instance's limit is 20,000 (instances/divided-world/settings.ts), and a pyramid 200 deep is about 10,000 characters.
      const w = world({ postMaxLength: 20_000 });
      /* The wrappers' words are not the first post's, so a judged body would be forged: this is the conceal layer's case for an Act written before the verdict, which is not judged. */
      w.fake.seed.post(w.thread, w.pipe, body(w), { unjudged: true });
      w.fake.seed.hide(w.theirs, 'hide');
      open(w);
      const art = await article(4);
      if (holds === 'words') await waitFor(() => expect(art).toHaveTextContent('I answer that.'));
      else await waitFor(() => expect(within(art).getAllByRole('note').some((n) => n.textContent === 'Quotes nested this deep are not shown.')).toBe(true));
      expect(art.textContent).not.toContain(DEEP);
      expect(document.body.textContent).not.toContain(DEEP);
    });
  }

  test('the renderer alone, given the raw body with no layer made: the words past the cap are not in the document', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const raw = `[quote=${id}]`.repeat(MAX_DEPTH + 3) + DEEP + '[/quote]'.repeat(MAX_DEPTH + 3);
    const { container } = render(<RouterProvider><BbCode text={raw} /></RouterProvider>);
    expect(container.textContent).not.toContain(DEEP);
    expect(within(container).getByRole('note')).toHaveTextContent('Quotes nested this deep are not shown.');
  });
});
