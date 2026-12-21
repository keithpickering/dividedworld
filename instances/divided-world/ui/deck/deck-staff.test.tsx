/**
 * Builder tests for seedDeck, on a snapshot made here and not the sample (docs/plans/2026-12-21-effects-deck-plan.md, Task 7): a Mod Bot's post and play seed as
 * staff, a caster who wrote no post resolves from the page's `people`, and an author with no profile is named from `people`.
 */
import { describe, expect, test } from 'vitest';
import { createFake, type Fake } from '../../../../engine/ui/data/fake.ts';
import { snapshot } from '../../../../tools/deck/snapshot.ts';
import { instance } from '../../index.ts';
import { seedDeck } from './deck-world.ts';

const HOUR = 3_600_000;
const CARDS = instance.cards.map((c) => c.key);

/** A source world: a player's post, a Mod Bot's post, a Whoops! from a player who wrote nothing and one from the Mod Bot, read as a reader. */
async function source() {
  const fake: Fake = createFake({ instance });
  const now = fake.clock.now();
  const klass = instance.classes[0]!.key;
  const a = fake.seed.account('src-author', { seasoned: true });
  const c = fake.seed.account('src-caster', { seasoned: true });
  const reader = fake.seed.account('src-reader', { seasoned: true });
  const author = fake.seed.character(a, 'Author One', klass, { at: now - 50 * HOUR });
  const caster = fake.seed.character(c, 'Silent Caster', klass, { at: now - 50 * HOUR });
  const bot = fake.seed.staff('rulebot', 'Rule Bot', 'mod', { title: 'Mod Bot: Rules', signature: 'Rules are rules.', at: now - 60 * HOUR });
  fake.seed.staffProfile('rulebot', { mood: 'stern', signature: 'Rules are rules.' });
  const { thread, act } = fake.seed.thread('general', author, 'a thread', 'The first post.', { at: now - 20 * HOUR });
  const warned = fake.seed.staffPost(bot, thread, 'A word from the staff.', { at: now - 19 * HOUR });
  const byPlayer = fake.seed.card(caster, act, 'whoops', { config: { color: '#ff2bd6' }, message: 'oops', at: now - 18 * HOUR });
  const byBot = fake.seed.card(bot, warned, 'whoops', { config: { color: '#00ffaa' }, message: 'rule', at: now - 17 * HOUR });
  fake.signInAs(reader);
  return { snap: await snapshot(fake, { threads: [thread], effectCards: CARDS }), author, caster, bot, byPlayer, byBot };
}

function seeded(snap: Awaited<ReturnType<typeof source>>['snap']) {
  const fake: Fake = createFake({ instance });
  const world = seedDeck(fake, snap);
  fake.signInAs(fake.seed.account('deck-test-reader'));
  return { fake, world };
}

describe('seedDeck with a Mod Bot and a silent caster', () => {
  test('a Mod Bot\'s post is a staff post by a staff character that no player holds', async () => {
    const { snap, bot } = await source();
    const { fake, world } = seeded(snap);
    const staffId = world.ids.characters[bot]!;
    expect(staffId).toBeDefined();
    const person = (await fake.profilePage(staffId))!.character;
    expect(person.staff).toBe('rulebot');
    expect(person.name).toBe('Rule Bot');
    expect(person.title).toBe('Mod Bot: Rules');
    expect(await fake.staffProfile('rulebot')).toMatchObject({ mood: 'stern', signature: 'Rules are rules.' });
    fake.signInAs(world.others);
    expect((await fake.myCharacters()).map((c) => c.id)).not.toContain(staffId);
    const page = await fake.threadPage(world.threads[0]!, { page: 1 }, null, CARDS);
    expect(page!.acts.filter((a) => a.kind === 'post').map((a) => [a.character, (a.currentPayload as any).body])).toContainEqual([staffId, 'A word from the staff.']);
  });

  test('each play\'s caster resolves to the fake\'s: the Mod Bot\'s to its staff id, a caster who wrote no post to an `others` character with no class shown; nothing is landed', async () => {
    const { snap, caster, bot, byPlayer, byBot } = await source();
    const { fake, world } = seeded(snap);
    const player = world.plays.find((p) => p.id === byPlayer)!;
    const staff = world.plays.find((p) => p.id === byBot)!;
    expect(staff.caster).toBe(world.ids.characters[bot]);
    expect(player.caster).toBe(world.ids.characters[caster]);
    expect(player.caster).not.toBe(caster);
    expect(player.post).toBe(world.ids.acts[snap.threads[0]!.pages[0]!.acts[0]!.id]);
    fake.signInAs(world.others);
    expect((await fake.myCharacters()).map((c) => c.id)).toContain(player.caster);
    const profile = (await fake.profilePage(player.caster))!;
    expect(profile.character.name).toBe('Silent Caster');
    expect(profile.reveals).toEqual([]);
    const page = await fake.threadPage(world.threads[0]!, { page: 1 }, null, CARDS);
    expect(page!.plays).toEqual([]);
  });

  test('an author with no profile in the snapshot is named from the page\'s people, not "Unknown poster"', async () => {
    const { snap, author } = await source();
    const t = snap.threads[0]!;
    const bare = { ...snap, threads: [{ ...t, profiles: Object.fromEntries(Object.entries(t.profiles).filter(([id]) => id !== author)) }] };
    const { fake, world } = seeded(bare);
    expect((await fake.profilePage(world.ids.characters[author]!))!.character.name).toBe('Author One');
  });
});

describe('seedDeck, a thread a Mod Bot opens and a thread named twice', () => {
  async function opened() {
    const fake: Fake = createFake({ instance });
    const now = fake.clock.now();
    const a = fake.seed.account('src-author', { seasoned: true });
    const reader = fake.seed.account('src-reader', { seasoned: true });
    const author = fake.seed.character(a, 'Author One', instance.classes[0]!.key, { at: now - 50 * HOUR });
    const bot = fake.seed.staff('rulebot', 'Rule Bot', 'mod', { at: now - 60 * HOUR });
    const { thread } = fake.seed.thread('general', bot, 'notice', 'Staff notice.', { at: now - 20 * HOUR });
    fake.seed.post(thread, author, 'A reply.', { at: now - 19 * HOUR });
    fake.signInAs(reader);
    return { snap: await snapshot(fake, { threads: [thread], effectCards: CARDS }), bot };
  }

  test('a thread whose first post is a Mod Bot\'s is seeded, opened by the staff character', async () => {
    const { snap, bot } = await opened();
    const { fake, world } = seeded(snap);
    expect(world.threads).toHaveLength(1);
    const page = await fake.threadPage(world.threads[0]!, { page: 1 }, null, CARDS);
    const posts = page!.acts.filter((a) => a.kind === 'post');
    expect(posts.map((a) => (a.currentPayload as any).body)).toEqual(['Staff notice.', 'A reply.']);
    expect(posts[0]!.character).toBe(world.ids.characters[bot]);
  });

  test('a thread named twice in the snapshot is seeded once', async () => {
    const { snap } = await opened();
    const { world } = seeded({ ...snap, threads: [snap.threads[0]!, snap.threads[0]!] });
    expect(world.threads).toHaveLength(1);
  });
});
