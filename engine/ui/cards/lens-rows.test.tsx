/**
 * The Lens (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 2): one floating, non-modal glass panel opened by a
 * mark. Its tabs are the post's card kinds, in the marks' order; its three rows are State (the card's view), Act (the
 * kit) and Who (a play's row: the #97 panel's content, reached for every play of the kind). It never dims or blocks the
 * page, and closes by Esc, its ×, its mark, another post's Lens or leaving the page, giving focus back to the mark.
 *
 * This piece: the rows and the kinds: the discipline cards, ended rows, a card's icon, the kinds grid, older plays, who opens by itself, and a duel's row.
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
import { useEffect } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import { dayAndTime } from '../characters/format.ts';
import { viewProblems, wordsProblems } from './lens-words.ts';
import type { Id, Visit } from '../data/api.ts';
import { buildWorld, renderIn, testInstance, testKeeper } from '../test-world.tsx';
import { axeViolations, describeViolations } from '../a11y.ts';
import { createPlays } from './plays.ts';
import { PostMarks } from './Marks.tsx';
import { Frame } from '../frame/Frame.tsx';
import { UNTAKEN_STATE } from './marks.ts';
import { createTallies } from '../thread/tallies.ts';
import { createMine } from '../reactions/mine.ts';
import { LensProvider } from './Lens.tsx';
import type { CardUi, EffectProps } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import { lensHooks, width, instance, cardUi, cards, world, type World, open, article, markOf, lens, lensProblems, tab, whoButton, openWho, pageAll, rows, pressTea } from './test-lens.tsx';

lensHooks();

/*
 * The discipline cards' Lens (card notes, part 5, Task 7): what a heart took off, what an Unban ended, a fall waiting and a fall spent, and a watch, in the engine's own plain
 * words under the card's status heading. The cards are the engine's own test cards, found by their rules; the heading is the card's own (`status`), given the live plays.
 */
describe('the discipline cards\' Lens', () => {
  const DAY = 86_400_000;
  const mk = (key: string, name: string, reaches: ('post' | 'character')[], discipline: NonNullable<CardRules['discipline']>, extra: Partial<CardRules> = {}): CardRules => ({
    key, name, alignment: 'sweet', rarity: 'uncommon', reaches, discipline, ...extra,
    playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}),
    canApply: (t, e, _config, now) => landsOn({ key, reaches, discipline }, t, e, now),
  });
  const shop = {
    ...instance,
    cards: [
      mk('t-heart', 'T Heart', ['character'], { kind: 'relief', points: 'lightestBand' }),
      mk('t-super', 'T Super', ['character'], { kind: 'relief', points: 'all' }),
      mk('t-ultra', 'T Ultra', ['character'], { kind: 'unban' }),
      mk('t-fall', 'T Fall', ['post'], { kind: 'fall' }),
      mk('t-watch', 'T Watch', ['character'], { kind: 'watch', weight: 2 }, { lasts: { unit: 'day', count: 7 } }),
      mk('t-watch3', 'T Watch Three', ['character'], { kind: 'watch', weight: 3 }, { lasts: { unit: 'day', count: 7 } }),
    ],
  };
  /* The headings the Divided World faces give, as the instance's: the fall's is a function of the live plays on the post. */
  const faces: CardUi[] = [
    cardUi('t-heart', { status: 'Took points off' }), cardUi('t-super', { status: 'Emptied a warn bar' }), cardUi('t-ultra', { status: 'Ended a ban' }),
    cardUi('t-fall', { status: (plays) => (plays.length > 0 ? 'Waiting to take the fall' : 'Took the fall') }),
    cardUi('t-watch', { status: 'Told on' }), cardUi('t-watch3', { status: 'Told on a lot' }),
  ];
  function disciplined() {
    const fake = buildWorld(undefined, shop);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const third = fake.seed.account('third');
    const boss = fake.seed.account('boss', { admin: true });
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const gloomba = fake.seed.character(third, 'Gloomba', 'heel');
    const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.seed.wallet(third, 500);
    fake.seed.wallet(me, 500);
    fake.seed.cards(third, { 't-heart': 3, 't-super': 3, 't-ultra': 3, 't-fall': 3, 't-watch': 3, 't-watch3': 3 });
    fake.seed.cards(me, { 't-fall': 3 });
    /* A filing on Spritey's post 2, `ago` ago, as the tick writes it (the Clerk's visit, then its infraction); a fall waiting on the post takes it. */
    const filed = (points: number, ago: number, post = second) => fake.seed.infraction(fake.seed.visit(clerk, post, { at: fake.clock.now() - ago }), { points, at: fake.clock.now() - ago });
    const as = async <T,>(account: Id, run: () => Promise<T>): Promise<T> => { fake.signInAs(account); const out = await run(); fake.signInAs(me); return out; };
    const play = async (account: Id, card: string, by: Id, target: Id, on: 'post' | 'character' = 'character') => {
      fake.clock.advance(60_000);
      const answer = await as(account, () => (on === 'post' ? fake.playCard(card, by, target, {}, '') : fake.playCard(card, by, target, {}, '', 'character', second)));
      if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
      return answer.value;
    };
    fake.signInAs(me);
    return { fake, me, other, third, boss, pipe, spritey, gloomba, clerk, thread, second, filed, as, play };
  }
  type W = ReturnType<typeof disciplined>;
  const openIt = (w: W) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: shop, cards: faces, copy: { modRole: 'A Moderator' } });
  const markNamed = async (seq: number, name: string) => within(await article(seq)).findByRole('button', { name: new RegExp(`^${name}, \\d plays?`, 'u') });
  /** Opens the card's Lens and unfolds Who; the row's words are the play's. */
  const here = () => screen.getByRole('dialog', { name: /^(Visit and cards|Cards) on this (post|character)$/u });
  /** Unfolds Who if it is folded (it stays as it is when the tab changes). */
  const unfold = async () => {
    const who = within(here()).getByRole('button', { name: /^\d+ plays? · / });
    if (who.getAttribute('aria-expanded') !== 'true') await userEvent.click(who);
    return here();
  };
  const lensOf = async (seq: number, name: string) => {
    await userEvent.click(await markNamed(seq, name));
    return unfold();
  };
  const heading = () => here().querySelector('.kb-lens-line')!.textContent;

  test('a heart is a mark on the post it was played from, and its row says what it took off and when, with the singular and the plural', async () => {
    width(false);
    const w = disciplined();
    w.filed(1, 3 * DAY);
    const one = await w.play(w.third, 't-heart', w.gloomba, w.spritey);
    w.filed(4, 2 * DAY);
    const two = await w.play(w.third, 't-heart', w.gloomba, w.spritey);
    expect(one.payload.took).toBe(1);
    expect(two.payload.took).toBe(2);
    /* Both hearts are over as they land, so the page holds the newest and the most drawn: the older one is drawn so it is held (older plays are paged by the Lens, Task 7). */
    w.fake.seed.react(w.me, w.pipe, one.id, 'fire');
    openIt(w);
    const l = await lensOf(2, 'T Heart');
    expect(heading()).toBe('Took points off');
    expect([...l.querySelectorAll<HTMLElement>('[data-kb-play]')].map((r) => r.getAttribute('data-kb-play'))).toEqual([two.id, one.id]);
    expect(l).toHaveTextContent(`Took 1 warn point off Spritey's warn bar on ${dayAndTime(one.createdAt)}.`);
    expect(l).toHaveTextContent(`Took 2 warn points off Spritey's warn bar on ${dayAndTime(two.createdAt)}.`);
    /* It is a play like any: reacted to and spun from, and it names the caster. */
    /* A spent play says what it did on line 2, folded. */
    expect(l.querySelector(`[data-kb-play="${two.id}"] .kb-lens-compact-line`)!.textContent).toContain('Took 2 warn points');
    for (const id of [two.id, one.id]) {
      await userEvent.click(l.querySelector<HTMLElement>(`[data-kb-play="${id}"] button.kb-lens-compact`)!);
      expect(within(l.querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!).getAllByRole('button', { name: 'Spin thread' })).toHaveLength(1);
    }
    expect(l).toHaveTextContent(/Gloomba\s*played/u);
  });

  test('a Super Happy Heart says all it took, and an Unban says it ended the ban and when', async () => {
    width(false);
    const w = disciplined();
    w.filed(4, 3 * DAY);
    w.filed(3, 2 * DAY);
    const sup = await w.play(w.third, 't-super', w.gloomba, w.spritey);
    expect(sup.payload.took).toBe(7);
    w.fake.seed.ban(w.spritey, w.fake.clock.now() + 3 * DAY, { days: 3 });
    const ultra = await w.play(w.third, 't-ultra', w.gloomba, w.spritey);
    openIt(w);
    let l = await lensOf(2, 'T Super');
    expect(l).toHaveTextContent(`Took 7 warn points off Spritey's warn bar on ${dayAndTime(sup.createdAt)}.`);
    await userEvent.click(await markNamed(2, 'T Ultra'));
    l = await unfold();
    expect(heading()).toBe('Ended a ban');
    expect(l).toHaveTextContent(`Ended Spritey's ban on ${dayAndTime(ultra.createdAt)}.`);
  });

  test('a fall waiting names whom the points land on, whom they do not, and how it ends; its heading is the card\'s own while a live play is passed', async () => {
    width(false);
    const w = disciplined();
    await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
    openIt(w);
    const l = await lensOf(2, 'T Fall');
    expect(heading()).toBe('Waiting to take the fall');
    expect(l).toHaveTextContent('Ends when a visit to this post files, or when an admin ends it.');
    expect(l).toHaveTextContent("If a Mod Bot's visit to this post files, its warn points land on Pipewrench, not on Spritey. The post keeps its notice.");
    expect(l).not.toHaveTextContent('A visit to this post filed');
    expect(l).not.toHaveTextContent('Took the fall');
    /* The mark's own words say it too. */
    expect(await markNamed(2, 'T Fall')).toHaveAccessibleName(/Waiting to take the fall/u);
  });

  test('a fall a filing spent stays a mark and says so: "Took the fall", where the points landed, and no end to wait for', async () => {
    width(false);
    const w = disciplined();
    await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
    w.filed(2, 1000);
    openIt(w);
    const l = await lensOf(2, 'T Fall');
    expect(heading()).toBe('Took the fall');
    expect(l).toHaveTextContent('A visit to this post filed, and its warn points landed on Pipewrench.');
    expect(l).not.toHaveTextContent("If a Mod Bot's visit");
    expect(l.querySelector('.kb-lens-ends')).toBeNull();
    expect(await markNamed(2, 'T Fall')).toHaveAccessibleName(/Took the fall/u);
  });

  /* An effect that keeps saying it is live: once the kind is spent the engine's heading wins (spent-marks design, section 3). */
  function Smoky({ show, children }: EffectProps) {
    useEffect(() => { show({ progress: null, state: 'Smoke over the words', ends: 'Ends in the smoke.', yours: false, controls: [], notes: {} }); }, [show]);
    return <>{children}</>;
  }
  const smoky = faces.map((f) => (f.key === 't-fall' || f.key === 't-heart' ? { ...f, Effect: Smoky } : f));

  test('a spent fall says Took the fall and an instant heart its own status, whatever view their effect gives', async () => {
    width(false);
    const w = disciplined();
    w.filed(1, 3 * DAY);
    await w.play(w.third, 't-heart', w.gloomba, w.spritey);
    await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
    w.filed(2, 1000);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: shop, cards: smoky, copy: { modRole: 'A Moderator' } });
    await lensOf(2, 'T Fall');
    expect(heading()).toBe('Took the fall');
    expect(here().querySelector('.kb-lens-ends')).toBeNull();
    expect(lensProblems(here())).toEqual([]);
    await userEvent.click(await markNamed(2, 'T Fall'));
    await userEvent.click(await markNamed(2, 'T Heart'));
    expect(heading()).toBe('Took points off');
    expect(here()).not.toHaveTextContent('Smoke over the words');
    expect(lensProblems(here())).toEqual([]);
  });

  test('a fall an admin ended is simply ended, never "Took the fall", and says nothing of a filing', async () => {
    width(false);
    const w = disciplined();
    const fall = await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
    await w.as(w.boss, async () => { await w.fake.reverseCard(fall.id); });
    openIt(w);
    const l = await lensOf(2, 'T Fall');
    expect(heading()).toBe('Ended by an admin');
    expect(l).not.toHaveTextContent(/took the fall|visit to this post filed/iu);
    expect(l).toHaveTextContent('Ended by an admin');
  });

  test('a watch is a play on its character with a time up: double, or N times over, and the date it ends', async () => {
    width(false);
    const w = disciplined();
    const two = await w.play(w.third, 't-watch', w.gloomba, w.spritey);
    const three = await w.play(w.third, 't-watch3', w.gloomba, w.spritey);
    openIt(w);
    await article(2);
    const bit = within(document.getElementById('post-2')!.querySelector('.kb-postbit') as HTMLElement);
    await userEvent.click(await bit.findByRole('button', { name: /^T Watch, 1 play\b/u }));
    const l = await unfold();
    expect(l).toHaveAccessibleName('Cards on this character');
    expect(heading()).toBe('Told on');
    expect(l).toHaveTextContent(`Mod Bot patrols weigh Spritey's posts double until ${dayAndTime(two.payload.ends as string)}. A patrol still judges each post against the rules.`);
    await userEvent.click(within(l).getByRole('tab', { name: 'T Watch Three' }));
    await unfold();
    expect(l).toHaveTextContent(`Mod Bot patrols weigh Spritey's posts 3 times over until ${dayAndTime(three.payload.ends as string)}.`);
  });

  test('every heading and view passes the Lens\'s own checks, and no sentence names an owner or a class', async () => {
    width(false);
    const w = disciplined();
    w.filed(4, 2 * DAY);
    await w.play(w.third, 't-heart', w.gloomba, w.spritey);
    await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
    openIt(w);
    for (const [seq, name] of [[2, 'T Heart'], [2, 'T Fall']] as const) {
      await userEvent.click(await markNamed(seq, name));
      const l = await unfold();
      expect(wordsProblems('state', heading()!)).toEqual([]);
      expect(viewProblems({ progress: null, state: heading()!, ends: l.querySelector('.kb-lens-ends')?.textContent ?? 'never', yours: false, controls: [], notes: {} }, { holds: false, covers: false })).toEqual([]);
      expect(l).not.toHaveTextContent(/\b(account|owner|owned|heel|face)\b/iu);
      await userEvent.click(await markNamed(seq, name));
    }
  });

  test.each(['heart', 'fall waiting', 'fall spent', 'watch'] as const)('axe passes on the Lens with the %s row open', async (which) => {
    width(false);
    const w = disciplined();
    if (which === 'heart') { w.filed(4, 2 * DAY); await w.play(w.third, 't-heart', w.gloomba, w.spritey); }
    if (which === 'fall waiting' || which === 'fall spent') await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
    if (which === 'fall spent') w.filed(2, 1000);
    if (which === 'watch') await w.play(w.third, 't-watch', w.gloomba, w.spritey);
    openIt(w);
    const name = which === 'heart' ? 'T Heart' : which === 'watch' ? 'T Watch' : 'T Fall';
    await article(2);
    const scope = which === 'watch' ? within(document.getElementById('post-2')!.querySelector('.kb-postbit') as HTMLElement) : within(await article(2));
    await userEvent.click(await scope.findByRole('button', { name: new RegExp(`^${name}, \\d plays?`, 'u') }));
    await unfold();
    const v = await axeViolations(here());
    expect(v, describeViolations(v)).toEqual([]);
  });

  describe('the visit\'s panel with a fall on the post', () => {
    /** A visit on Spritey's post 2, with Pipewrench's fall waiting on it (or no fall at all). */
    async function visitedWithFall(o: { fall?: boolean } = {}) {
      const w = disciplined();
      if (o.fall !== false) await w.play(w.me, 't-fall', w.pipe, w.second, 'post');
      const visit = w.fake.seed.visit(w.clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
      return { ...w, visit };
    }
    const press = async () => {
      await userEvent.click(await within(await article(2)).findByRole('button', { name: /Opens the visit\.$/u }));
      const l = screen.getByRole('dialog', { name: /^Visit/u });
      await waitFor(() => expect(l.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
      return l;
    };
    const file = (w: Awaited<ReturnType<typeof visitedWithFall>>) => {
      w.fake.seed.visitEnd(w.visit, { outcome: 'filed', line: 'Filed.' });
      return w.fake.seed.infraction(w.visit, { points: 2 });
    };

    test('open, it names the fall\'s caster where it names the author, and says the caster has offered to take it', async () => {
      width(false);
      const w = await visitedWithFall();
      openIt(w);
      const l = await press();
      await waitFor(() => expect(l).toHaveTextContent(/If nobody talks it down by .*, Pipewrench's warn bar gains 2 warn points and this post is marked as breaking Rule 2\./u));
      expect(l).toHaveTextContent('Pipewrench has offered to take the fall for this post.');
      expect(l).not.toHaveTextContent("Spritey's warn bar gains");
    });

    test('open with no fall, it says what it said before', async () => {
      width(false);
      const w = await visitedWithFall({ fall: false });
      openIt(w);
      const l = await press();
      await waitFor(() => expect(l).toHaveTextContent("Spritey's warn bar gains 2 warn points"));
      expect(l).not.toHaveTextContent('took the fall');
    });

    test('filed, it names the infraction\'s own character, and says who took the fall for whom', async () => {
      width(false);
      const w = await visitedWithFall();
      file(w);
      openIt(w);
      const l = await press();
      await waitFor(() => expect(l).toHaveTextContent(/Rule 2: No double posting: a minor breach\. Pipewrench's warn bar gained 2 points; they drop off on [A-Z][a-z]{2} \d{1,2}\./u));
      expect(l).toHaveTextContent('Pipewrench took the fall for Spritey.');
      expect(l).not.toHaveTextContent("Spritey's warn bar gained");
    });

    test('Appeal is offered to the fall\'s caster, who owns the infraction, and not to the author it was spared from', async () => {
      width(false);
      const w = await visitedWithFall();
      file(w);
      openIt(w);
      let l = await press();
      await within(l).findByRole('button', { name: 'Appeal · 0.50 Aura' });
      /* The author's own mask reads the same story and is offered nothing. */
      cleanup();
      w.fake.signInAs(w.other);
      renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: shop, cards: faces });
      l = await press();
      await within(l).findByText(/took the fall for Spritey/u);
      expect(within(l).queryByRole('button', { name: /^Appeal/u })).toBeNull();
    });

    test('a visit read as filed, on a page read before it filed, marks the waiting fall spent at once, so it stops saying it waits', async () => {
      width(false);
      const w = await visitedWithFall();
      openIt(w);
      await article(2);
      /* The page was read with the visit open; the tick files it before the tab is pressed. */
      file(w);
      const l = await press();
      await within(l).findByText(/Pipewrench took the fall for Spritey\./u);
      await userEvent.keyboard('{Escape}');
      const fall = await lensOf(2, 'T Fall');
      expect(heading()).toBe('Took the fall');
      expect(fall).toHaveTextContent('A visit to this post filed, and its warn points landed on Pipewrench.');
      expect(fall).not.toHaveTextContent('If a Mod Bot');
    });

    test('a visit talked down leaves the fall waiting', async () => {
      width(false);
      const w = await visitedWithFall();
      openIt(w);
      await article(2);
      w.fake.seed.visitEnd(w.visit, { outcome: 'intercepted', line: 'Talked down.' });
      const l = await press();
      await within(l).findByText(/Nothing landed on Spritey/u);
      await userEvent.keyboard('{Escape}');
      const fall = await lensOf(2, 'T Fall');
      expect(heading()).toBe('Waiting to take the fall');
      expect(fall).toHaveTextContent("If a Mod Bot's visit to this post files");
    });

    test('axe passes on the filed tab of a fall', async () => {
      width(false);
      const w = await visitedWithFall();
      file(w);
      openIt(w);
      const l = await press();
      await within(l).findByRole('button', { name: /^Appeal/u });
      const v = await axeViolations(l);
      expect(v, describeViolations(v)).toEqual([]);
    });
  });
});

/* A card's icon on its tab (docs/plans/2026-11-20-spent-marks-design.md, section 5): the mark's own picture, in color, spent or not; decoration, so the tab's name is its label alone. */
describe('a card\'s icon on its tab', () => {
  const HOUR = 3_600_000;
  const iconOf = (name: string | RegExp) => tab(name as string).querySelector<HTMLElement>('.kb-mark-icon, .kb-mark-swatch');
  /** A post carrying the kinds' plays as the page would write them: a Use of k2 timed out, a back set face down and, where asked, sprung into k3. */
  function laid(o: { ui?: readonly CardUi[]; spring?: boolean; use?: boolean; visit?: boolean; lit?: boolean } = {}) {
    const w = world();
    w.fake.clock.advance(60_000);
    const past = new Date(w.fake.clock.now() - HOUR).toISOString();
    const store = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    const act = (id: string, kind: 'card' | 'set' | 'spring', payload: Record<string, unknown>) => ({ ...base, id, kind, payload, currentPayload: payload });
    const acts = [
      ...(o.use === false ? [] : [act('u', 'card', o.lit ? { card: 'k2' } : { card: 'k2', ends: past })]),
      act('b', 'set', {}),
      ...(o.spring ? [act('sp', 'spring', { card: 'k3', trigger: 'cast', outcome: { do: 'payout' }, set: 'b', by: 'u' })] : []),
    ];
    store.add(acts);
    store.setBilling(w.second, acts.filter((a) => a.kind !== 'spring').map((a) => a.id));
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.they });
    const id = w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    const visit = { id, post: w.second, mod: clerk, at: new Date(w.fake.clock.now()).toISOString(), endsAt: new Date(w.fake.clock.now() + 161 * 60_000).toISOString(), line: 'Routine inspection.', charges: [], challenge: { kind: 'none' }, end: null } as unknown as Visit;
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={store} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} {...(o.visit ? { visit, author: w.spritey, thread: w.thread } : {})} /></LensProvider>, { path: '/', instance, cards: o.ui ?? cards });
    return w;
  }
  const openFirst = async () => { await userEvent.click(await screen.findByRole('button', { name: /^Card 2, \d plays?/u })); };

  test('a card tab shows the mark as decoration, and keeps it when the kind is spent; its name is its label alone', async () => {
    width(false);
    laid({ use: true });
    await openFirst();
    const icon = iconOf('Card 2')!;
    expect(icon.tagName).toBe('IMG');
    expect(icon).toHaveAttribute('alt', '');
    expect(icon).toHaveAttribute('src', '/mark.svg');
    expect(icon).toHaveAttribute('draggable', 'false');
    expect(within(lens()).getByRole('tab', { name: 'Card 2' })).toBeInTheDocument();
    expect(tab('Card 2').textContent).toBe('Card 2');
  });

  /* The tab at the Lens's top edge, in the frame's bar, is the one that carries the icon: a live kind's and a spent one's alike, the mark's own picture. */
  test.each([['lit', true], ['spent', false]] as const)('the top tab of a %s kind carries its card\'s mark', async (state, lit) => {
    width(false);
    laid({ lit });
    const mark = await screen.findByRole('button', { name: /^Card 2, \d plays?/u });
    if (state === 'spent') expect(mark).toHaveAttribute('data-kb-spent', 'true');
    else expect(mark).not.toHaveAttribute('data-kb-spent');
    await userEvent.click(mark);
    const top = within(lens()).getByRole('tab', { name: 'Card 2' });
    expect(top.closest('.kb-glass-dialog-bar')).not.toBeNull();
    expect(top).toHaveAttribute('aria-selected', 'true');
    expect(top.querySelector('img.kb-mark-icon')).toHaveAttribute('src', '/mark.svg');
  });

  test('a sprung back\'s tab shows the card it became; a face-down back\'s shows the card back, no card\'s picture', async () => {
    width(false);
    laid({ spring: true });
    await openFirst();
    const sprung = within(lens()).getAllByRole('tab').find((t) => t.textContent === 'Card 3')!;
    expect(sprung.querySelector('img.kb-mark-icon')).toHaveAttribute('src', '/mark.svg');
    cleanup();
    laid({ spring: false });
    await openFirst();
    const back = within(lens()).getByRole('tab', { name: 'Card back' });
    /* The face-down back is the face-down card itself: no card's picture, and its cloud under the border. */
    expect(back.querySelector('.kb-mark-icon, .kb-mark-swatch')).toBeNull();
    expect(back.querySelector('.kb-card-back')).not.toBeNull();
    expect(back.querySelector('.kb-mark-cloud')).not.toBeNull();
  });

  test('art with no mark gets the swatch in its color; a card with no art gets nothing', async () => {
    width(false);
    laid({ ui: [cardUi('k1'), cardUi('k2', { art: { color: 'red', ink: 'white', canvas: '', mark: '', credit: 'Test' } }), { key: 'k3', lasts: () => 'Until it ends', effect: () => 'x', summary: 'x' } as unknown as CardUi] });
    await openFirst();
    const swatch = iconOf('Card 2')!;
    expect(swatch.tagName).toBe('SPAN');
    expect(swatch).toHaveClass('kb-mark-swatch');
    /* Its color is the tab's, as its mark's. */
    expect(tab('Card 2').style.getPropertyValue('--kb-mark-color')).toBe('red');
    expect(tab('Card 2').querySelector('img')).toBeNull();
  });

  test('the visit\'s tab shows the stopwatch, and a card tab beside it its card\'s mark', async () => {
    width(false);
    laid({ visit: true });
    await userEvent.click(await screen.findByRole('button', { name: /Opens the visit\.$/u }));
    const l = screen.getByRole('dialog', { name: /^Visit/u });
    /* The visit's tab draws the stopwatch its mark draws, and no card's picture. */
    expect(within(l).getByRole('tab', { name: /^On a visit/u }).querySelector('.kb-mark-icon')).toBeNull();
    expect(within(l).getByRole('tab', { name: /^On a visit/u }).querySelector('svg.kb-visit-watch')).not.toBeNull();
    expect(within(l).getByRole('tab', { name: 'Card 2' }).querySelector('img.kb-mark-icon')).not.toBeNull();
  });
});

describe('ended rows', () => {
  /* The compact row (docs/plans/2026-11-20-lens-who-rows-design.md, decision 4): an ended play is one disclosure button until it is pressed. */
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const rowOf = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;
  const buttonOf = (id: Id) => rowOf(id).querySelector<HTMLButtonElement>('button.kb-lens-compact')!;
  const lineOf = (id: Id) => rowOf(id).querySelector('.kb-lens-compact-line');
  const fireEmoji = instance.reactions.find((r) => r.key === 'fire')!.emoji;
  /** A kind whose plays an admin ended: Who is opened, and each id is a row. */
  async function ended(count: number, before: (w: World, ids: readonly Id[]) => void = () => {}) {
    width(false);
    const w = world();
    w.fake.seed.admin(w.me);
    const ids: Id[] = [];
    const by = [w.spritey, w.gloomba, w.pipe];
    for (let i = 0; i < count; i++) ids.push(w.play('k2', by[i]!));
    const playedAt = w.fake.clock.now();
    before(w, ids);
    for (const id of ids) expect((await w.fake.reverseCard(id)).ok).toBe(true);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    /* Every play of the kind has ended, so Who starts folded. */
    await openWho();
    /* The page holds a kind's newest play; the rest of what an admin ended are read here, as a reader reads them. */
    await pageAll();
    return { w, ids, playedAt };
  }

  test('is one button, folded, with the caster, the date without a time and the message, and no control of a full row', async () => {
    const { ids, playedAt } = await ended(1);
    const id = ids[0]!;
    expect(rowOf(id).querySelectorAll('button')).toHaveLength(1);
    expect(buttonOf(id)).not.toBeNull();
    const b = buttonOf(id);
    expect(b).toHaveAttribute('aria-expanded', 'false');
    expect(b).toHaveAttribute('aria-controls');
    expect(b.textContent).toContain('Spritey');
    expect(b.textContent).toContain(day(playedAt));
    expect(b.textContent).not.toMatch(/\d:\d\d/u);
    expect(within(rowOf(id)).queryByRole('button', { name: 'Spin thread' })).toBeNull();
    expect(within(rowOf(id)).queryByRole('button', { name: /As it landed/u })).toBeNull();
    expect(within(rowOf(id)).queryByRole('button', { name: /^React/u })).toBeNull();
  });

  test('the head says how the play was made, with the day: played, or set face down', async () => {
    const { ids, playedAt } = await ended(1);
    expect(buttonOf(ids[0]!).querySelector('.kb-lens-compact-head')!.textContent).toContain(`played ${day(playedAt)}`);
  });

  test('a count hidden from this reader is the emoji alone on line 2', async () => {
    width(false);
    const hiding = { ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'kb', name: 'Card B', veil: 'totals' as const, lasts: { unit: 'day' as const, count: 3 } }] };
    const w = world();
    w.fake.clock.advance(60_000);
    const store = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    const gone = { card: 'k2', message: 'old' };
    const veil = { card: 'kb', ends: new Date(w.fake.clock.now() + 86_400_000).toISOString() };
    /* A play on the ended play, whose caster is neither the reader nor the author, hides the totals from the reader on that play's row. */
    store.add([
      { ...base, id: 'old', kind: 'card' as const, payload: gone, currentPayload: gone },
      { ...base, id: 'old-end', kind: 'card_end' as const, targetActId: 'old', payload: { why: 'reversed', by: 'admin' }, currentPayload: {} },
      { ...base, id: 'veil', kind: 'card' as const, character: w.gloomba, targetActId: 'old', payload: veil, currentPayload: veil },
    ]);
    store.setBilling(w.second, ['old']);
    const tallies = createTallies();
    const mine = createMine();
    tallies.merge('old', { fire: 3 });
    mine.add({ act: 'old', kind: 'fire', character: w.pipe });
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={store} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={tallies} mine={mine} compare={false} moments={false} onSpin={() => {}} /></LensProvider>, { path: '/', instance: hiding, cards });
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, \d plays?/u }));
    await openWho();
    expect(rowOf('old').querySelector('.kb-lens-compact-chips')!.textContent).toBe(fireEmoji);
    /* An ended row's compact button is lit, and each chip on it is an outline Tag. */
    expect(rowOf('old').querySelector('.kb-lens-compact')).toHaveClass('kb-glass-lit');
    const chip = rowOf('old').querySelector('.kb-lens-compact-chip')!;
    expect(chip).toHaveClass('kb-glass-tag');
    expect(chip).toHaveAttribute('data-kb-tone', 'outline');
    /* Opened, the full row's reactions hide the same total: what line 2 hid is never read below it. */
    await userEvent.click(within(rowOf('old')).getByRole('button', { expanded: false }));
    const full = rowOf('old').querySelector<HTMLElement>('.kb-reactions')!;
    expect(full).not.toBeNull();
    expect(full.textContent).not.toMatch(new RegExp(`${fireEmoji}\\s*3`, 'u'));
    expect(full).toHaveTextContent('Reaction totals are hidden');
  });

  test('an open row says its note once: line 2 keeps its chips and gives up its words', async () => {
    const { ids } = await ended(1);
    const id = ids[0]!;
    expect(lineOf(id)!.textContent).toContain('Ended by an admin');
    await userEvent.click(buttonOf(id));
    expect(within(rowOf(id)).getAllByText('Ended by an admin')).toHaveLength(1);
  });

  test('a play an admin ended says so on line 2 in place of its message', async () => {
    const { ids } = await ended(1);
    const id = ids[0]!;
    expect(lineOf(id)!.textContent).toContain('Ended by an admin');
    expect(buttonOf(id).textContent).not.toContain('k2 by');
  });

  test('a message with nothing else to say is line 2, and a play with neither draws no line 2', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(2 * 3_600_000);
    const past = new Date(w.fake.clock.now() - 3_600_000).toISOString();
    const said = w.fake.seed.card(w.spritey, w.second, 'k2', { message: 'said so', ends: past });
    w.fake.clock.advance(60_000);
    const mute = w.fake.seed.card(w.gloomba, w.second, 'k2', { ends: past });
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await openWho();
    await pageAll();
    expect(lineOf(said)!.textContent).toContain('said so');
    expect(buttonOf(mute).querySelector('.kb-lens-compact-line')).toBeNull();
  });

  test('a play that did not take says its note on line 2', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(60_000);
    const store = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    const payload = { card: 'k2', message: 'quiet words' };
    store.add([{ ...base, id: 'never', kind: 'card' as const, payload, currentPayload: payload, untaken: true }]);
    store.setBilling(w.second, ['never']);
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={store} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} /></LensProvider>, { path: '/', instance, cards });
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, \d plays?/u }));
    await openWho();
    expect(lineOf('never')!.textContent).toContain(UNTAKEN_STATE);
    expect(lineOf('never')!.textContent).not.toContain('quiet words');
  });

  test('reactions are each kind\'s emoji and its count on line 2, as text; none draws no chips', async () => {
    const { ids } = await ended(2, (w, [first]) => {
      w.fake.seed.react(w.me, w.pipe, first!, 'fire');
      w.fake.seed.react(w.thirdAccount, w.gloomba, first!, 'fire');
    });
    const reacted = ids[0]!;
    const withChips = lineOf(reacted)!;
    expect(withChips.textContent).toContain(`${fireEmoji} 2`);
    expect(withChips.querySelector('button, a')).toBeNull();
    const bare = ids.find((i) => i !== reacted)!;
    expect(rowOf(bare).querySelector('.kb-lens-compact-line')?.textContent ?? '').not.toContain(fireEmoji);
  });

  test('pressing it opens the full row under its head, with React, Spin thread and As it landed; pressing again folds it', async () => {
    const { ids } = await ended(1);
    const id = ids[0]!;
    await userEvent.click(buttonOf(id));
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'true');
    const body = document.getElementById(buttonOf(id).getAttribute('aria-controls')!)!;
    expect(within(body).getByRole('button', { name: 'Spin thread' })).toBeInTheDocument();
    expect(within(body).getByRole('button', { name: /^React/u })).toBeInTheDocument();
    expect(within(body).getByRole('button', { name: /As it landed/u })).toBeInTheDocument();
    expect(buttonOf(id)).toHaveFocus();
    await userEvent.click(buttonOf(id));
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'false');
    expect(within(rowOf(id)).queryByRole('button', { name: 'Spin thread' })).toBeNull();
  });

  test('opening a second ended row folds the first', async () => {
    const { ids } = await ended(2);
    const [a, b] = ids as [Id, Id];
    await userEvent.click(buttonOf(a));
    await userEvent.click(buttonOf(b));
    expect(buttonOf(a)).toHaveAttribute('aria-expanded', 'false');
    expect(buttonOf(b)).toHaveAttribute('aria-expanded', 'true');
  });

  test('changing tab and coming back shows every ended row folded', async () => {
    const { ids } = await ended(1, (w) => { w.play('k3'); });
    const id = ids[0]!;
    await userEvent.click(buttonOf(id));
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(tab('Card 3'));
    await userEvent.click(tab('Card 2'));
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'false');
  });

  test('Enter and Space on the focused row expand it', async () => {
    const { ids } = await ended(1);
    const id = ids[0]!;
    buttonOf(id).focus();
    await userEvent.keyboard('{Enter}');
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Enter}');
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard(' ');
    expect(buttonOf(id)).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('the kinds grid', () => {
  /* Twelve kinds, so the tab row can outrun the Lens; k5 has a play that has run its time, k2 has two plays in force. */
  const TWELVE = Array.from({ length: 12 }, (_, i) => `c${i + 1}`);
  const many = { ...testInstance, cards: TWELVE.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
  const manyUi = TWELVE.map((k) => cardUi(k));
  const crowded = () => {
    const w = (() => {
      const fake = buildWorld(undefined, many);
      const me = fake.seed.account('me');
      const other = fake.seed.account('other');
      const spritey = fake.seed.character(other, 'Spritey', 'face');
      fake.seed.character(me, 'Pipewrench', 'heel');
      const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
      const second = fake.seed.post(thread, spritey, 'post 2');
      fake.signInAs(me);
      return { fake, spritey, thread, second };
    })();
    for (const k of TWELVE) {
      w.fake.clock.advance(60_000);
      const ended = k === 'c5' ? { ends: new Date(w.fake.clock.now() - HOUR_MS).toISOString() } : {};
      w.fake.seed.card(w.spritey, w.second, k, { message: `${k} by ${w.spritey}`, ...ended });
      if (k === 'c2') { w.fake.clock.advance(60_000); w.fake.seed.card(w.spritey, w.second, k, { message: 'again' }); }
    }
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: many, cards: manyUi });
    return w;
  };
  const HOUR_MS = 3_600_000;
  /** The tab row, laid out by hand (jsdom lays nothing out): wider than its box, so the tabs overflow. */
  const overflow = (el: HTMLElement, wide: boolean) => {
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: wide ? 700 : 330 });
    fireEvent.scroll(el);
  };
  const opened = async () => {
    width(false);
    crowded();
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /^\+\d+ more cards/u }));
    return within(lens()).getByRole('tablist');
  };
  const allButton = () => within(lens()).queryByRole('button', { name: /^All \d+$/u });
  const entries = () => [...lens().querySelectorAll<HTMLElement>('.kb-lens-kinds li')];

  test('the All button and the kinds it lists are lit', async () => {
    const row = await opened();
    overflow(row, true);
    const all = await within(lens()).findByRole('button', { name: 'All 12' });
    expect(all).toHaveClass('kb-glass-lit', 'kb-glass-skew');
    await userEvent.click(all);
    const kinds = [...lens().querySelectorAll<HTMLElement>('.kb-lens-kinds li > button')];
    expect(kinds).toHaveLength(12);
    for (const k of kinds) expect(k).toHaveClass('kb-lens-kind', 'kb-glass-lit');
  });

  test('no All button while the tabs fit; "All 12" when they do not', async () => {
    const row = await opened();
    overflow(row, false);
    expect(allButton()).toBeNull();
    overflow(row, true);
    const all = await within(lens()).findByRole('button', { name: 'All 12' });
    expect(all).toHaveAttribute('aria-expanded', 'false');
    expect(all).toHaveAttribute('aria-controls', lens().querySelector('[role="tabpanel"]')!.id);
    expect(all.compareDocumentPosition(within(lens()).getByRole('button', { name: 'Close' })) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(all.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING).not.toBe(0);
  });

  test('a face-up card\'s tab counts its plays with no keyline, which only a live back\'s count has', async () => {
    const row = await opened();
    const two = within(row).getAllByRole('tab').find((t) => t.querySelector('.kb-lens-tab-name')!.textContent === 'Card 2')!;
    const count = two.querySelector('.kb-lens-tab-count');
    expect(count?.textContent).toBe('\u00d72');
    expect(count).not.toHaveClass('kb-glass-keyline');
  });

  test('All\'s left margin is given back with its width: tabs that fit once it is gone drop it, and one that does not fit holds it', async () => {
    const row = await opened();
    overflow(row, true);
    const all = await within(lens()).findByRole('button', { name: 'All 12' });
    /* jsdom lays nothing out; the margin is read from the style. The row is 700 wide in a 330 box: a 400px margin freed makes 730, so the tabs fit without All. */
    all.style.marginLeft = '400px';
    fireEvent.scroll(row);
    await waitFor(() => expect(allButton()).toBeNull());
  });

  test('the bar\'s column gap is given back with All: tabs that fit once All and its gap are gone drop it', async () => {
    const row = await opened();
    overflow(row, true);
    const all = await within(lens()).findByRole('button', { name: 'All 12' });
    /* The gap sits on the bar All is a child of; the row is 700 wide in a 330 box, so a 400px gap freed makes 730. */
    all.parentElement!.style.columnGap = '400px';
    fireEvent.scroll(row);
    await waitFor(() => expect(allButton()).toBeNull());
  });

  test('All stays while its freed margin is too small to make the tabs fit', async () => {
    const row = await opened();
    overflow(row, true);
    const all = await within(lens()).findByRole('button', { name: 'All 12' });
    all.style.marginLeft = '100px';
    fireEvent.scroll(row);
    expect(allButton()).not.toBeNull();
  });

  test('pressing it shows every kind in the tabs\' order, each with its count and an up-now sign where a play is in force', async () => {
    const row = await opened();
    overflow(row, true);
    const nameOfTab = (t: HTMLElement) => t.querySelector('.kb-lens-tab-name')!.textContent!;
    const tabsOrder = within(row).getAllByRole('tab').map(nameOfTab);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    expect(within(lens()).getByRole('button', { name: 'All 12' })).toHaveAttribute('aria-expanded', 'true');
    expect(entries()).toHaveLength(12);
    expect(entries().map((li) => li.querySelector('.kb-lens-kind-name')!.textContent)).toEqual(tabsOrder);
    const of = (name: string) => entries().find((li) => li.querySelector('.kb-lens-kind-name')!.textContent === name)!;
    expect(of('Card 2').querySelector('.kb-lens-kind-count')!.textContent).toBe('2');
    expect(of('Card 2').textContent).toContain('2 up now');
    expect(of('Card 7').querySelector('.kb-lens-kind-count')!.textContent).toBe('1');
    expect(of('Card 7').textContent).toContain('1 up now');
    expect(of('Card 7').querySelector('.kb-lens-kind-up')).toHaveAttribute('aria-hidden', 'true');
    /* A kind whose one play has run its time shows its count and no sign. */
    expect(of('Card 5').querySelector('.kb-lens-kind-count')!.textContent).toBe('1');
    expect(of('Card 5').querySelector('.kb-lens-kind-up')).toBeNull();
    expect(of('Card 5').textContent).not.toContain('up now');
    /* The tabs stay: the selected one stays selected and the panel is named by All. */
    expect(within(row).getAllByRole('tab').filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);
    expect(lens().querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', within(lens()).getByRole('button', { name: 'All 12' }).id);
    expect(within(lens()).queryByRole('button', { name: /plays? · / })).toBeNull();
  });

  /* The grid is the tab row laid out: each entry carries the icon its tab carries, as decoration beside its name. */
  test('each entry shows its card\'s icon, as its tab does, and its name stays its label', async () => {
    const row = await opened();
    overflow(row, true);
    const iconOfTab = new Map(within(row).getAllByRole('tab').map((t) => [t.querySelector('.kb-lens-tab-name')!.textContent!, t.querySelector('.kb-mark-icon')?.getAttribute('src')]));
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    for (const li of entries()) {
      const name = li.querySelector('.kb-lens-kind-name')!.textContent!;
      const icon = li.querySelector<HTMLElement>('img.kb-lens-tab-icon');
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute('alt', '');
      expect(icon!.getAttribute('src')).toBe(iconOfTab.get(name));
    }
  });

  test('choosing an entry opens its tab, hides the grid and puts focus on the tab', async () => {
    const row = await opened();
    overflow(row, true);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    await userEvent.click(within(entries().find((li) => li.querySelector('.kb-lens-kind-name')!.textContent === 'Card 7')!).getByRole('button'));
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(tab('Card 7')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(tab('Card 7')).toHaveFocus());
    expect(within(lens()).getByRole('button', { name: 'All 12' })).toHaveAttribute('aria-expanded', 'false');
    expect(lens().querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', tab('Card 7').id);
  });

  /* #2123: a tab pressed while the grid is open shows that tab's panel, never the grid over it. */
  test('pressing a tab in the row while the grid is open hides the grid and shows the tab\'s panel, with focus on the tab', async () => {
    const row = await opened();
    overflow(row, true);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    expect(entries()).toHaveLength(12);
    await userEvent.click(tab('Card 7'));
    await waitFor(() => expect(tab('Card 7')).toHaveAttribute('aria-selected', 'true'));
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(within(lens()).getByRole('button', { name: 'All 12' })).toHaveAttribute('aria-expanded', 'false');
    expect(lens().querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', tab('Card 7').id);
    expect(within(lens().querySelector<HTMLElement>('[role="tabpanel"]')!).getByRole('heading', { level: 2, name: 'Card 7' })).toBeInTheDocument();
    expect(tab('Card 7')).toHaveFocus();
  });

  test('pressing the tab already open while the grid is open hides the grid and shows that tab\'s panel again', async () => {
    const row = await opened();
    overflow(row, true);
    const selected = within(row).getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!;
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    expect(entries()).toHaveLength(12);
    await userEvent.click(selected);
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(lens().querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', selected.id);
    expect(selected).toHaveFocus();
  });

  test('an arrow key on the tab row while the grid is open hides the grid and opens the next tab, with focus on it', async () => {
    const row = await opened();
    overflow(row, true);
    const tabsNow = within(row).getAllByRole('tab');
    const at = tabsNow.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    const next = tabsNow[(at + 1) % tabsNow.length]!;
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    expect(entries()).toHaveLength(12);
    tabsNow[at]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(next).toHaveAttribute('aria-selected', 'true'));
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(lens().querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', next.id);
    expect(next).toHaveFocus();
  });

  test('Esc closes the grid and leaves the Lens open with focus on All; Esc again closes the Lens; All again closes the grid', async () => {
    const row = await opened();
    overflow(row, true);
    const all = await within(lens()).findByRole('button', { name: 'All 12' });
    await userEvent.click(all);
    expect(entries()).toHaveLength(12);
    await userEvent.keyboard('{Escape}');
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(lens()).toBeInTheDocument();
    expect(all).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(await within(await article(2)).findByRole('button', { name: /^\+\d+ more cards/u }));
    overflow(within(lens()).getByRole('tablist'), true);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    await userEvent.click(within(lens()).getByRole('button', { name: 'All 12' }));
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(lens()).toBeInTheDocument();
  });

  test('choosing the tab already open still scrolls it into view and focuses it, once the select has landed', async () => {
    const row = await opened();
    overflow(row, true);
    const selected = within(row).getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!;
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 12' }));
    const into = vi.mocked(Element.prototype.scrollIntoView);
    into.mockClear();
    await userEvent.click(within(entries().find((li) => li.querySelector('.kb-lens-kind-name')!.textContent === selected.textContent)!).getByRole('button'));
    await waitFor(() => expect(selected).toHaveFocus());
    expect(into.mock.instances).toContain(selected);
    expect(into).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'center' });
  });

  test('the open tab is brought into view again when All arrives and narrows the row', async () => {
    const row = await opened();
    const selected = within(row).getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!;
    const into = vi.mocked(Element.prototype.scrollIntoView);
    into.mockClear();
    overflow(row, true);
    await within(lens()).findByRole('button', { name: 'All 12' });
    expect(into.mock.instances).toContain(selected);
    expect(into).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'center' });
  });

  test('a Lens on a form draws no All button', async () => {
    width(false);
    const w = world();
    open(w);
    /* Every row would overflow before the form opens, so a strip drawn on it would offer All. */
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: 'Report' }));
    const panel = await screen.findByRole('dialog', { name: 'Report this post' });
    expect(within(panel).queryByRole('tablist')).toBeNull();
    expect(within(panel).queryByRole('button', { name: /^All \d+$/u })).toBeNull();
  });
});

describe('older plays (docs/plans/2026-11-21-post-plays-design.md, section 3)', () => {
  const HOUR = 3_600_000;
  const heads = () => [...lens().querySelectorAll('.kb-lens-group-head')].map((h) => h.textContent);
  const endedIds = () => [...lens().querySelectorAll('li[data-kb-ended]')].map((r) => r.getAttribute('data-kb-play')!);
  const upIds = () => [...lens().querySelectorAll('li.kb-lens-row:not([data-kb-ended])')].map((r) => r.getAttribute('data-kb-play')!);
  const older = () => within(lens()).queryByRole('button', { name: /^Show older plays/u });
  const compact = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"] button.kb-lens-compact`)!;
  /** 45 Card 2 plays that ran out, oldest first, and two in force, the newest on the post; the newest ended play has drawn a reaction, so the page holds it and no other ended one. */
  async function long() {
    width(false);
    const w = world();
    const by = [w.spritey, w.gloomba, w.pipe];
    const ids: Id[] = [];
    for (let i = 0; i < 45; i++) {
      w.fake.clock.advance(60_000);
      ids.push(w.fake.seed.card(by[i % 3]!, w.second, 'k2', { message: `old ${i}`, ends: new Date(w.fake.clock.now() + 30 * 60_000).toISOString() }));
    }
    w.fake.clock.advance(2 * HOUR);
    const up = [w.play('k2', w.spritey), w.play('k2', w.gloomba)];
    w.fake.seed.react(w.thirdAccount, w.gloomba, ids[44]!, 'fire');
    open(w);
    const mark = await within(await article(2)).findByRole('button', { name: /^Card 2, \d+ plays?/u });
    return { w, ids, up, mark };
  }
  async function unfolded() {
    const read = await long();
    await userEvent.click(read.mark);
    return read;
  }

  test('the mark and the fold count every play the post has had, not the ones the page sent', async () => {
    const { mark } = await long();
    expect(mark).toHaveAttribute('data-kb-plays', '47');
    expect(mark).toHaveAccessibleName(/^Card 2, 47 plays/u);
    await userEvent.click(mark);
    expect(whoButton().textContent).toContain('47 plays · ');
  });

  test('Up now holds the two in force, Ended says 45 and holds what the page sent, and the button says how many are left', async () => {
    const { ids, up } = await unfolded();
    expect(heads()).toEqual(['Up now', 'Ended · 45']);
    expect(upIds().sort()).toEqual([...up].sort());
    expect(endedIds()).toEqual([ids[44]]);
    expect(older()).toHaveAccessibleName('Show older plays (44 more)');
  });

  test('a press adds twenty, newest first, after the rows held; the count drops by twenty, and focus is on the first new row', async () => {
    const { ids } = await unfolded();
    await userEvent.click(older()!);
    await waitFor(() => expect(endedIds()).toHaveLength(21));
    expect(endedIds()).toEqual([44, 43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24].map((i) => ids[i]));
    expect(older()).toHaveAccessibleName('Show older plays (24 more)');
    expect(heads()).toEqual(['Up now', 'Ended · 45']);
    expect(compact(ids[43]!)).toHaveFocus();
    expect(whoButton().textContent).toContain('47 plays · ');
  });

  test('a read is out: the button is busy and a second press does nothing', async () => {
    const { w } = await unfolded();
    const real = w.fake.kindPlays.bind(w.fake);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    const read = vi.spyOn(w.fake, 'kindPlays').mockImplementationOnce(async (...a) => { await held; return real(...a); });
    const button = older()!;
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(read).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(endedIds()).toHaveLength(21));
    expect(read).toHaveBeenCalledTimes(1);
    expect(older()).not.toHaveAttribute('aria-busy');
  });

  test('presses until none are left: the button is gone, focus is on the last new row, and no row repeats', async () => {
    const { ids } = await unfolded();
    let presses = 0;
    while (older() !== null && presses < 6) {
      const before = endedIds().length;
      await userEvent.click(older()!);
      await waitFor(() => expect(endedIds().length).toBeGreaterThan(before));
      presses += 1;
    }
    expect(presses).toBe(3);
    expect(older()).toBeNull();
    expect(endedIds()).toEqual([...ids].reverse());
    expect(new Set(endedIds()).size).toBe(45);
    expect(heads()).toEqual(['Up now', 'Ended · 45']);
    expect(compact(ids[0]!)).toHaveFocus();
  });

  test('a read that fails keeps the rows and says so on the button, and a press reads again', async () => {
    const { w, ids } = await unfolded();
    vi.spyOn(w.fake, 'kindPlays').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(older()!);
    const failed = await within(lens()).findByRole('button', { name: 'Couldn’t load older plays. Try again' });
    expect(endedIds()).toEqual([ids[44]]);
    expect(failed).not.toHaveAttribute('aria-busy');
    await userEvent.click(failed);
    await waitFor(() => expect(endedIds()).toHaveLength(21));
    expect(older()).toHaveAccessibleName('Show older plays (24 more)');
  });

  test('a reaction on a paged row reaches the tally store: the row counts it in place', async () => {
    const { w, ids } = await unfolded();
    await userEvent.click(older()!);
    await waitFor(() => expect(endedIds()).toHaveLength(21));
    const react = vi.spyOn(w.fake, 'react');
    await userEvent.click(compact(ids[30]!));
    const row = lens().querySelector<HTMLElement>(`[data-kb-play="${ids[30]}"]`)!;
    await userEvent.click(within(row).getByRole('button', { name: 'React' }));
    await pressTea(screen.getByRole('dialog', { name: /^React to / }));
    await waitFor(() => expect(react).toHaveBeenCalledWith(ids[30], w.pipe, 'tea'));
    await waitFor(() => expect(within(row).getByRole('button', { name: /^Tea, 1/u })).toBeInTheDocument());
  });

  test('two presses in one tick read once', async () => {
    const { w } = await unfolded();
    const read = vi.spyOn(w.fake, 'kindPlays');
    const button = older()!;
    act(() => { fireEvent.click(button); fireEvent.click(button); });
    await waitFor(() => expect(endedIds()).toHaveLength(21));
    expect(read).toHaveBeenCalledTimes(1);
  });

  test('a page that cannot be taken in is a failed read: the failure words, the rows kept', async () => {
    const { w, ids } = await unfolded();
    vi.spyOn(w.fake, 'kindPlays').mockResolvedValueOnce({ plays: null, tallies: {}, mine: [], spun: [], cast: [], next: null } as never);
    await userEvent.click(older()!);
    const failed = await within(lens()).findByRole('button', { name: 'Couldn\u2019t load older plays. Try again' });
    expect(failed).not.toHaveAttribute('aria-busy');
    expect(endedIds()).toEqual([ids[44]]);
  });

  const emptyPage = (next: { at: string; id: Id } | null) => ({ plays: [], tallies: {}, mine: [], spun: [], cast: [], next });

  test('a press that brings no new row and leaves none: the button goes and focus falls to the last row of Ended, never the page', async () => {
    const { w, ids } = await unfolded();
    vi.spyOn(w.fake, 'kindPlays').mockResolvedValueOnce(emptyPage(null));
    await userEvent.click(older()!);
    await waitFor(() => expect(older()).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(compact(ids[44]!)).toHaveFocus();
  });

  test('a press that brings no new row but leaves more does not stick: the next press reads on from the cursor', async () => {
    const { w, ids } = await unfolded();
    const cursor = { at: new Date(w.fake.clock.now()).toISOString(), id: ids[30]! };
    const read = vi.spyOn(w.fake, 'kindPlays').mockResolvedValueOnce(emptyPage(cursor));
    await userEvent.click(older()!);
    await waitFor(() => expect(older()).not.toHaveAttribute('aria-busy'));
    expect(endedIds()).toEqual([ids[44]]);
    expect(older()).toHaveAccessibleName('Show older plays (44 more)');
    /* The first read asked for a page and the ended row held; the next carries on from the cursor it was given. */
    expect(read.mock.calls[0]![3]).toBe(21);
    await userEvent.click(older()!);
    await waitFor(() => expect(endedIds().length).toBeGreaterThan(1));
    expect(read.mock.calls[1]![2]).toEqual(cursor);
    expect(read.mock.calls[1]![3]).toBe(20);
  });

  describe('card backs', () => {
    /** Five backs, each set face down as another card and sprung, oldest first; the oldest has drawn a reaction, so the page holds it and the newest. */
    async function backs() {
      width(false);
      const w = world();
      const sets: Id[] = [];
      for (const key of ['k2', 'k3', 'k4', 'k5', 'k6']) {
        w.fake.clock.advance(60_000);
        const set = w.fake.seed.set(w.spritey, w.second, key, { at: w.fake.clock.now() });
        w.fake.clock.advance(1_000);
        w.fake.seed.spring(set, { trigger: 'quote', by: w.third });
        sets.push(set);
      }
      w.fake.seed.react(w.me, w.pipe, sets[0]!, 'fire');
      open(w);
      return { w, sets };
    }
    const backMarks = async () => (await within(await article(2)).findAllByRole('button', { name: /set face down/u }));

    test('two marks: the newest and the most drawn; the newest\'s tab pages the other three, each named for its card', async () => {
      const { sets } = await backs();
      const marks = await backMarks();
      expect(marks).toHaveLength(2);
      expect(marks.map((m) => m.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Card 2, /u), expect.stringMatching(/^Card 6, /u)]);
      await userEvent.click(marks[1]!);
      /* Sprung backs are ended, so Who starts folded. */
      await openWho();
      expect(within(lens()).getAllByRole('tab')).toHaveLength(2);
      expect(endedIds()).toEqual([sets[4]]);
      expect(older()).toHaveAccessibleName('Show older plays (3 more)');
      await userEvent.click(older()!);
      await waitFor(() => expect(endedIds()).toEqual([sets[4], sets[3], sets[2], sets[1]]));
      expect(compact(sets[3]!).textContent).toContain('Became Card 5');
      expect(compact(sets[2]!).textContent).toContain('Became Card 4');
      expect(compact(sets[1]!).textContent).toContain('Became Card 3');
      expect(older()).toBeNull();
      /* No new mark or tab for a paged back. */
      expect(within(lens()).getAllByRole('tab')).toHaveLength(2);
      expect(await backMarks()).toHaveLength(2);
    });

    test('the most-drawn sprung back keeps its own mark and tab, and pages nothing', async () => {
      const { sets } = await backs();
      const marks = await backMarks();
      await userEvent.click(marks[0]!);
      /* Sprung backs are ended, so Who starts folded. */
      await openWho();
      expect(endedIds()).toEqual([sets[0]]);
      expect(older()).toBeNull();
    });
  });
});

describe('who opens while a play is live: the edges of up now', () => {
  /** One play of `card` on post 2 as a store holds it, ended by a time that passed an hour ago when `ended` says, drawn in a strip; `then` is what an ORIGIN box passes. */
  function lone(card: string, o: { ended?: 'time' | 'admin'; then?: boolean } = {}) {
    const keeperInstance = { ...instance, cards: [...instance.cards, testKeeper] };
    const w = world();
    w.fake.clock.advance(60_000);
    const past = new Date(w.fake.clock.now() - 3_600_000).toISOString();
    const plays = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    const payload = { card, ...(o.ended === 'time' ? { ends: past } : {}) };
    plays.add([
      { ...base, id: 'lone', kind: 'card', payload, currentPayload: payload },
      ...(o.ended === 'admin' ? [{ ...base, id: 'lone-end', kind: 'card_end' as const, targetActId: 'lone', payload: { why: 'reversed', by: 'admin' }, currentPayload: {} }] : []),
    ]);
    plays.setBilling(w.second, ['lone']);
    const then = o.then ? new Set(['lone']) : undefined;
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} {...(then ? { then } : {})} /></LensProvider>, { path: '/', instance: keeperInstance, cards: [...cards, cardUi('keeper')] });
  }
  const press = async (name: RegExp) => { width(false); await userEvent.click(await screen.findByRole('button', { name })); };

  test('an ORIGIN box holds a play in `then` up now: Who opens though the play has ended since, by time or by an admin', async () => {
    for (const ended of ['time', 'admin'] as const) {
      lone('k2', { ended, then: true });
      await press(/^Card 2, 1 play/u);
      expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
      expect(rows()).toEqual(['lone']);
      cleanup();
    }
  });

  test('the same ended play, not in `then`, starts folded', async () => {
    for (const ended of ['time', 'admin'] as const) {
      lone('k2', { ended });
      await press(/^Card 2, 1 play/u);
      expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
      expect(rows()).toEqual([]);
      cleanup();
    }
  });

  test('a kind with only a keeping card\'s play is up now after its time has passed: Who opens; a card that does not keep starts folded', async () => {
    lone('keeper', { ended: 'time' });
    await press(/^Keeper, 1 play/u);
    expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
    expect(rows()).toEqual(['lone']);
    cleanup();
    lone('k2', { ended: 'time' });
    await press(/^Card 2, 1 play/u);
    expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
  });

  describe('the grid', () => {
    const squeeze = async () => {
      const row = within(lens()).getByRole('tablist');
      Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
      Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
      fireEvent.scroll(row);
      return within(lens()).findByRole('button', { name: 'All 2' });
    };

    test('decides nothing: a tab chosen from it, never shown, takes its default when it is first shown', async () => {
      width(false);
      const w = world();
      w.play('k1'); w.ended('k2');
      open(w);
      await userEvent.click(await markOf(2, 'Card 1'));
      expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
      await userEvent.click(await squeeze());
      await userEvent.click(within(lens()).getByRole('button', { name: /^Card 2/u }));
      expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
      expect(rows()).toEqual([]);
    });

    test("opening and closing it doesn't decide a tab again", async () => {
      width(false);
      const w = world();
      w.play('k1'); w.play('k2');
      open(w);
      await userEvent.click(await markOf(2, 'Card 1'));
      await userEvent.click(whoButton());
      expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
      await userEvent.click(await squeeze());
      await userEvent.click(within(lens()).getByRole('button', { name: /^Card 1/u }));
      expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
    });
  });
});

/* A duel (the Loser Leaves Town plan, Task 10): one play, marked on both characters' postbits, and its row says who is matched, until when and what losing costs, whichever mark opened the Lens. */
describe('the row of a duel play', () => {
  const duelling = { ...testInstance, cards: [...testInstance.cards, { ...testInstance.cards[0]!, key: 'face-off', name: 'Face Off', reaches: ['character' as const], lasts: { unit: 'day' as const, count: 2 }, duel: { banDays: 3, restDays: 7 } }] };
  const faceOff = cardUi('face-off');
  const DAY = 86_400_000;

  async function matched() {
    const fake = buildWorld(undefined, duelling);
    const me = fake.seed.account('me');
    const ash = fake.seed.character(me, 'Ash', 'face');
    const birch = fake.seed.character(fake.seed.account('bo'), 'Birch', 'heel');
    const { thread } = fake.seed.thread('general', ash, 'A thread', 'Ash posts.');
    const post = fake.seed.post(thread, birch, 'Birch posts.');
    fake.seed.cards(me, { 'face-off': 1 });
    const start = fake.clock.now();
    fake.seed.settle({ at: start, ledger: [] });
    fake.seed.nextSettlementAt(start + DAY);
    fake.clock.advance(1000);
    fake.signInAs(me);
    expect((await fake.playCard('face-off', ash, birch, {}, '', 'character', post)).ok).toBe(true);
    const opens = new Date(start + DAY).toISOString();
    const closes = new Date(start + 2 * DAY).toISOString();
    return { fake, thread, opens, closes, ash, birch };
  }
  const show = async (w: Awaited<ReturnType<typeof matched>>, seq: number) => {
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: duelling, cards: [faceOff] });
    const postbit = (await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') })).querySelector('.kb-postbit') as HTMLElement;
    await userEvent.click(await within(postbit).findByRole('button', { name: /^Face Off, 1 play\b/u }));
    return screen.findByRole('dialog', { name: /^Cards on this /u });
  };

  test.each([['the caster\'s', 1], ['the target\'s', 2]])('says the match ahead of its window, opened from %s postbit', async (_whose, seq) => {
    const w = await matched();
    const lens = await show(w, seq);
    await waitFor(() => expect(lens).toHaveTextContent(`Ash against Birch, from the settlement of ${dayAndTime(w.opens)} to the settlement of ${dayAndTime(w.closes)}. Whichever earns less Aura in that window is banned for 3 days. A tie bans both.`));
    expect(lens).toHaveTextContent(`Ends ${dayAndTime(w.closes)}`);
  });

  test('says it is on until the window closes, once it has opened', async () => {
    const w = await matched();
    w.fake.clock.advance(DAY + 1000);
    const lens = await show(w, 1);
    await waitFor(() => expect(lens).toHaveTextContent(`Ash against Birch, until the settlement of ${dayAndTime(w.closes)}. Whichever earns less Aura in this window is banned for 3 days. A tie bans both.`));
  });

  test('leaves both postbits of an open page as an admin ends it', async () => {
    const w = await matched();
    const admin = w.fake.seed.account('ad');
    w.fake.seed.admin(admin);
    w.fake.seed.character(admin, 'Cedar', 'face');
    const [above] = await w.fake.effectsAbove([w.ash], null, null);
    /* Signed in before the page opens: a sign-in under it would draw it afresh. */
    w.fake.signInAs(admin);
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: duelling, cards: [faceOff] });
    const marks = () => screen.queryAllByRole('button', { name: /^Face Off, 1 play\b/u });
    await waitFor(() => expect(marks()).toHaveLength(2));
    await waitFor(() => expect(w.fake.broadcast.reachListeners()).toBeGreaterThanOrEqual(2));
    expect((await w.fake.reverseCard(above!.act.id)).ok).toBe(true);
    await waitFor(() => expect(marks()).toHaveLength(0));
  });
});
