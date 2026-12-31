/**
 * A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 2, spec 9 to 12: the wardrobe's "Shown on posts").
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Wardrobe } from './Wardrobe.tsx';

const belted: typeof testInstance = {
  ...testInstance,
  trophies: { kinds: [...testInstance.trophies.kinds, { key: 'belt', name: 'Test Belt', belt: true }], seasonPlaces: ['p1', 'p2', 'p3'], boss: ['belt'], demandMet: 'met' },
};

const day = (d: number) => Date.UTC(2026, 9, d, 12);

/** The player's one character with a belt and three other trophies; the other player's character to take the belt. */
function world() {
  const fake = buildWorld(undefined, belted);
  const account = fake.seed.account('ana');
  const pipe = fake.seed.character(account, 'Pipewrench', 'heel');
  const rival = fake.seed.character(fake.seed.account('bob'), 'Bob', 'face');
  fake.seed.avatar(pipe, { square: 'https://img.test/pipe-sq.webp', portrait: 'https://img.test/pipe.webp' });
  const belt = fake.seed.award(pipe, 'belt', { at: day(10) });
  const others = ['p1', 'p2', 'p3'].map((k, i) => fake.seed.award(pipe, k, { at: day(11 + i) }));
  fake.signInAs(account);
  return { fake, pipe, rival, belt, others };
}

let w: ReturnType<typeof world>;

async function group() {
  renderIn(w.fake, <Wardrobe />, { instance: belted, path: '/wardrobe' });
  const found = await screen.findByRole('group', { name: 'Shown on posts' });
  await within(found).findAllByRole('checkbox');
  return found;
}
const boxes = (g: HTMLElement) => within(g).getAllByRole('checkbox') as HTMLInputElement[];
const checked = (g: HTMLElement) => boxes(g).filter((b) => b.checked);

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); w = world(); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

describe('belts among the trophies shown on posts', () => {
  test('a lost belt is no checkbox, and the other trophies are', async () => {
    const { fake, rival } = w;
    fake.seed.award(rival, 'belt', { at: day(20) });
    const g = await group();
    expect(within(g).queryByRole('checkbox', { name: /Test Belt/u })).toBeNull();
    expect(boxes(g)).toHaveLength(3);
  });

  test('a belt chosen while held and then lost uses no place: a third trophy can be checked and saved, and no belt is sent', async () => {
    const { fake, pipe, rival, belt, others } = w;
    expect((await fake.showTrophies(pipe, [belt, others[0]!, others[1]!])).ok).toBe(true);
    fake.seed.award(rival, 'belt', { at: day(20) });
    const show = vi.spyOn(fake, 'showTrophies');
    const g = await group();
    await waitFor(() => expect(checked(g)).toHaveLength(2));
    expect(screen.getByText(/^2 of 3 checked/u)).toBeInTheDocument();
    const third = within(g).getByRole('checkbox', { name: /P3/u });
    expect(third).toBeEnabled();
    fireEvent.click(third);
    expect(checked(g)).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Save shown trophies' }));
    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect([...show.mock.calls[0]![1]].sort()).toEqual([...others].sort());
    expect(await show.mock.results[0]!.value).toMatchObject({ ok: true });
  });

  test('the note says a belt shows on its own while it is held', async () => {
    const { fake, pipe, others } = w;
    expect((await fake.showTrophies(pipe, [others[0]!, others[1]!])).ok).toBe(true);
    const g = await group();
    await waitFor(() => expect(checked(g)).toHaveLength(2));
    expect(screen.getByText('2 of 3 checked. A belt shows on its own while it is held, and is not a choice.')).toBeInTheDocument();
  });

  test('[holds] a held belt is no checkbox and is named as always shown', async () => {
    const g = await group();
    expect(within(g).queryByRole('checkbox', { name: /Test Belt/u })).toBeNull();
    expect(boxes(g)).toHaveLength(3);
    expect(screen.getByText('Always shown: Test Belt.')).toBeInTheDocument();
  });
});
