/**
 * Acceptance, Task 1: the world of real posts (docs/plans/2026-12-23-deck-real-posts-plan.md).
 * Seeds world.json and world.sample.json into a fake and reads each back through the backend's own calls.
 */
import { describe, expect, test } from 'vitest';
import { createFake, type Fake } from '../../../../engine/ui/data/fake.ts';
import { instance } from '../../index.ts';
import { frontDoor } from '../front-door.ts';
import { FILM_CAST } from '../hype/stage-world.ts';
import { seedDeck } from './deck-world.ts';
import { PICTURES } from './pictures.ts';
import sample from './world.sample.json';
import real from './world.json';

const NAMES = ['Spritey', 'Snuckles', 'Hotel Mario', 'Johnny', 'Grok'];
const TITLES = [
  'Finally, no more fangames!',
  '3 chair smackdown!!!!!!!',
  'Look At My Wiggler Sprites',
  'How is your sex life?',
  'The system always gets me down',
  'Where Do Buildings Go? Left 4 Dead Thread Awaiting a Ruling (Video Games or Sprites)',
  'Left 4 Dead',
  'What is a pointless post?',
  'This post has a point',
  'IMPORTANT',
  'Look at me now, nerds!',
  'ONTOPIC: What is it like being Administrator?',
  'THE BUILDING SITUATION',
  'What is your favorite Mario fangame',
  'YO FANGAME WHAT UP',
];
const COUNTS = [3, 4, 2, 3, 3, 4, 3, 2, 1, 1, 2, 2, 3, 2, 1];
const CARDS = instance.cards.map((c) => c.key);

/** Seeds a copy of `snapshot` into a new fake, signed in as a reader: an account with no character. */
function seeded(snapshot: any) {
  const fake: Fake = createFake({ instance });
  const world: any = seedDeck(fake, structuredClone(snapshot));
  const reader = fake.seed.account('deck-real-reader');
  fake.signInAs(reader);
  return { fake, world };
}

/** Every post of a seeded thread, in the thread's order. */
async function postsOf(fake: Fake, thread: string) {
  const summary = await fake.thread(thread);
  expect(summary, `thread ${thread} is readable`).not.toBeNull();
  const out: any[] = [];
  const last = Math.max(1, Math.ceil(summary!.lastSeq / instance.settings.postsPerPage));
  for (let p = 1; p <= last; p++) {
    const page = await fake.threadPage(thread, { page: p }, null, CARDS);
    expect(page, `page ${p} of thread ${thread} is readable`).not.toBeNull();
    out.push(...page!.acts.filter((a) => a.kind === 'post'));
  }
  return out.sort((a, b) => a.seq - b.seq);
}

/** The posts of the seeded thread with this title. */
async function postsTitled(fake: Fake, world: any, title: string) {
  for (const id of world.threads) if ((await fake.thread(id))!.title === title) return postsOf(fake, id);
  expect.fail(`no thread of world.threads is titled "${title}"`);
}

/** Every character a snapshot names, by its id there. */
function charactersOf(snapshot: any): Map<string, any> {
  const out = new Map<string, any>();
  for (const t of snapshot.threads) {
    for (const page of t.pages) for (const p of page.people) out.set(p.character.id, p.character);
    for (const profile of Object.values<any>(t.profiles)) if (profile) out.set(profile.character.id, profile.character);
  }
  return out;
}

/** A copy of `snapshot` in which each character named in `change` (by its name) carries those fields, wherever the snapshot holds it. */
function altered(snapshot: any, change: Record<string, Record<string, unknown>>): any {
  const copy = structuredClone(snapshot);
  const byId = new Map([...charactersOf(copy)].map(([id, c]) => [id, change[c.name]]));
  for (const t of copy.threads) {
    for (const page of t.pages) for (const p of page.people) Object.assign(p.character, byId.get(p.character.id));
    for (const profile of Object.values<any>(t.profiles)) if (profile) Object.assign(profile.character, byId.get(profile.character.id));
  }
  return copy;
}

const SNAPSHOTS: [string, any][] = [['world.sample.json', sample], ['world.json', real]];

describe('the world of real posts', () => {
  test('seedDeck(fake, snapshot) still returns the threads, seats, others, plays and ids it did [holds]', async () => {
    const snap: any = sample;
    const { fake, world } = seeded(snap);
    expect(snap.threads.length, 'the sample holds threads').toBeGreaterThan(0);
    expect(world.threads, 'DeckWorld.threads: one for each snapshot thread').toHaveLength(snap.threads.length);
    expect(typeof world.others, 'DeckWorld.others is an account').toBe('string');
    const plays = snap.threads.flatMap((t: any) => t.pages.flatMap((p: any) => p.plays));
    expect(plays.length, 'the sample holds plays').toBeGreaterThan(0);
    expect(world.plays.map((p: any) => p.id), 'DeckWorld.plays keeps each snapshot play under its own id').toEqual(plays.map((p: any) => p.id));
    for (const [i, t] of snap.threads.entries()) {
      const posts = t.pages.flatMap((p: any) => p.acts).filter((a: any) => a.kind === 'post');
      const got = await postsOf(fake, world.threads[i]);
      expect(got.map((a) => a.currentPayload.body), `thread ${i} keeps its posts' words`).toEqual(posts.map((a: any) => a.currentPayload.body));
      expect(got.map((a) => a.id), `ids.acts maps thread ${i}'s posts`).toEqual(posts.map((a: any) => world.ids.acts[a.id]));
      expect(got.map((a) => a.character), `ids.characters maps thread ${i}'s authors`).toEqual(posts.map((a: any) => world.ids.characters[a.character]));
    }
    for (const c of FILM_CAST) {
      const seat = world.seats[c.key];
      expect(seat, `DeckWorld.seats has ${c.key}`).toBeDefined();
      fake.signInAs(seat.account);
      expect((await fake.myCharacters()).map((x) => x.id), `${c.key}'s account holds its character`).toContain(seat.character);
    }
  });

  test('world.json is a DeckSnapshot whose 15 threads a reader sees with their titles and post counts, in order', async () => {
    const snap: any = real;
    expect(snap.format, 'world.json\'s format').toBe('kayfabb-deck-snapshot/1');
    expect(Number.isNaN(Date.parse(snap.at)), 'world.json says when it was read').toBe(false);
    expect(snap.threads, 'world.json holds 15 threads').toHaveLength(15);
    for (const t of snap.threads) for (const k of ['id', 'thread', 'pages', 'profiles', 'staff']) expect(t, `a thread of world.json has ${k}`).toHaveProperty(k);
    const { fake, world } = seeded(real);
    expect(world.threads, 'world.threads holds 15 threads').toHaveLength(15);
    const titles: string[] = [];
    const counts: number[] = [];
    for (const id of world.threads) {
      titles.push((await fake.thread(id))!.title);
      counts.push((await postsOf(fake, id)).length);
    }
    expect(titles, 'the threads\' titles, in order').toEqual(TITLES);
    expect(counts, 'each thread\'s posts').toEqual(COUNTS);
  });

  test('the authors of world.json are exactly the five, and its first thread is Hotel Mario, Snuckles and Johnny', async () => {
    const { fake, world } = seeded(real);
    expect(world.threads.length, 'world.json seeds threads').toBeGreaterThan(0);
    const names = new Set<string>();
    const first: string[] = [];
    let opening = '';
    for (const [i, id] of world.threads.entries()) {
      for (const [n, a] of (await postsOf(fake, id)).entries()) {
        const name = (await fake.profilePage(a.character))!.character.name;
        names.add(name);
        if (i === 0) first.push(name);
        if (i === 0 && n === 0) opening = a.currentPayload.body;
      }
    }
    expect([...names].sort(), 'the authors of all the threads').toEqual([...NAMES].sort());
    expect(first, 'the first thread\'s authors, in order').toEqual(['Hotel Mario', 'Snuckles', 'Johnny']);
    expect(opening.startsWith('Every day I hear da same thing. Fangame dis, fangame dat.'), `the first post begins "${opening.slice(0, 80)}"`).toBe(true);
  });

  test('PICTURES has exactly the five names, and seedDeck gives each snapshot character so named that pair', async () => {
    expect(Object.keys(PICTURES).sort(), 'PICTURES\' names').toEqual([...NAMES].sort());
    for (const name of NAMES) {
      for (const k of ['square', 'portrait'] as const) {
        expect(typeof PICTURES[name]![k], `${name}'s ${k} is a string`).toBe('string');
        expect(PICTURES[name]![k].length, `${name}'s ${k} is not empty`).toBeGreaterThan(0);
      }
    }
    /* "Any snapshot": the sample's characters renamed to the five (twice, as it has fewer than five), and world.json. */
    const own = [...charactersOf(sample).values()].map((c) => c.name as string);
    const renamed = (names: string[]) => altered(sample, Object.fromEntries(own.map((n, i) => [n, { name: names[i] ?? n }])));
    const checked = new Set<string>();
    for (const [label, snap] of [['the sample renamed', renamed(NAMES)], ['the sample renamed again', renamed([...NAMES].reverse())], ['world.json', real]] as [string, any][]) {
      const { fake, world } = seeded(snap);
      for (const [snapId, c] of charactersOf(snap)) {
        const pair = PICTURES[c.name];
        const id = world.ids.characters[snapId];
        if (!pair || id === undefined) continue;
        const character = (await fake.profilePage(id))!.character;
        expect(character.avatarSquare, `${label}: ${c.name}'s square picture`).toBe(pair.square);
        expect(character.avatarPortrait, `${label}: ${c.name}'s portrait picture`).toBe(pair.portrait);
        checked.add(c.name);
      }
    }
    expect([...checked].sort(), 'every one of the five was seen with its pictures').toEqual([...NAMES].sort());
  });

  test('Hotel Mario\'s and Snuckles\'s pictures are the ones the Front Door\'s cast gives them', () => {
    for (const name of ['Hotel Mario', 'Snuckles']) {
      const member = frontDoor.cast.find((c) => c.name === name);
      expect(member?.avatarSquare, `the Front Door gives ${name} a square picture`).toBeTruthy();
      expect(member?.avatarPortrait, `the Front Door gives ${name} a portrait picture`).toBeTruthy();
      expect(PICTURES[name], `PICTURES['${name}']`).toEqual({ square: member!.avatarSquare, portrait: member!.avatarPortrait });
    }
  });

  test('in world.json, the third post of the chair thread quotes the seeded second post', async () => {
    const { fake, world } = seeded(real);
    const posts = await postsTitled(fake, world, '3 chair smackdown!!!!!!!');
    expect(posts.length, 'the chair thread holds at least three posts').toBeGreaterThanOrEqual(3);
    expect(posts[2].currentPayload.body, 'the third post\'s body').toBe(`[quote=${posts[1].id}]What the hell happened to you in college?[/quote]\n\nI got arrested for hitting people with chairs!`);
  });

  test('a quote that names a snapshot post names the seeded one, and a quote that names none is left as it is', async () => {
    const snap: any = structuredClone(sample);
    const [one, two] = snap.threads.map((t: any) => t.pages.flatMap((p: any) => p.acts).filter((a: any) => a.kind === 'post').sort((a: any, b: any) => a.seq - b.seq));
    expect(one.length, 'the sample\'s first thread holds four posts').toBeGreaterThanOrEqual(4);
    expect(two.length, 'the sample\'s second thread holds two posts').toBeGreaterThanOrEqual(2);
    const nowhere = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const write = (act: any, body: string) => { act.payload = { ...act.payload, body }; act.currentPayload = { ...act.currentPayload, body }; };
    write(one[2], `[quote=${one[1].id}]same thread[/quote] yes`);
    write(one[3], `[quote=${nowhere}]from nowhere[/quote] yes`);
    write(two[1], `[quote=${one[2].id}]another thread[/quote] yes`);
    const { fake, world } = seeded(snap);
    const first = await postsOf(fake, world.threads[0]);
    const second = await postsOf(fake, world.threads[1]);
    expect(first[1].id, 'the seeded id differs from the snapshot\'s, so the case can tell them apart').not.toBe(one[1].id);
    expect(first[2].id, 'the seeded id differs from the snapshot\'s, so the case can tell them apart').not.toBe(one[2].id);
    expect(first[2].currentPayload.body, 'a quote of a post of the same thread').toBe(`[quote=${first[1].id}]same thread[/quote] yes`);
    expect(second[1].currentPayload.body, 'a quote of a post of another thread').toBe(`[quote=${first[2].id}]another thread[/quote] yes`);
    expect(first[3].currentPayload.body, 'a quote that names no post of the snapshot').toBe(`[quote=${nowhere}]from nowhere[/quote] yes`);
  });

  test('in world.json, the Wiggler post shows the Front Door\'s sheet', async () => {
    const address = /\[img\](.+?)\[\/img\]/.exec(frontDoor.posts[0]!.body)?.[1];
    expect(address, 'the Front Door\'s first post holds an [img]').toBeTruthy();
    const { fake, world } = seeded(real);
    const posts = await postsTitled(fake, world, 'Look At My Wiggler Sprites');
    expect(posts[0]?.currentPayload.body, 'the first Wiggler post\'s body').toBe(`[img]${address}[/img]\n\nHe moves his legs when he walks. I will use this to make a game: a game about Wiggler`);
  });

  /* The sample has no staff character, so one of its repliers is made a Mod Bot in a third snapshot. */
  test.each<[string, any]>([...SNAPSHOTS, ['the sample with a staff character', altered(sample, { 'Otto Brandt': { staff: 'quality-control', office: 'mod' } })]])(
    'DeckWorld.authors of %s holds one entry for each character that is no staff, on an account that holds it',
    async (label, snap) => {
      const { fake, world } = seeded(snap);
      const wanted = [...charactersOf(snap).values()].filter((c) => c.staff === undefined).map((c) => c.name as string);
      expect(wanted.length, `${label} names characters`).toBeGreaterThan(0);
      expect(world.authors, 'DeckWorld.authors').toBeDefined();
      expect(Object.keys(world.authors).sort(), 'DeckWorld.authors\' names').toEqual(wanted.sort());
      for (const name of wanted) {
        const author = world.authors[name];
        fake.signInAs(author.account);
        expect((await fake.myCharacters()).map((c) => c.id), `signed in as ${name}'s account, myCharacters() holds it`).toContain(author.character);
        expect((await fake.profilePage(author.character))!.character.name, `${name}'s character has that name`).toBe(name);
      }
    },
  );

  test('in world.json, the five authors have five accounts, none of them `others` or a seat\'s, and each holds that author alone', async () => {
    const { fake, world } = seeded(real);
    const accounts = NAMES.map((name) => world.authors[name].account);
    expect(new Set(accounts).size, 'the five accounts differ').toBe(NAMES.length);
    for (const taken of [world.others, ...Object.values<any>(world.seats).map((s) => s.account)]) expect(accounts, 'an author\'s account is its own').not.toContain(taken);
    for (const name of NAMES) {
      fake.signInAs(world.authors[name].account);
      expect((await fake.myCharacters()).map((c) => c.id), `${name}'s account holds ${name} alone`).toEqual([world.authors[name].character]);
    }
  });

  test.each(SNAPSHOTS)('every author in %s has already entered, by a post outside world.threads', async (label, snap) => {
    const { fake, world } = seeded(snap);
    expect(world.threads, `${label}: world.threads holds the snapshot's threads and no other`).toHaveLength(snap.threads.length);
    const posts = new Set<string>();
    const authors = new Set<string>();
    for (const [i, id] of world.threads.entries()) {
      expect((await fake.thread(id))!.title, `${label}: thread ${i} is the snapshot's`).toBe(snap.threads[i].thread.title);
      for (const a of await postsOf(fake, id)) {
        posts.add(a.id);
        authors.add(a.character);
      }
    }
    expect(authors.size, `${label}: world.threads holds posts`).toBeGreaterThan(0);
    const entrances = await fake.entrances([...authors]);
    expect(entrances, `${label}: an entrance entry for each author`).toHaveLength(authors.size);
    for (const e of entrances) {
      const name = (await fake.profilePage(e.character))!.character.name;
      expect(e.entered, `${name} has entered`).toBe(true);
      expect(e.entrance !== null && posts.has(e.entrance), `${name}'s entrance is one of the posts of world.threads`).toBe(false);
    }
  });

  async function showsNoClass(label: string, snap: any) {
    const { fake, world } = seeded(snap);
    let seen = 0;
    for (const id of world.threads) {
      for (const a of await postsOf(fake, id)) {
        const profile = (await fake.profilePage(a.character))!;
        expect(profile.reveals, `${label}: ${profile.character.name} shows a revealed class`).toEqual([]);
        expect(profile.turns, `${label}: ${profile.character.name} shows an announced Turn`).toEqual([]);
        seen++;
      }
    }
    expect(seen, `${label}: world.threads holds posts`).toBeGreaterThan(0);
  }

  test('no character of world.sample.json has a class a reader\'s view shows [holds]', async () => {
    await showsNoClass('world.sample.json', sample);
  });

  test('no character of world.json has a class a reader\'s view shows', async () => {
    await showsNoClass('world.json', real);
  });
});
