/**
 * Acceptance tests for Task 3 of the Aura multiplier plan: my log says what the open window counts by, each settlement says what it counted by,
 * and so does the summary. Written from the Spec before the code.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import type { Boot } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { LoadedLog } from '../loaded.tsx';
import { hudKey } from '../player.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

const at = (day: number, hour = 12, minute = 0) => Date.UTC(2026, 9, day, hour, minute);

/** A settlement as the seed takes it, with the two fields this task adds whether or not the type has them yet. */
type Settle = Parameters<Fake['seed']['settle']>[0];
const settle = (fake: Fake, o: Settle & { readonly multiplier?: number; readonly nextMultiplier?: number }) => fake.seed.settle(o as Settle);
type Counted = Boot & { readonly auraMultiplier?: number | null };

function world() {
  const fake = buildWorld();
  fake.seed.season({ number: 1, startsAt: new Date(at(1, 0)).toISOString() });
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: at(2), pronouns: PRONOUN_PRESETS.she });
  const hoo = fake.seed.character(me, 'Mrs. Hooligan', 'face', { at: at(3), pronouns: PRONOUN_PRESETS.they });
  fake.seed.wallet(me, 200);
  return { fake, me, pipe, hoo };
}
type World = ReturnType<typeof world>;

/** One settlement in which each of the two characters has a line of their class. */
const scored = ({ fake, pipe, hoo }: World, day: number, multiplier?: number) => settle(fake, {
  at: at(day, 8, 17), ...(multiplier === undefined ? {} : { multiplier }),
  ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 280 }, { character: hoo, reason: 'face.cheered', amount: 40 }],
});

/** Signs in and opens a log page as the app's first load reads it, boot and all; `change` edits what boot answers. */
async function open(w: World, hud: string | null, path = '/log', change: (boot: Counted) => Counted = (b) => b) {
  w.fake.signInAs(w.me);
  localStorage.clear();
  if (hud) localStorage.setItem(hudKey(w.me), hud);
  const view = renderIn(w.fake, <LoadedLog />, { path, boot: change(await w.fake.boot()) });
  if (path === '/log') await screen.findByRole('table');
  return view;
}

const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').trim();
const details = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
  .filter((r) => r.getAttribute('data-kb-kind') !== null)
  .map((r) => flat(within(r).getAllByRole('cell')[2]?.textContent));
const whose = (name: string) => userEvent.click(within(screen.getByRole('navigation', { name: 'Whose log' })).getByRole('button', { name }));

/* ---- the readout ---- */

const NEXT = 'The next settlement sets a new multiplier.';
const scarce = (n: string) => `Reactions were scarce lately, so everything your characters earn or lose at a settlement counts ${n} times. ${NEXT}`;
const plentiful = (n: string) => `Reactions were plentiful lately, so everything your characters earn or lose at a settlement counts ${n} times. ${NEXT}`;
const NORMAL = `Aura pays its normal amount right now. ${NEXT}`;

/** The readout holds "Aura pays", the figure and the one sentence, and no other words. */
function expectReadout(figure: string, sentence: string) {
  const region = screen.getByRole('region', { name: 'Aura multiplier' });
  let rest = flat(region.textContent);
  for (const part of [sentence, 'Aura pays', figure]) {
    expect(rest).toContain(part);
    rest = rest.replace(part, ' ');
  }
  expect(rest.trim()).toBe('');
}

describe('the readout', () => {
  test.each([
    [1.85, '1.85×', scarce('1.85')],
    [2, '2×', scarce('2')],
    [0.6, '0.6×', plentiful('0.6')],
    [1, '1×', NORMAL],
  ])('a window counting by %s reads %s', async (multiplier, figure, sentence) => {
    const w = world();
    scored(w, 29);
    await open(w, w.pipe, '/log', (boot) => ({ ...boot, auraMultiplier: multiplier }));
    expectReadout(figure, sentence);
  });

  test('is on every tab', async () => {
    const w = world();
    scored(w, 29);
    await open(w, w.pipe, '/log', (boot) => ({ ...boot, auraMultiplier: 1.5 }));
    for (const tab of ['All', 'Mrs. Hooligan', 'Pipewrench']) {
      await whose(tab);
      expectReadout('1.5×', scarce('1.5'));
    }
  });

  test('is there with no lines', async () => {
    const w = world();
    await open(w, null, '/log', (boot) => ({ ...boot, auraMultiplier: 0.6 }));
    expectReadout('0.6×', plentiful('0.6'));
  });

  test('is not there when boot answers null [holds]', async () => {
    const w = world();
    scored(w, 29);
    await open(w, w.pipe, '/log', (boot) => ({ ...boot, auraMultiplier: null }));
    expect(screen.queryByRole('region', { name: 'Aura multiplier' })).toBeNull();
  });

  test('is not there when boot has no such field [holds]', async () => {
    const w = world();
    scored(w, 29);
    await open(w, w.pipe, '/log', (boot) => {
      const { auraMultiplier: _none, ...rest } = boot;
      return rest;
    });
    expect(screen.queryByRole('region', { name: 'Aura multiplier' })).toBeNull();
  });
});

/* ---- the fake ---- */

describe('the in-memory backend', () => {
  test('answers from boot what the last settlement set for the next, and not what that settlement counted by', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    settle(w.fake, { at: at(28, 8, 17), multiplier: 2, nextMultiplier: 0.6, ledger: [{ character: w.pipe, reason: 'heel.drewHeat', amount: 10 }] });
    expect(((await w.fake.boot()) as Counted).auraMultiplier).toBe(0.6);
    settle(w.fake, { at: at(29, 8, 17), multiplier: 0.6, nextMultiplier: 1.85, ledger: [{ character: w.pipe, reason: 'heel.drewHeat', amount: 10 }] });
    expect(((await w.fake.boot()) as Counted).auraMultiplier).toBe(1.85);
  });

  test('answers null from boot before any settlement has set a multiplier', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    expect(((await w.fake.boot()) as Counted).auraMultiplier).toBeNull();
    scored(w, 29, 2);
    expect(((await w.fake.boot()) as Counted).auraMultiplier).toBeNull();
  });

  test('answers null from boot after a settlement seeded without a next multiplier', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    settle(w.fake, { at: at(28, 8, 17), nextMultiplier: 0.6, ledger: [{ character: w.pipe, reason: 'heel.drewHeat', amount: 10 }] });
    scored(w, 29);
    expect(((await w.fake.boot()) as Counted).auraMultiplier).toBeNull();
  });

  test('shows the log a readout for what a settlement set', async () => {
    const w = world();
    settle(w.fake, { at: at(29, 8, 17), nextMultiplier: 1.85, ledger: [{ character: w.pipe, reason: 'heel.drewHeat', amount: 10 }] });
    await open(w, w.pipe);
    expectReadout('1.85×', scarce('1.85'));
  });
});

/* ---- a settlement's row ---- */

describe('a settlement\'s row', () => {
  test('on a character\'s tab says what it was scored as and what it counted by', async () => {
    const w = world();
    scored(w, 29, 1.5);
    await open(w, w.pipe);
    expect(details()[0]).toMatch(/^Scored as a Heel for Oct 28, at 1\.5×: drew heat \+2\.80\./u);
  });

  test('on a character\'s tab with no class to name says what it counted by', async () => {
    const w = world();
    settle(w.fake, { at: at(29, 8, 17), multiplier: 1.5, ledger: [{ character: w.pipe, reason: 'crowd.floor', amount: 3 }] });
    await open(w, w.pipe);
    expect(details()[0]).toMatch(/^Scored for Oct 28, at 1\.5×: /u);
  });

  test('on All says what it counted by', async () => {
    const w = world();
    scored(w, 29, 1.5);
    await open(w, w.pipe);
    await whose('All');
    expect(details()[0]).toMatch(/^Scored for Oct 28, at 1\.5×\. /u);
  });

  test('says each settlement\'s own multiplier, "at 1×" at exactly 1, with no trailing zero', async () => {
    const w = world();
    scored(w, 27, 0.6);
    scored(w, 28, 1);
    scored(w, 29, 2);
    await open(w, w.pipe);
    /* A rank change is a row of its own, between the settlements' rows. */
    const said = details().filter((d) => d.startsWith('Scored'));
    expect(said[0]).toMatch(/^Scored as a Heel for Oct 28, at 2×: /u);
    expect(said[1]).toMatch(/^Scored as a Heel for Oct 27, at 1×: /u);
    expect(said[2]).toMatch(/^Scored as a Heel for Oct 26, at 0\.6×: /u);
  });

  test('with no multiplier keeps today\'s words [holds]', async () => {
    const w = world();
    scored(w, 29);
    await open(w, w.pipe);
    expect(details()[0]).toMatch(/^Scored as a Heel for Oct 28: drew heat \+2\.80\./u);
    await whose('All');
    expect(details()[0]).toMatch(/^Scored for Oct 28\. /u);
  });
});

/* ---- the breakdown ---- */

const SHARE_IS = 'Each reason\'s total is exact. It is split across your posts by how the live estimate valued their reactions.';
const MOVES = 'A vote that moves after it was paid is taken back, and paid again, at the multiplier it was first paid at.';

async function breakdown() {
  const button = (await screen.findAllByRole('button', { name: 'Show posts' }))[0]!;
  await userEvent.click(button);
  return flat(document.getElementById(button.getAttribute('aria-controls')!)!.textContent);
}

describe('a settlement\'s breakdown', () => {
  test.each([1.5, 1, 0.6])('ends, after what a share is, with the multiplier a moved vote keeps, at %s', async (multiplier) => {
    const w = world();
    scored(w, 29, multiplier);
    await open(w, w.pipe);
    const said = await breakdown();
    expect(said).toContain(MOVES);
    expect(said.endsWith(MOVES)).toBe(true);
    expect(said.indexOf(SHARE_IS)).toBeGreaterThan(-1);
    expect(said.indexOf(SHARE_IS)).toBeLessThan(said.indexOf(MOVES));
  });

  test('says so whatever the settlement\'s lines are', async () => {
    const w = world();
    settle(w.fake, { at: at(29, 8, 17), multiplier: 1.5, ledger: [{ character: w.pipe, reason: 'heel.postedTooMuch', amount: -10 }] });
    await open(w, w.pipe);
    expect((await breakdown()).endsWith(MOVES)).toBe(true);
  });

  test('says nothing of it for a settlement with no multiplier [holds]', async () => {
    const w = world();
    scored(w, 29);
    await open(w, w.pipe);
    const said = await breakdown();
    expect(said).toContain(SHARE_IS);
    expect(said).not.toContain('A vote that moves');
  });
});

/* ---- the summary ---- */

describe('the summary', () => {
  async function summary(multiplier: number | undefined, name: string) {
    const w = world();
    scored(w, 29, multiplier);
    await open(w, w.pipe, '/log/settlement');
    await waitFor(() => expect(screen.getByRole('heading', { name: /^Why, in plain words/u })).toBeInTheDocument());
    expect(screen.getByRole('heading', { name })).toBeInTheDocument();
  }

  test.each([[1.5, '1.5×'], [1, '1×']])('heads its reasons with what the settlement counted by, at %s', async (multiplier, said) => {
    await summary(multiplier, `Why, in plain words · scored as a Heel · at ${said}`);
  });

  test('with no class to name heads its reasons with the multiplier alone', async () => {
    const w = world();
    settle(w.fake, { at: at(29, 8, 17), multiplier: 1.5, ledger: [{ character: w.pipe, reason: 'crowd.floor', amount: 3 }] });
    await open(w, w.pipe, '/log/settlement');
    await screen.findByText(/^Why, in plain words/u);
    expect(screen.getByRole('heading', { name: 'Why, in plain words · at 1.5×' })).toBeInTheDocument();
  });

  test('has no readout [holds]', async () => {
    const w = world();
    scored(w, 29, 1.5);
    await open(w, w.pipe, '/log/settlement', (boot) => ({ ...boot, auraMultiplier: 1.5 }));
    await screen.findByRole('heading', { name: /^Why, in plain words/u });
    expect(screen.queryByRole('region', { name: 'Aura multiplier' })).toBeNull();
  });

  test('with no multiplier keeps today\'s heading [holds]', async () => {
    await summary(undefined, 'Why, in plain words · scored as a Heel');
  });
});
