/** `seedDeck`'s own checks (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1): what the acceptance tests beside it do not hold. */
import { describe, expect, test } from 'vitest';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import { instance } from '../../index.ts';
import { frontDoor } from '../front-door.ts';
import { seedDeck } from './deck-world.ts';
import real from './world.json';
import sample from './world.sample.json';

function seeded(snapshot: any) {
  const fake = createFake({ instance });
  const world = seedDeck(fake, structuredClone(snapshot));
  return { fake, world };
}
const postsOf = (snapshot: any): any[] => snapshot.threads.flatMap((t: any) => t.pages.flatMap((p: any) => p.acts)).filter((a: any) => a.kind === 'post');
const bodyOf = async (fake: any, thread: string, seq: number) => (await fake.acts(thread, seq, seq))[0].currentPayload.body as string;
const rewrite = (act: any, body: string) => { act.currentPayload = { ...act.currentPayload, body }; };

describe('seedDeck', () => {
  test('no seat is D-Guy, no two share a name, and `tweener` is Reply Guy in his own pictures (#2486)', async () => {
    const { fake, world } = seeded(sample);
    const keys = Object.keys(world.seats);
    const faces = await fake.characters(keys.map((k) => world.seats[k]!.character));
    const by = Object.fromEntries(keys.map((k) => [k, faces.find((f) => f.id === world.seats[k]!.character)!]));
    const names = keys.map((k) => by[k]!.name);
    expect(names).not.toContain('D-Guy');
    expect(new Set(names).size, names.join(', ')).toBe(names.length);
    const guy = frontDoor.cast.find((c) => c.name === 'Reply Guy')!;
    expect(by['tweener']).toMatchObject({ name: 'Reply Guy', avatarSquare: guy.avatarSquare, avatarPortrait: guy.avatarPortrait });
    fake.signInAs(world.seats['tweener']!.account);
    expect((await fake.myCharacters()).map((c) => [c.name, c.class])).toEqual([['Reply Guy', 'tweener']]);
  });

  /* The ids a take's thrown object or pinned look is rolled from: seeding the sample by time must not move one. */
  test('the sample\'s posts keep the ids they had [holds]', () => {
    const { world } = seeded(sample);
    const short = (ids: Readonly<Record<string, string>>) => Object.values(ids).map((id) => id.slice(-2));
    expect(short(world.ids.acts)).toEqual(['10', '12', '14', '16', '18', '19', '1a']);
    expect(short(world.ids.characters)).toEqual(['0e', '11', '13', '15']);
  });

  test('posts are seeded in order of time, so a quote of an earlier post of a thread listed later names its seeded id', async () => {
    const snap: any = structuredClone(sample);
    const [first, second] = snap.threads;
    const early = second.pages[0].acts.find((a: any) => a.kind === 'post');
    const late = first.pages[0].acts.filter((a: any) => a.kind === 'post')[1];
    early.createdAt = '2026-10-28T06:30:00.000Z';
    rewrite(late, `[quote=${early.id}]across[/quote] yes`);
    const { fake, world } = seeded(snap);
    expect(await bodyOf(fake, world.threads[0]!, 2)).toBe(`[quote=${world.ids.acts[early.id]}]across[/quote] yes`);
    expect((await fake.thread(world.threads[1]!))!.title, 'the threads stay in the snapshot\'s order').toBe(second.thread.title);
  });

  test('a thread keeps its own seq order where its times disagree', async () => {
    const snap: any = structuredClone(sample);
    const posts = snap.threads[0].pages[0].acts.filter((a: any) => a.kind === 'post');
    posts[1].createdAt = '2026-10-28T23:00:00.000Z';
    const { fake, world } = seeded(snap);
    const got = await fake.acts(world.threads[0]!, 1, 100);
    expect(got.filter((a) => a.kind === 'post').map((a) => a.id)).toEqual(posts.map((a: any) => world.ids.acts[a.id]));
  });

  test('a thread\'s posts are seeded by their seq, however the snapshot lists them', async () => {
    const snap: any = structuredClone(sample);
    const posts = snap.threads[0].pages[0].acts.filter((a: any) => a.kind === 'post');
    snap.threads[0].pages[0].acts.reverse();
    const { fake, world } = seeded(snap);
    const got = await fake.acts(world.threads[0]!, 1, 100);
    expect(got.filter((a) => a.kind === 'post').map((a) => a.id)).toEqual(posts.map((a: any) => world.ids.acts[a.id]));
  });

  test('a thread of the snapshot with no post is not seeded', async () => {
    const snap: any = structuredClone(sample);
    snap.threads[0].pages[0].acts = snap.threads[0].pages[0].acts.filter((a: any) => a.kind !== 'post');
    const { fake, world } = seeded(snap);
    expect(world.threads).toHaveLength(1);
    expect((await fake.thread(world.threads[0]!))!.title).toBe(snap.threads[1].thread.title);
  });

  test('a character who only cast a play has an author entry and an entrance', async () => {
    const snap: any = structuredClone(sample);
    const page = snap.threads[0].pages[0];
    const person = structuredClone(page.people[0]);
    person.character = { ...person.character, id: 'ffffffff-0000-4000-8000-000000000001', name: 'Grok' };
    page.people.push(person);
    const { fake, world } = seeded(snap);
    const grok = world.authors['Grok']!;
    fake.signInAs(grok.account);
    expect((await fake.myCharacters()).map((c) => c.id)).toEqual([grok.character]);
    expect((await fake.entrances([grok.character]))[0]!.entered).toBe(true);
  });

  test('each earlier post is dated before every snapshot post', async () => {
    const { fake, world } = seeded(real);
    const first = Math.min(...postsOf(real).map((a) => Date.parse(a.createdAt)));
    const authors = Object.values(world.authors);
    fake.signInAs(fake.seed.account('deck-world-reader'));
    expect(authors.length).toBe(5);
    for (const e of await fake.entrances(authors.map((x) => x.character))) {
      const earlier = (await fake.act(e.entrance!))!;
      expect(Date.parse(earlier.createdAt)).toBeLessThan(first);
      expect(world.threads).not.toContain(earlier.thread);
    }
  });

  test.each([['the sample', sample], ['world.json', real]])('each author\'s player in %s has been welcomed, so no welcome stands over the stage when the page sits as one', async (_, snap) => {
    const { fake, world } = seeded(snap);
    for (const { account } of Object.values(world.authors)) {
      fake.signInAs(account);
      expect((await fake.preferences()).welcomedAt).toBeTruthy();
    }
  });

  test('every player a take can sit as has some Aura, for the HUD', async () => {
    const { fake, world } = seeded(real);
    const accounts = [world.others, ...Object.values(world.authors).map((a) => a.account), ...Object.values(world.seats).map((s) => s.account)];
    expect(accounts.length).toBeGreaterThan(1);
    for (const account of accounts) {
      fake.signInAs(account);
      expect((await fake.wallet()).balance).toBe(500);
    }
  });

  /* The file holds the words as written; the bundle's address is put in as the world is seeded, since Node cannot load the sheet. */
  test('world.json holds the Wiggler sheet\'s placeholder and no other address [holds]', () => {
    const text = JSON.stringify(real);
    expect([...text.matchAll(/\[img\](.*?)\[\/img\]/g)].map((m) => m[1]).every((a) => a === 'wiggler-sheet.gif')).toBe(true);
    expect(text).toContain('[img]wiggler-sheet.gif[/img]');
    expect(text).not.toMatch(/https?:|\/instances\/|"avatar(Square|Portrait)":"/);
  });
});
