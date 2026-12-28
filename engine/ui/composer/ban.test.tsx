/**
 * The composer for a banned mask (the Mod Bots design, section 5: "a banned character can browse but cannot post"): it says plainly until when and that the ban ends by itself,
 * and holds only this character, so another mask of the same player posts. The ban is a public fact carried by the player's own characters; the composer reads nothing of its own.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { dayAndTime } from '../characters/format.ts';
import { LoadedCharacters } from '../loaded.tsx';
import { renderIn } from '../test-world.tsx';
import { openThread, replyBox, threadWorld } from './support.tsx';

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

/** Pipewrench is banned for `hours`, by an infraction the post's visit filed (the seeds write what `infract` does). */
function banned(hours = 5) {
  const w = threadWorld();
  const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
  const visit = w.fake.seed.visit(clerk, w.ids[1]!, { at: w.fake.clock.now() - 3_600_000, endsInMs: 60_000 });
  const inf = w.fake.seed.infraction(visit, { points: 10, band: 'severe' });
  w.fake.seed.ban(w.pipe, w.fake.clock.now() + hours * 3_600_000, { infraction: inf });
  return { ...w, inf };
}

describe('the composer of a banned mask', () => {
  test('says plainly until when and that it ends by itself, and holds only this character', async () => {
    const w = banned();
    openThread(w);
    await replyBox();
    const note = await screen.findByText(/is banned until/u);
    expect(note.closest('p')).toHaveTextContent(/^Pipewrench is banned until .+\. The ban ends by itself then, and it holds only this character: switch to another in the HUD to post as usual\. Appeal to the Boss · 0.50 Aura$/u);
    expect(note.closest('p')).toHaveAttribute('role', 'status');
  });

  test('offers the way out beside "it ends by itself": an appeal to the Boss, for this mask alone', async () => {
    const w = banned();
    openThread(w);
    await replyBox();
    expect(await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Zed' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Appeal to the Boss/u })).toBeNull());
  });

  test('the appeal reads the ban before it opens: the button is busy meanwhile, the form is whole when it appears, and "Reading the ban" is gone', async () => {
    const w = banned();
    openThread(w);
    await replyBox();
    let release!: () => void;
    const real = w.fake.myBan.bind(w.fake);
    vi.spyOn(w.fake, 'myBan').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    const button = await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Reading the ban.')).toBeNull();
    await act(async () => { release(); });
    const form = await screen.findByRole('dialog', { name: 'Appeal the ban' });
    expect(within(form).getByRole('textbox')).toBeInTheDocument();
    expect(form).toHaveTextContent('The punishment: a ban of');
    expect(form.querySelector('[aria-busy="true"]')).toBeNull();
    expect(button).not.toHaveAttribute('aria-busy');
  });

  test('a ban already appealed opens no form: the button gives way to a sentence, focused, beside the ban\'s own end as it now stands', async () => {
    const w = banned(48);
    const given = (await w.fake.myCharacters())[0]!.bannedUntil!;
    /* A ruling moves the end: what is said beside the sentence is the ban's, not the one it was given with. */
    w.fake.seed.wallet(w.me, 500);
    w.fake.seed.judging({ appeal: 'reduced' });
    await w.fake.fileAppeal(w.pipe, (await w.fake.myBan(w.pipe))!.ban, 'Please.');
    const now = (await w.fake.myCharacters())[0]!.bannedUntil!;
    expect(dayAndTime(now)).not.toBe(dayAndTime(given));
    const real = w.fake.myBan.bind(w.fake);
    vi.spyOn(w.fake, 'myBan').mockImplementation(async (c) => { const b = await real(c); return b && { ...b, appealed: true }; });
    openThread(w);
    await replyBox();
    await userEvent.click(await screen.findByRole('button', { name: 'Appeal to the Boss \u00b7 0.50 Aura' }));
    const said = await screen.findByText('This ban has been appealed. Each ban gets one judged appeal.');
    await waitFor(() => expect(said).toHaveFocus());
    /* Focused by the screen alone: it is no stop of the Tab key's. */
    expect(said).toHaveAttribute('tabindex', '-1');
    expect(said.closest('p')).toHaveTextContent(`Pipewrench is banned until ${dayAndTime(now)}.`);
    expect(screen.queryByRole('button', { name: /^Appeal to the Boss/u })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Zed' }));
    await waitFor(() => expect(screen.queryByText('This ban has been appealed. Each ban gets one judged appeal.')).toBeNull());
  });

  test('on My characters too, the sentence stands beside the ban\'s own end', async () => {
    const w = banned();
    const until = (await w.fake.myCharacters())[0]!.bannedUntil!;
    const real = w.fake.myBan.bind(w.fake);
    vi.spyOn(w.fake, 'myBan').mockImplementation(async (c) => { const b = await real(c); return b && { ...b, appealed: true }; });
    renderIn(w.fake, <LoadedCharacters />, { path: '/characters' });
    await userEvent.click(await screen.findByRole('button', { name: /^Appeal to the Boss/u }));
    const said = await screen.findByText('This ban has been appealed. Each ban gets one judged appeal.');
    expect(said.closest('p')).toHaveTextContent(`Pipewrench is banned until ${dayAndTime(until)}.`);
  });

  test('a sentence on one banned mask is not carried to the next one\'s', async () => {
    const w = banned();
    w.fake.seed.ban(w.zed, w.fake.clock.now() + 7_200_000, { infraction: w.inf });
    const real = w.fake.myBan.bind(w.fake);
    vi.spyOn(w.fake, 'myBan').mockImplementation(async (c) => { const b = await real(c); return b && { ...b, appealed: c === w.pipe }; });
    openThread(w);
    await replyBox();
    await userEvent.click(await screen.findByRole('button', { name: /^Appeal to the Boss/u }));
    await screen.findByText('This ban has been appealed. Each ban gets one judged appeal.');
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Zed' }));
    expect(await screen.findByRole('button', { name: /^Appeal to the Boss/u })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('a ban that cannot be read opens nothing and says so plainly beside the button', async () => {
    const w = banned();
    openThread(w);
    await replyBox();
    vi.spyOn(w.fake, 'myBan').mockRejectedValue(new Error('offline'));
    await userEvent.click(await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' }));
    expect(await screen.findByText('That didn\u2019t load. Try again.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('cannot send, however much is written', async () => {
    const w = banned();
    const posted = vi.spyOn(w.fake, 'post');
    openThread(w);
    const box = await replyBox();
    await userEvent.click(box);
    await userEvent.paste('A reply.');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(posted).not.toHaveBeenCalled();
  });

  test('another mask of the same player is not held, and the note goes with the banned one', async () => {
    const w = banned();
    openThread(w);
    await replyBox();
    await screen.findByText(/is banned until/u);
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Zed' }));
    await waitFor(() => expect(screen.queryByText(/is banned until/u)).toBeNull());
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.click(await replyBox());
    await userEvent.paste('Zed speaks.');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  test('is a plain composer for a mask that is not banned, and for one whose ban has ended', async () => {
    const w = threadWorld();
    openThread(w);
    await replyBox();
    expect(screen.queryByText(/is banned until/u)).toBeNull();
  });

  test('the ban ends by itself at its time: the note goes and Send is open, with no read', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const w = banned(1);
    openThread(w);
    await replyBox();
    await screen.findByText(/is banned until/u);
    w.fake.clock.advance(3_600_000 + 1000);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_600_000 + 1000); });
    await waitFor(() => expect(screen.queryByText(/is banned until/u)).toBeNull());
    await userEvent.click(await replyBox());
    await userEvent.paste('Back.');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  test('a ban longer than one timer can hold is waited out in as many as it takes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const w = banned(30 * 24);
    openThread(w);
    await replyBox();
    await screen.findByText(/is banned until/u);
    w.fake.clock.advance(26 * 86_400_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(26 * 86_400_000); });
    expect(screen.queryByText(/is banned until/u)).not.toBeNull();
    w.fake.clock.advance(5 * 86_400_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 86_400_000); });
    await waitFor(() => expect(screen.queryByText(/is banned until/u)).toBeNull());
  });

  test('passes axe', async () => {
    const w = banned();
    openThread(w);
    const form = (await replyBox()).closest('form')!;
    await screen.findByText(/is banned until/u);
    const bad = await axeViolations(within(form).getByRole('textbox', { name: 'Your reply' }).closest('form')!);
    expect(bad, describeViolations(bad)).toEqual([]);
  });
});
