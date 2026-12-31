/**
 * A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 2, spec 1 to 6: the trophy case). The fake's clock stands in 2026, the year of the awards.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { TrophyCase } from './TrophyCase.tsx';

const belted: typeof testInstance = {
  ...testInstance,
  trophies: { kinds: [...testInstance.trophies.kinds, { key: 'belt', name: 'Test Belt', belt: true, line: 'One at a time.' }], seasonPlaces: ['p1', 'p2', 'p3'], boss: ['belt'], demandMet: 'met' },
};

const october = (d: number) => Date.UTC(2026, 9, d, 12);
const november = (d: number) => Date.UTC(2026, 10, d, 12);

function world() {
  const fake = buildWorld(undefined, belted);
  const a = fake.seed.character(fake.seed.account('ann'), 'Ann', 'face', { at: october(1) });
  const b = fake.seed.character(fake.seed.account('bob'), 'Bob', 'heel', { at: october(1) });
  fake.signInAs(fake.seed.account('me'));
  return { fake, a, b };
}

/** A held the belt Oct 18 to 24, and holds it again since Nov 2. */
function twice(line?: string) {
  const w = world();
  w.fake.seed.award(w.a, 'belt', { at: october(18), by: 'admin', ...(line === undefined ? {} : { line }) });
  w.fake.seed.award(w.b, 'belt', { at: october(24), by: 'admin' });
  w.fake.seed.award(w.a, 'belt', { at: november(2), by: 'admin' });
  return w;
}

/** The case's rows of the trophy named, newest first. */
async function rows(w: ReturnType<typeof world>, name: string): Promise<HTMLElement[]> {
  renderIn(w.fake, <TrophyCase character={w.a} name="Ann" />, { instance: belted });
  const table = await screen.findByRole('table', { name: /Ann's trophies/u });
  return within(table).getAllByRole('row').filter((r) => r.querySelector('.kb-trophy-name')?.textContent === name);
}
const what = (row: HTMLElement) => row.querySelector('td.kb-trophy-what')!;
const mark = (row: HTMLElement) => row.querySelector('td.kb-trophy-shown')!;

afterEach(cleanup);

describe('a past reign in the trophy case', () => {
  test('says its dates, not "since" and not the kind\'s line, is marked past, is not on posts, and keeps its picture\'s name', async () => {
    const [, past] = await rows(twice(), 'Test Belt');
    expect(what(past!)).toHaveTextContent('champion Oct 18 – Oct 24');
    expect(past).not.toHaveTextContent('champion since');
    expect(past).not.toHaveTextContent('One at a time.');
    expect(mark(past!)).toBeEmptyDOMElement();
    expect(past).toHaveAttribute('data-kb-past');
    expect(within(past!).getByAltText('Test Belt')).toBeInTheDocument();
  });

  test('given with its own words, shows them before the dates', async () => {
    const [, past] = await rows(twice('For the longest feud.'), 'Test Belt');
    const said = what(past!).textContent!;
    expect(said).toContain('“For the longest feud.”');
    expect(said).toContain('champion Oct 18 – Oct 24');
    expect(said.indexOf('“For the longest feud.”')).toBeLessThan(said.indexOf('champion Oct 18'));
  });

  test('[holds] the held belt says since when, with the kind\'s line, is on posts and is not marked past', async () => {
    const [held] = await rows(twice(), 'Test Belt');
    expect(what(held!)).toHaveTextContent('champion since Nov 2');
    expect(held).toHaveTextContent('One at a time.');
    expect(mark(held!)).toHaveTextContent('On posts');
    expect(held).not.toHaveAttribute('data-kb-past');
  });

  test('[holds] a trophy that is no belt says no champion and is not marked past', async () => {
    const w = world();
    w.fake.seed.award(w.a, 'p1', { at: october(18), by: 'admin' });
    w.fake.seed.award(w.b, 'p1', { at: october(24), by: 'admin' });
    const [pet] = await rows(w, 'P1');
    expect(pet).not.toHaveTextContent('champion');
    expect(pet).not.toHaveAttribute('data-kb-past');
  });

  test('two past reigns and one now are three rows, newest first, each with its own dates', async () => {
    const w = world();
    for (const [who, day] of [[w.a, 4], [w.b, 9], [w.a, 18], [w.b, 24]] as const) w.fake.seed.award(who, 'belt', { at: october(day), by: 'admin' });
    w.fake.seed.award(w.a, 'belt', { at: november(2), by: 'admin' });
    const found = await rows(w, 'Test Belt');
    expect(found).toHaveLength(3);
    expect(what(found[0]!)).toHaveTextContent('champion since Nov 2');
    expect(what(found[1]!)).toHaveTextContent('champion Oct 18 – Oct 24');
    expect(what(found[2]!)).toHaveTextContent('champion Oct 4 – Oct 9');
  });

  test('[holds] the lineage under the case reads as before', async () => {
    const w = twice();
    renderIn(w.fake, <TrophyCase character={w.a} name="Ann" />, { instance: belted });
    const lineage = await screen.findByRole('table', { name: /Test Belt.*holders/u });
    const spans = [...lineage.querySelectorAll('td.kb-lineage-span')].map((td) => td.textContent);
    expect(spans).toEqual(['Nov 2 – now', 'Oct 24 – Nov 2', 'Oct 18 – Oct 24']);
  });
});
