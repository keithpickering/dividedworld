/**
 * The Lens (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 2): one floating, non-modal glass panel opened by a
 * mark. Its tabs are the post's card kinds, in the marks' order; its three rows are State (the card's view), Act (the
 * kit) and Who (a play's row: the #97 panel's content, reached for every play of the kind). It never dims or blocks the
 * page, and closes by Esc, its ×, its mark, another post's Lens or leaving the page, giving focus back to the mark.
 *
 * This piece: the panel itself (opening, the Tab order, its tabs, head, foot and buttons), what it says and offers, the moments it draws, and the rows of a
 * play that did not take, a back taken back and a surface play.
 *
 * The old `lens.test.tsx` is exactly three pieces, lens-panel, lens-rows and lens-visits, and each imports Lens.tsx and Marks.tsx itself. The mutation check
 * holds a changed file to its nearest six test files, ties in path order (NEAREST_PER_FILE and rankTests, tools/check-mutants.mjs). With these three,
 * moment-landing.test.tsx is the sixth for Lens.tsx and useLanding.test.tsx the sixth for Marks.tsx: a fourth piece would push each out, and the check would
 * no longer run it on a change there. A piece can also take a place among the six of the other files it imports, so a new import here can push a test
 * out for that file (#2528).
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useMemo, useState } from 'react';
import { WindowCtx } from '../frame/window.tsx';
import type { WindowState } from '../frame/window-state.ts';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { ok, refuse, type CardRules } from '../../rules/cards.ts';
import { dayAndTime } from '../characters/format.ts';
import type { Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { asThen, createPlays } from './plays.ts';
import { PostMarks } from './Marks.tsx';
import { endsWords } from './marks.ts';
import { createTallies } from '../thread/tallies.ts';
import { createMine } from '../reactions/mine.ts';
import { fadeOf, showAll, Lens, LensProvider, moreBelow, scrolledPast, useLensFor, useLensStore } from './Lens.tsx';
import lensCss from './lens.css?raw';
import type { CardUi, EffectProps } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { glassInk } from './ink.ts';
import { lensHooks, width, KEYS, instance, cardUi, run, cards, world, type World, open, article, markOf, lens, tab, whoButton, openWho, unfold, pageAll, stackOf, rows, offPageLens, pressTea } from './test-lens.tsx';

lensHooks();

/** The plain link at the very foot of a post's Lens: the last stop in it. */
const reportToAdmins = () => within(lens()).getByRole('button', { name: 'Report to admins' });

/** The rule a selector opens in lens.css, its body, with comments gone. */
const ruleOf = (selector: string): string => {
  const css = lensCss.replace(/\/\*[\s\S]*?\*\//gu, '');
  const at = css.split('\n').findIndex((l) => l.trim() === `${selector} {`);
  if (at < 0) throw new Error(`lens.css has no rule ${selector}`);
  const rest = css.split('\n').slice(at + 1);
  return rest.slice(0, rest.findIndex((l) => l.trim() === '}')).join('\n');
};

describe('opening and closing', () => {
  test('a mark opens the Lens on its tab, and the mark says it is open', async () => {
    width(false);
    const w = world();
    w.play('k1'); w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    expect(mark).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(mark);
    expect(mark).toHaveAttribute('aria-expanded', 'true');
    expect(within(lens()).getAllByRole('tab').map((t) => t.textContent)).toEqual(expect.arrayContaining(['Card 1', 'Card 2']));
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Card 1')).toHaveAttribute('aria-selected', 'false');
    /* Focus moved to the open tab. */
    expect(tab('Card 2')).toHaveFocus();
  });

  test('"+N" opens the Lens on the first kind the strip hides', async () => {
    width(false);
    const w = world();
    for (const k of KEYS) w.play(k);
    open(w);
    const post = await article(2);
    await userEvent.click(await within(post).findByRole('button', { name: /^\+2 more cards/u }));
    /* Newest is billed first: k6 k5 k4 k3 are shown, k2 and k1 are hidden. */
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
  });

  test('pressing the same mark closes it', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    await userEvent.click(mark);
    expect(lens()).toBeInTheDocument();
    await userEvent.click(mark);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mark).toHaveAttribute('aria-expanded', 'false');
  });

  test('Esc and its × close it, and focus returns to the mark', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    await userEvent.click(mark);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(mark).toHaveFocus());

    await userEvent.click(mark);
    await userEvent.click(within(lens()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(mark).toHaveFocus());
  });

  test('a press on the post\'s body leaves it open', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await userEvent.click(within(await article(2)).getByText('post 2'));
    await userEvent.pointer({ keys: '[MouseLeft]', target: document.body });
    expect(lens()).toBeInTheDocument();
  });

  test('opening another post\'s Lens closes the first', async () => {
    width(false);
    const w = world();
    w.play('k2'); w.play('k3', w.spritey, w.third);
    open(w);
    const first = await markOf(2, 'Card 2');
    await userEvent.click(first);
    await userEvent.click(await markOf(3, 'Card 3'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(tab('Card 3')).toHaveAttribute('aria-selected', 'true');
    expect(first).toHaveAttribute('aria-expanded', 'false');
  });

  test('the arrow keys move between tabs, one stop in the Tab order', async () => {
    width(false);
    const w = world();
    w.play('k1'); w.play('k2'); w.play('k3');
    open(w);
    await userEvent.click(await markOf(2, 'Card 3'));
    const stops = within(lens()).getAllByRole('tab').filter((t) => t.tabIndex === 0);
    expect(stops).toHaveLength(1);
    expect(tab('Card 3')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Card 2')).toHaveFocus();
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    /* Wraps at the start. */
    expect(tab('Card 1')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Card 3')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('what the Lens says and offers', () => {
  test('State shows the view\'s lines and its report; a card with no effect says its summary', async () => {
    width(false);
    const w = world();
    w.play('k1'); w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 1'));
    const panel = within(lens()).getByRole('tabpanel');
    expect(panel).toHaveTextContent('3 layers · top: yellow');
    expect(panel).toHaveTextContent('Ends when you scrub it off.');
    expect(panel).toHaveTextContent('The last save did not get through.');
    await userEvent.click(tab('Card 2'));
    expect(within(lens()).getByRole('tabpanel')).toHaveTextContent('Does a thing.');
  });

  test('a status that reads each play\'s configuration says it in the Lens, as the engine hands it over', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k2', { config: { quadrant: 'calmPositive' }, message: 'named' });
    const reads: CardUi[] = cards.map((c) => (c.key === 'k2' ? { ...c, status: (plays) => `Names ${String(plays[0]?.config.quadrant)}` } : c));
    open(w, reads);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(within(lens()).getByRole('tabpanel')).toHaveTextContent('Names calmPositive');
  });

  test('a ward with several conditions shows its full list in the report line', async () => {
    width(false);
    const warded = {
      ...instance,
      cards: instance.cards.map((c) => (c.key === 'k2' ? { ...c, play: 'use' as const, gimmick: { kind: 'ward' as const, upTo: 'uncommon' as const, flavors: ['salty' as const, 'sweet' as const], cards: ['k3', 'k4'] }, lasts: { unit: 'day' as const, count: 7 } } : c)),
    };
    const fake = buildWorld(undefined, warded);
    const me = fake.seed.account('me');
    const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.signInAs(me);
    fake.clock.advance(60_000);
    fake.seed.card(spritey, second, 'k2', { ends: new Date(fake.clock.now() + 3_600_000).toISOString() });
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance: warded, cards });
    await userEvent.click(await markOf(2, 'Card 2'));
    const report = lens().querySelector('.kb-lens-report');
    expect(report).toHaveTextContent('Turns away cards up to uncommon, Salty and Sweet cards, Card 3 and Card 4.');
    expect(within(lens()).getByRole('tabpanel')).toHaveTextContent('Turns away some cards');
  });

  test('the Lens of a live no-quote play says it cannot be quoted and when it ends', async () => {
    width(false);
    const stops = {
      ...instance,
      cards: instance.cards.map((c) => (c.key === 'k2' ? { ...c, play: 'use' as const, gimmick: { kind: 'noQuote' as const }, lasts: { unit: 'day' as const, count: 7 } } : c)),
    };
    const fake = buildWorld(undefined, stops);
    const me = fake.seed.account('me');
    const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.signInAs(me);
    fake.clock.advance(60_000);
    const ends = new Date(fake.clock.now() + 3_600_000).toISOString();
    fake.seed.card(spritey, second, 'k2', { ends });
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance: stops, cards });
    await userEvent.click(await markOf(2, 'Card 2'));
    const panel = within(lens()).getByRole('tabpanel');
    expect(panel).toHaveTextContent('Cannot be quoted');
    expect(panel).toHaveTextContent(/Ends /u);
  });

  test('the Lens of a cast earn reads "Earns 10% more from some reactions", whatever its play', async () => {
    width(false);
    const earns = {
      ...instance,
      cards: instance.cards.map((c) => (c.key === 'k3' ? { ...c, play: 'cast' as const, gimmick: { kind: 'earn' as const, by: 0.1, quadrants: ['excitedPositive' as const], group: 'test' } } : c)),
    };
    const fake = buildWorld(undefined, earns);
    const me = fake.seed.account('me');
    const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.signInAs(me);
    fake.clock.advance(60_000);
    fake.seed.card(spritey, second, 'k3', { ends: new Date(fake.clock.now() + 3_600_000).toISOString() });
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance: earns, cards });
    await userEvent.click(await markOf(2, 'Card 3'));
    expect(within(lens()).getByRole('tabpanel')).toHaveTextContent('Earns 10% more from some reactions');
  });

  test('Act draws the view\'s controls from the kit, and a card with none has no Act row', async () => {
    width(false);
    const w = world();
    w.play('k1'); w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 1'));
    run.mockClear();
    await userEvent.click(within(lens()).getByRole('button', { name: 'Wash it' }));
    expect(run).toHaveBeenCalledTimes(1);
    await userEvent.click(tab('Card 2'));
    expect(within(lens()).queryByRole('button', { name: 'Wash it' })).toBeNull();
  });

  test('Who is folded where every play has ended, and unfolds to its rows, the newest first', async () => {
    width(false);
    const w = world();
    const early = w.ended('k2', w.spritey);
    const late = w.ended('k2', w.gloomba);
    /* The page holds a kind's newest play and its most drawn; the reaction makes the older play the most drawn, so both are on the page. */
    w.fake.seed.react(w.me, w.pipe, early, 'fire');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(rows()).toEqual([]);
    const who = whoButton();
    expect(who).toHaveAccessibleName('2 plays · Spritey, Gloomba');
    expect(who).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(who);
    expect(who).toHaveAttribute('aria-expanded', 'true');
    expect(rows()).toEqual([late, early]);
    await userEvent.click(who);
    expect(rows()).toEqual([]);
    /* By keyboard: Enter and Space on the focused button each flip it. */
    who.focus();
    await userEvent.keyboard('{Enter}');
    expect(who).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard(' ');
    expect(who).toHaveAttribute('aria-expanded', 'false');
    expect(rows()).toEqual([]);
  });

  describe('the faces in Who', () => {
    /** Pipewrench has a picture, Spritey and Gloomba have none. */
    function faced() {
      const w = world();
      w.fake.seed.avatar(w.pipe, { square: 'data:image/webp;base64,AAAA' });
      return w;
    }
    const squares = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('.kb-lens-row-avatar')];

    test('folded, the button holds one face per distinct caster, up to three, in the words\' order, and its name is unchanged', async () => {
      width(false);
      const w = faced();
      w.play('k2', w.spritey);
      w.play('k2', w.gloomba);
      w.play('k2', w.spritey);
      w.play('k2', w.pipe);
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      const who = whoButton();
      expect(who).toHaveAccessibleName('4 plays · Pipewrench, Spritey, Gloomba');
      const faces = [...who.querySelectorAll<HTMLElement>('.kb-lens-face')];
      expect(faces.map((f) => f.textContent)).toEqual(['', 'S', 'G']);
      expect(faces[0]!.querySelector('img')).toHaveAttribute('src', 'data:image/webp;base64,AAAA');
      faces.forEach((f) => expect(f).toHaveAttribute('aria-hidden', 'true'));
    });

    test('a fourth distinct caster gets no face in the fold', async () => {
      width(false);
      const w = faced();
      const fourth = w.fake.seed.character(w.me, 'Fourth', 'face');
      [w.spritey, w.gloomba, w.pipe, fourth].forEach((c) => w.play('k2', c));
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      expect(whoButton().querySelectorAll('.kb-lens-face')).toHaveLength(3);
    });

    test('unfolded, each row has a square: the picture, or the first letter', async () => {
      width(false);
      const w = faced();
      const a = w.play('k2', w.spritey);
      const b = w.play('k2', w.pipe);
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      const row = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;
      const first = row(a).querySelector<HTMLElement>('.kb-lens-row-head .kb-lens-row-avatar')!;
      expect(first).toHaveAttribute('aria-hidden', 'true');
      expect(first).toHaveTextContent('S');
      expect(first.querySelector('img')).toBeNull();
      const second = row(b).querySelector<HTMLElement>('.kb-lens-row-head .kb-lens-row-avatar')!;
      expect(second.querySelector('img')).toHaveAttribute('src', 'data:image/webp;base64,AAAA');
      expect(row(a).querySelector('.kb-lens-row-head .kb-lens-by')).not.toBeNull();
    });

    test('a staff play\'s square is the first letter of the staff word', async () => {
      width(false);
      const w = world();
      const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
      const id = w.play('k2', clerk);
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      const row = lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;
      const name = row.querySelector('.kb-lens-who')!.textContent!;
      expect(row.querySelector('.kb-lens-row-avatar')).toHaveTextContent([...name][0]!);
    });

    test('a play with no caster (the staff\'s own) gets the staff word\'s first letter, folded and unfolded', async () => {
      width(false);
      const w = world();
      const plays = createPlays();
      plays.add([{ id: 'staff-play', character: null, kind: 'card', thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', payload: { card: 'k2' }, currentPayload: { card: 'k2' }, editedAt: null, shownEditedAt: null }]);
      plays.setBilling(w.second, ['staff-play']);
      function Staffed() {
        const store = useLensStore();
        return <Lens open={{ owner: 'o', card: 'k2', opener: document.body }} store={store} post={w.second} plays={plays} tallies={createTallies()} mine={createMine()} compare={false} to={null}
          nameOf={(id) => (id === null ? 'The staff' : 'someone')} faceOf={() => null} onSpin={() => {}} />;
      }
      renderIn(w.fake, <LensProvider><Staffed /></LensProvider>, { path: '/', instance, cards });
      const who = await screen.findByRole('button', { name: /^1 play · / });
      expect(who).toHaveAccessibleName('1 play · The staff');
      const faces = who.querySelectorAll('.kb-lens-faces .kb-lens-face');
      expect(faces).toHaveLength(1);
      expect(faces[0]).toHaveTextContent('T');
      expect(document.querySelector('[data-kb-play="staff-play"] .kb-lens-row-avatar')).toHaveTextContent('T');
    });

    test('each row\'s square, and each face in the fold, carries its play\'s ink', async () => {
      width(false);
      document.documentElement.style.setProperty('--kb-glass-ink-neon', '#000000');
      onTestFinished(() => { document.documentElement.style.removeProperty('--kb-glass-ink-neon'); });
      const w = faced();
      const a = w.play('k2', w.spritey);
      w.play('k2', w.gloomba);
      open(w, cards.map((c) => (c.key === 'k2' ? { ...c, tag: () => '#ff9f43' } : c)));
      await userEvent.click(await markOf(2, 'Card 2'));
      const ink = (el: Element) => el.closest<HTMLElement>('[style*="--kb-play-ink"]')?.style.getPropertyValue('--kb-play-ink');
      const faces = [...whoButton().querySelectorAll('.kb-lens-face')];
      expect(faces).toHaveLength(2);
      faces.forEach((f) => expect(ink(f)).toBe('#ff9f43'));
      expect(squares(lens())).toHaveLength(2);
      squares(lens()).forEach((s) => expect(ink(s)).toBe('#ff9f43'));
      expect(ink(lens().querySelector(`[data-kb-play="${a}"] .kb-lens-row-avatar`)!)).toBe('#ff9f43');
    });

    test('two characters that share a name show two faces and one name in the words', async () => {
      width(false);
      const w = world();
      const twin = w.fake.seed.character(w.me, 'Spritey', 'heel');
      w.play('k2', w.spritey);
      w.play('k2', twin);
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      const who = whoButton();
      expect(who).toHaveAccessibleName('2 plays · Spritey');
      expect(who.querySelectorAll('.kb-lens-face')).toHaveLength(2);
    });
  });

  test('a card whose rules stack lists its rows by layer, top first, whatever was billed first', async () => {
    width(false);
    const w = world();
    const one = w.play('k1', w.spritey, w.second, 1);
    const two = w.play('k1', w.gloomba, w.second, 2);
    const three = w.play('k1', w.pipe, w.second, 3);
    w.fake.seed.react(w.thirdAccount, w.gloomba, one, 'fire');
    open(w);
    await userEvent.click(await markOf(2, 'Card 1'));
    expect(rows()).toEqual([three, two, one]);
  });

  describe('Who in two groups', () => {
    const HOUR = 3_600_000;
    const heads = () => [...lens().querySelectorAll('.kb-lens-group-head')].map((h) => h.textContent);
    /** The group each row sits in, by its heading ('' where it sits in no group). */
    const groupOf = (id: Id) => lens().querySelector(`[data-kb-play="${id}"]`)!.closest('.kb-lens-group')?.querySelector('.kb-lens-group-head')?.textContent ?? '';

    test('one in force and two ended unfold to Up now, then Ended with the newest played first', async () => {
      width(false);
      const w = world();
      w.fake.seed.admin(w.me);
      w.fake.clock.advance(2 * HOUR);
      const timed = w.fake.seed.card(w.spritey, w.second, 'k2', { message: 'timed', ends: new Date(w.fake.clock.now() - HOUR).toISOString() });
      w.fake.clock.advance(60_000);
      const adminEnded = w.play('k2', w.gloomba);
      expect((await w.fake.reverseCard(adminEnded)).ok).toBe(true);
      const up = w.play('k2', w.pipe);
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      /* The page holds the newest play; the two that ended are older, and are read by the button at the foot of Ended. */
      expect(heads()).toEqual(['Up now', 'Ended · 2']);
      await pageAll();
      expect(heads()).toEqual(['Up now', 'Ended · 2']);
      expect(rows()).toEqual([up, adminEnded, timed]);
      expect(groupOf(up)).toBe('Up now');
      expect(groupOf(adminEnded)).toBe('Ended · 2');
      expect(groupOf(timed)).toBe('Ended · 2');
    });

    test('a kind with every play in force draws no heading', async () => {
      width(false);
      const w = world();
      const a = w.play('k2');
      const b = w.play('k2', w.gloomba);
      w.fake.seed.react(w.me, w.pipe, a, 'fire');
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      expect(rows()).toEqual([a, b]);
      expect(heads()).toEqual([]);
    });

    test('a kind with every play ended draws Ended and no Up now', async () => {
      width(false);
      const w = world();
      w.fake.seed.admin(w.me);
      const a = w.play('k2');
      const b = w.play('k2', w.gloomba);
      expect((await w.fake.reverseCard(a)).ok).toBe(true);
      expect((await w.fake.reverseCard(b)).ok).toBe(true);
      open(w);
      await userEvent.click(await markOf(2, 'Card 2'));
      await openWho();
      await pageAll();
      expect(heads()).toEqual(['Ended · 2']);
      expect(rows()).toEqual([b, a]);
    });

    test('a stacking card keeps its up-now rows in layer order, top first, with an ended layer in Ended', async () => {
      width(false);
      const w = world();
      w.fake.seed.admin(w.me);
      const one = w.play('k1', w.spritey, w.second, 1);
      const two = w.play('k1', w.gloomba, w.second, 2);
      const three = w.play('k1', w.pipe, w.second, 3);
      expect((await w.fake.reverseCard(two)).ok).toBe(true);
      open(w);
      await userEvent.click(await markOf(2, 'Card 1'));
      await pageAll();
      expect(heads()).toEqual(['Up now', 'Ended · 1']);
      expect(rows()).toEqual([three, one, two]);
      expect(groupOf(two)).toBe('Ended · 1');
    });

    test('an ORIGIN box moment, where then holds the kind\'s plays, draws no heading', async () => {
      width(false);
      const w = world();
      w.fake.clock.advance(2 * HOUR);
      const plays = createPlays();
      const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
      const gone = { card: 'k2', ends: new Date(w.fake.clock.now() - HOUR).toISOString() };
      const held = { card: 'k2', ends: new Date(w.fake.clock.now() + HOUR).toISOString() };
      plays.add([
        { ...base, id: 'moment-a', kind: 'card', payload: gone, currentPayload: gone },
        { ...base, id: 'moment-b', kind: 'card', payload: held, currentPayload: held },
        { ...base, id: 'moment-a-undone', kind: 'card_end', targetActId: 'moment-a', payload: { why: 'reversed', by: 'admin' }, currentPayload: {} },
      ]);
      plays.setBilling(w.second, ['moment-a', 'moment-b']);
      renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} then={new Set(['moment-a', 'moment-b'])} /></LensProvider>, { path: '/', instance, cards });
      await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 2 plays/u }));
      expect(rows()).toHaveLength(2);
      expect(heads()).toEqual([]);
    });

    test('a play the moment holds is judged as it stood, so the box\'s other play of its kind draws no Ended beside it', async () => {
      width(false);
      const w = world();
      w.fake.clock.advance(2 * HOUR);
      const plays = createPlays();
      const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
      const gone = { card: 'k2', ends: new Date(w.fake.clock.now() - HOUR).toISOString() };
      const held = { card: 'k2', ends: new Date(w.fake.clock.now() + HOUR).toISOString() };
      plays.add([
        { ...base, id: 'moment-a', kind: 'card', payload: gone, currentPayload: gone },
        { ...base, id: 'moment-b', kind: 'card', payload: held, currentPayload: held },
        { ...base, id: 'moment-a-undone', kind: 'card_end', targetActId: 'moment-a', payload: { why: 'reversed', by: 'admin' }, currentPayload: {} },
      ]);
      plays.setBilling(w.second, ['moment-a', 'moment-b']);
      renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} then={new Set(['moment-a'])} /></LensProvider>, { path: '/', instance, cards });
      await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 2 plays/u }));
      expect(rows()).toHaveLength(2);
      expect(heads()).toEqual([]);
    });
  });

  test('a row says who played it in capitals, when, the message, the card\'s note and the threads spun', async () => {
    width(false);
    const w = world();
    const first = w.play('k1', w.spritey, w.second, 1);
    await w.fake.spin(first, w.pipe, 'All about the ink', '');
    open(w);
    await userEvent.click(await markOf(2, 'Card 1'));
    const row = lens().querySelector<HTMLElement>(`[data-kb-play="${first}"]`)!;
    expect(row).toHaveTextContent(/Spritey · played Oct 29, 2026/u);
    expect(row.querySelector('.kb-lens-who')).toHaveTextContent('Spritey');
    expect(row.querySelector('blockquote')).toHaveTextContent(`“k1 by ${w.spritey}”`);
    expect(row).toHaveTextContent('Layer 1 of 3, on top');
    expect(row.querySelector('.kb-lens-note')).toHaveTextContent('Layer 1 of 3, on top');
    expect(await within(row).findByText('1 thread spun from this play')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'All about the ink' })).toHaveAttribute('href', expect.stringMatching(/^\/t\//u));
    /* The reader is on the post's page: Go to post would lead nowhere new, so the thread page's Lens draws none. */
    expect(within(row).queryByRole('link', { name: 'Go to post' })).toBeNull();
  });

  test('an ink too dark for the glass is drawn lifted, on the open tab and the row, so their words and edges read', async () => {
    width(false);
    /* The glass's key puts the tab's words on the root (applyGlass); this one writes them in Divided World's dark teal. */
    document.documentElement.style.setProperty('--kb-glass-ink-neon', '#03141a');
    onTestFinished(() => { document.documentElement.style.removeProperty('--kb-glass-ink-neon'); });
    const w = world();
    const first = w.play('k1', w.spritey, w.second, 1);
    open(w, cards.map((c) => (c.key === 'k1' ? { ...c, tag: () => '#14030a' } : c)));
    await userEvent.click(await markOf(2, 'Card 1'));
    const lifted = glassInk('#14030a', '#03141a')!;
    expect(lifted).not.toBe('#14030a');
    expect(lens().style.getPropertyValue('--kb-lens-ink')).toBe(lifted);
    expect(lens().querySelector<HTMLElement>(`[data-kb-play="${first}"]`)!.style.getPropertyValue('--kb-play-ink')).toBe(lifted);
    /* A change of key (high contrast) writes the tab's words in another ink, and the lift is measured again against it. */
    act(() => { document.documentElement.style.setProperty('--kb-glass-ink-neon', '#000000'); });
    await waitFor(() => expect(lens().style.getPropertyValue('--kb-lens-ink')).toBe(glassInk('#14030a', '#000000')));
    expect(glassInk('#14030a', '#000000')).not.toBe(lifted);
  });

  test('a row carries its play\'s ink as a bar, and its note stands above its caster', async () => {
    width(false);
    /* The glass's key resolves the tab's words on the root, as the app's stylesheet does (web/src/main.tsx); a test page has none. */
    document.documentElement.style.setProperty('--kb-glass-ink-neon', '#000000');
    onTestFinished(() => { document.documentElement.style.removeProperty('--kb-glass-ink-neon'); });
    const w = world();
    const first = w.play('k1', w.spritey, w.second, 1);
    open(w, cards.map((c) => (c.key === 'k1' ? { ...c, tag: () => '#ff9f43' } : c)));
    await userEvent.click(await markOf(2, 'Card 1'));
    const row = lens().querySelector<HTMLElement>(`[data-kb-play="${first}"]`)!;
    expect(row.style.getPropertyValue('--kb-play-ink')).toBe('#ff9f43');
    const note = row.querySelector('.kb-lens-note')!;
    const by = row.querySelector('.kb-lens-by')!;
    expect(note.compareDocumentPosition(by) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('a play with more public reactions than its post says so, in words that are not the settlement\'s', async () => {
    width(false);
    const w = world();
    const drawn = w.play('k2', w.spritey);
    const quiet = w.play('k2', w.gloomba);
    w.fake.seed.react(w.me, w.pipe, drawn, 'fire');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const row = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;
    expect(row(drawn)).toHaveTextContent('More reactions than the post');
    expect(row(quiet)).not.toHaveTextContent('More reactions than the post');
    /* A card whose view says nothing of a play draws no note line for it: the view's notes are the only source. */
    expect(row(quiet).querySelector('.kb-lens-note')).toBeNull();
    expect(lens()).not.toHaveTextContent(/outdraw/iu);
  });

  test('a row\'s React calls the API with the play\'s Act, and the row counts it in place', async () => {
    width(false);
    const w = world();
    const theirs = w.play('k2', w.spritey);
    const react = vi.spyOn(w.fake, 'react');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await userEvent.click(within(lens()).getByRole('button', { name: 'React' }));
    const picker = screen.getByRole('dialog', { name: 'React to Spritey\'s Card 2' });
    await pressTea(picker);
    await waitFor(() => expect(react).toHaveBeenCalledWith(theirs, w.pipe, 'tea'));
    await waitFor(() => expect(within(lens()).getByRole('button', { name: /^Tea, 1/u })).toBeInTheDocument());
    expect(lens().querySelector('.kb-reactions')).toHaveAttribute('data-kb-over-ink');
    expect(lens().querySelector('[data-kb-look]')).toBeNull();
  });

  test('Esc closes a picker opened from the Lens first, and the Lens only the next time', async () => {
    width(false);
    const w = world();
    w.play('k2', w.spritey);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await userEvent.click(within(lens()).getByRole('button', { name: 'React' }));
    expect(screen.getByRole('dialog', { name: 'React to Spritey\'s Card 2' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'React to Spritey\'s Card 2' })).toBeNull();
    expect(lens()).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the reader\'s own play says "Your play" and has no React', async () => {
    width(false);
    const w = world();
    const mine = w.play('k2', w.pipe);
    const theirs = w.play('k2', w.spritey);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const own = lens().querySelector<HTMLElement>(`[data-kb-play="${mine}"]`)!;
    const other = lens().querySelector<HTMLElement>(`[data-kb-play="${theirs}"]`)!;
    expect(within(own).getByText('Your play')).toBeInTheDocument();
    expect(within(own).queryByRole('button', { name: 'React' })).toBeNull();
    expect(within(other).queryByText('Your play')).toBeNull();
    expect(within(other).getByRole('button', { name: 'React' })).toBeInTheDocument();
  });

  test('every play of a kind is reachable by Spin thread from its row, and the thread page draws no Go to post', async () => {
    width(false);
    const w = world();
    w.play('k2', w.spritey); w.play('k2', w.gloomba); w.play('k2', w.pipe);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(rows()).toHaveLength(3);
    expect(within(lens()).getAllByRole('button', { name: 'Spin thread' })).toHaveLength(3);
    expect(within(lens()).queryAllByRole('link', { name: 'Go to post' })).toHaveLength(0);
  });

  test('a Lens given a post to lead to draws Go to post on its row; one given none draws no Go to post', async () => {
    width(false);
    await offPageLens('/t/elsewhere?page=1#post-2');
    expect(within(lens()).getByRole('link', { name: 'Go to post' })).toHaveAttribute('href', '/t/elsewhere?page=1#post-2');
    cleanup();
    await offPageLens(null);
    expect(within(lens()).getByRole('button', { name: 'Spin thread' })).toBeInTheDocument();
    expect(within(lens()).queryByRole('link', { name: 'Go to post' })).toBeNull();
  });

  test('every control in a row is the kit\'s skewed tile, as Hold to scrub is: React, Spin thread and Go to post speak one shape', async () => {
    width(false);
    await offPageLens();
    const controls = [...lens().querySelectorAll<HTMLElement>('.kb-lens-row :is(button, a)')];
    expect(controls.map((c) => c.textContent)).toEqual(expect.arrayContaining(['+ React', 'Spin thread', 'Go to post']));
    for (const c of controls) {
      /* React is the meta tile (glass/meta-tile.css), the others the kit's: both skew, both stand their words upright. */
      const meta = c.classList.contains('kb-meta-tile');
      expect(c, c.textContent ?? '').toHaveClass(meta ? 'kb-meta-tile' : 'kb-kit-tile');
      expect(c.querySelector(meta ? ':scope > .kb-meta-tile-in' : ':scope > .kb-kit-tile-label, :scope > .kb-wait-swap > .kb-kit-tile-label'), `${c.textContent}'s words stand upright on the skew`).not.toBeNull();
    }
  });
});

describe('spinning from a play', () => {
  test('Spin thread closes the Lens and opens the spin form named for the play, which spins from the play', async () => {
    width(false);
    const w = world();
    const play = w.play('k2', w.spritey);
    const spin = vi.spyOn(w.fake, 'spin');
    open(w);
    const mark = await markOf(2, 'Card 2');
    await userEvent.click(mark);
    await userEvent.click(within(lens()).getByRole('button', { name: 'Spin thread' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const form = within(await article(2)).getByRole('form', { name: 'Spin a thread from Spritey\'s Card 2' });
    expect(within(form).getByLabelText('Thread title')).toHaveFocus();
    await userEvent.type(within(form).getByLabelText('Thread title'), 'About the ink');
    await userEvent.click(within(form).getByRole('button', { name: 'Spin thread' }));
    await waitFor(() => expect(spin).toHaveBeenCalledWith(play, w.pipe, 'About the ink', '', undefined, undefined, 'general'));
  });

  test('a draft typed for the post survives a switch to a play and back, and each origin keeps its own', async () => {
    width(false);
    const w = world();
    w.play('k2', w.spritey);
    open(w);
    const post = await article(2);
    await userEvent.click(within(post).getByRole('button', { name: 'Spin thread' }));
    const forPost = within(post).getByRole('form', { name: 'Spin a thread from post 2' });
    await userEvent.type(within(forPost).getByLabelText('Thread title'), 'About the post');
    await userEvent.type(within(forPost).getByLabelText('Your opening post (optional)'), 'Words');

    await userEvent.click(await markOf(2, 'Card 2'));
    await userEvent.click(within(lens()).getByRole('button', { name: 'Spin thread' }));
    const forPlay = within(post).getByRole('form', { name: 'Spin a thread from Spritey\'s Card 2' });
    expect(within(forPlay).getByLabelText('Thread title')).toHaveValue('');
    await userEvent.type(within(forPlay).getByLabelText('Thread title'), 'About the play');

    await userEvent.click(within(post).getByRole('button', { name: 'Spin thread', expanded: false }));
    const back = within(post).getByRole('form', { name: 'Spin a thread from post 2' });
    expect(within(back).getByLabelText('Thread title')).toHaveValue('About the post');
    expect(within(back).getByLabelText('Your opening post (optional)')).toHaveValue('Words');

    /* And the play's is there when it is opened again. */
    await userEvent.click(await markOf(2, 'Card 2'));
    await userEvent.click(within(lens()).getByRole('button', { name: 'Spin thread' }));
    expect(within(within(post).getByRole('form', { name: 'Spin a thread from Spritey\'s Card 2' })).getByLabelText('Thread title')).toHaveValue('About the play');
  });
});

describe('a Lens that does not block the page', () => {
  test('it is aria-modal="false" and nothing on the page is inert while it is open', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(lens()).toHaveAttribute('aria-modal', 'false');
    /* Asserted on a post that stays on screen, never by counting across a document whose posts have gone. */
    const post = await article(2);
    expect(post).toBeInTheDocument();
    expect(post.closest('[inert]')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(within(post).getByRole('button', { name: 'Spin thread' })).toBeEnabled();
    await userEvent.click(within(post).getByRole('button', { name: 'Spin thread' }));
    expect(within(post).getByRole('form', { name: /^Spin a thread/u })).toBeInTheDocument();
    expect(lens()).toBeInTheDocument();
  });

  test('it is a sheet under 40em and a dock at the right on a desktop', async () => {
    width(false);
    const w = world();
    w.play('k2');
    const view = open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await act(async () => {});
    expect(lens()).toHaveAttribute('data-kb-lens', 'dock');
    view.unmount();
    width(true);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await act(async () => {});
    expect(lens()).toHaveAttribute('data-kb-lens', 'sheet');
  });

  test('it is a sheet at a tablet\'s width too (up to 64em), where the dock would leave the post too narrow', async () => {
    width(false, true);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    await act(async () => {});
    expect(lens()).toHaveAttribute('data-kb-lens', 'sheet');
  });
});

describe('the tablist', () => {
  test('has a label of its own, distinct from the dialog\'s', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(within(lens()).getByRole('tablist', { name: 'Card kinds' })).toBeInTheDocument();
    expect(lens()).toHaveAccessibleName('Cards on this post');
  });

  test('focus moves to the open tab without scrolling the page', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    const real = HTMLElement.prototype.focus;
    const calls: Array<[Element, unknown]> = [];
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options?: FocusOptions) { calls.push([this, options]); return real.call(this, options); });
    await userEvent.click(mark);
    const onTab = calls.filter(([el]) => el === tab('Card 2'));
    expect(onTab.length).toBeGreaterThan(0);
    expect(onTab[0]![1]).toEqual({ preventScroll: true });
  });
});

describe("the Lens draws its tabs, its All button, its fold and its tiles on the glass's faces", () => {
  test('each tab keeps its tab role and wears a mark-like tile and the lit state, and only the open one has the bar', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const tabs = within(lens()).getAllByRole('tab');
    expect(tabs.length).toBeGreaterThan(0);
    for (const t of tabs) {
      /* A tab is a mark-like tile on the lit state, never a mark (the strip and a takeback find marks by that class) and no longer the glass's tab face. */
      expect(t).toHaveClass('kb-lens-tab', 'kb-meta-tile', 'kb-glass-lit');
      expect(t).not.toHaveClass('kb-mark', 'kb-glass-tab');
      expect(t.querySelector('.kb-glass-tab-bar') !== null).toBe(t.getAttribute('aria-selected') === 'true');
    }
    expect(tab('Card 2').querySelector('.kb-glass-tab-bar')).toHaveAttribute('aria-hidden', 'true');
    expect(within(lens()).getByRole('tablist', { name: 'Card kinds' })).toBeInTheDocument();
  });

  test("the Who fold and a play's actions are lit", async () => {
    width(false);
    const w = world();
    w.play('k2', w.spritey);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(whoButton()).toHaveClass('kb-lens-fold', 'kb-glass-lit');
    /* The play is up now, so Who opens by itself and its row's actions are drawn with no press. */
    expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
    expect(within(lens()).getByRole('button', { name: 'Spin thread' })).toHaveClass('kb-kit-tile', 'kb-glass-lit');
  });

  test('a Go to post link, where the Lens leads somewhere, is a lit tile', async () => {
    width(false);
    await offPageLens('/t/elsewhere?page=1#post-2');
    expect(within(lens()).getByRole('link', { name: 'Go to post' })).toHaveClass('kb-kit-tile', 'kb-glass-lit');
  });
});

describe('Who across tabs', () => {
  test('stays as it was decided when the tab changes, and is decided again by the next Lens', async () => {
    width(false);
    const w = world();
    const a = w.ended('k2');
    const b = w.play('k3');
    open(w);
    await userEvent.click(await markOf(2, 'Card 3'));
    expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
    expect(rows()).toEqual([b]);
    await userEvent.click(tab('Card 2'));
    expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
    expect(rows()).toEqual([]);
    await userEvent.click(tab('Card 3'));
    expect(rows()).toEqual([b]);
    /* A press keeps for that tab alone, across tabs. */
    await userEvent.click(whoButton());
    expect(rows()).toEqual([]);
    await userEvent.click(tab('Card 2'));
    await userEvent.click(whoButton());
    expect(rows()).toEqual([a]);
    await userEvent.click(tab('Card 3'));
    expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(tab('Card 2'));
    expect(rows()).toEqual([a]);
    /* The next Lens decides again: Card 3's play is still up now. */
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await markOf(2, 'Card 3'));
    expect(rows()).toEqual([b]);
  });
});

describe('the Tab order around a Lens drawn at the end of the body', () => {
  test('Tab past its last control goes to the element after the mark, Shift+Tab before its first goes back to the mark, and it stays open', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    await userEvent.click(mark);
    /* The first stop is the open tab and the last is Report to admins, the plain link at the foot of the Lens (the conduct plan, Task 6). */
    expect(tab('Card 2')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(mark).toHaveFocus();
    expect(lens()).toBeInTheDocument();
    reportToAdmins().focus();
    await userEvent.tab();
    expect(within(await article(2)).getByRole('link', { name: 'Permalink to post #2' })).toHaveFocus();
    expect(lens()).toBeInTheDocument();
  });

  test('a control the page hides right after the mark is skipped: Tab lands on the next one that can be seen', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    const link = within(await article(2)).getByRole('link', { name: 'Permalink to post #2' });
    for (const hide of ['display: none', 'visibility: hidden']) {
      const hidden = document.createElement('button');
      hidden.setAttribute('style', hide);
      hidden.textContent = 'hidden';
      mark.closest('header')!.insertBefore(hidden, link);
    }
    await userEvent.click(mark);
    reportToAdmins().focus();
    await userEvent.tab();
    expect(link).toHaveFocus();
  });
});

describe('the Lens follows its mark', () => {
  test('a mark that leaves the strip (it narrows) is replaced as the anchor by the "+N" that now hides its kind, and nothing is measured from a detached node', async () => {
    const listeners = new Set<() => void>();
    const query = { matches: false, media: '(max-width: 40em)', addEventListener: (_: string, l: () => void) => listeners.add(l), removeEventListener: (_: string, l: () => void) => listeners.delete(l), addListener: () => {}, removeListener: () => {} };
    vi.stubGlobal('matchMedia', () => query as unknown as MediaQueryList);
    const w = world();
    for (const k of KEYS) w.play(k);
    open(w);
    const post = await article(2);
    /* Billing is newest first: k6 k5 k4 k3 are drawn on a desktop, and k3 is the last. */
    const mark = await within(post).findByRole('button', { name: /^Card 3, 1 play/u });
    await userEvent.click(mark);
    const measured: Element[] = [];
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { measured.push(this); return real.call(this); });
    query.matches = true;
    await act(async () => { for (const l of [...listeners]) l(); });
    expect(mark.isConnected).toBe(false);
    expect(lens()).toBeInTheDocument();
    measured.length = 0;
    await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise((r) => setTimeout(r, 40)); });
    expect(measured.length).toBeGreaterThan(0);
    expect(measured.filter((el) => !el.isConnected)).toEqual([]);
    expect(measured.some((el) => el.classList.contains('kb-mark-more'))).toBe(true);
  });
});

describe('the first frame of a row', () => {
  test('has the count of threads spun from the play when the page has read it', async () => {
    width(false);
    const w = world();
    const play = w.ended('k2', w.spritey);
    await w.fake.spin(play, w.pipe, 'All about the ink', '');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    /* A synchronous click: nothing but the first frame is drawn when it returns. */
    fireEvent.click(whoButton());
    fireEvent.click(lens().querySelector<HTMLElement>(`[data-kb-play="${play}"] button.kb-lens-compact`)!);
    const row = lens().querySelector<HTMLElement>(`[data-kb-play="${play}"]`)!;
    expect(within(row).getByText('1 thread spun from this play')).toBeInTheDocument();
  });
});

describe('the page\'s one Lens', () => {
  test('leaving the page closes it', () => {
    let grab!: ReturnType<typeof useLensStore>;
    function Probe() { grab = useLensStore(); return null; }
    const view = render(<LensProvider><Probe /></LensProvider>);
    grab.toggle({ owner: 'a', card: 'k1', opener: document.body });
    expect(grab.get()?.card).toBe('k1');
    view.unmount();
    expect(grab.get()).toBeNull();
  });

  test('the window going away closes it, and it stays shut when the window is back', () => {
    let grab!: ReturnType<typeof useLensStore>;
    let setWindow!: (s: WindowState) => void;
    function Probe() { grab = useLensStore(); return null; }
    function Host() {
      const [state, set] = useState<WindowState>('open');
      setWindow = set;
      const value = useMemo(() => ({ state, send: () => {} }), [state]);
      return <WindowCtx.Provider value={value}><LensProvider><Probe /></LensProvider></WindowCtx.Provider>;
    }
    render(<Host />);
    grab.toggle({ owner: 'a', card: 'k1', opener: document.body });
    expect(grab.get()?.card).toBe('k1');
    act(() => setWindow('minimized'));
    expect(grab.get()).toBeNull();
    act(() => setWindow('open'));
    expect(grab.get()).toBeNull();
  });

  test('opening a Lens wakes the strip that owns it and no other', () => {
    const renders = { a: 0, b: 0 };
    let grab!: ReturnType<typeof useLensStore>;
    function Strip({ owner }: { readonly owner: 'a' | 'b' }) {
      const store = useLensStore();
      grab = store;
      useLensFor(store, owner);
      renders[owner]++;
      return null;
    }
    render(<LensProvider><Strip owner="a" /><Strip owner="b" /></LensProvider>);
    const [a0, b0] = [renders.a, renders.b];
    act(() => grab.toggle({ owner: 'a', card: 'k1', opener: document.body }));
    expect([renders.a - a0, renders.b - b0]).toEqual([1, 0]);
    act(() => grab.toggle({ owner: 'b', card: 'k1', opener: document.body }));
    expect([renders.a - a0, renders.b - b0]).toEqual([2, 1]);
    act(() => grab.select('k2'));
    expect([renders.a - a0, renders.b - b0]).toEqual([2, 2]);
  });
});

/** The swap in an action's tile that holds its label and its loader, and says when the wait shows. */
const swapOf = (tile: HTMLElement) => tile.querySelector<HTMLElement>(':scope > .kb-wait-swap')!;

/*
 * As it landed (docs/plans/2026-11-03-effect-history-plan.md, Task 5): a play's moment drawn in the post's body, in a glass frame,
 * one on the page at a time and gone with its Lens. Card 1 stacks, so a moment runs it as live at the moment, from what it had saved then; Card 2 is
 * a takeover that lifts the post, which a moment never replaces.
 */
describe('As it landed', () => {
  const strokes = vi.fn();
  function Washy({ plays, states, still, moment, show, children }: EffectProps) {
    const washed = plays.map((p) => (states[p.id]?.state as { washed?: number } | undefined)?.washed ?? 0);
    useEffect(() => { show({ progress: null, state: `washed ${washed.join(', ')}`, yours: false, controls: [], notes: {} }); }, [show, washed.join()]);
    return <div data-kb-washy={moment ? 'moment' : 'live'} data-kb-still={String(still)} data-kb-washed={washed.join()} onPointerDown={moment ? undefined : strokes}>{children}</div>;
  }
  const Lift = ({ children }: EffectProps) => <div data-kb-lift>{children}</div>;
  const lifted = cards.map((c) => (c.key === 'k1' ? { ...c, Effect: Washy } : c.key === 'k2' ? { ...c, Effect: Lift, takeover: true } : c));

  /* Card 1 lands on post 2 over nothing, is saved at 40%, then the post is edited, Card 2 lifts it, and the wash is finished. */
  async function landed(before?: (w: World) => void, ui: readonly CardUi[] = lifted) {
    width(false);
    const w = world();
    before?.(w);
    const k1 = w.play('k1');
    w.fake.signInAs(w.other);
    const saved = await w.fake.saveEffect(k1, w.spritey, { washed: 0.4 });
    w.fake.clock.advance(60_000);
    const k1b = w.play('k1', w.gloomba, w.second, 2);
    await w.fake.edit(w.second, w.spritey, 'post 2, edited');
    w.play('k2');
    await w.fake.saveEffect(k1, w.spritey, { washed: 1 });
    w.fake.signInAs(w.me);
    expect(saved.ok).toBe(true);
    open(w, ui);
    await userEvent.click(await markOf(2, 'Card 1'));
    return { w, k1, k1b };
  }
  const landedButton = (play: Id) => within(lens().querySelector<HTMLElement>(`[data-kb-play="${play}"]`)!).getByRole('button', { name: 'As it landed' });
  /* The plate (a group) and the moment's own content, which the plate no longer wraps (docs/plans/2026-12-19-moment-plate-plan.md, Task 3). */
  const frame = async () => within(await article(2)).findByRole('group', { name: /^As it landed/u });
  const content = async () => { await frame(); return (await article(2)).querySelector<HTMLElement>('.kb-moment')!; };

  test('draws the moment\'s version in place of the live body, still, inside the takeover\'s lift', async () => {
    const { k1b } = await landed();
    const button = landedButton(k1b);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    const post = await article(2);
    const plate = await frame();
    const box = await content();
    expect(box.closest('[data-kb-lift]')).not.toBeNull();
    /* The words as they read then, and the wash as it was saved then: the first layer at 40%, the second as it landed. */
    expect(within(box).getByText('post 2')).toBeInTheDocument();
    expect(within(post).queryByText('post 2, edited')).toBeNull();
    await waitFor(() => expect(box.querySelector('[data-kb-washy]')).toHaveAttribute('data-kb-washed', '0.4,0'));
    expect(box.querySelector('[data-kb-washy]')).toHaveAttribute('data-kb-washy', 'moment');
    expect(box.querySelector('[data-kb-washy]')).toHaveAttribute('data-kb-still', 'false');
    expect(post.querySelector('[data-kb-washy="live"]')).toBeNull();
    /* The tag, and the card's own words, which are the Lens's now (the moment's view reaches the strip). */
    expect(within(plate).getByText(/^As it landed/u)).toBeInTheDocument();
    expect(plate).toHaveClass('kb-moment-plate');
    expect(box.querySelector('.kb-moment-tag, .kb-moment-list')).toBeNull();
    expect(await within(lens()).findByText('washed 0.4, 0')).toBeInTheDocument();
    /* Pressed again, it is gone. */
    await userEvent.click(button);
    expect(within(await article(2)).queryByRole('group', { name: /^As it landed/u })).toBeNull();
    expect(within(await article(2)).getByText('post 2, edited')).toBeInTheDocument();
  });

  /* An effect whose view says whether it is the live effect or a moment's, with a control of each: what the Lens shows tells which effect said it. */
  const pressed = { live: vi.fn(), moment: vi.fn() };
  function Voiced({ moment, show, children }: EffectProps) {
    const which = moment ? 'moment' : 'live';
    useEffect(() => { show({ progress: null, state: `${which} view`, yours: false, controls: [{ kind: 'press', label: `${which} press`, run: pressed[which] }], notes: {} }); }, [show, which]);
    return <div data-kb-voiced={which}>{children}</div>;
  }
  const voiced = lifted.map((c) => (c.key === 'k1' ? { ...c, Effect: Voiced } : c));

  test('over a post the open Lens shows the moment effect\'s view and its controls work; after Back to now the live effect\'s view is back', async () => {
    const { k1b } = await landed(undefined, voiced);
    expect(await within(lens()).findByText('live view')).toBeInTheDocument();
    await userEvent.click(landedButton(k1b));
    await frame();
    expect(await within(lens()).findByText('moment view')).toBeInTheDocument();
    expect(within(lens()).queryByText('live view')).toBeNull();
    await userEvent.click(within(lens()).getByRole('button', { name: 'moment press' }));
    expect(pressed.moment).toHaveBeenCalledTimes(1);
    expect(pressed.live).not.toHaveBeenCalled();
    await userEvent.click(within(await frame()).getByRole('button', { name: 'Back to now' }));
    expect(await within(lens()).findByText('live view')).toBeInTheDocument();
    expect(within(lens()).queryByText('moment view')).toBeNull();
    await userEvent.click(within(lens()).getByRole('button', { name: 'live press' }));
    expect(pressed.live).toHaveBeenCalledTimes(1);
  });

  test('a play whose time is up still shows the moment effect\'s view and its control in As it landed; Back to now says Ended', async () => {
    width(false);
    const w = world();
    const k1 = w.fake.seed.card(w.spritey, w.second, 'k1', { message: 'k1 timed', ends: new Date(w.fake.clock.now() + 3_600_000).toISOString() });
    w.fake.clock.advance(2 * 3_600_000);
    pressed.moment.mockClear();
    open(w, voiced);
    const mark = await markOf(2, 'Card 1');
    expect(mark).toHaveAttribute('data-kb-spent', 'true');
    await userEvent.click(mark);
    expect(within(lens()).queryByText('live view')).toBeNull();
    expect(within(lens()).queryByRole('button', { name: 'live press' })).toBeNull();
    await unfold(k1);
    await userEvent.click(landedButton(k1));
    await frame();
    /* The moment draws the play as it stood, so it is not over there: its view, its control. */
    expect(await within(lens()).findByText('moment view')).toBeInTheDocument();
    expect(within(lens()).queryByText('Ended')).toBeNull();
    expect(mark).not.toHaveAttribute('data-kb-spent');
    await userEvent.click(within(lens()).getByRole('button', { name: 'moment press' }));
    expect(pressed.moment).toHaveBeenCalledTimes(1);
    await userEvent.click(within(await frame()).getByRole('button', { name: 'Back to now' }));
    await waitFor(() => expect(within(lens()).queryByText('moment view')).toBeNull());
    expect(mark).toHaveAttribute('data-kb-spent', 'true');
    expect(within(lens()).getByText('Ended')).toBeInTheDocument();
    expect(within(lens()).queryByRole('button', { name: 'moment press' })).toBeNull();
  });

  test("after Reset the Lens still shows the moment's view and its control still works, the live view absent; Back to now brings the live view back", async () => {
    const { k1b } = await landed(undefined, voiced);
    await userEvent.click(landedButton(k1b));
    const plate = await frame();
    const box = await content();
    expect(await within(lens()).findByText('moment view')).toBeInTheDocument();
    pressed.moment.mockClear();
    await userEvent.click(within(plate).getByRole('button', { name: 'Reset' }));
    await waitFor(async () => expect((await content()).querySelector('[data-kb-voiced]')).toHaveAttribute('data-kb-voiced', 'moment'));
    expect(await within(lens()).findByText('moment view')).toBeInTheDocument();
    expect(within(lens()).queryByText('live view')).toBeNull();
    await userEvent.click(within(lens()).getByRole('button', { name: 'moment press' }));
    expect(pressed.moment).toHaveBeenCalledTimes(1);
    await userEvent.click(within(await frame()).getByRole('button', { name: 'Back to now' }));
    expect(await within(lens()).findByText('live view')).toBeInTheDocument();
    expect(within(lens()).queryByText('moment view')).toBeNull();
  });

  test('a moment taken before Card 2 names nothing of it, and one taken over Card 1 lists what else was there', async () => {
    const { k1 } = await landed();
    await userEvent.click(landedButton(k1));
    const plate = await frame();
    const box = await content();
    expect(within(plate).queryByText(/Also on the post then/u)).toBeNull();
    expect(lens().querySelector('.kb-lens-then')).toBeNull();
    await waitFor(() => expect(box.querySelector('[data-kb-washy]')).toHaveAttribute('data-kb-washed', '0'));
  });

  /* The moment's own lines stand in the play's row under its pressed As it landed (docs/plans/2026-12-19-moment-plate-plan.md, Task 3), where the plate leaves them to the Lens. */
  const thenLines = (play: Id) => [...lens().querySelectorAll(`[data-kb-play="${play}"] .kb-lens-then .kb-lens-note`)].map((p) => p.textContent);

  test('under the pressed tile the row says what else was on the post then, and nothing before it is pressed', async () => {
    const { k1b } = await landed((w) => { w.play('k3'); });
    expect(thenLines(k1b)).toEqual([]);
    await userEvent.click(landedButton(k1b));
    await frame();
    expect(thenLines(k1b)).toEqual(['Also on the post then: Card 3']);
    expect(lens().querySelectorAll('.kb-lens-then')).toHaveLength(1);
    /* It spans the row's foot: the foot's last item, after the buttons, so Return to present, Take back and Go to post keep their line. */
    const foot = lens().querySelector(`[data-kb-play="${k1b}"] .kb-lens-row-foot`)!;
    expect(foot.lastElementChild).toBe(lens().querySelector('.kb-lens-then'));
    expect(lens().textContent).not.toMatch(/Nothing you do to this post is saved/u);
    await userEvent.click(landedButton(k1b));
    expect(lens().querySelector('.kb-lens-then')).toBeNull();
  });

  test('a moment with nothing else to say draws no lines and no box', async () => {
    const { k1 } = await landed();
    await userEvent.click(landedButton(k1));
    await frame();
    expect(lens().querySelector('.kb-lens-then')).toBeNull();
  });

  test("a moment that was not recorded says that what else was on the post then wasn't", async () => {
    const { w, k1b } = await landed((x) => { x.play('k3'); });
    const real = w.fake.playMoment.bind(w.fake);
    vi.spyOn(w.fake, 'playMoment').mockImplementation(async (id) => { const m = await real(id); return m === null ? m : { ...m, recorded: false }; });
    await userEvent.click(landedButton(k1b));
    await frame();
    expect(thenLines(k1b)).toEqual(['Also on the post then: Card 3', "What else was on the post then wasn't recorded."]);
  });

  test('what became of the play itself is its own line, and ends with one full stop', async () => {
    const { w, k1b } = await landed();
    const real = w.fake.playMoment.bind(w.fake);
    vi.spyOn(w.fake, 'playMoment').mockImplementation(async (id) => {
      const m = await real(id);
      if (m === null) return m;
      const [first, ...rest] = m.layers;
      const caught = { ...first!, act: { ...first!.act, payload: { ...first!.act.payload, caught: 'set-1' }, currentPayload: { ...first!.act.payload, caught: 'set-1' } } };
      const spring = { act: { ...first!.act, id: 'spring-1', kind: 'spring' as const, payload: { card: 'k3', trigger: 'cast', outcome: { do: 'nullify' }, set: 'set-1', by: first!.act.id, caught: first!.act.id }, currentPayload: {} }, state: null };
      return { ...m, layers: [caught, ...rest, spring] };
    });
    await userEvent.click(landedButton(k1b));
    await frame();
    const own = thenLines(k1b);
    expect(own).toEqual(['Caught by Card 3.']);
    expect(own[0]!.match(/\./gu)).toHaveLength(1);
  });

  test('two cards on the post then are named in one line, joined by a comma', async () => {
    const { k1b } = await landed((w) => { w.play('k3'); w.fake.seed.set(w.spritey, w.second, 'k2', { at: w.fake.clock.now() }); });
    await userEvent.click(landedButton(k1b));
    await frame();
    const lines = thenLines(k1b);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Also on the post then: (Card 3, a card set face down|a card set face down, Card 3)$/u);
  });

  test('a card set face down is named as one, and nothing of its card is read', async () => {
    const { k1b } = await landed((w) => { w.fake.seed.set(w.spritey, w.second, 'k2', { at: w.fake.clock.now() }); });
    await userEvent.click(landedButton(k1b));
    await frame();
    expect(thenLines(k1b)).toEqual(['Also on the post then: a card set face down']);
    expect(lens().querySelector('.kb-lens-then')!.textContent).not.toMatch(/Card 2/u);
  });

  test('Esc, the ×, another post\'s Lens and Back to now each bring the live body back', async () => {
    const { k1b } = await landed((w) => { w.play('k3', w.spritey, w.third); });
    const back = async () => {
      await userEvent.click(await markOf(2, 'Card 1'));
      if (whoButton().getAttribute('aria-expanded') === 'false') await userEvent.click(whoButton());
      await userEvent.click(landedButton(k1b));
      await frame();
    };
    const live = async () => waitFor(async () => {
      expect(within(await article(2)).queryByRole('group', { name: /^As it landed/u })).toBeNull();
      expect(within(await article(2)).getByText('post 2, edited')).toBeInTheDocument();
    });
    await userEvent.click(landedButton(k1b));
    await frame();
    await userEvent.keyboard('{Escape}');
    await live();
    await back();
    await userEvent.click(within(lens()).getByRole('button', { name: 'Close' }));
    await live();
    await back();
    await userEvent.click(await markOf(3, 'Card 3'));
    await live();
    await userEvent.click(within(lens()).getByRole('button', { name: 'Close' }));
    await back();
    await userEvent.click(within(await frame()).getByRole('button', { name: 'Back to now' }));
    await live();
    expect(lens()).toBeInTheDocument();
  });

  test('while a moment shows, the marks stay pressable and no stroke reaches the live effect', async () => {
    const { k1b } = await landed();
    await userEvent.click(landedButton(k1b));
    await frame();
    const box = await content();
    fireEvent.pointerDown(box.querySelector('[data-kb-washy]')!);
    fireEvent.pointerDown(within(box).getByText('post 2'));
    expect(strokes).not.toHaveBeenCalled();
    const mark = await markOf(2, 'Card 2');
    await userEvent.click(mark);
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
  });

  test('As it landed is a busy button while the moment is read, shows the moment whole once it lands, and "Loading the moment" is gone', async () => {
    const { w, k1b } = await landed();
    let release!: () => void;
    const real = w.fake.playMoment.bind(w.fake);
    vi.spyOn(w.fake, 'playMoment').mockImplementationOnce((id) => new Promise((resolve) => { release = () => resolve(real(id)); }));
    await userEvent.click(landedButton(k1b));
    expect(landedButton(k1b)).toHaveAttribute('aria-busy', 'true');
    expect(swapOf(landedButton(k1b))).not.toHaveAttribute('data-kb-waiting');
    await waitFor(() => expect(swapOf(landedButton(k1b))).toHaveAttribute('data-kb-waiting', ''));
    expect(landedButton(k1b)).toHaveAccessibleName('As it landed');
    expect(within(await article(2)).queryByRole('group', { name: /^As it landed/u })).toBeNull();
    expect(screen.queryByText('Loading the moment…')).toBeNull();
    await act(async () => { release(); });
    const plate = await frame();
    const box = await content();
    expect(box.querySelector('[aria-busy="true"]')).toBeNull();
    expect(plate.querySelector('[aria-busy="true"]')).toBeNull();
    expect(within(box).queryByText(/Loading/u)).toBeNull();
    expect(landedButton(k1b)).not.toHaveAttribute('aria-busy');
    expect(swapOf(landedButton(k1b))).not.toHaveAttribute('data-kb-waiting');
  });

  test('As it landed holds its label and its loader in one stack, at rest and busy alike, with no text beside the loader', async () => {
    const { w, k1b } = await landed();
    vi.spyOn(w.fake, 'playMoment').mockImplementationOnce(() => new Promise(() => {}));
    expect(stackOf(swapOf(landedButton(k1b)))).toEqual(['kb-kit-tile-label', 'kb-spinner']);
    await userEvent.click(landedButton(k1b));
    expect(landedButton(k1b)).toHaveAttribute('aria-busy', 'true');
    expect(stackOf(swapOf(landedButton(k1b)))).toEqual(['kb-kit-tile-label', 'kb-spinner']);
  });

  test('a moment that does not load shows nothing in the post and says so plainly under the button, which is pressed again to ask again', async () => {
    const { w, k1b } = await landed();
    const read = vi.spyOn(w.fake, 'playMoment').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(landedButton(k1b));
    expect(await within(lens()).findByText('That didn\u2019t load. Try again.')).toBeInTheDocument();
    expect(within(await article(2)).queryByRole('group', { name: /^As it landed/u })).toBeNull();
    expect(landedButton(k1b)).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(landedButton(k1b));
    await frame();
    expect(await within(await content()).findByText('post 2')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(2);
    /* The note clears in its own state update, which can land after the frame shows. */
    await waitFor(() => expect(within(lens()).queryByText('That didn\u2019t load. Try again.')).toBeNull());
  });

  test('a moment whose read never answers ends at 20 seconds, and the next press asks for it again', async () => {
    const { w, k1b } = await landed();
    const read = vi.spyOn(w.fake, 'playMoment').mockImplementationOnce(() => new Promise(() => {}));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(landedButton(k1b));
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS); });
    expect(within(lens()).getByRole('alert')).toHaveTextContent('That didn\u2019t load. Try again.');
    expect(landedButton(k1b)).not.toHaveAttribute('aria-busy');
    vi.useRealTimers();
    await userEvent.click(landedButton(k1b));
    expect(read).toHaveBeenCalledTimes(2);
    await frame();
  });

  test('Back to now gives focus back to the play\'s As it landed', async () => {
    const { k1b } = await landed();
    await userEvent.click(landedButton(k1b));
    const box = await frame();
    await userEvent.click(within(box).getByRole('button', { name: 'Back to now' }));
    expect(within(await article(2)).queryByRole('group', { name: /^As it landed/u })).toBeNull();
    await waitFor(() => expect(landedButton(k1b)).toHaveFocus());
    expect(landedButton(k1b)).toHaveAttribute('aria-pressed', 'false');
  });

  test('a read on its way is not sent again, and its answer is kept though the moment was hidden meanwhile', async () => {
    const { w, k1b } = await landed();
    let answer: (m: Awaited<ReturnType<typeof w.fake.playMoment>>) => void = () => {};
    const real = w.fake.playMoment.bind(w.fake);
    const read = vi.spyOn(w.fake, 'playMoment').mockImplementationOnce((id) => new Promise((resolve) => { answer = resolve; void real(id); }));
    await userEvent.click(landedButton(k1b));
    await userEvent.click(landedButton(k1b));
    await userEvent.click(landedButton(k1b));
    await act(async () => { answer(await real(k1b)); });
    await frame();
    expect(await within(await content()).findByText('post 2')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
  });

  test('a moment is read once for the page, however often it is shown', async () => {
    const { w, k1b } = await landed();
    const read = vi.spyOn(w.fake, 'playMoment');
    await userEvent.click(landedButton(k1b));
    await frame();
    await userEvent.click(landedButton(k1b));
    await userEvent.click(landedButton(k1b));
    await frame();
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('plays shown as they stood (then)', () => {
  /* A play an ORIGIN box draws in its moment, ended by an admin since: the moment still draws its effect, so its mark and Lens say the effect's view, not the play's end now. */
  const stood = vi.fn();
  function strip(then: ReadonlySet<Id> | undefined) {
    const w = world();
    const plays = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    plays.add([
      { ...base, id: 'then-play', kind: 'card', payload: { card: 'k2' }, currentPayload: { card: 'k2' } },
      { ...base, id: 'then-end', kind: 'card_end', targetActId: 'then-play', payload: { why: 'reversed', by: 'admin' }, currentPayload: {} },
    ]);
    plays.setBilling(w.second, ['then-play']);
    plays.setView(w.second, 'k2', { progress: null, state: 'then view', yours: false, controls: [{ kind: 'press', label: 'then press', run: stood }], notes: {} });
    function Strip() {
      return <PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} {...(then ? { then } : {})} />;
    }
    renderIn(w.fake, <LensProvider><Strip /></LensProvider>, { path: '/', instance, cards });
  }

  test('a play in then, ended since, keeps its mark, its view and its controls', async () => {
    width(false);
    strip(new Set(['then-play']));
    const mark = await screen.findByRole('button', { name: /^Card 2, 1 play/u });
    expect(mark).toHaveAccessibleName(/then view/u);
    await userEvent.click(mark);
    expect(await within(lens()).findByText('then view')).toBeInTheDocument();
    await userEvent.click(within(lens()).getByRole('button', { name: 'then press' }));
    expect(stood).toHaveBeenCalledTimes(1);
  });

  test('only an end can come after a moment: a play in then that never took (untaken) stays untaken', () => {
    const play = (id: string, extra: object) => ({ id, card: 'k2', layer: 1, caster: 'c', message: '', config: {}, playedAt: '2026-10-01T00:00:00Z', post: 'p', ...extra });
    const plays = [play('ended', { reversed: true }), play('never', { untaken: true })] as never[];
    const out = asThen(plays, new Set(['ended', 'never']));
    expect(out.map((p) => [p.id, p.reversed ?? false, p.untaken ?? false])).toEqual([['ended', false, false], ['never', false, true]]);
    expect(asThen(plays, new Set(['never']))).toBe(plays);
  });

  test('a play in then whose end has passed since says it ended, and when (#2549)', async () => {
    width(false);
    const w = world();
    w.fake.clock.advance(60_000);
    const ended = new Date(w.fake.clock.now() - 3_600_000).toISOString();
    const plays = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    plays.add([{ ...base, id: 'then-timed', kind: 'card', payload: { card: 'k2', ends: ended }, currentPayload: { card: 'k2', ends: ended } }]);
    plays.setBilling(w.second, ['then-timed']);
    const then = new Set(['then-timed']);
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} then={then} /></LensProvider>, { path: '/', instance, cards });
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    expect(lens().querySelector('.kb-lens-ends')!.textContent).toBe(`Ended ${dayAndTime(ended)}`);
  });

  test("the same play, not in then, is ended: its effect's view is not said", async () => {
    width(false);
    strip(undefined);
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    expect(within(lens()).queryByText('then view')).toBeNull();
  });
});

/* A Move that got past a ward says so in its row, from its own public payload: the card it was played on, and the Ward it got past where there was one. */
describe('a play that was played on a Cheap Shot', () => {
  function strip(pierce: Record<string, unknown> | undefined) {
    const w = world();
    const plays = createPlays();
    const base = { character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null } as const;
    const payload = { card: 'k2', ...(pierce ? { pierce } : {}) };
    plays.add([{ ...base, id: 'pierced', kind: 'card', payload, currentPayload: payload }]);
    plays.setBilling(w.second, ['pierced']);
    renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to="/post" nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} moments={false} onSpin={() => {}} /></LensProvider>, { path: '/', instance, cards });
  }
  test('says the card it was played on, and the Ward it got past', async () => {
    width(false);
    strip({ by: 'cs', card: 'k3', ward: 'k4' });
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    expect(within(lens()).getByText('Played on a Card 3, past Card 4')).toBeInTheDocument();
  });
  test('says the card alone where there was no Ward, and nothing for a play with no pierce', async () => {
    width(false);
    strip({ by: 'cs', card: 'k3' });
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    expect(within(lens()).getByText('Played on a Card 3')).toBeInTheDocument();
    cleanup();
    strip(undefined);
    await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
    expect(within(lens()).queryByText(/Played on a/u)).toBeNull();
  });
});

/*
 * The Lens's frame, tabs and buttons (backfill-boards plan, Task 10; boards 28 and 29): the open tab in the card's ink with the glass's bar and the others
 * the plain tab face, one row of tabs that scrolls with the open one kept in view and a fade where more wait, a foot that fades only while more lies
 * below, and a play's actions as one grid. What a browser measures (the dock, the sheet, the last control above the HUD) is
 * e2e/lens-frame.spec.ts's.
 */
describe('the tabs', () => {
  test('the open tab is filled with the soft step of its ink over the field (an open mark\'s is 22%), and the others are the mark\'s tile and its own border and fill', () => {
    const open = ruleOf('.kb-lens-tab[aria-selected="true"]');
    expect(open).toMatch(/background:\s*color-mix\(in srgb, var\(--kb-mark-ink, var\(--kb-mark-line\)\) var\(--kb-glass-strength-soft\), var\(--kb-glass-field\)\)/u);
    const rest = ruleOf('.kb-lens-tab.kb-meta-tile');
    expect(rest).not.toMatch(/background|border/u);
    expect(rest).toMatch(/height:\s*44px/u);
    expect(rest).toMatch(/min-width:\s*52px/u);
  });

  test('the open All button keeps the card\'s ink on the lit tint (the open tab\'s is held in the test above)', () => {
    expect(ruleOf('.kb-lens-all[aria-expanded="true"]')).toMatch(/color:\s*var\(--kb-glass-sweet\)/u);
  });

  test('the open tab says it is open, the other does not, and it moves with the choice', async () => {
    width(false);
    const w = world();
    w.play('k1'); w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Card 1')).toHaveAttribute('aria-selected', 'false');
    await userEvent.click(tab('Card 1'));
    expect(tab('Card 1')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'false');
  });

  test('the open tab is scrolled into view when the Lens opens and when another tab is chosen', async () => {
    width(false);
    const w = world();
    w.play('k1'); w.play('k2');
    open(w);
    const into = vi.mocked(Element.prototype.scrollIntoView);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(into.mock.instances).toContain(tab('Card 2'));
    expect(into).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'center' });
    into.mockClear();
    await userEvent.click(tab('Card 1'));
    expect(into.mock.instances).toEqual([tab('Card 1')]);
  });

  test('the strip says where more wait: none while they all fit, then at the end, at both ends, at the start', async () => {
    expect(fadeOf({ scrollLeft: 0, clientWidth: 400, scrollWidth: 400 })).toBe('none');
    expect(fadeOf({ scrollLeft: 0, clientWidth: 330, scrollWidth: 700 })).toBe('end');
    expect(fadeOf({ scrollLeft: 120, clientWidth: 330, scrollWidth: 700 })).toBe('both');
    expect(fadeOf({ scrollLeft: 370, clientWidth: 330, scrollWidth: 700 })).toBe('start');
    width(false);
    const w = world();
    w.play('k1'); w.play('k2'); w.play('k3');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const row = within(lens()).getByRole('tablist');
    const strip = row.parentElement!;
    /* A scroller jsdom does not lay out: its measures are given, and a scroll event reads them. */
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    row.scrollLeft = 0;
    fireEvent.scroll(row);
    expect(strip).toHaveAttribute('data-kb-fade', 'end');
    row.scrollLeft = 150;
    fireEvent.scroll(row);
    expect(strip).toHaveAttribute('data-kb-fade', 'both');
  });

  test('showAll: the row overflows when its content is over the width it would have with All gone, so All holds no more than it frees', () => {
    /* All is gone: the row's own width. */
    expect(showAll({ clientWidth: 400, scrollWidth: 400 }, 0)).toBe(false);
    expect(showAll({ clientWidth: 330, scrollWidth: 700 }, 0)).toBe(true);
    /* All is drawn and has narrowed the row by 90: tabs that fit in 400 without it are not an overflow. */
    expect(showAll({ clientWidth: 310, scrollWidth: 400 }, 90)).toBe(false);
    expect(showAll({ clientWidth: 310, scrollWidth: 401 }, 90)).toBe(true);
  });
});

describe('the foot', () => {
  test('it fades only while scrollTop + clientHeight < scrollHeight', async () => {
    expect(moreBelow({ scrollTop: 0, clientHeight: 500, scrollHeight: 900 })).toBe(true);
    expect(moreBelow({ scrollTop: 399, clientHeight: 500, scrollHeight: 900 })).toBe(true);
    expect(moreBelow({ scrollTop: 400, clientHeight: 500, scrollHeight: 900 })).toBe(false);
    expect(moreBelow({ scrollTop: 0, clientHeight: 500, scrollHeight: 500 })).toBe(false);
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const body = within(lens()).getByRole('tabpanel');
    Object.defineProperty(body, 'clientHeight', { configurable: true, value: 500 });
    Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 900 });
    body.scrollTop = 0;
    fireEvent.scroll(body);
    expect(lens()).toHaveAttribute('data-kb-more', 'true');
    body.scrollTop = 400;
    fireEvent.scroll(body);
    expect(lens()).toHaveAttribute('data-kb-more', 'false');
    expect(lens().querySelector('.kb-lens-fade')).not.toBeNull();
  });

  test('the fade follows the body\'s content: a row added after the Lens opened makes it more, without a scroll', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const body = within(lens()).getByRole('tabpanel');
    Object.defineProperty(body, 'clientHeight', { configurable: true, value: 500 });
    Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 500, writable: true });
    fireEvent.scroll(body);
    expect(lens()).toHaveAttribute('data-kb-more', 'false');
    /* A live play adds a row; the body is taller, and nothing scrolled. */
    (body as unknown as { scrollHeight: number }).scrollHeight = 900;
    await act(async () => { body.append(document.createElement('div')); });
    await waitFor(() => expect(lens()).toHaveAttribute('data-kb-more', 'true'));
  });

  test('the fade is shown by the panel\'s own state and takes no pointer', () => {
    expect(ruleOf('.kb-lens-fade')).toMatch(/display:\s*none/u);
    expect(ruleOf('.kb-lens-fade')).toMatch(/pointer-events:\s*none/u);
    expect(ruleOf(".kb-lens[data-kb-more='true'] > .kb-lens-fade")).toMatch(/display:\s*block/u);
  });
});

describe('the head', () => {
  test('it fades only once the body is scrolled off its top, and not at an offset of 0', async () => {
    expect(scrolledPast({ scrollTop: 0 })).toBe(false);
    /* A fractional offset (zoom) that rounds to the top is the top. */
    expect(scrolledPast({ scrollTop: 0.4 })).toBe(false);
    expect(scrolledPast({ scrollTop: 1 })).toBe(true);
    expect(scrolledPast({ scrollTop: 400 })).toBe(true);
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const body = within(lens()).getByRole('tabpanel');
    Object.defineProperty(body, 'clientHeight', { configurable: true, value: 500 });
    Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 900 });
    body.scrollTop = 0;
    fireEvent.scroll(body);
    expect(lens()).toHaveAttribute('data-kb-above', 'false');
    body.scrollTop = 120;
    fireEvent.scroll(body);
    expect(lens()).toHaveAttribute('data-kb-above', 'true');
    body.scrollTop = 0;
    fireEvent.scroll(body);
    expect(lens()).toHaveAttribute('data-kb-above', 'false');
    /* It stands in the body, at its top edge, out of what a reader hears. */
    const head = body.querySelector('.kb-lens-fade-top');
    expect(head).not.toBeNull();
    expect(head).toHaveAttribute('aria-hidden', 'true');
  });

  test('it eases in and out by the panel\'s own state, at once under reduced motion, takes no pointer, and stays at the body\'s top', () => {
    const rule = ruleOf('.kb-lens-fade-top');
    expect(rule).toMatch(/position:\s*sticky/u);
    expect(rule).toMatch(/top:\s*0/u);
    expect(rule).toMatch(/opacity:\s*0/u);
    expect(rule).toMatch(/pointer-events:\s*none/u);
    expect(rule).toMatch(/transition:\s*opacity/u);
    expect(ruleOf(".kb-lens[data-kb-above='true'] .kb-lens-fade-top")).toMatch(/opacity:\s*1/u);
    expect(ruleOf(":root[data-kb-motion='reduce'] .kb-lens-fade-top")).toMatch(/transition:\s*none/u);
  });

  test('the bar takes the ground the fade starts from while the body is scrolled, so no band of it shows under the bar\'s smoke', () => {
    const at = ruleOf("  .kb-lens[data-kb-above='true'] > .kb-glass-dialog-bar::before".trim());
    expect(at).toMatch(/opacity:\s*1/u);
    /* The fade is its foot here: the stuck bar's own foot and rule are not drawn over it. */
    const base = ruleOf('.kb-lens > .kb-glass-dialog-bar::before');
    expect(base).toMatch(/inset:\s*0/u);
    expect(base).toMatch(/border-bottom:\s*0/u);
  });
});

describe('the post the Lens keeps whole', () => {
  test('a Lens opened from an Origin keeps the whole origin in view, as it does an article', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    const mark = await markOf(2, 'Card 2');
    /* The mark's nearest origin: the element that is measured to be kept beside the Lens. */
    const origin = mark.parentElement!;
    origin.classList.add('kb-origin');
    const measured = vi.spyOn(origin, 'getBoundingClientRect');
    await userEvent.click(mark);
    await act(async () => {});
    expect(measured, 'the origin is the post kept in view').toHaveBeenCalled();
  });
});

describe('the buttons, odd and even', () => {
  test('every tile in a foot takes one cell of its two equal columns: an odd last one is not stretched across the row', async () => {
    width(false);
    const w = world();
    w.play('k2', w.spritey);
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    const foot = lens().querySelector<HTMLElement>('.kb-lens-row-foot')!;
    const tiles = [...foot.querySelectorAll<HTMLElement>('.kb-react-button, .kb-kit-tile')];
    /* On the thread page: React, Spin thread and As it landed (no Go to post). */
    expect(tiles).toHaveLength(3);
    expect(tiles.filter((t) => t.hasAttribute('data-kb-span'))).toHaveLength(0);
    expect(ruleOf('.kb-lens-row-foot')).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/u);
    expect(() => ruleOf('.kb-lens-row-foot [data-kb-span]')).toThrow();
  });
});

describe('the buttons', () => {
  test('a play\'s four actions off the thread page are one grid of two by two, React, Spin thread, As it landed, Go to post, every one a tile', async () => {
    width(false);
    await offPageLens();
    const foot = lens().querySelector<HTMLElement>('.kb-lens-row-foot')!;
    const tiles = [...foot.querySelectorAll<HTMLElement>('.kb-react-button, .kb-kit-tile')];
    expect(tiles.map((t) => t.textContent?.trim())).toEqual(['+ React', 'Spin thread', 'As it landed', 'Go to post']);
    const grid = ruleOf('.kb-lens-row-foot');
    expect(grid).toMatch(/display:\s*grid/u);
    expect(grid).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/u);
    /* The wrappers around the tiles take no box, so each tile is a cell of the grid. */
    expect(ruleOf('.kb-lens-row-foot .kb-reactions')).toMatch(/display:\s*contents/u);
    expect(ruleOf('.kb-lens-actions')).toMatch(/display:\s*contents/u);
    /* The React meta tile (36px) stands as tall as the kit tiles (44px), and the reaction tiles keep a line of their own over the grid. */
    expect(ruleOf('.kb-lens-row-foot .kb-react-button')).toMatch(/min-height:\s*44px/u);
    expect(ruleOf('.kb-lens-row-foot .kb-reaction-list')).toMatch(/grid-column:\s*1\s*\/\s*-1/u);
  });
});

/* A play whose first generation failed was refunded and is over (0149): the Lens says so in plain words and offers an admin no End this card, since there is nothing to end. */
describe('a play that did not take', () => {
  const writing = { ...instance.cards[1]!, key: 'kw', name: 'Card W', stack: 3, writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
  const own = { ...instance, cards: [...instance.cards, writing] };
  const ui = [...cards, cardUi('kw')];
  function writingWorld() {
    const fake = buildWorld(undefined, own);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.signInAs(me);
    const play = () => { fake.clock.advance(60_000); return fake.seed.card(spritey, second, 'kw', { message: '' }); };
    return { fake, me, thread, second, play };
  }
  const drawn = (w: { fake: Fake; thread: Id }) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: own, cards: ui });
  const openW = async () => { await userEvent.click(await within(await article(2)).findByRole('button', { name: /^Card W, \d plays?/u })); };
  const row = (id: Id) => lens().querySelector<HTMLElement>(`[data-kb-play="${id}"]`)!;

  test('reads "Didn\'t take" as the state and in its row, says its text never arrived, and offers an admin no End this card, while a live play beside it does', async () => {
    width(false);
    const w = writingWorld();
    w.fake.seed.admin(w.me);
    const live = w.play();
    const lost = w.play();
    w.fake.seed.text(lost, w.second, { failed: true }, { quiet: true });
    drawn(w);
    await openW();
    /* The folded row says it on its second line; opened, the full row carries the reactions and no End. */
    expect(within(row(lost)).getByText("Didn't take. Its text never arrived, so it is not in effect on this post.")).toBeInTheDocument();
    await unfold(lost, true);
    expect(within(row(lost)).queryByRole('button', { name: 'End this card' })).toBeNull();
    expect(within(row(live)).getByRole('button', { name: 'End this card' })).toBeInTheDocument();
    expect(within(row(live)).queryByText(/Didn't take/u)).toBeNull();
    /* It stays an Act the room can react to. */
    expect(within(row(lost)).getByRole('button', { name: /react/iu })).toBeInTheDocument();
    /* Nothing says an admin did anything (the Report to admins button at the foot is a button, and says nothing of this play). */
    expect(within(lens()).queryByText(/admin/iu, { ignore: 'button' })).toBeNull();
  });

  test('its effect is not drawn: the card\'s effect is given the plays that took alone', async () => {
    width(false);
    const w = writingWorld();
    const lost = w.play();
    w.play();
    w.fake.seed.text(lost, w.second, { failed: true }, { quiet: true });
    const Count = ({ plays, children }: EffectProps) => <><span data-testid="effect-plays">{plays.length}</span>{children}</>;
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: own, cards: [...cards, cardUi('kw', { Effect: Count })] });
    expect((await screen.findByTestId('effect-plays')).textContent).toBe('1');
  });

  test('a kind whose plays all did not take reads "Didn\'t take" as its state', async () => {
    width(false);
    const w = writingWorld();
    w.fake.seed.admin(w.me);
    const lost = w.play();
    w.fake.seed.text(lost, w.second, { failed: true }, { quiet: true });
    drawn(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /^Card W, 1 play/u }));
    expect(within(lens()).getByText("Didn't take", { selector: '.kb-lens-line' })).toBeInTheDocument();
    expect(within(lens()).queryByRole('button', { name: 'End this card' })).toBeNull();
  });
});

describe('taking a back back', () => {
  const takeButton = () => within(lens()).queryByRole('button', { name: 'Take back' });
  const openBack = async (seq: number) => {
    await userEvent.click(await within(await article(seq)).findByRole('button', { name: /^A card set face down/u }));
  };
  const mine = () => {
    const w = world();
    const post = w.fake.seed.post(w.thread, w.pipe, 'my own post');
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.pipe, post, 'k2', { at: w.fake.clock.now() });
    return w;
  };

  test('is offered on the setter\'s own live back, with its words, and nowhere else', async () => {
    width(false);
    const w = mine();
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.spritey, w.second, 'k3', { at: w.fake.clock.now() });
    open(w);
    await openBack(4);
    expect(takeButton()).not.toBeNull();
    expect(within(lens()).getByText('Take this card back into your hand. The card back leaves the post.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await openBack(2);
    expect(takeButton()).toBeNull();
  });

  test('follows the end the server stored: a back set ten days ago whose end is twenty days off is live, can be taken back and says when it ends', async () => {
    width(false);
    const w = world();
    const post = w.fake.seed.post(w.thread, w.pipe, 'my own post');
    /* The screen's setLasts is seven days: ten days on, a back worked out from it would be over. */
    w.fake.seed.set(w.pipe, post, 'k2', { at: w.fake.clock.now() - 10 * 86_400_000, endsAt: w.fake.clock.now() + 20 * 86_400_000 });
    const [set] = (await w.fake.postPlays([post])).plays;
    open(w);
    await openBack(4);
    expect(takeButton()).not.toBeNull();
    expect(lens().querySelector('.kb-lens-ends')!.textContent).toBe(`${endsWords(set!.endsAt!, w.fake.clock.now())}, unless it springs first.`);
  });

  test('a back whose stored end has passed is gone and cannot be taken back, though the setting would still give it days', async () => {
    width(false);
    const w = world();
    const post = w.fake.seed.post(w.thread, w.pipe, 'my own post');
    w.fake.seed.set(w.pipe, post, 'k2', { at: w.fake.clock.now() - 86_400_000, endsAt: w.fake.clock.now() - 3_600_000 });
    open(w);
    await article(4);
    expect(within(await article(4)).queryByRole('button', { name: /^A card set face down/u })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Take back' })).toBeNull();
  });

  test('calls takeBack with the setter\'s character and the back, and closes the Lens once it is back', async () => {
    width(false);
    const w = mine();
    const call = vi.spyOn(w.fake, 'takeBack');
    open(w);
    await openBack(4);
    await userEvent.click(takeButton()!);
    expect(call).toHaveBeenCalledWith(w.pipe, expect.any(String));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull());
    /* The mark is gone with the back: focus goes to the post, not to the page's body. */
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('post-4')));
  });

  test('Take back is a lit tile that is busy while the call is out, and is not before it', async () => {
    width(false);
    const w = mine();
    let release!: () => void;
    vi.spyOn(w.fake, 'takeBack').mockImplementation(() => new Promise((resolve) => { release = () => resolve({ ok: true } as never); }));
    open(w);
    await openBack(4);
    const take = takeButton()!;
    expect(take).toHaveClass('kb-kit-tile', 'kb-glass-lit');
    expect(take).not.toHaveAttribute('aria-busy');
    await userEvent.click(take);
    expect(take).toHaveAttribute('aria-busy', 'true');
    expect(swapOf(take)).not.toHaveAttribute('data-kb-waiting');
    await waitFor(() => expect(swapOf(take)).toHaveAttribute('data-kb-waiting', ''));
    await act(async () => { release(); });
  });

  test('Take back holds its label and its loader in one stack, at rest and busy alike, with no text beside the loader', async () => {
    width(false);
    const w = mine();
    vi.spyOn(w.fake, 'takeBack').mockImplementation(() => new Promise(() => {}));
    open(w);
    await openBack(4);
    const take = takeButton()!;
    expect(stackOf(swapOf(take))).toEqual(['kb-kit-tile-label', 'kb-spinner']);
    await userEvent.click(take);
    expect(take).toHaveAttribute('aria-busy', 'true');
    expect(stackOf(swapOf(take))).toEqual(['kb-kit-tile-label', 'kb-spinner']);
  });

  test('says the refusal in plain words, and stays open', async () => {
    width(false);
    const w = mine();
    vi.spyOn(w.fake, 'takeBack').mockResolvedValue({ ok: false, error: 'there is no face-down card to take back there' } as never);
    open(w);
    await openBack(4);
    await userEvent.click(takeButton()!);
    expect(await within(lens()).findByRole('alert')).toHaveTextContent('There is no face-down card to take back there.');
  });
});

/**
 * A surface play's tab (docs/plans/2026-11-11-graffiti-design.md, sections 3 and 8): below the play's own Who row, one row for each live draw and wash, oldest first, with who, when, what the card names of the
 * draw and the share of the surface it still owns; and one line for the older draws that left the live list. The words are the card's, and the engine's own where it gives none.
 */
describe('a surface play\'s tab', () => {
  const stroke = (y: number, width: number) => ({ width, aspect: 1, points: [[0, y], [1, y]] as [number, number][] });
  const check = (input: unknown) => (typeof input === 'object' && input !== null && Array.isArray((input as { strokes?: unknown }).strokes)
    ? ok({ strokes: (input as { strokes: never[] }).strokes, payload: { box: { w: 60, h: 40 }, groups: [], strokes: (input as { strokes: unknown[] }).strokes, colors: (input as { colors?: unknown }).colors } }) : refuse('strokes'));
  /** A wash names the draws it cuts and the presses for each, as Graffiti's does; a draw not live is refused. */
  const checkWash = (input: unknown, draws: ReadonlyMap<string, unknown>) => {
    const cuts = (input as { cuts?: { draw: string; presses: [number, number][]; radius: number }[] } | null)?.cuts;
    if (!Array.isArray(cuts) || cuts.some((c) => !draws.has(c.draw))) return refuse('cuts');
    return ok({ cuts: cuts.map((c) => ({ ...c, aspect: 1 })), payload: { cuts } });
  };
  /** One straight pass of the sponge along the wall's middle: it takes a coat (10 tenths) of a line drawn there, whatever its width. */
  const pass = (draw: string, y = 0.5) => ({ cuts: [{ draw, presses: Array.from({ length: 13 }, (_, k): [number, number] => [-0.5 + k / 6, y]), radius: 0.5 }] });
  const slab = { ...testInstance.cards[0]!, key: 'slab', name: 'Slab', stack: 1, reaches: ['post' as const], surface: { limitKey: 'slab.limit', mostLive: 48, coats: { line: 20, most: 40 }, validateDraw: check, validateWash: checkWash } } as unknown as CardRules;
  const surfaced = { ...testInstance, cards: [slab], settings: { ...testInstance.settings, cardSettings: { 'slab.limit': 40 } } };
  const slabUi = (extra: Partial<CardUi> = {}) => [cardUi('slab', { describeDraw: (p) => (typeof p.colors === 'string' ? p.colors : ''), logDraw: { verb: 'tagged', noun: 'tag', nouns: 'tags', surface: 'the wall' }, ...extra })];

  /* Spritey wrote post 2; Gloomba played the slab on it; the reader (Pipewrench) is a third party. */
  async function wall(oldOnes = 0) {
    const fake = buildWorld(undefined, surfaced);
    const me = fake.seed.account('me'); const other = fake.seed.account('other'); const third = fake.seed.account('third');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const gloomba = fake.seed.character(third, 'Gloomba', 'heel');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const post = fake.seed.post(thread, spritey, 'post 2');
    fake.clock.advance(60_000);
    const play = fake.seed.card(gloomba, post, 'slab', { message: 'a wall' });
    const as = async (account: Id, run: () => Promise<unknown>) => { fake.signInAs(account); fake.clock.advance(60_000); const a = await run() as { ok: boolean }; expect(a.ok).toBe(true); };
    /* Old tags, washed off wholly (two passes each) before the next ones are drawn. */
    for (let i = 0; i < oldOnes; i++) {
      let old = '';
      await as(third, async () => { const r = await fake.draw(play, gloomba, { strokes: [stroke(0.5, 0.02)], colors: 'black' }); old = (r as { value: { id: Id } }).value.id; return r; });
      await as(other, () => fake.wash(play, spritey, pass(old, 0.5)));
      await as(other, () => fake.wash(play, spritey, pass(old, 0.5)));
    }
    let white = '';
    await as(other, async () => { const r = await fake.draw(play, spritey, { strokes: [stroke(0.8, 0.06)], colors: 'white' }); white = (r as { value: { id: Id } }).value.id; return r; });
    await as(third, () => fake.draw(play, gloomba, { strokes: [stroke(0.2, 0.06)], colors: 'pink and lime' }));
    /* One pass along the white tag's row: it is thinned, not cleared, so it keeps all its cells. */
    await as(other, () => fake.wash(play, spritey, pass(white, 0.8)));
    fake.signInAs(me);
    return { fake, thread, play };
  }
  const openSlab = async (w: { fake: Fake; thread: Id }, ui: readonly CardUi[] = slabUi()) => {
    width(false);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: surfaced, cards: ui });
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /^Slab, 1 play/u }));
    return lens();
  };
  const draws = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('[data-kb-surface-act]')];
  const said = (el: HTMLElement) => el.querySelector('.kb-lens-by')!.textContent!.replace(/\s+/g, ' ').trim();

  test('lists each live draw and wash oldest first, with who, what the card names and the share of the wall each draw still owns', async () => {
    const box = await openSlab(await wall());
    await waitFor(() => expect(draws(box)).toHaveLength(3));
    const [white, pink, washed] = draws(box).map(said);
    /* Spritey's white tag covered 600 cells and one pass thinned it without clearing a cell: all 600 are still its own, as Gloomba's pink tag's 600 are. */
    expect(white).toMatch(/^Spritey · .+ · white · 6% of the wall$/u);
    expect(pink).toMatch(/^Gloomba · .+ · pink and lime · 6% of the wall$/u);
    expect(washed).toMatch(/^Spritey · .+ · washed$/u);
    expect(draws(box).map((r) => r.getAttribute('data-kb-surface-act'))).toHaveLength(3);
    expect(within(box).getByRole('list', { name: 'Drawn and washed' })).toBeInTheDocument();
    expect(box.querySelectorAll('[data-kb-surface-act] time')).toHaveLength(3);
  });
  test('sits below the Who row, which is still the play\'s own', async () => {
    const box = await openSlab(await wall());
    await waitFor(() => expect(draws(box)).toHaveLength(3));
    const who = whoButton();
    expect(who).toHaveAttribute('aria-expanded', 'true');
    expect(who.compareDocumentPosition(draws(box)[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(rows()).toHaveLength(1);
    expect(draws(box)).toHaveLength(3);
  });
  test('says how many older draws are no longer live, in the card\'s words', async () => {
    const box = await openSlab(await wall(2));
    await waitFor(() => expect(draws(box)).toHaveLength(3));
    expect(within(box).getByText('and 2 older tags, washed off')).toBeInTheDocument();
  });
  test('says one older draw in the singular, and nothing where none left the list', async () => {
    const one = await openSlab(await wall(1));
    await waitFor(() => expect(draws(one)).toHaveLength(3));
    expect(within(one).getByText('and 1 older tag, washed off')).toBeInTheDocument();
  });
  test('adds no older line where every draw is live', async () => {
    const box = await openSlab(await wall(0));
    await waitFor(() => expect(draws(box)).toHaveLength(3));
    expect(box.textContent).not.toMatch(/older/u);
  });
  test('the engine\'s own words stand where the card gives none, and name no card\'s', async () => {
    const box = await openSlab(await wall(2), [cardUi('slab')]);
    await waitFor(() => expect(draws(box)).toHaveLength(3));
    expect(draws(box).map(said).map((t) => t.replace(/^(\w+) · .+? · /u, '$1 · '))).toEqual(['Spritey · 6% of the surface', 'Gloomba · 6% of the surface', 'Spritey · washed']);
    expect(within(box).getByText('and 2 older drawings, washed off')).toBeInTheDocument();
  });
  test('a tab of a card with no surface has no such rows', async () => {
    width(false);
    const w = world();
    w.play('k2');
    open(w);
    await userEvent.click(await markOf(2, 'Card 2'));
    expect(lens().querySelectorAll('[data-kb-surface-act]')).toHaveLength(0);
    expect(within(lens()).queryByRole('list', { name: 'Drawn and washed' })).toBeNull();
  });
  test('names no owner and no class: only the characters the Acts name', async () => {
    const box = await openSlab(await wall());
    await waitFor(() => expect(draws(box)).toHaveLength(3));
    expect(draws(box).map(said).join(' ')).not.toMatch(/heel|face|owner|player|Pipewrench/u);
  });
});
