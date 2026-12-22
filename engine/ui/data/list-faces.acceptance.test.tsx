/**
 * Acceptance (the list faces plan, Task 2): the face in the API, the fake and the adapter. A character given an avatar with
 * `seed.avatar(c, { square })` shows it as `face` on every row a list draws a character's name for (the standings and the results, the season page's
 * two tables, Season news's podium, debuts and Turns, an admin's recent awards, a search's hits); a character with none shows `face: null`. A
 * finished season's results show the face a character has now, even one given after the results were seeded.
 */
import { describe, expect, test } from 'vitest';
import { buildWorld } from '../test-world.tsx';

const at = (day: number, hour = 12) => Date.UTC(2026, 9, day, hour);
const SQUARE = 'sq.webp';

function world() {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me');
  const root = seed.account('root', { admin: true });
  const withFace = seed.character(me, 'Pipewrench', 'heel', { at: at(1) });
  const noFace = seed.character(me, 'Spritey', 'face', { at: at(1) });
  seed.avatar(withFace, { square: SQUARE });
  /* Season 1 ended and its results landed; season 2 is open. */
  seed.season({ number: 1, startsAt: new Date(at(1)).toISOString(), endsAt: new Date(at(28)).toISOString() });
  seed.seasonResults(1, [{ character: withFace, place: 1, standing: 900 }, { character: noFace, place: 2, standing: 800 }], { at: at(28) });
  seed.debutHistory(withFace, { at: at(26, 8) });
  seed.debutHistory(noFace, { at: at(26, 9) });
  seed.announce(withFace, 'turn', { at: at(27, 8), was: 'heel' });
  seed.announce(noFace, 'turn', { at: at(27, 9), was: 'face' });
  seed.season({ number: 2, startsAt: new Date(at(28)).toISOString() });
  seed.settle({ at: at(29, 8), standings: { [withFace]: 650, [noFace]: 330 } });
  seed.award(withFace, 'p1', { by: 'admin', at: at(29, 9) });
  seed.award(noFace, 'p1', { by: 'admin', at: at(29, 10) });
  seed.thread('general', withFace, 'zebrafish with', 'The zebrafish speaks.', { at: at(30) });
  seed.thread('general', noFace, 'zebrafish without', 'The zebrafish speaks.', { at: at(30, 1) });
  fake.signInAs(me);
  return { fake, me, root, withFace, noFace };
}

const faces = (rows: readonly { readonly character: string; readonly face?: string | null | undefined }[], w: ReturnType<typeof world>) => [
  rows.find((r) => r.character === w.withFace)?.face,
  rows.find((r) => r.character === w.noFace)?.face,
];
const BOTH = [SQUARE, null];
const ask = { q: 'zebrafish', author: null, board: null, fromAt: null, toAt: null, titlesOnly: false, sort: null, perPage: null } as const;

describe('a face on every list row', () => {
  test('standingsPage and resultsPage rows carry the face', async () => {
    const w = world();
    expect(faces(await w.fake.standingsPage(0, 50), w)).toEqual(BOTH);
    expect(faces(await w.fake.resultsPage(1, 1), w)).toEqual(BOTH);
  });

  test('the season page\'s standings and results rows carry the face', async () => {
    const w = world();
    const live = await w.fake.seasonPage('standings', null, null, 1);
    const done = await w.fake.seasonPage('results', 1, null, 1);
    expect(live?.tab).toBe('standings');
    expect(done?.tab).toBe('results');
    if (live?.tab === 'standings') expect(faces(live.standings, w)).toEqual(BOTH);
    if (done?.tab === 'results') expect(faces(done.results, w)).toEqual(BOTH);
  });

  test('Season news\'s podium, debuts and Turns carry the face', async () => {
    const w = world();
    const news = await w.fake.seasonNews();
    const podium = news.find((n) => n.kind === 'results');
    expect(faces(podium?.top ?? [], w)).toEqual(BOTH);
    const tallies = news.filter((n) => n.kind === 'tally');
    expect(tallies.flatMap((n) => n.debuts)).toHaveLength(2);
    expect(tallies.flatMap((n) => n.turns)).toHaveLength(2);
    expect(faces(tallies.flatMap((n) => n.debuts), w)).toEqual(BOTH);
    expect(faces(tallies.flatMap((n) => n.turns), w)).toEqual(BOTH);
    /* the season page's News tab is the same read */
    const tab = await w.fake.seasonPage('news', null, null, 1);
    expect(tab?.tab).toBe('news');
    if (tab?.tab === 'news') expect(faces(tab.news.find((n) => n.kind === 'results')?.top ?? [], w)).toEqual(BOTH);
  });

  test('an admin\'s recent awards carry the face of the character they went to', async () => {
    const w = world();
    w.fake.signInAs(w.root);
    const answer = await w.fake.adminAwards();
    expect(answer.ok).toBe(true);
    if (answer.ok) {
      expect(answer.value.awards).toHaveLength(2);
      expect(faces(answer.value.awards, w)).toEqual(BOTH);
    }
  });

  test('the hits of a search of posts and of threads carry the face of their character', async () => {
    const w = world();
    const posts = await w.fake.searchPosts(ask);
    const threads = await w.fake.searchThreads(ask);
    expect(posts.results).toHaveLength(2);
    expect(threads.results).toHaveLength(2);
    expect(faces(posts.results as readonly { character: string; face?: string | null }[], w)).toEqual(BOTH);
    expect(faces(threads.results as readonly { character: string; face?: string | null }[], w)).toEqual(BOTH);
  });

  test('an avatar seeded after the results is the face resultsPage returns', async () => {
    const w = world();
    w.fake.seed.avatar(w.noFace, { square: 'later.webp' });
    expect(faces(await w.fake.resultsPage(1, 1), w)).toEqual([SQUARE, 'later.webp']);
    w.fake.seed.avatar(w.withFace, { square: 'newer.webp' });
    expect((await w.fake.resultsPage(1, 1)).find((r) => r.character === w.withFace)?.face).toBe('newer.webp');
  });
});
