/**
 * Acceptance (the list faces plan, Task 4): the standings and a finished season's results draw each character's face beside its name. The
 * name's link (`a.kb-rankings-link`) has a `.kb-list-face` as its previous element sibling and the two share a `.kb-list-who` parent; the face is
 * the character's picture or the name's first letter, marked own exactly on the rows that carry Yours; the name's link stays the row's one
 * focusable element, named by the character's name alone.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { RankingsScreen } from './Rankings.tsx';

afterEach(cleanup);

const at = (day: number, hour = 12) => Date.UTC(2026, 9, day, hour);
const SQUARES: Readonly<Record<string, string | null>> = { Pipewrench: 'https://avatars.test/pipe.webp', Spritey: null, Gloomba: 'https://avatars.test/gloomba.webp', 'Æther Quiet': null };

/** Two of the player's characters (one with a picture) and two of another's (one with a picture); season 1 is over, season 2 is open. */
function world() {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const pipe = seed.character(me, 'Pipewrench', 'heel', { at: at(1) });
  const spritey = seed.character(me, 'Spritey', 'face', { at: at(1) });
  const gloomba = seed.character(other, 'Gloomba', 'heel', { at: at(1) });
  const quiet = seed.character(other, 'Æther Quiet', 'face', { at: at(1) });
  for (const [id, name] of [[pipe, 'Pipewrench'], [gloomba, 'Gloomba']] as const) seed.avatar(id, { square: SQUARES[name]! });
  seed.season({ number: 1, startsAt: new Date(at(1)).toISOString(), endsAt: new Date(at(28)).toISOString() });
  seed.seasonResults(1, [
    { character: gloomba, place: 1, standing: 900 }, { character: pipe, place: 2, standing: 800 },
    { character: spritey, place: 3, standing: 700 }, { character: quiet, place: 4, standing: 600 },
  ], { at: at(28) });
  seed.season({ number: 2, startsAt: new Date(at(28)).toISOString() });
  seed.settle({ at: at(29, 8), standings: { [gloomba]: 650, [pipe]: 330, [spritey]: 180, [quiet]: 40 } });
  fake.signInAs(me);
  return { fake, me, pipe, spritey, gloomba, quiet };
}

async function showStandings() {
  const w = world();
  const doc = await w.fake.seasonPage('standings', null, null, 1);
  if (doc?.tab !== 'standings') throw new Error('no standings page');
  renderIn(w.fake, <RankingsScreen doc={doc} embedded />, { path: '/season?tab=rankings', boot: await w.fake.boot() });
  await screen.findByRole('table');
  /* The player's own characters load with the player; the rows are marked once they have. */
  await waitFor(() => expect(screen.getAllByText('Yours')).toHaveLength(2));
  return w;
}

async function showResults() {
  const w = world();
  const doc = await w.fake.seasonPage('results', 1, null, 1);
  if (doc?.tab !== 'results') throw new Error('no results page');
  renderIn(w.fake, <RankingsScreen doc={doc} embedded season={1} />, { path: '/season?tab=rankings&season=1', boot: await w.fake.boot() });
  await screen.findByRole('table');
  await waitFor(() => expect(screen.getAllByText('Yours')).toHaveLength(2));
  return w;
}

const bodyRows = () => screen.getAllByRole('row').slice(1);

function checkTable() {
  const rows = bodyRows();
  expect(rows).toHaveLength(4);
  for (const row of rows) {
    const link = row.querySelector<HTMLAnchorElement>('a.kb-rankings-link')!;
    const name = link.textContent!;
    expect(Object.keys(SQUARES)).toContain(name);
    const face = link.previousElementSibling as HTMLElement | null;
    expect(face, `${name} has a face before its link`).not.toBeNull();
    expect(face!).toHaveClass('kb-list-face');
    expect(link.parentElement).toHaveClass('kb-list-who');
    expect(face!.parentElement).toBe(link.parentElement);
    const src = SQUARES[name]!;
    if (src === null) {
      expect(face!.querySelector('img')).toBeNull();
      expect(face!.textContent).toBe([...name][0]);
    } else {
      expect(face!.querySelector('img')).toHaveAttribute('src', src);
    }
    /* own exactly where the row carries Yours */
    const yours = within(row).queryByText('Yours') !== null;
    expect(face!.hasAttribute('data-kb-own'), `${name}: own ${yours}`).toBe(yours);
    /* the link is still the only way to focus anything in the row, named for the character */
    expect(row.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(1);
    expect(within(row).getByRole('link', { name })).toBe(link);
  }
  expect(rows.filter((r) => r.querySelector('.kb-list-face')!.hasAttribute('data-kb-own'))).toHaveLength(2);
}

describe('the standings', () => {
  test('each row\'s name link has its face before it, in one kb-list-who, own on the player\'s rows', async () => {
    await showStandings();
    checkTable();
  });
});

describe('a finished season\'s results', () => {
  test('each row\'s name link has its face before it, in one kb-list-who, own on the player\'s rows', async () => {
    await showResults();
    checkTable();
  });

  test('a character with no picture shows the first letter of its name, an astral or accented one whole', async () => {
    await showResults();
    const row = bodyRows().find((r) => within(r).queryByRole('link', { name: 'Æther Quiet' }))!;
    expect(row.querySelector('.kb-list-face')!.textContent).toBe('Æ');
  });
});
