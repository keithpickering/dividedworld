/**
 * Builder tests for a take replaying a real play (docs/plans/2026-12-21-effects-deck-plan.md, Task 11; Review focus, "A real play replayed"):
 * the page's parts (tools/deck/stage.mjs's PARTS) installed over the sample's seeded fake, and a play landed with its own caster, config, seed and id.
 */
import { beforeEach, describe, expect, test } from 'vitest';
import { createFake, type Fake } from '../../../../engine/ui/data/fake.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { DeckSnapshot } from '../../../../tools/deck/snapshot.ts';
import { PARTS } from '../../../../tools/deck/stage.mjs';
import { instance } from '../../index.ts';
import { objectOf } from '../steel-chair/objects.ts';
import { seedDeck, type DeckWorld } from './deck-world.ts';
import sample from './world.sample.json';

interface Take {
  play(spec: Record<string, unknown>): Promise<string>;
  replay(id: string): Promise<string>;
}

const PLAY = sample.threads[0]!.pages[0]!.plays[0]!;

let fake: Fake;
let world: DeckWorld;
let take: Take;

beforeEach(() => {
  fake = createFake({ instance });
  world = seedDeck(fake, sample as unknown as DeckSnapshot);
  const reader = fake.seed.account('deck-test-reader');
  fake.signInAs(reader);
  /* The stage's own `seatOf` and `signBack` (Deck.board.stories.tsx), for a page sitting as the reader. */
  const page = { seatOf: (key: string) => world.seats[key]!, signBack: () => { fake.signInAs(reader); } };
  const win: { __kbDeck: unknown; __deckTake?: Take } = { __kbDeck: { ...world, ...page, fake, reader, seat: null } };
  new Function('window', PARTS)(win);
  take = win.__deckTake!;
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const onPost = async (post: string, id: string): Promise<Act | undefined> => (await fake.postPlays([post])).plays.find((a) => a.id === id);

describe('a real play replayed', () => {
  test('replay lands the snapshot\'s play with its own id, caster, post, card and config', async () => {
    const kept = world.plays[0]!;
    expect(await take.replay(PLAY.id)).toBe(PLAY.id);
    const act = (await onPost(kept.post, PLAY.id))!;
    expect(act).toMatchObject({ kind: 'card', character: kept.caster, targetActId: kept.post });
    expect(act.payload).toMatchObject({ card: 'whoops', config: { color: '#ff2bd6' }, layer: 1 });
    expect(objectOf(act.id)).toEqual(objectOf(PLAY.id));
  });

  test('a seed given lands as config.seed, and a seed already in the config is kept', async () => {
    const { post, caster } = world.plays[0]!;
    await take.play({ id: 'aaaaaaaa-0000-4000-8000-000000000001', caster, post, card: 'whoops', config: { color: '#00ffaa' }, seed: 7 });
    await take.play({ id: 'aaaaaaaa-0000-4000-8000-000000000002', caster, post, card: 'whoops', config: { color: '#00ffaa', seed: 9 }, seed: null });
    const first = (await onPost(post, 'aaaaaaaa-0000-4000-8000-000000000001'))!;
    const second = (await onPost(post, 'aaaaaaaa-0000-4000-8000-000000000002'))!;
    expect(first.payload).toMatchObject({ config: { color: '#00ffaa', seed: 7 }, layer: 1 });
    expect(second.payload).toMatchObject({ config: { color: '#00ffaa', seed: 9 }, layer: 2 });
  });

  test('a seat\'s character casts a play given by id, on a post named by number, with the key the server drew', async () => {
    const id = await take.play({ id: 'aaaaaaaa-0000-4000-8000-000000000003', seat: Object.keys(world.seats)[0], seq: 1, card: 'whoops', config: { color: '#00ffaa' }, drawn: 'gold' });
    const [first] = await fake.acts(world.threads[0]!, 1, 1);
    const act = (await onPost(first!.id, id))!;
    expect(act.character).toBe(Object.values(world.seats)[0]!.character);
    expect(act.payload).toMatchObject({ drawn: 'gold' });
  });

  test('the replayed Act is sent live on its thread', async () => {
    const heard: string[] = [];
    fake.subscribeThread(world.threads[0]!, { onAct: (a: Act) => heard.push(a.id) });
    await tick();
    await take.replay(PLAY.id);
    await tick();
    expect(heard).toContain(PLAY.id);
  });

  test('the same id twice is refused, naming it', async () => {
    await take.replay(PLAY.id);
    await expect(take.replay(PLAY.id)).rejects.toThrow(PLAY.id);
  });

  test('an id the snapshot does not hold is refused, naming it and those held', async () => {
    await expect(take.replay('nope')).rejects.toThrow(new RegExp(`nope.*${PLAY.id}`));
  });

  test('a play without an id is a seat\'s live play under the backend\'s own id', async () => {
    const seat = Object.keys(world.seats)[0]!;
    const id = await take.play({ seat, card: 'whoops', seq: 1, config: { color: '#00ffaa' } });
    expect(id).toMatch(/^00000000-0000-4000-8000-/);
  });

  test('a seat\'s fresh play given a drawn key is written live with it, under the backend\'s own id', async () => {
    const seat = Object.keys(world.seats)[0]!;
    const id = await take.play({ seat, card: 'whoops', seq: 1, config: { color: '#00ffaa' }, drawn: 'plate-3' });
    expect(id).toMatch(/^00000000-0000-4000-8000-/);
    const [first] = await fake.acts(world.threads[0]!, 1, 1);
    const act = (await onPost(first!.id, id))!;
    expect(act.character).toBe(world.seats[seat]!.character);
    expect(act.payload).toMatchObject({ drawn: 'plate-3' });
  });

  test('a seat\'s play passes its first draw on to the backend\'s play', async () => {
    const seen: unknown[][] = [];
    const real = fake.playCard.bind(fake);
    (fake as { playCard: Fake['playCard'] }).playCard = (...a: Parameters<Fake['playCard']>) => { seen.push(a); return real(...a); };
    const seat = Object.keys(world.seats)[0]!;
    await take.play({ seat, card: 'whoops', seq: 1, config: { color: '#00ffaa' }, first: { strokes: [] } });
    expect(seen[0]![5]).toBe('post');
    expect(seen[0]![7]).toEqual({ strokes: [] });
  });

  test('a seat\'s thread card is cast on the thread its post is in, from that post', async () => {
    const seat = Object.keys(world.seats)[0]!;
    const [first] = await fake.acts(world.threads[0]!, 1, 1);
    const id = await take.play({ seat, card: 'feelin-glam', post: first!.id, reach: 'thread' });
    expect(id).toMatch(/^00000000-0000-4000-8000-/);
    await expect(take.play({ seat, card: 'feelin-glam', seq: 1, reach: 'board' })).rejects.toThrow(/reach/);
  });

  test('a seed with no id is refused, since only a play written as the server wrote it carries one', async () => {
    const seat = Object.keys(world.seats)[0]!;
    await expect(take.play({ seat, card: 'whoops', seq: 1, config: { color: '#00ffaa' }, seed: 7 })).rejects.toThrow(/seed/);
  });

  test('a written play (with an id or a drawn key) given use, reach thread or first is refused, naming them', async () => {
    const seat = Object.keys(world.seats)[0]!;
    const written = { seat, card: 'whoops', seq: 1, config: { color: '#00ffaa' } };
    await expect(take.play({ ...written, drawn: 'gold', use: true })).rejects.toThrow(/written.*\buse\b/);
    await expect(take.play({ ...written, drawn: 'gold', reach: 'thread' })).rejects.toThrow(/written.*reach: 'thread'/);
    await expect(take.play({ ...written, id: 'aaaaaaaa-0000-4000-8000-000000000004', first: { strokes: [] } })).rejects.toThrow(/written.*\bfirst\b/);
  });

  test('a replay keeps the play\'s own message', async () => {
    expect(world.plays[0]!.message).toBe(PLAY.currentPayload.message);
    await take.replay(PLAY.id);
    const act = (await onPost(world.plays[0]!.post, PLAY.id))!;
    expect(act.payload).toMatchObject({ message: PLAY.currentPayload.message });
  });

  test('a seat\'s Use (Kick Me, on its own post) goes through the backend\'s use path', async () => {
    const seat = Object.keys(world.seats)[0]!;
    const own = fake.seed.post(world.threads[0]!, world.seats[seat]!.character, 'Mine.');
    const id = await take.play({ seat, card: 'kick-me', post: own, use: true });
    const act = (await onPost(own, id))!;
    expect(act.payload).toMatchObject({ card: 'kick-me' });
    expect(act.character).toBe(world.seats[seat]!.character);
  });

  test('seedDeck keeps the key the server drew, and null where there was none', () => {
    expect(world.plays[0]!.drawn).toBeNull();
    const t = sample.threads[0]!;
    const drawn = { ...sample, threads: [{ ...t, pages: t.pages.map((p) => ({ ...p, plays: p.plays.map((a) => ({ ...a, currentPayload: { ...a.currentPayload, drawn: 'gold' } })) })) }] };
    expect(seedDeck(createFake({ instance }), drawn as unknown as DeckSnapshot).plays[0]!.drawn).toBe('gold');
  });
});
