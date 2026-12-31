/**
 * The Lens (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 2): one floating, non-modal glass panel opened by a
 * mark. Its tabs are the post's card kinds, in the marks' order; its three rows are State (the card's view), Act (the
 * kit) and Who (a play's row: the #97 panel's content, reached for every play of the kind). It never dims or blocks the
 * page, and closes by Esc, its ×, its mark, another post's Lens or leaving the page, giving focus back to the mark.
 *
 * This piece: a visit's tab, and what ends a play: an admin's End this card (on a card that keeps and on a lockout too), a cutting card, and a kind whose plays are all spent.
 *
 * The old `lens.test.tsx` is exactly three pieces, lens-panel, lens-rows and lens-visits, and each imports Lens.tsx and Marks.tsx itself. The mutation check
 * holds a changed file to its nearest six test files, ties in path order (NEAREST_PER_FILE and rankTests, tools/check-mutants.mjs). With these three,
 * moment-landing.test.tsx is the sixth for Lens.tsx and useLanding.test.tsx the sixth for Marks.tsx: a fourth piece would push each out, and the check would
 * no longer run it on a change there. A piece can also take a place among the six of the other files it imports, so a new import here can push a test
 * out for that file (#2528).
 */
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import { dayAndTime } from '../characters/format.ts';
import type { Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn, testInstance, testKeeper } from '../test-world.tsx';
import { axeViolations, describeViolations } from '../a11y.ts';
import { createPlays } from './plays.ts';
import { PostMarks } from './Marks.tsx';
import { endedWords, openedWords, UNTAKEN_STATE } from './marks.ts';
import { createTallies } from '../thread/tallies.ts';
import { createMine } from '../reactions/mine.ts';
import { LensProvider, endable } from './Lens.tsx';
import type { CardUi, CardPlay } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import { usePlayer } from '../player.tsx';
import type { Instance } from '../../rules/types.ts';
import { lockOut, lockoutCards, lockoutInstance, lockoutWorld } from '../composer/lockout-world.tsx';
import { lensHooks, width, instance, cards, world, open, article, markOf, lens, lensProblems, openWho, whoStartsOpen, unfold, pressTea } from './test-lens.tsx';

/* The waits' flag is read from where the build runs: lit here, dark in the one case that says so. */
const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
beforeEach(() => { where.value = 'dev'; });

lensHooks();

/* An admin's End this card (docs/plans/2026-11-05-bot-card-options-plan.md, Task 6): on a face-up play still in force, to an admin alone. */
describe('End this card', () => {
  const endButton = () => within(lens()).queryByRole('button', { name: 'End this card' });
  const openKind = async (n: number, card: string) => { await userEvent.click(await markOf(n, card)); };

  test('is offered to an admin on a live face-up play', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.play('k2');
    open(w);
    await openKind(2, 'Card 2');
    expect(endButton()).toBeInTheDocument();
  });

  test('is never offered to a player who is not an admin', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await openKind(2, 'Card 2');
    expect(endButton()).toBeNull();
  });

  test('is not offered on a caught play', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k2', { caught: w.third });
    open(w);
    await openKind(2, 'Card 2');
    expect(endButton()).toBeNull();
  });

  test('is not offered on an ended play, which reads Ended by an admin', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    const played = w.play('k2');
    expect((await w.fake.reverseCard(played)).ok).toBe(true);
    open(w);
    const mark = await markOf(2, 'Card 2');
    await userEvent.click(mark);
    expect(within(lens()).getByText('Ended by an admin', { selector: '.kb-lens-line' })).toBeInTheDocument();
    expect(endButton()).toBeNull();
  });

  test('is not offered on a card back, even to an admin', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.spritey, w.second, 'k2', { at: w.fake.clock.now() });
    open(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /^A card set face down/u }));
    expect(endButton()).toBeNull();
  });

  test('asks first in plain words naming the card and its caster, then ends the play for everyone', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    const played = w.play('k2');
    const reverse = vi.spyOn(w.fake, 'reverseCard');
    open(w);
    await openKind(2, 'Card 2');
    await userEvent.click(endButton()!);
    const ask = screen.getByRole('dialog', { name: 'End this card?' });
    expect(within(ask).getByText('End this Card 2 by Spritey? Its layer comes off for everyone, and nothing is refunded.')).toBeInTheDocument();
    expect(reverse).not.toHaveBeenCalled();
    await userEvent.click(within(ask).getByRole('button', { name: 'End it' }));
    expect(reverse).toHaveBeenCalledWith(played);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'End this card?' })).toBeNull());
    expect(within(lens()).getByText('Ended by an admin', { selector: '.kb-lens-line' })).toBeInTheDocument();
    expect(endButton()).toBeNull();
  });

  test('is not offered on a Use that has worn off', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k2', { ends: new Date(w.fake.clock.now() - 3_600_000).toISOString() });
    open(w);
    await openKind(2, 'Card 2');
    expect(endButton()).toBeNull();
  });

  test('says Ended, not Ends, of a Use on a post whose end has passed', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(60_000);
    const ended = new Date(w.fake.clock.now() - 3_600_000).toISOString();
    w.fake.seed.card(w.spritey, w.second, 'k2', { ends: ended });
    open(w);
    await openKind(2, 'Card 2');
    expect(lens().querySelector('.kb-lens-ends')!.textContent).toBe(`Ended ${dayAndTime(ended)}`);
  });

  test('is offered on a Use still ahead of its end, which the worn-off one beside it is not', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k2', { ends: new Date(w.fake.clock.now() - 3_600_000).toISOString() });
    w.fake.seed.card(w.spritey, w.second, 'k2', { ends: new Date(w.fake.clock.now() + 3_600_000).toISOString() });
    open(w);
    await openKind(2, 'Card 2');
    expect(within(lens()).getAllByRole('button', { name: 'End this card' })).toHaveLength(1);
  });

  test('says Ended by an admin on the ended play of a kind alone, and offers End on the live one beside it', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    const live = w.play('k2');
    const ended = w.play('k2');
    expect((await w.fake.reverseCard(ended)).ok).toBe(true);
    open(w);
    await openKind(2, 'Card 2');
    const row = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;
    expect(within(row(ended)).getByText('Ended by an admin')).toBeInTheDocument();
    expect(within(row(live)).queryByText('Ended by an admin')).toBeNull();
    expect(within(row(ended)).queryByRole('button', { name: 'End this card' })).toBeNull();
    expect(within(row(live)).getByRole('button', { name: 'End this card' })).toBeInTheDocument();
  });

  test('takes the layer off at once when no broadcast arrives, the Lens adding the end itself', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.play('k2');
    open(w);
    await openKind(2, 'Card 2');
    /* Every event the server would send is held and never delivered: only the Lens's own add can show the end. */
    w.fake.broadcast.hold();
    await userEvent.click(endButton()!);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'End this card?' })).getByRole('button', { name: 'End it' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'End this card?' })).toBeNull());
    expect(within(lens()).getByText('Ended by an admin', { selector: '.kb-lens-line' })).toBeInTheDocument();
    expect(endButton()).toBeNull();
    expect(w.fake.broadcast.log.some((e) => e.event === 'act')).toBe(true);
  });

  test('End it is a busy button while the end is out: aria-busy, its name kept, and a second press ends once', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.play('k2');
    let release!: () => void;
    const real = w.fake.reverseCard.bind(w.fake);
    const reverse = vi.spyOn(w.fake, 'reverseCard').mockImplementation((play) => new Promise((resolve) => { release = () => resolve(real(play)); }));
    open(w);
    await openKind(2, 'Card 2');
    await userEvent.click(endButton()!);
    const dialog = screen.getByRole('dialog', { name: 'End this card?' });
    const end = within(dialog).getByRole('button', { name: 'End it' });
    await userEvent.click(end);
    expect(end).toHaveAttribute('aria-busy', 'true');
    expect(within(dialog).getByRole('button', { name: 'End it' })).toBe(end);
    await userEvent.click(end);
    expect(reverse).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'End this card?' })).toBeNull());
  });

  test('cancel leaves the play as it was, and a refusal\'s words are shown in the dialog', async () => {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    w.play('k2');
    const reverse = vi.spyOn(w.fake, 'reverseCard').mockResolvedValueOnce({ ok: false, error: 'an admin has already ended that card' });
    open(w);
    await openKind(2, 'Card 2');
    await userEvent.click(endButton()!);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(reverse).not.toHaveBeenCalled();
    await userEvent.click(endButton()!);
    await userEvent.click(screen.getByRole('button', { name: 'End it' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('An admin has already ended that card');
    expect(screen.getByRole('dialog', { name: 'End this card?' })).toBeInTheDocument();
  });
});

/*
 * A visit's tab (the Mod Bots design, section 9; docs/research/2026-11-06-mod-bots/01-on-a-visit.png and 02-filed-author.png): the Lens opens on the
 * visit, ahead of the card kinds. Its words are the glass's plain voice; the Mod's lines are quoted as its own.
 */
describe('a visit\'s tab', () => {
  const HOUR = 3_600_000;
  const QUIZ = { kind: 'quiz', question: 'Which form is used to request another form?', choices: ['Form 1-A', 'Form 0', 'Form 27-B/6'], answer: 'Form 0' } as const;

  /** A visit on Spritey's post 2, and on Pipewrench's post 4 where `mine` is set: the reader plays Pipewrench. */
  function visited(o: { challenge?: Parameters<Fake['seed']['visit']>[2] extends infer T ? T extends { challenge?: infer C } ? C : never : never; mine?: boolean; endsInMs?: number } = {}) {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
    const post = o.mine ? w.fake.seed.post(w.thread, w.pipe, 'post 4') : w.second;
    const visit = w.fake.seed.visit(clerk, post, { at: w.fake.clock.now(), endsInMs: o.endsInMs ?? 161 * 60_000, line: 'Routine inspection.', ...(o.challenge ? { challenge: o.challenge } : {}) });
    return { ...w, clerk, post, visit, seq: o.mine ? 4 : 2 };
  }
  const openVisit = (w: ReturnType<typeof visited>, settings?: { readonly postsPerPage: number }) =>
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards, copy: { modRole: 'A Moderator' }, ...(settings ? { settings } : {}) });
  const visitMark = async (seq: number) => within(await article(seq)).findByRole('button', { name: /to this post.*Opens the visit\.$/u });
  const visitLens = () => screen.getByRole('dialog', { name: /^Visit/u });
  /** Tab until the control has the focus, as a keyboard reader reaches it (the Lens's tab, its close cross, then its controls). */
  const tabTo = async (el: HTMLElement) => { for (let i = 0; i < 8 && document.activeElement !== el; i++) await userEvent.tab(); expect(el).toHaveFocus(); };
  /** Opens the visit's Lens and waits for its story to be read: the challenge is drawn from it. */
  const press = async (w: ReturnType<typeof visited>) => {
    await userEvent.click(await visitMark(w.seq));
    const l = visitLens();
    await waitFor(() => expect(l.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
    return l;
  };
  /** The filing of the visit and what it put on its author, as the tick writes them. */
  const file = (w: ReturnType<typeof visited>, by: Id = w.spritey) => {
    w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.' });
    return w.fake.seed.infraction(w.visit, { points: 2 });
  };

  test('the kinds grid lists the visit\'s tab first, with no count, ahead of the cards', async () => {
    const w = visited();
    w.play('k1');
    openVisit(w);
    await userEvent.click(await visitMark(w.seq));
    const l = screen.getByRole('dialog', { name: /^Visit and cards/u });
    const row = within(l).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
    await userEvent.click(await within(l).findByRole('button', { name: 'All 2' }));
    const items = [...l.querySelectorAll<HTMLElement>('.kb-lens-kinds li')];
    expect(items).toHaveLength(2);
    expect(items[0]!.querySelector('.kb-lens-kind-name')!.textContent).toMatch(/^On a visit/u);
    expect(items[0]!.querySelector('.kb-lens-kind-count')).toBeNull();
    expect(items[1]!.querySelector('.kb-lens-kind-name')!.textContent).toBe('Card 1');
    expect(items[1]!.querySelector('.kb-lens-kind-count')!.textContent).toBe('1');
  });

  test('the visit\'s tab is busy while the story is read, and its panel then enters whole: no aria-busy block, no "Reading"', async () => {
    const w = visited();
    openVisit(w);
    let release!: () => void;
    const real = w.fake.visitStory.bind(w.fake);
    vi.spyOn(w.fake, 'visitStory').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.click(await visitMark(w.seq));
    const l = visitLens();
    expect(within(l).getByRole('tab', { name: /^On a visit/u })).toHaveAttribute('aria-busy', 'true');
    expect(l.querySelector('.kb-visit')).toBeNull();
    /* The tab shows the wait's line once the read has been out a moment, keeps its mark, and shows no spinner. */
    const tab = within(l).getByRole('tab', { name: /^On a visit/u });
    await waitFor(() => expect(tab.querySelector('.kb-wait-line')).not.toBeNull());
    expect(tab.querySelector('.kb-spinner')).toBeNull();
    expect(tab.querySelector('.kb-meta-tile-in')).not.toBeNull();
    await act(async () => { release(); });
    await waitFor(() => expect(l.querySelector('.kb-visit')).not.toBeNull());
    expect(l.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy');
    expect(l.querySelector('[aria-busy="true"]')).toBeNull();
    expect(within(l).getByRole('tab', { name: /^On a visit/u })).not.toHaveAttribute('aria-busy');
    expect(within(l).getByRole('tab', { name: /^On a visit/u }).querySelector('.kb-wait-line')).toBeNull();
  });

  test('dark, the busy tab shows its spinner and no line', async () => {
    where.value = 'deployed';
    const w = visited();
    openVisit(w);
    vi.spyOn(w.fake, 'visitStory').mockImplementation(() => new Promise(() => undefined));
    await userEvent.click(await visitMark(w.seq));
    const tab = within(visitLens()).getByRole('tab', { name: /^On a visit/u });
    expect(tab.querySelector('.kb-spinner')).not.toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
    expect(tab.querySelector('.kb-wait-line')).toBeNull();
  });

  /** The Lens opened on the card's tab, the visit's tab among the others. */
  const onCardTab = async (w: ReturnType<typeof visited>) => {
    width(false);
    w.play('k1');
    openVisit(w);
    await userEvent.click(await markOf(w.seq, 'Card 1'));
    const l = visitLens();
    expect(within(l).getByRole('tab', { name: 'Card 1' })).toHaveAttribute('aria-selected', 'true');
    return l;
  };

  test('a visit read that fails from another tab says so plainly and stays on that tab', async () => {
    const w = visited();
    const l = await onCardTab(w);
    vi.spyOn(w.fake, 'visitStory').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    expect(await within(l).findByText('That didn\u2019t load. Try again.')).toBeInTheDocument();
    expect(within(l).getByRole('tab', { name: 'Card 1' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    await waitFor(() => expect(within(l).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-selected', 'true'));
    expect(within(l).queryByText('That didn\u2019t load. Try again.')).toBeNull();
  });

  test('a kind chosen from the grid whose read fails leaves the open tab open, with focus on it, never on the page', async () => {
    const w = visited();
    const l = await onCardTab(w);
    vi.spyOn(w.fake, 'visitStory').mockRejectedValueOnce(new Error('offline'));
    const row = within(l).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
    await userEvent.click(await within(l).findByRole('button', { name: 'All 2' }));
    await userEvent.click(within(l).getByRole('button', { name: /^On a visit/u }));
    expect(await within(l).findByText('That didn\u2019t load. Try again.')).toBeInTheDocument();
    const open = within(l).getByRole('tab', { name: 'Card 1' });
    expect(open).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(open).toHaveFocus());
  });

  /** Lays the tab row out wider than its box (jsdom lays nothing out), so the bar offers All. */
  const crowd = (l: HTMLElement) => {
    const row = within(l).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
  };

  /* #2123: a tab whose read is out does not read again on a press, but the press still closes the grid over the panel. */
  test('pressing the visit\'s tab while its read is out and the grid is open hides the grid; the read then lands on the visit', async () => {
    const w = visited();
    const l = await onCardTab(w);
    let release!: () => void;
    const real = w.fake.visitStory.bind(w.fake);
    const story = vi.spyOn(w.fake, 'visitStory').mockImplementationOnce((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    expect(within(l).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-busy', 'true');
    crowd(l);
    await userEvent.click(await within(l).findByRole('button', { name: 'All 2' }));
    expect(l.querySelector('.kb-lens-kinds')).not.toBeNull();
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    expect(l.querySelector('.kb-lens-kinds')).toBeNull();
    expect(within(l).getByRole('button', { name: 'All 2' })).toHaveAttribute('aria-expanded', 'false');
    expect(story).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
    await waitFor(() => expect(within(l).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-selected', 'true'));
    expect(l.querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', within(l).getByRole('tab', { name: 'On a visit' }).id);
  });

  test('a tab pressed while the grid is open whose read fails hides the grid, says so, and leaves the open tab\'s panel', async () => {
    const w = visited();
    const l = await onCardTab(w);
    vi.spyOn(w.fake, 'visitStory').mockRejectedValueOnce(new Error('offline'));
    crowd(l);
    await userEvent.click(await within(l).findByRole('button', { name: 'All 2' }));
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    expect(await within(l).findByText('That didn\u2019t load. Try again.')).toBeInTheDocument();
    expect(l.querySelector('.kb-lens-kinds')).toBeNull();
    const open = within(l).getByRole('tab', { name: 'Card 1' });
    expect(open).toHaveAttribute('aria-selected', 'true');
    expect(l.querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', open.id);
  });

  test('pressing another tab while the visit is read does not take the reader back when it lands', async () => {
    const w = visited();
    const l = await onCardTab(w);
    let release!: () => void;
    const real = w.fake.visitStory.bind(w.fake);
    vi.spyOn(w.fake, 'visitStory').mockImplementationOnce((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    await userEvent.click(within(l).getByRole('tab', { name: 'Card 1' }));
    await act(async () => { release(); });
    await waitFor(() => expect(within(l).getByRole('tab', { name: 'On a visit' })).not.toHaveAttribute('aria-busy'));
    expect(within(l).getByRole('tab', { name: 'Card 1' })).toHaveAttribute('aria-selected', 'true');
    expect(within(l).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-selected', 'false');
  });

  test('the tab read again after leaving it is a fresh story, not the one drawn before', async () => {
    const w = visited();
    const l = await onCardTab(w);
    const read = vi.spyOn(w.fake, 'visitStory');
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    await waitFor(() => expect(l.querySelector('.kb-visit')).not.toBeNull());
    await userEvent.click(within(l).getByRole('tab', { name: 'Card 1' }));
    await userEvent.click(within(l).getByRole('tab', { name: 'On a visit' }));
    await waitFor(() => expect(l.querySelector('.kb-visit')).not.toBeNull());
    expect(read).toHaveBeenCalledTimes(2);
  });

  test('is first of the Lens\'s tabs, ahead of the card kinds, and is the one open', async () => {
    width(false);
    const w = visited();
    w.play('k1');
    openVisit(w);
    const l = await press(w);
    expect(l).toHaveAccessibleName('Visit and cards on this post');
    expect(within(l).getAllByRole('tab').map((t) => t.textContent)).toEqual(['On a visit', 'Card 1']);
    expect(within(l).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-selected', 'true');
    expect(within(l).getByRole('tab', { name: 'On a visit' })).toHaveFocus();
    /* The arrow key moves to the cards' tab, which draws its own State, and back. */
    await userEvent.keyboard('{ArrowRight}');
    expect(within(visitLens()).getByRole('tab', { name: 'Card 1' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowLeft}');
    expect(within(visitLens()).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-selected', 'true');
  });

  describe('while it is open', () => {
    test('says who is visiting, the charge and what lands on whom and when, in the glass\'s plain words', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      expect(within(l).getByRole('heading', { name: 'The Clerk is on a visit' })).toBeInTheDocument();
      expect(l).toHaveTextContent('Charge: Rule 2: No double posting (minor, 2 warn points).');
      expect(l).toHaveTextContent(/If nobody talks it down by .*, Spritey's warn bar gains 2 warn points and this post is marked as breaking Rule 2\./u);
    });

    test('says plainly that the time is up while it waits for its filing', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, endsInMs: -60_000 });
      openVisit(w);
      const l = await press(w);
      expect(l).toHaveTextContent(/The time is up, so it files at the next check unless it is talked down first\./u);
    });

    test('with the staff job stopped it adds that filing is late; running, or before the time is up, it adds nothing', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, endsInMs: -60_000 });
      openVisit(w);
      const l = await press(w);
      expect(within(l).queryByRole('note')).toBeNull();
      cleanup();
      const stopped = visited({ challenge: QUIZ, endsInMs: -60_000 });
      stopped.fake.seed.job('kayfabb-staff', { lastOkAt: new Date(stopped.fake.clock.now() - 3 * 3_600_000).toISOString() });
      openVisit(stopped);
      const late = await press(stopped);
      await waitFor(() => expect(within(late).getByRole('note')).toHaveTextContent(/^Filing is late: the check that files it has not run since .+\. Nothing is lost, and it catches up as soon as the job runs again\.$/u));
      cleanup();
      const open = visited({ challenge: QUIZ });
      open.fake.seed.job('kayfabb-staff', { lastOkAt: new Date(open.fake.clock.now() - 3 * 3_600_000).toISOString() });
      openVisit(open);
      const before = await press(open);
      expect(within(before).queryByRole('note')).toBeNull();
    });

    test('a quiz is the Mod\'s question, quoted, and its answers as full-width block buttons, one to a row', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      expect(within(l).getByRole('heading', { name: 'Talk it down' })).toBeInTheDocument();
      expect(l).toHaveTextContent('The Clerk asks: “Which form is used to request another form?”');
      const group = within(l).getByRole('group', { name: /Answers to The Clerk's question/u });
      const choices = within(group).getAllByRole('button');
      expect(choices.map((c) => c.textContent)).toEqual(['Form 1-A', 'Form 0', 'Form 27-B/6']);
      for (const c of choices) expect(c).toHaveClass('kb-visit-choice', 'kb-kit-tile', 'kb-glass-lit');
      expect(l).toHaveTextContent('One try, for whichever of your masks answers first. An answer other than The Clerk\'s, and The Clerk visits Pipewrench\'s next post within 24 hours, charging Obstruction (minor, 2 warn points). There is no timer.');
      expect(within(l).getByRole('status')).toBeEmptyDOMElement();
    });

    test('a pending quiz is one line in the Mod\'s words and no answers to press', async () => {
      width(false);
      const w = visited({ challenge: { kind: 'quiz', pending: true } });
      openVisit(w);
      const l = await press(w);
      expect(l).toHaveTextContent('The Clerk is writing a question. Check back in a few minutes.');
      expect(within(l).queryByRole('group', { name: /Answers to/u })).toBeNull();
      expect(within(l).queryByRole('button', { name: /^Form/u })).toBeNull();
      expect(l).not.toHaveTextContent('asks:');
    });

    test('the fake refuses a try on a pending quiz in the same words the server will', async () => {
      const w = visited({ challenge: { kind: 'quiz', pending: true } });
      expect(await w.fake.intercept(w.pipe, w.visit, 'Form 0')).toEqual({ ok: false, error: 'the question is still being written; try again in a few minutes' });
    });

    test('a right answer reached and pressed by keyboard talks it down: the result is said in the status region, and the tab and the mark follow', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      await tabTo(within(l).getByRole('button', { name: 'Form 0' }));
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('Pipewrench got past The Clerk. The visit is over, and nothing landed on Spritey.'));
      expect(within(visitLens()).getByRole('tab', { name: 'Talked down' })).toBeInTheDocument();
      const talked = within(await article(2)).getByRole('button', { name: /^The Clerk's visit to this post was talked down/u });
      expect(talked).toHaveTextContent(/^$/u);
      expect(talked.querySelector('svg')).toHaveAttribute('data-kb-icon', 'slash');
      /* The try ended the visit and took the challenge with the button that was pressed: focus is on the open tab, not lost to the page. */
      expect(within(visitLens()).getByRole('tab', { name: 'Talked down' })).toHaveFocus();
    });

    test('a wrong answer says so and the tail; the answers stay, spent, and one try is all it takes', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      await tabTo(within(l).getByRole('button', { name: 'Form 1-A' }));
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('That was not the answer. The Clerk will visit Pipewrench\'s next post within 24 hours.'));
      const first = within(l).getByRole('button', { name: 'Form 1-A' });
      expect(first).toHaveAttribute('aria-disabled', 'true');
      expect(first).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(within(l).getByRole('button', { name: 'Form 0' }));
      expect((await w.fake.visitStory(w.thread, w.visit, w.second)).attempts).toHaveLength(1);
      expect(within(visitLens()).getByRole('tab', { name: 'On a visit' })).toBeInTheDocument();
    });

    test('a quiz is one try for the player: when another of their masks answered, the answers are shut and the status line says which', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const other = w.fake.seed.character(w.me, 'Second Mask', 'face');
      expect(await w.fake.intercept(other, w.visit, 'Form 1-A')).toMatchObject({ ok: true, value: { succeeded: false } });
      openVisit(w);
      const l = await press(w);
      for (const name of ['Form 1-A', 'Form 0', 'Form 27-B/6']) expect(within(l).getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
      expect(within(l).getByRole('button', { name: 'Form 1-A' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(l).getByRole('status')).toHaveTextContent('You already answered this quiz with Second Mask.');
      await userEvent.click(within(l).getByRole('button', { name: 'Form 0' }));
      expect((await w.fake.visitStory(w.thread, w.visit, w.second)).attempts).toHaveLength(1);
    });

    test('a quiz is one try for the player: a wrong try sent from this panel keeps the answers shut for the player\'s other mask when the story cannot be read again', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const otherMask = w.fake.seed.character(w.me, 'Second Mask', 'face');
      const real = w.fake.visitStory.bind(w.fake);
      let reads = 0;
      w.fake.visitStory = async (...a) => { if (++reads > 1) throw new Error('offline'); return real(...a); };
      let swap!: (id: Id) => void;
      const Probe = () => { swap = usePlayer().setHudCharacter; return null; };
      renderIn(w.fake, <><Probe /><LoadedThread thread={w.thread} /></>, { path: `/t/${w.thread}`, instance, cards, copy: { modRole: 'A Moderator' } });
      const l = await press(w);
      await tabTo(within(l).getByRole('button', { name: 'Form 1-A' }));
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('That was not the answer'));
      await waitFor(() => expect(within(l).getByRole('button', { name: 'Form 0' })).toHaveAttribute('aria-disabled', 'true'));
      /* Only the panel's own record of the try says Pipewrench answered: the reread failed. The HUD turns to the other mask. */
      expect(reads).toBeGreaterThan(1);
      act(() => swap(otherMask));
      for (const name of ['Form 1-A', 'Form 0', 'Form 27-B/6']) expect(within(l).getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
      expect(within(l).getByRole('button', { name: 'Form 1-A' })).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(within(l).getByRole('button', { name: 'Form 0' }));
      expect((await real(w.thread, w.visit, w.second)).attempts).toHaveLength(1);
    });

    test('a quiz another player\'s mask answered is still open to this one', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      w.fake.signInAs(w.thirdAccount);
      expect(await w.fake.intercept(w.gloomba, w.visit, 'Form 1-A')).toMatchObject({ ok: true });
      w.fake.signInAs(w.me);
      openVisit(w);
      const l = await press(w);
      expect(within(l).getByRole('button', { name: 'Form 0' })).not.toHaveAttribute('aria-disabled');
      expect(within(l).getByRole('status')).toBeEmptyDOMElement();
    });

    test('a try the server took is spent here even when the story cannot be read again, and a right one ends the visit', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const real = w.fake.visitStory.bind(w.fake);
      let reads = 0;
      w.fake.visitStory = async (...a) => { if (++reads > 1) throw new Error('offline'); return real(...a); };
      openVisit(w);
      const l = await press(w);
      await tabTo(within(l).getByRole('button', { name: 'Form 0' }));
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('Pipewrench got past The Clerk.'));
      await waitFor(() => expect(within(visitLens()).getByRole('tab', { name: 'Talked down' })).toBeInTheDocument());
      expect((await real(w.thread, w.visit, w.second)).attempts).toHaveLength(1);
    });

    test('a wrong try the server took leaves the answers spent when the story cannot be read again', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const real = w.fake.visitStory.bind(w.fake);
      let reads = 0;
      w.fake.visitStory = async (...a) => { if (++reads > 1) throw new Error('offline'); return real(...a); };
      openVisit(w);
      const l = await press(w);
      await tabTo(within(l).getByRole('button', { name: 'Form 1-A' }));
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('That was not the answer'));
      await waitFor(() => expect(within(l).getByRole('button', { name: 'Form 0' })).toHaveAttribute('aria-disabled', 'true'));
    });

    test('a refusal is said in the server\'s words, in the same region', async () => {
      width(false);
      const w = visited({ challenge: { kind: 'bribe', price: 50 } });
      openVisit(w);
      const l = await press(w);
      await userEvent.click(within(l).getByRole('button', { name: 'Pay 0.50 Aura' }));
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('that costs 0.50, and your wallet holds 0.00'));
    });

    test('draws no try before its story is read, and none for a visit the story says has ended', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      /* The page was read while the visit was open; it filed before the Lens read its story. */
      let release!: () => void;
      const held = new Promise<void>((r) => { release = r; });
      const real = w.fake.visitStory.bind(w.fake);
      w.fake.visitStory = async (...a) => { await held; return real(...a); };
      openVisit(w);
      const mark = await visitMark(w.seq);
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Filed.' });
      w.fake.seed.infraction(w.visit, { points: 2 });
      await userEvent.click(mark);
      const l = visitLens();
      expect(within(l).queryByRole('group')).toBeNull();
      expect(within(l).queryByRole('heading', { name: 'Talk it down' })).toBeNull();
      release();
      await within(l).findByRole('tab', { name: 'Filed' });
      expect(within(l).queryByRole('group')).toBeNull();
      expect(within(l).queryByRole('button', { name: /^Form/u })).toBeNull();
      expect(within(l).queryByRole('heading', { name: 'Talk it down' })).toBeNull();
    });

    test('a bribe is one button with its price, which ends the visit', async () => {
      width(false);
      const w = visited({ challenge: { kind: 'bribe', price: 50 } });
      w.fake.seed.wallet(w.me, 200);
      openVisit(w);
      const l = await press(w);
      expect(l).toHaveTextContent('The Clerk will go for a price, and the price goes nowhere. One try for Pipewrench.');
      await userEvent.click(within(l).getByRole('button', { name: 'Pay 0.50 Aura' }));
      await waitFor(() => expect(within(visitLens()).getByRole('tab', { name: 'Talked down' })).toBeInTheDocument());
      expect(within(visitLens()).getByRole('status')).toHaveTextContent('Pipewrench got past The Clerk.');
    });

    test('a distraction asks for no answer and no price: any card cast on the thread talks it down', async () => {
      width(false);
      const w = visited({ challenge: { kind: 'distraction' } });
      openVisit(w);
      const l = await press(w);
      expect(l).toHaveTextContent('The Clerk is not moved by an answer or a price. Any card cast on this thread talks it down.');
      expect(within(l).queryByRole('group')).toBeNull();
      expect(within(l).queryByRole('button', { name: /^Pay/u })).toBeNull();
    });

    test('a reader with no mask to try as is told where to pick one', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      w.fake.signInAs(w.fake.seed.account('lurker'));
      openVisit(w);
      const l = await press(w);
      expect(l).toHaveTextContent('Pick a mask in the HUD to try.');
    });

    test('a quiz\'s answers and a bribe\'s price are open to a reader with a mask, and shut to one with none; a pick marks itself alone', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      for (const name of ['Form 1-A', 'Form 0', 'Form 27-B/6']) {
        expect(within(l).getByRole('button', { name })).not.toHaveAttribute('aria-disabled');
        expect(within(l).getByRole('button', { name })).not.toHaveAttribute('aria-pressed');
        expect(within(l).getByRole('button', { name })).toHaveClass('kb-glass-lit');
      }
      await userEvent.click(within(l).getByRole('button', { name: 'Form 1-A' }));
      await waitFor(() => expect(within(l).getByRole('button', { name: 'Form 1-A' })).toHaveAttribute('aria-pressed', 'true'));
      /* Once a try is spent every answer is shut, and none is lit. */
      for (const name of ['Form 1-A', 'Form 0', 'Form 27-B/6']) expect(within(l).getByRole('button', { name })).not.toHaveClass('kb-glass-lit');
      expect(within(l).getByRole('button', { name: 'Form 0' })).not.toHaveAttribute('aria-pressed');
      expect(within(l).getByRole('button', { name: 'Form 27-B/6' })).not.toHaveAttribute('aria-pressed');
      cleanup();
      const lurk = visited({ challenge: QUIZ });
      lurk.fake.signInAs(lurk.fake.seed.account('lurker'));
      openVisit(lurk);
      const shut = await press(lurk);
      for (const name of ['Form 1-A', 'Form 0', 'Form 27-B/6']) {
        expect(within(shut).getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
        /* A shut answer does nothing, so it is not lit: the lit state is what the next press does. */
        expect(within(shut).getByRole('button', { name })).not.toHaveClass('kb-glass-lit');
        expect(within(shut).getByRole('button', { name }).className).toBe('kb-kit-tile kb-visit-choice');
      }
      cleanup();
      const open = visited({ challenge: { kind: 'bribe', price: 50 } });
      openVisit(open);
      const price = within(await press(open)).getByRole('button', { name: 'Pay 0.50 Aura' });
      expect(price).not.toHaveAttribute('aria-disabled');
      expect(price).toHaveClass('kb-kit-tile', 'kb-glass-lit');
      cleanup();
      const none = visited({ challenge: { kind: 'bribe', price: 50 } });
      none.fake.signInAs(none.fake.seed.account('lurker'));
      openVisit(none);
      const shutPay = within(await press(none)).getByRole('button', { name: 'Pay 0.50 Aura' });
      expect(shutPay).toHaveAttribute('aria-disabled', 'true');
      expect(shutPay).not.toHaveClass('kb-glass-lit');
    });

    test('offers no Appeal: there is nothing to appeal yet', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, mine: true });
      openVisit(w);
      const l = await press(w);
      expect(within(l).queryByRole('button', { name: /^Appeal/u })).toBeNull();
    });
  });

  describe('once filed', () => {
    test('an open visit\'s mark shows the time left beside a plain stopwatch', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const mark = await visitMark(w.seq);
      expect(mark).toHaveTextContent('2:41');
      expect(mark.querySelector('svg')).toHaveAttribute('data-kb-icon', 'watch');
    });

    test('says what landed on whom and when it drops off, and "Filed" names the tab and the mark is the "!" stopwatch', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      file(w);
      openVisit(w);
      const mark = await visitMark(w.seq);
      expect(mark).toHaveTextContent(/^$/u);
      expect(mark.querySelector('svg')).toHaveAttribute('data-kb-icon', 'bang');
      await userEvent.click(mark);
      const l = visitLens();
      expect(within(l).getByRole('tab', { name: 'Filed' })).toHaveAttribute('aria-selected', 'true');
      expect(within(l).getByRole('heading', { name: 'The Clerk filed their report' })).toBeInTheDocument();
      await waitFor(() => expect(l).toHaveTextContent(/Rule 2: No double posting: a minor breach\. Spritey's warn bar gained 2 points; they drop off on [A-Z][a-z]{2} \d{1,2}\. The bar now stands at 2 of 10\. The post keeps its words under the notice\./u));
      /* Nothing to talk down any more. */
      expect(within(l).queryByRole('heading', { name: 'Talk it down' })).toBeNull();
    });

    test('the bar now is read with the story: a stale page value never appears, and an expired infraction shows none', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      file(w);
      openVisit(w);
      const mark = await visitMark(w.seq);
      /* The page was read with the bar at 2; another visit filed before the Lens opened, so the bar stands at 6. */
      const other = w.fake.seed.visit(w.clerk, w.third, { at: w.fake.clock.now() });
      w.fake.seed.visitEnd(other, { outcome: 'filed', line: 'Filed.' });
      w.fake.seed.infraction(other, { points: 4, band: 'moderate' });
      await userEvent.click(mark);
      const l = visitLens();
      await within(l).findByText(/The bar now stands at 6 of 10\./u);
      expect(l).not.toHaveTextContent(/2 of 10/u);
    });

    test('an expired infraction says what it did and shows no bar', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Filed.' });
      w.fake.seed.infraction(w.visit, { points: 2, at: w.fake.clock.now() - 30 * 24 * HOUR, expiresAt: w.fake.clock.now() - 16 * 24 * HOUR });
      openVisit(w);
      const l = await press(w);
      await within(l).findByText(/they dropped off on/u);
      expect(l).not.toHaveTextContent(/of 10/u);
    });

    test('a filing whose infraction cannot be read says only that the visit filed, with no number', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Filed.' });
      openVisit(w);
      const l = await press(w);
      expect(l).toHaveTextContent('The Clerk filed their report');
      expect(l).toHaveTextContent('The visit filed.');
      expect(l).not.toHaveTextContent(/\d+ (warn )?points?/u);
      expect(l).not.toHaveTextContent(/of 10/u);
    });

    test('an outcome row shows the Mod\'s words, not the quote the post opens with', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, mine: true });
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.' });
      openVisit(w);
      const l = await press(w);
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const filed = [...l.querySelectorAll('.kb-lens-message')].map((b) => b.textContent);
      expect(filed).toContain('\u201cStamped, initialed, and filed under D.\u201d');
      expect(filed.some((t) => t?.includes('post 4'))).toBe(false);
    });

    test('Appeal, with its price and terms, is the author\'s current mask\'s alone, and opens the form', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, mine: true });
      const inf = file(w);
      openVisit(w);
      const l = await press(w);
      const appeal = await within(l).findByRole('button', { name: 'Appeal · 0.50 Aura' });
      expect(l).toHaveTextContent('The Clerk hears it, or whoever has taken their place. It is refunded if overturned. It may be upheld, reduced, or increased by up to 2 warn points. One appeal per filing, and your plea is public.');
      expect(appeal).toHaveClass('kb-visit-appeal', 'kb-kit-tile', 'kb-glass-lit');
      appeal.focus();
      await userEvent.keyboard('{Enter}');
      /* The post provides AppealCtx (Task 13): the same panel moves to the Appeal form, whose tab takes the focus. */
      const form = await screen.findByRole('dialog', { name: 'Appeal on this post' });
      expect(within(form).getByRole('region', { name: 'Appeal' })).toHaveFocus();
      expect(within(form).getByRole('form', { name: 'Appeal' })).toBeInTheDocument();
      void inf;
    });

    test('another player\'s reader sees the state and no Appeal', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      file(w);
      openVisit(w);
      const l = await press(w);
      await within(l).findByText(/gained 2 points/u);
      expect(within(l).queryByRole('button', { name: /^Appeal/u })).toBeNull();
    });

    test('the author\'s own other mask sees no Appeal either: it is the current mask\'s', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, mine: true });
      file(w);
      const other = w.fake.seed.character(w.me, 'Second Mask', 'face');
      /* The HUD's character is changed on this device, as the picker does. */
      localStorage.setItem(`kb-hud:${w.me}`, other);
      openVisit(w);
      await userEvent.click(await visitMark(w.seq));
      const l = visitLens();
      await within(l).findByText(/gained 2 points/u);
      expect(within(l).queryByRole('button', { name: /^Appeal/u })).toBeNull();
    });

    test('an appeal waiting says so and offers no second one; a ruling is said', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, mine: true });
      const inf = file(w);
      const appeal = w.fake.seed.appeal(w.pipe, inf, 'I was posting a changelog.');
      openVisit(w);
      let l = await press(w);
      await within(l).findByText(/An appeal of it is waiting to be heard\. If it cannot be heard, the fee is refunded\./u);
      expect(within(l).queryByRole('button', { name: /^Appeal/u })).toBeNull();
      await userEvent.click(await visitMark(w.seq));
      w.fake.seed.ruling(appeal, w.clerk, 'overturned', { line: 'Fine. Fine!' });
      await userEvent.click(await visitMark(w.seq));
      l = visitLens();
      await within(l).findByText(/The Clerk heard an appeal of it and overturned it, so the points are gone\./u);
    });

    test('points that have dropped off are not appealed', async () => {
      width(false);
      const w = visited({ challenge: QUIZ, mine: true });
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Filed.' });
      w.fake.seed.infraction(w.visit, { points: 2, at: w.fake.clock.now() - 30 * 24 * HOUR, expiresAt: w.fake.clock.now() - 16 * 24 * HOUR });
      openVisit(w);
      const l = await press(w);
      await within(l).findByText(/they dropped off on/u);
      expect(within(l).queryByRole('button', { name: /^Appeal/u })).toBeNull();
    });
  });

  describe('when it ended another way', () => {
    test('a trapped, ended or dropped visit\'s mark is its icon alone', async () => {
      for (const [outcome, icon, how] of [['trapped', 'teeth', 'was trapped, ended by a trap'], ['reversed', 'stop', 'was ended by an admin'], ['dropped', 'dashed', 'could not be filed and was dropped']] as const) {
        width(false);
        const w = visited({ challenge: QUIZ });
        w.fake.seed.visitEnd(w.visit, { outcome, line: 'Ended.' });
        const { unmount } = openVisit(w);
        const mark = await visitMark(w.seq);
        expect(mark).toHaveTextContent(/^$/u);
        expect(mark).toHaveAccessibleName(`The Clerk's visit to this post ${how}. Opens the visit.`);
        expect(mark.querySelector('svg')).toHaveAttribute('data-kb-icon', icon);
        unmount();
      }
    });

    test('talked down, it says who and that nothing landed', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const attempt = w.fake.seed.report(w.gloomba, w.second, 'unused');
      w.fake.seed.visitEnd(w.visit, { outcome: 'intercepted', by: attempt, line: 'Gloomba got past The Clerk\'s quiz.' });
      openVisit(w);
      const l = await press(w);
      expect(within(l).getByRole('tab', { name: 'Talked down' })).toHaveAttribute('aria-selected', 'true');
      expect(within(l).getByRole('heading', { name: 'The Clerk was talked down' })).toBeInTheDocument();
      expect(l).toHaveTextContent(/Nothing landed on Spritey\./u);
      expect(within(l).queryByRole('heading', { name: 'Talk it down' })).toBeNull();
    });

    test('talked down with a reply, the row is the Mod\'s post: its words, Go to post, and no "posted a reply" link', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const attempt = w.fake.seed.report(w.gloomba, w.second, 'unused');
      w.fake.seed.visitEnd(w.visit, { outcome: 'intercepted', by: attempt, line: 'Gloomba got past The Clerk\'s quiz.' });
      const reply = w.fake.seed.staffPost(w.clerk, w.thread, 'Fine, [b]Gloomba[/b]. Go.');
      w.fake.seed.outcomePost(w.visit, reply, 'intercepted');
      openVisit(w, { postsPerPage: 2 });
      const l = await press(w);
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const row = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')].find((r) => r.textContent!.includes('talked down'))!;
      expect(row).toHaveTextContent('“Fine, Gloomba. Go.”');
      expect(row).toHaveAttribute('data-kb-act', reply);
      expect(within(l).queryByRole('link', { name: /posted a reply/u })).toBeNull();
      /* The thread holds posts 1 to 3 and the reply is post 4: with two to a page, page 2. */
      expect(within(row).getByRole('link', { name: 'Go to post' }).getAttribute('href')).toBe(`/t/${w.thread}?page=2#post-4`);
    });

    test('a post with no place in the thread has no Go to post, and a talk-down with no post shows its line, acts on its own Act and has no link', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      const attempt = w.fake.seed.report(w.gloomba, w.second, 'unused');
      const end = w.fake.seed.visitEnd(w.visit, { outcome: 'intercepted', by: attempt, line: 'Gloomba got past The Clerk\'s quiz.' });
      openVisit(w);
      const l = await press(w);
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const row = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')].find((r) => r.textContent!.includes('talked down'))!;
      expect(within(l).queryByRole('link', { name: /Go to post/u })).toBeNull();
      expect(row).toHaveAttribute('data-kb-act', end);
    });

    test('filed, its row is the Mod\'s post: React reacts to the post, and Go to post leads to it', async () => {
      width(false);
      const w = visited({ mine: true });
      const end = w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.' });
      const posted = (await w.fake.visitStory(w.thread, w.visit, w.post)).outcomePosts[0]!;
      expect(posted).toMatchObject({ kind: 'filed', about: end });
      openVisit(w);
      const l = await press(w);
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const row = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')].find((r) => r.textContent!.includes('filed'))!;
      expect(row).toHaveAttribute('data-kb-act', posted.post.id);
      expect(row).toHaveTextContent('“Stamped, initialed, and filed under D.”');
      expect(within(row).getByRole('link', { name: 'Go to post' }).getAttribute('href')).toMatch(new RegExp(`^/t/${w.thread}\\?page=\\d+#post-${posted.post.seq}$`, 'u'));
      const react = vi.spyOn(w.fake, 'react');
      await userEvent.click(within(row).getByRole('button', { name: 'React' }));
      await pressTea(screen.getByRole('dialog', { name: /^React to/u }));
      await waitFor(() => expect(react).toHaveBeenCalledWith(posted.post.id, w.pipe, 'tea'));
    });

    test('filed with its post refused, the row shows the line and acts on the ending itself', async () => {
      width(false);
      const w = visited({ mine: true });
      const end = w.fake.seed.visitEnd(w.visit, { outcome: 'filed' });
      expect((await w.fake.visitStory(w.thread, w.visit, w.post)).outcomePosts).toEqual([]);
      openVisit(w);
      const l = await press(w);
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const row = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')].find((r) => r.textContent!.includes('filed'))!;
      expect(row).toHaveAttribute('data-kb-act', end);
      expect(within(row).queryByRole('link', { name: 'Go to post' })).toBeNull();
    });

    test('an appeal ruling\'s row is its post too', async () => {
      width(false);
      const w = visited({ mine: true });
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Filed.' });
      const inf = w.fake.seed.infraction(w.visit, { points: 2 });
      const appeal = w.fake.seed.appeal(w.pipe, inf, 'Please.');
      const ruling = w.fake.seed.ruling(appeal, w.clerk, 'upheld', { line: 'It stands.' });
      const post = w.fake.seed.staffPost(w.clerk, w.thread, 'It stands.');
      w.fake.seed.outcomePost(w.visit, post, 'ruling', ruling);
      openVisit(w);
      const l = await press(w);
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const row = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')].find((r) => r.textContent!.includes('ruled on the appeal'))!;
      expect(row).toHaveAttribute('data-kb-act', post);
      expect(within(row).getByRole('link', { name: 'Go to post' })).toBeInTheDocument();
    });

    test('dropped, it says it could not be filed and that nothing landed', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      w.fake.seed.visitEnd(w.visit, { outcome: 'dropped', line: 'This visit could not be filed and was dropped.' });
      openVisit(w);
      const l = await press(w);
      expect(within(l).getByRole('tab', { name: 'Dropped' })).toHaveAttribute('aria-selected', 'true');
      expect(within(l).getByRole('heading', { name: 'The Clerk could not be filed and was dropped' })).toBeInTheDocument();
      expect(l).toHaveTextContent(/The visit could not be filed and was dropped on .*Nothing landed on Spritey\./u);
      /* The words about the visit send nobody to an admin; the post's own Report to admins link, at the foot of every Lens (the conduct plan), is not the visit's words. */
      expect((l.textContent ?? '').replace('Report to admins', '')).not.toMatch(/admin/u);
    });

    test('trapped, it says a trap on the post ended it', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      w.fake.seed.visitEnd(w.visit, { outcome: 'trapped', line: 'A trap set on this post sprang as the visit began, and the visit ended.' });
      openVisit(w);
      const l = await press(w);
      expect(within(l).getByRole('tab', { name: 'Trapped' })).toBeInTheDocument();
      expect(l).toHaveTextContent(/A trap set on this post sprang when the visit began/u);
      expect(l).toHaveTextContent(/Nothing landed on Spritey\./u);
    });
  });

  describe('how it went', () => {
    test('is a fold of Lens rows, each the Act with React and Spin thread, the Mod\'s words quoted and its role named', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      /* Dated by the real clock, as the visit is: the rows are in the order the Acts happened. */
      const report = w.fake.seed.report(w.gloomba, w.second, 'Third time this week.', { at: w.fake.clock.now() - 2 * 60_000 });
      w.fake.seed.verdict(report, w.clerk, 'visit', { line: 'Noted. Inspecting.', visit: w.visit, at: w.fake.clock.now() - 60_000 });
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Stamped, initialed, and filed under D.', at: w.fake.clock.now() + 60_000 });
      w.fake.seed.infraction(w.visit, { points: 2 });
      openVisit(w);
      const l = await press(w);
      const fold = await within(l).findByRole('button', { name: /^How it went · 4 acts$/u });
      expect(fold).toHaveAttribute('aria-expanded', 'false');
      fold.focus();
      await userEvent.keyboard('{Enter}');
      expect(fold).toHaveAttribute('aria-expanded', 'true');
      const rows = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')];
      expect(rows).toHaveLength(4);
      expect(rows[0]).toHaveTextContent('Gloomba · reported this post');
      expect(rows[0]).toHaveTextContent('“Third time this week.”');
      expect(rows[1]).toHaveTextContent('The Clerk · A Moderator · judged the report: they sent a visit');
      expect(rows[1]).toHaveTextContent('“Noted. Inspecting.”');
      expect(rows[2]).toHaveTextContent('began the visit');
      expect(rows[2]).toHaveTextContent('“Routine inspection.”');
      expect(rows[3]).toHaveTextContent('The Clerk · A Moderator · filed');
      expect(rows[3]).toHaveTextContent('“Stamped, initialed, and filed under D.”');
      for (const r of rows) {
        expect(within(r).getByRole('button', { name: 'Spin thread' })).toBeInTheDocument();
        expect(within(r).getByRole('button', { name: /React/u })).toBeInTheDocument();
      }
    });

    test('a quiz attempt is a row naming the answer, and Spin thread closes the Lens and opens the post\'s spin form for it', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      await tabTo(within(l).getByRole('button', { name: 'Form 1-A' }));
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(within(l).getByRole('status')).toHaveTextContent('That was not the answer'));
      const fold = await within(l).findByRole('button', { name: /^How it went · 2 acts$/u });
      await userEvent.click(fold);
      const row = [...l.querySelectorAll<HTMLElement>('.kb-lens-row')].find((r) => r.textContent!.includes('tried the quiz'))!;
      expect(row).toHaveTextContent('Pipewrench · tried the quiz and was wrong');
      expect(row).toHaveTextContent('“Form 1-A”');
      await userEvent.click(within(row).getByRole('button', { name: 'Spin thread' }));
      expect(screen.queryByRole('dialog', { name: /^Visit/u })).toBeNull();
      expect(document.getElementById(`spin-${w.second}`)!.children.length).toBeGreaterThan(0);
    });
  });

  describe('accessibility', () => {
    test.each(['open quiz', 'pending quiz', 'open bribe', 'open distraction', 'filed'] as const)('axe passes on the Lens with the %s tab open', async (which) => {
      width(false);
      const w = visited({ mine: which === 'filed', challenge: which === 'open bribe' ? { kind: 'bribe', price: 50 } : which === 'open distraction' ? { kind: 'distraction' } : which === 'pending quiz' ? { kind: 'quiz', pending: true } : QUIZ });
      if (which === 'filed') file(w);
      openVisit(w);
      const l = await press(w);
      if (which === 'filed') await within(l).findByRole('button', { name: /^Appeal/u });
      await userEvent.click(await within(l).findByRole('button', { name: /^How it went/u }));
      const v = await axeViolations(l);
      expect(v, describeViolations(v)).toEqual([]);
    });

    test('every control in the tab is a button, a link or a tab: the challenge has no timer and no pointer-only control', async () => {
      width(false);
      const w = visited({ challenge: QUIZ });
      openVisit(w);
      const l = await press(w);
      await within(l).findByRole('button', { name: /^How it went/u });
      for (const el of l.querySelectorAll<HTMLElement>('[onclick], [role="button"]')) expect(el.tagName, el.outerHTML).toBe('BUTTON');
      expect(l.querySelector('progress, [role="timer"], [role="progressbar"]')).toBeNull();
    });
  });
});

/* The Lens's view of a spent kind (docs/plans/2026-11-20-spent-marks-design.md, section 3): once every play is over, the engine's heading and way out are said, never the effect's. */
describe('a spent kind', () => {
  const HOUR = 3_600_000;
  const heading = () => lens().querySelector('.kb-lens-line')!.textContent;
  const endsLine = () => lens().querySelector('.kb-lens-ends')?.textContent ?? null;
  const problems = () => lensProblems(lens());
  const rowOf = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;
  /** The view a kind's effect last gave, as the page holds it: it keeps saying so after its plays end. */
  const smoking = { progress: null, state: 'Smoke over the words', ends: 'Ends in the smoke.', yours: false, controls: [], notes: {} };
  type Spec = { readonly id: string; readonly ends?: 'past' | 'older' | 'ahead'; readonly reversed?: true; readonly opened?: true | { readonly did: 'landed' | 'returned' | 'given'; readonly inside: { readonly card: string } | { readonly gear: string }; readonly why?: string }; readonly untaken?: true };
  const gimmicked = { ...instance, cards: instance.cards.map((c) => (c.key === 'k2' ? { ...c, play: 'use' as const, gimmick: { kind: 'noQuote' as const }, lasts: { unit: 'day' as const, count: 7 } } : c)) };
  const keeper = { ...instance, cards: instance.cards.map((c) => (c.key === 'k2' ? { ...c, keeps: true as const } : c)) };
  /** The kind's plays drawn by the marks, from Acts as the page would write them, each end 'past' (an hour ago), 'older' (two hours ago) or 'ahead'; the stub view set on the kind when asked. */
  function strip(specs: readonly Spec[], opts: { then?: ReadonlySet<Id>; view?: boolean; instance?: typeof instance } = {}) {
    const w = world();
    w.fake.clock.advance(60_000);
    const at = { past: new Date(w.fake.clock.now() - HOUR).toISOString(), older: new Date(w.fake.clock.now() - 2 * HOUR).toISOString(), ahead: new Date(w.fake.clock.now() + HOUR).toISOString() };
    const store = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    store.add(specs.map((p) => {
      const payload = { card: 'k2', ...(p.ends ? { ends: at[p.ends] } : {}) };
      return { ...base, id: p.id, kind: 'card' as const, payload, currentPayload: payload, ...(p.untaken ? { untaken: true } : {}) };
    }));
    store.add(specs.filter((p) => p.reversed).map((p) => ({ ...base, id: `${p.id}-end`, kind: 'card_end' as const, targetActId: p.id, payload: { why: 'reversed', by: 'admin' }, currentPayload: {} })));
    /* The author's own open: the post's author is Gloomba here, and the box's giver is Spritey. An older open names nothing of what was inside. */
    store.add(specs.filter((p) => p.opened).map((p) => {
      const o = p.opened;
      const payload = o === true || o === undefined ? { box: p.id, did: 'landed', gift: 'gift', why: null } : { box: p.id, did: o.did, how: o.did === 'landed' ? 'spring' : 'give', inside: o.inside, gift: null, why: o.why ?? null };
      return { ...base, character: w.gloomba, id: `${p.id}-open`, kind: 'open_gift' as const, targetActId: p.id, payload, currentPayload: {} };
    }));
    store.setBilling(w.second, specs.map((p) => p.id));
    if (opts.view) store.setView(w.second, 'k2', smoking);
    const inst = opts.instance ?? instance;
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={store} to="/post" nameOf={(c) => (c === w.gloomba ? 'Gloomba' : 'Spritey')} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} {...(opts.then ? { then: opts.then } : {})} /></LensProvider>, { path: '/', instance: inst, cards });
    return { w, at };
  }
  const openMark = async () => { await userEvent.click(await screen.findByRole('button', { name: /^Card 2, \d plays?/u })); };

  test('a card with no effect whose single Use timed out says Ended, and when', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(60_000);
    const ended = new Date(w.fake.clock.now() - HOUR).toISOString();
    w.fake.seed.card(w.spritey, w.second, 'k2', { ends: ended });
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(heading()).toBe('Ended');
    expect(endsLine()).toBe(`Ended ${dayAndTime(ended)}`);
    expect(problems()).toEqual([]);
  });

  test('an effect that keeps giving a live view does not outlive its plays: every play timed out says Ended', async () => {
    width(false);
    strip([{ id: 'a', ends: 'past' }, { id: 'b', ends: 'older' }], { view: true });
    await openMark();
    expect(heading()).toBe('Ended');
    expect(within(lens()).queryByText('Smoke over the words')).toBeNull();
    expect(within(lens()).queryByText('Ends in the smoke.')).toBeNull();
    expect(problems()).toEqual([]);
  });

  test('a gimmick timed out says Ended, not "Ended, changing nothing"', async () => {
    width(false);
    const { at } = strip([{ id: 'g', ends: 'past' }], { instance: gimmicked });
    await openMark();
    expect(heading()).toBe('Ended');
    expect(endsLine()).toBe(`Ended ${dayAndTime(at.past)}`);
    expect(problems()).toEqual([]);
  });

  test('a gimmick in then whose end has passed says it ended, and nothing it no longer does (#2549)', async () => {
    width(false);
    const { at } = strip([{ id: 'g', ends: 'past' }], { instance: gimmicked, then: new Set(['g']) });
    await openMark();
    expect(heading()).toBe('Ended');
    expect(endsLine()).toBe(`Ended ${dayAndTime(at.past)}`);
    expect(problems()).toEqual([]);
  });

  test('a gimmick of two plays in then, one over by its time and one an admin ended: the way out says the time that is known (#2549)', async () => {
    width(false);
    const { at } = strip([{ id: 'a', ends: 'past' }, { id: 'b', reversed: true }], { instance: gimmicked, then: new Set(['a', 'b']) });
    await openMark();
    expect(heading()).toBe('Ended');
    expect(endsLine()).toBe(`Ended ${dayAndTime(at.past)}`);
  });

  test('a gimmick of two plays, one in then and ended earlier and one outside it ended later: it ended, when the later did (#2549)', async () => {
    width(false);
    const { at } = strip([{ id: 'a', ends: 'older' }, { id: 'b', ends: 'past' }], { instance: gimmicked, then: new Set(['a']) });
    await openMark();
    expect(heading()).toBe('Ended');
    expect(endsLine()).toBe(`Ended ${dayAndTime(at.past)}`);
    expect(problems()).toEqual([]);
  });

  test('a kind whose plays were all ended by an admin says so in its heading, with no way out', async () => {
    width(false);
    strip([{ id: 'r', reversed: true }]);
    await openMark();
    expect(heading()).toBe(endedWords());
    expect(endsLine()).toBeNull();
    expect(problems()).toEqual([]);
  });

  test('a kind whose plays were all opened by their post\'s author says so in plain words, never as an admin\'s end (#1269)', async () => {
    width(false);
    strip([{ id: 'o', opened: true }]);
    await openMark();
    expect(heading()).toBe(openedWords());
    expect(heading()).not.toBe(endedWords());
    await unfold('o');
    expect(lens().textContent).not.toContain(endedWords());
    expect(rowOf('o').textContent).toContain(openedWords());
    expect(endsLine()).toBeNull();
    expect(problems()).toEqual([]);
  });

  /** The instance's own gear, which the engine names by key alone. */
  const geared = { ...instance, gear: [{ key: 'top-hat', name: 'Top Hat', line: 'Tall.', rarity: 'common' as const }] };
  const when = dayAndTime('2026-10-01T00:00:00Z');
  const said = async (opened: Spec['opened']) => {
    width(false);
    strip([{ id: 'o', opened }], { instance: geared });
    await openMark();
    await unfold('o');
    return rowOf('o').textContent;
  };

  test('an opened box says what it held and how it came out, in each of four lines (gear in the giftbox, section 4)', async () => {
    expect(await said({ did: 'landed', inside: { card: 'k1' } })).toContain(`Opened by Gloomba, ${when}: it held Card 1, played on this post.`);
    cleanup();
    expect(await said({ did: 'returned', inside: { card: 'k1' }, why: 'the post is warded' })).toContain(`Opened by Gloomba, ${when}: it held Card 1, which could not land: the post is warded. It went back to Spritey.`);
    cleanup();
    expect(await said({ did: 'returned', inside: { card: 'k1' }, why: 'the post is warded.' })).toContain(`which could not land: the post is warded. It went back to Spritey.`);
    cleanup();
    expect(await said({ did: 'returned', inside: { card: 'k1' } })).toContain(`Opened by Gloomba, ${when}: it held Card 1, which could not land. It went back to Spritey.`);
    cleanup();
    expect(await said({ did: 'given', inside: { card: 'k1' } })).toContain(`Opened by Gloomba, ${when}: it held Card 1, given to Gloomba.`);
    cleanup();
    expect(await said({ did: 'given', inside: { gear: 'top-hat' } })).toContain(`Opened by Gloomba, ${when}: it held Top Hat, given to Gloomba.`);
  });

  test('a card or a gear the instance no longer has is not named by its raw key', async () => {
    const card = await said({ did: 'landed', inside: { card: 'gone-card' } });
    expect(card).toContain('it held a card no longer in the game, played on this post.');
    expect(card).not.toContain('gone-card');
    cleanup();
    const gear = await said({ did: 'given', inside: { gear: 'gone-gear' } });
    expect(gear).toContain('it held a piece of gear no longer in the game, given to Gloomba.');
    expect(gear).not.toContain('gone-gear');
  });

  test('an opened gear box keeps its mark, and its row can be reacted to', async () => {
    width(false);
    strip([{ id: 'o', opened: { did: 'given', inside: { gear: 'top-hat' } } }], { instance: geared });
    await openMark();
    await unfold('o');
    expect(within(rowOf('o')).getByRole('button', { name: 'React' })).toBeInTheDocument();
    expect(problems()).toEqual([]);
  });

  test('an open from before the Act named what was inside says only who opened it', async () => {
    expect(await said(true)).toContain(openedWords());
  });

  test('a kind of an opened box and one an admin ended is over, and each play says its own end', async () => {
    width(false);
    strip([{ id: 'o', opened: true }, { id: 'r', reversed: true }]);
    await openMark();
    expect(heading()).toBe('Over');
    await unfold('o');
    await unfold('r', true);
    expect(rowOf('o').textContent).toContain(openedWords());
    expect(rowOf('o').textContent).not.toContain(endedWords());
    expect(rowOf('r').textContent).toContain(endedWords());
  });

  test('a kind whose plays all did not take says so in its heading, with no way out', async () => {
    width(false);
    strip([{ id: 'u', untaken: true }]);
    await openMark();
    expect(heading()).toBe(UNTAKEN_STATE);
    expect(endsLine()).toBeNull();
    expect(problems()).toEqual([]);
  });

  test('a Lens left open turns past a play\'s end by itself: Ends becomes Ended, with no re-read and no re-open', async () => {
    width(false);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
    try {
      const w = world();
      w.fake.clock.advance(60_000);
      const ends = new Date(w.fake.clock.now() + 60_000).toISOString();
      w.fake.seed.card(w.spritey, w.second, 'k2', { ends });
      open(w);
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await markOf(2, 'Card 2'));
      expect(endsLine()).toBe(`Ends ${dayAndTime(ends)}`);
      expect(heading()).not.toBe('Ended');
      w.fake.clock.advance(2 * 60_000);
      await act(async () => { vi.advanceTimersByTime(2 * 60_000); });
      expect(heading()).toBe('Ended');
      expect(endsLine()).toBe(`Ended ${dayAndTime(ends)}`);
    } finally { vi.useRealTimers(); }
  });

  test('one timed out and one caught says Over, with when it ended', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(60_000);
    const ended = new Date(w.fake.clock.now() - HOUR).toISOString();
    /* The timed-out play is the older of two over plays, so it is on the page as the kind's most drawn. */
    w.fake.seed.react(w.me, w.pipe, w.fake.seed.card(w.spritey, w.second, 'k2', { ends: ended }), 'fire');
    w.fake.seed.card(w.spritey, w.second, 'k2', { caught: w.third });
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(heading()).toBe('Over');
    expect(endsLine()).toBe(`Ended ${dayAndTime(ended)}`);
    expect(problems()).toEqual([]);
  });

  test('one timed out and one live shows the live view, and the timed-out play\'s row says when it ended', async () => {
    width(false);
    const { at } = strip([{ id: 'gone', ends: 'past' }, { id: 'live', ends: 'ahead' }], { view: true });
    await openMark();
    expect(heading()).toBe('Smoke over the words');
    await unfold('gone', true);
    expect(within(rowOf('gone')).getByText(`Ended ${dayAndTime(at.past)}.`)).toBeInTheDocument();
    expect(within(rowOf('live')).queryByText(/^Ended /u)).toBeNull();
    expect(problems()).toEqual([]);
  });

  test('a card that keeps, timed out, still says its kept words, and is not the plain Ended', async () => {
    width(false);
    const { at } = strip([{ id: 'k', ends: 'past' }], { instance: keeper });
    await openMark();
    expect(endsLine()).toBe(`Ended ${dayAndTime(at.past)}. Posts written while it was up keep it.`);
    expect(heading()).not.toBe('Ended');
    expect(problems()).toEqual([]);
  });

  test('a timed-out play in then is judged as it stood: the live view, and Ends', async () => {
    width(false);
    strip([{ id: 'then-timed', ends: 'past' }], { view: true, then: new Set(['then-timed']) });
    await openMark();
    expect(heading()).toBe('Smoke over the words');
    expect(within(lens()).queryByText(/^Ended /u)).toBeNull();
    expect(problems()).toEqual([]);
  });

  test('a kind of a play in then and one outside it: both over, the way out is the latest end', async () => {
    width(false);
    /* The newer end is the one outside then, already gone: Ended. */
    const first = strip([{ id: 'in', ends: 'older' }, { id: 'out', ends: 'past' }], { then: new Set(['in']) });
    await openMark();
    expect(endsLine()).toBe(`Ended ${dayAndTime(first.at.past)}`);
    cleanup();
    /* The newer end is the one in then, over by now too (#2549). */
    const second = strip([{ id: 'in', ends: 'past' }, { id: 'out', ends: 'older' }], { then: new Set(['in']) });
    await openMark();
    expect(endsLine()).toBe(`Ended ${dayAndTime(second.at.past)}`);
  });
});

/* The Buzzkill: a cutting card's row says which Gimmick it ended, the Gimmick's row says what ended it, and an admin's end of the cutting card brings the Gimmick's row back to normal. */
describe('a Gimmick a cutting card ended', () => {
  function strip() {
    const w = world();
    const plays = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    const gimmick = { card: 'k2' };
    const cutting = { card: 'k3', instant: true, cut: { play: 'gimmick', card: 'k2' } };
    plays.add([
      { ...base, id: 'gimmick', kind: 'card', payload: gimmick, currentPayload: gimmick },
      { ...base, id: 'cutting', kind: 'card', payload: cutting, currentPayload: cutting },
    ]);
    plays.setBilling(w.second, ['gimmick', 'cutting']);
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} /></LensProvider>, { path: '/', instance, cards });
    return plays;
  }
  const rowLines = async (name: RegExp, compact = true) => {
    await userEvent.click(await screen.findByRole('button', { name }));
    /* A compact row is an ended play, and Who starts folded over it; a play in force opens Who by itself. */
    if (compact) await openWho(); else whoStartsOpen();
    /* The one play of this tab is an ended row: compact, and it fails here if it is not. */
    const folded = lens().querySelector<HTMLElement>('button.kb-lens-compact');
    expect(folded !== null).toBe(compact);
    if (folded) await userEvent.click(folded);
    return lens().textContent ?? '';
  };

  test("the cutting play's row says which card it ended", async () => {
    width(false);
    strip();
    expect(await rowLines(/^Card 3, 1 play/u)).toContain('Ended the Card 2 here early');
  });

  test("the cutting play's folded row says which card it ended on line 2, before it is opened", async () => {
    width(false);
    strip();
    await userEvent.click(await screen.findByRole('button', { name: /^Card 3, 1 play/u }));
    await openWho();
    expect(lens().querySelector('[data-kb-play="cutting"] .kb-lens-compact-line')?.textContent).toContain('Ended the Card 2 here early');
    /* A line of words with no reactions draws no chips box. */
    expect(lens().querySelector('[data-kb-play="cutting"] .kb-lens-compact-chips')).toBeNull();
  });

  test("a cut play's folded row says its fate on line 2", async () => {
    width(false);
    strip();
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    await openWho();
    expect(lens().querySelector('[data-kb-play="gimmick"] .kb-lens-compact-line')!.textContent).toContain('Ended early by a Card 3');
  });

  test("the cut play's row says what ended it early, where an admin's end would read Ended by an admin", async () => {
    width(false);
    strip();
    const text = await rowLines(/^Card 2, 1 play/u);
    expect(text).toContain('Ended early by a Card 3');
    expect(text).not.toContain('Ended by an admin');
  });

  test('with the cutting play reversed, the cut row is back to normal', async () => {
    width(false);
    const plays = strip();
    act(() => { plays.setEnded(['cutting']); });
    const text = await rowLines(/^Card 2, 1 play/u, false);
    expect(text).not.toContain('Ended early by');
    expect(text).not.toContain('Ended by an admin');
    /* The cutting play's own row no longer says it ended anything. */
    await userEvent.click(within(lens()).getByRole('tab', { name: 'Card 3' }));
    expect(lens().textContent).not.toContain('Ended the Card 2 here early');
  });

  test('a kind whose every play was cut is headed Ended early', async () => {
    width(false);
    strip();
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    expect(lens().querySelector('.kb-lens-line')!.textContent).toBe('Ended early');
  });
});

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }

/*
 * The Lens on a play of a card that keeps (`CardRules.keeps`) once its week is over: an open Lens says it ended, by itself, on the one clock; an admin can still end the play
 * (which takes the level off every post), for a card that keeps and no other; and the thread head's mark stays while a post on the page holds its level.
 * The cards are the engine's own test cards, never an instance's.
 */
{
  const DAY = 24 * 60 * 60 * 1000;
  const plain: CardRules = { key: 'plain', name: 'Plain', alignment: 'sweet', rarity: 'rare', reaches: ['thread'], lasts: { unit: 'day', count: 7 }, playPrice: () => 0, validateConfig: (c: unknown) => ok(c), canApply: (t, e, _c, now) => landsOn({ key: 'plain', reaches: ['thread'] }, t, e, now) };
  const instance: Instance = { ...testInstance, cards: [testKeeper, plain] };
  const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
  const cards: CardUi[] = ['keeper', 'plain'].map((key) => ({ key, art, lasts: () => 'Until it ends', effect: () => `${key}.`, summary: `${key}.` }));

  const keepsHooks = () => {
    beforeEach(() => { vi.stubGlobal('IntersectionObserver', Observer); });
    afterEach(() => { vi.useRealTimers(); });
  };

  /** A thread whose head carries a week-long thread play of each card, by Spritey; the reader is `admin` or not. */
  function world(admin: boolean) {
    const fake = buildWorld({}, instance);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    fake.seed.post(thread, spritey, 'post 2');
    const keeper = fake.seed.reach(spritey, 'thread', thread, 'keeper', { ends: fake.clock.now() + 7 * DAY, message: 'Kept.' });
    const flat = fake.seed.reach(spritey, 'thread', thread, 'plain', { ends: fake.clock.now() + 7 * DAY, message: 'Flat.' });
    fake.signInAs(me);
    if (admin) fake.seed.admin(me);
    return { fake, thread, keeper, flat };
  }
  const open = (w: ReturnType<typeof world>) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards });
  const lens = () => screen.getByRole('dialog', { name: 'Cards on this thread' });
  const headMark = (card: string) => screen.findByRole('button', { name: new RegExp(`^${card}, 1 play`, 'u') });
  const whoButton = () => within(lens()).getByRole('button', { name: /^1 play · / });
  const endButton = () => within(lens()).queryByRole('button', { name: 'End this card' });
  const pass = (w: ReturnType<typeof world>, ms: number) => act(async () => { w.fake.clock.advance(ms); vi.advanceTimersByTime(ms); });

  describe('an open Lens on a play of a card that keeps', () => {
    keepsHooks();
    test('says "Ends" while the play is up, and says it ended, with the words of the kept level, when its week passes under it', async () => {
      const w = world(false);
      vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
      open(w);
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await headMark('Keeper'));
      expect(within(lens()).getByText(/^Ends /u)).toBeInTheDocument();
      await pass(w, 7 * DAY + 1000);
      await waitFor(() => expect(within(lens()).queryByText(/^Ends /u)).toBeNull());
      expect(within(lens()).getByText(/^Ended .*\. Posts written while it was up keep it\.$/u)).toBeInTheDocument();
    });
  });

  describe('the thread head\'s mark of a play whose week is over', () => {
    keepsHooks();
    test('stays for a card that keeps, on a page holding a post written inside its window, and is not drawn for a card that does not', async () => {
      const w = world(false);
      w.fake.clock.advance(8 * DAY);
      open(w);
      expect(await headMark('Keeper')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Plain, 1 play/u })).toBeNull();
    });
  });

  describe('End this card on a play whose week is over', () => {
    keepsHooks();
    const asAdmin = () => {
      const w = world(true);
      w.fake.clock.advance(8 * DAY);
      return { w };
    };

    test('an admin is offered it on a worn-off play of a card that keeps', async () => {
      const { w } = await asAdmin();
      open(w);
      await userEvent.click(await headMark('Keeper'));
      expect(endButton()).toBeInTheDocument();
    });

    test('not on a worn-off play of a card that does not keep', async () => {
      const w = world(true);
      w.fake.clock.advance(8 * DAY);
      open(w);
      /* A plain play past its end draws no mark at all: the thread head offers the keeping card's alone. */
      await headMark('Keeper');
      expect(screen.queryByRole('button', { name: /^Plain, 1 play/u })).toBeNull();
    });

    test('not to a reader who is no admin', async () => {
      const w = world(false);
      w.fake.clock.advance(8 * DAY);
      open(w);
      await userEvent.click(await headMark('Keeper'));
      expect(endButton()).toBeNull();
    });

    test('ending it is the server\'s end of the play: the play is marked ended, and the card is asked once', async () => {
      const { w } = await asAdmin();
      const reverse = vi.spyOn(w.fake, 'reverseCard');
      open(w);
      await userEvent.click(await headMark('Keeper'));
      await userEvent.click(endButton()!);
      await userEvent.click(screen.getByRole('button', { name: 'End it' }));
      await waitFor(() => expect(reverse).toHaveBeenCalledWith(w.keeper));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'End this card?' })).toBeNull());
      /* The play is over for everyone: its mark leaves the thread head. */
      await waitFor(() => expect(screen.queryByRole('button', { name: /^Keeper, 1 play/u })).toBeNull());
    });
  });

  describe('endable, the rule the End control is offered by', () => {
    keepsHooks();
    const now = Date.parse('2026-11-20T00:00:00.000Z');
    const worn = { id: 'k1', card: 'plain', ends: '2026-11-10T00:00:00.000Z' } as Parameters<typeof endable>[0];
    test('a worn-off play can be ended only where its card keeps; one still up can be ended either way; an ended one never', () => {
      expect(endable(worn, now, false)).toBe(false);
      expect(endable(worn, now, true)).toBe(true);
      expect(endable({ ...worn, ends: '2026-11-25T00:00:00.000Z' }, now, false)).toBe(true);
      expect(endable({ ...worn, reversed: true }, now, true)).toBe(false);
      /* A Gimmick a cutting card ended is ended by that card's end, not its own. */
      expect(endable({ ...worn, ends: '2026-11-25T00:00:00.000Z', cut: { by: 'b1', card: 'buzzkill' } }, now, true)).toBe(false);
    });
  });
}

/*
 * An admin ends a lockout from the Lens (the so-very-happy design, section 2.4): the sprung back of a lockout back, while its lockout is live, offers "End this card"; every other face-down
 * back stays unendable. The End sends the spring's id, since the spring is what the lockout is.
 */
/* `lensHooks` runs first, so these tests put back the motion they are written for: the device's own. */
{
  const lockoutHooks = () => {
    beforeEach(() => { document.documentElement.removeAttribute('data-kb-motion'); vi.stubGlobal('IntersectionObserver', Observer); window.history.replaceState(null, '', '/'); });
  };

  const now = Date.parse('2026-11-20T00:00:00.000Z');
  const back = { id: 'b1', card: 'sprung', faceDown: true, revealed: { card: 'lkback', spring: 's1', at: '2026-11-19T12:00:00.000Z' } } as unknown as CardPlay;
  const live = { until: '2026-11-21T12:00:00.000Z' };

  describe('endable for a lockout back', () => {
    lockoutHooks();
    test('a sprung back whose lockout is live can be ended', () => {
      expect(endable(back, now, false, live)).toBe(true);
    });
    test('not once the lockout is past, nor once it was ended', () => {
      expect(endable(back, now, false, { until: '2026-11-19T23:59:00.000Z' })).toBe(false);
      expect(endable({ ...back, reversed: true }, now, false, live)).toBe(false);
    });
    test('not a caught back, nor a back that is not a lockout, nor one that has not sprung', () => {
      expect(endable({ ...back, caught: 'c1' }, now, false, live)).toBe(false);
      expect(endable(back, now, false, null)).toBe(false);
      expect(endable(back, now, false)).toBe(false);
      const { revealed: _r, ...unsprung } = back;
      expect(endable(unsprung as CardPlay, now, false, live)).toBe(false);
      expect(endable({ ...back, takenBack: { at: '2026-11-19T13:00:00.000Z' } }, now, false, live)).toBe(false);
    });
  });

  async function lens(admin: boolean, ended = false, later = 0) {
    const w = lockoutWorld(admin);
    const sprung = await lockOut(w);
    if (ended) {
      const answer = await w.fake.reverseCard(sprung.spring.id);
      if (!answer.ok) throw new Error(answer.error);
      /* No help for the page: it carries the spring's card_end as the real thread page does (the fake's `postPlaysOf` and its riders). */
    }
    /* The page opened this long after the spring (a lockout's end is the card's own span from it). */
    if (later > 0) w.fake.clock.advance(later);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: lockoutInstance, cards: lockoutCards });
    await screen.findByRole('article', { name: /^Post 1 /u });
    const mark = await within(document.getElementById('post-1')!).findByRole('button', { name: /Lk Back/u });
    await userEvent.click(mark);
    const dialog = await screen.findByRole('dialog');
    return { w, sprung, dialog };
  }

  describe('the Lens on a lockout back', () => {
    lockoutHooks();
    test('an admin can end it, and the End sends the spring\'s id', async () => {
      const { w, sprung, dialog } = await lens(true);
      const reverse = vi.spyOn(w.fake, 'reverseCard');
      /* A sprung lockout still live is up now (the owner, #984: Set, then Up now, then Ended): a full row, End in reach, no Ended group. */
      expect(dialog.querySelector('button.kb-lens-compact')).toBeNull();
      expect(dialog).not.toHaveTextContent(/Ended · /u);
      await userEvent.click(await within(dialog).findByRole('button', { name: 'End this card' }));
      await userEvent.click(screen.getByRole('button', { name: 'End it' }));
      await waitFor(() => expect(reverse).toHaveBeenCalledWith(sprung.spring.id));
    });

    test('once its lockout is past, the sprung back is an ended row', async () => {
      const { dialog } = await lens(false, false, 400 * 86_400_000);
      /* Every play of the kind has ended, so Who starts folded. */
      await userEvent.click(within(dialog).getByRole('button', { name: /^\d+ plays? · / }));
      expect(dialog).toHaveTextContent(/Ended · 1/u);
      expect(dialog.querySelector('button.kb-lens-compact')).not.toBeNull();
    });

    test('a reader who is no admin is not offered it', async () => {
      const { dialog } = await lens(false);
      expect(within(dialog).queryByRole('button', { name: 'End this card' })).toBeNull();
    });

    test('after a reload, a lockout an admin already ended is not offered again', async () => {
      const { dialog } = await lens(true, true);
      expect(within(dialog).queryByRole('button', { name: 'End this card' })).toBeNull();
    });

    test('a reader who is no admin does not read the spring at all', async () => {
      const w = lockoutWorld(false);
      const sprung = await lockOut(w);
      const asked = vi.spyOn(w.fake, 'actsById');
      renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: lockoutInstance, cards: lockoutCards });
      await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 1 /u })).findByRole('button', { name: /Lk Back/u }));
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^1 play · / }));
      expect(asked.mock.calls.filter(([ids]) => ids.includes(sprung.spring.id)).length).toBe(0);
    });
  });

  /*
   * The screens agree (lockout-in-force design): a lockout is up while its `until` is ahead, ended when it passes with the Lens left open and no read, and ended by an admin when a card_end lands;
   * the status line, the Who groups, the kinds grid's sign and the post's mark all say the same thing.
   */
  describe('the screens agree on a lockout, and wake at its end', () => {
    lockoutHooks();
    const DAY = 86_400_000;
    const markOf = () => within(document.getElementById('post-1')!).getByRole('button', { name: /Lk Back/u });
    /** The Lens open on the back, the world's clock a day short of its lockout's end; the long timers the page armed are kept, to be fired by hand once the clock has moved. */
    async function open(admin: boolean) {
      const real = globalThis.setTimeout;
      const woke: (() => void)[] = [];
      vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
        if (typeof ms === 'number' && ms > 3_600_000 && ms <= 2 * DAY) { woke.push(fn); return 0; }
        return real(fn, ms, ...rest);
      }) as unknown as typeof setTimeout);
      const l = await lens(admin);
      return { ...l, woke };
    }

    test('while its lockout is live: the line, the Up now row with End, the grid sign, and a lit mark', async () => {
      const { dialog } = await open(true);
      expect(dialog).toHaveTextContent(/Its lockout ends /u);
      expect(dialog).not.toHaveTextContent(/Ended · /u);
      /* Up now alone draws no heading (Ended's group is what names it); the row is a full one, with End in reach, and none is compact. */
      expect(dialog.querySelector('button.kb-lens-compact')).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'End this card' })).toBeInTheDocument();
      expect(markOf()).not.toHaveAttribute('data-kb-spent');
    });

    test('the kinds grid\'s sign says 1 up now', async () => {
      const w = lockoutWorld(true);
      await lockOut(w);
      renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: lockoutInstance, cards: lockoutCards });
      await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 1 /u })).findByRole('button', { name: /Lk Back/u }));
      const dialog = await screen.findByRole('dialog');
      /* jsdom lays nothing out: the tab row is made wider than its box, so the All button and its grid come. */
      const row = within(dialog).getByRole('tablist');
      Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
      Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
      fireEvent.scroll(row);
      await userEvent.click(await within(dialog).findByRole('button', { name: /^All \d+$/u }));
      expect(dialog.querySelector('.kb-lens-kinds')).toHaveTextContent('1 up now');
    });

    test('the clock passes until with the Lens left open and no read: the row is Ended, End is gone, the line and the mark say so', async () => {
      const { w, dialog, woke } = await open(true);
      const asked = vi.spyOn(w.fake, 'actsById');
      expect(woke.length).toBeGreaterThan(0);
      w.fake.clock.advance(DAY + 60_000);
      act(() => { for (const fn of woke) fn(); });
      await waitFor(() => expect(dialog).toHaveTextContent(/Ended · 1/u));
      expect(within(dialog).queryByRole('button', { name: 'End this card' })).toBeNull();
      expect(dialog).toHaveTextContent(/It sprang, and its lockout ended /u);
      expect(markOf()).toHaveAttribute('data-kb-spent', 'true');
      expect(asked).not.toHaveBeenCalled();
    });

    test('the admin presses End: once the card_end lands the line says an admin ended it, and the row is Ended', async () => {
      const { dialog } = await open(true);
      await userEvent.click(await within(dialog).findByRole('button', { name: 'End this card' }));
      await userEvent.click(screen.getByRole('button', { name: 'End it' }));
      await waitFor(() => expect(dialog).toHaveTextContent(/It sprang, and an admin ended its lockout\./u));
      expect(dialog).toHaveTextContent(/Ended · 1/u);
      expect(within(dialog).queryByRole('button', { name: 'End this card' })).toBeNull();
    });

    test('a reader who is no admin sees the same line and groups, with no End, and reads no spring', async () => {
      const w = lockoutWorld(false);
      const sprung = await lockOut(w);
      const asked = vi.spyOn(w.fake, 'actsById');
      renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: lockoutInstance, cards: lockoutCards });
      await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 1 /u })).findByRole('button', { name: /Lk Back/u }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent(/Its lockout ends /u);
      expect(dialog).not.toHaveTextContent(/Ended · /u);
      expect(dialog.querySelector('button.kb-lens-compact')).toBeNull();
      expect(within(dialog).queryByRole('button', { name: 'End this card' })).toBeNull();
      expect(asked.mock.calls.filter(([ids]) => ids.includes(sprung.spring.id)).length).toBe(0);
    });
  });
}
