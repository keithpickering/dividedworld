import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide, ACTION_NAMES, ONCE, LETTER_MAX } from './actions.ts';
import type { Instance } from './types.ts';
import { systemSettings, testCosmeticsContent, testSystem, testGroups } from './test-system.ts';

const splat = { key: 'splat', name: 'Splat', alignment: 'salty' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };
// A card beyond a post (docs/plans/2026-11-01-card-reach-plan.md, Task 3).
const sparkle = { ...splat, key: 'sparkle', name: 'Sparkle', rarity: 'uncommon' as const, reaches: ['character' as const, 'thread' as const], lasts: { unit: 'day' as const, count: 1 } };
// A board card, written in a thread on its board (0438).
const quake = { ...splat, key: 'quake', name: 'Quake', rarity: 'legendary' as const, reaches: ['board' as const], lasts: { unit: 'day' as const, count: 1 } };
const instance: Instance = {
  key: 'test-world', name: 'Test World', system: testSystem, classes: [{ key: 'a', name: 'A', earn: () => [] }], cards: [splat, sparkle, quake], withdrawn: [],
  reactions: [{ key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' }],
  settings: {
    walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0.2, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 2, crowdPayMost: 10, charactersPerPlayer: 6, settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', invitesPerPlayer: 3, inviteLifetime: { unit: 'day', count: 7 }, editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } },  jobGraceMinutes: {}, hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
    settlementLength: { unit: 'day', count: 1 }, seasonLength: { unit: 'month', count: 3 }, turnCooldown: { unit: 'day', count: 30 }, registrationMode: 'invite',
    postMaxLength: 50, pollOptionsMax: 10, pollQuestionMax: 200, pollOptionMax: 100, pollLastsMin: { unit: 'hour', count: 1 }, pollLastsMax: { unit: 'day', count: 14 }, titleMaxLength: 10, postsPerPage: 20, hotReplies: 10, searchLanguage: 'english', searchRankPool: 5000, cardSettings: {}, economy: {}, ...systemSettings,
  },
  ranks: [{ name: 'Rookie', from: 0 }], groups: testGroups, pipStyles: [{ key: 'default', name: 'Default', full: '●', empty: '○' }], boards: [{ slug: 'general', name: 'General', description: '' }],
  copy: { rosterThreadTitle: 'S{season} Promos' },
  packs: [], machine: [{ item: { card: 'splat' }, availability: 'onSale', price: 100 }], ...testCosmeticsContent,
};
const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const refusal2 = (request: unknown, on: Instance) => { const d = decide(request, on); return d.ok ? '' : `${d.field}: ${d.why}`; };
const refusal = (request: unknown) => { const d = decide(request, instance); return d.ok ? null : `${d.field}: ${d.why}`; };

test('each action is decided into the SQL function that writes it, with that function\'s arguments', () => {
  assert.deepEqual(decide({ action: 'startThread', board: 'general', character: id, title: 'Hello', body: 'First.' }, instance),
    { ok: true, rpc: 'start_thread', args: { board_slug: 'general', through: id, title: 'Hello', body: 'First.' } });
  assert.deepEqual(decide({ action: 'post', thread: other, character: id, body: 'Reply.' }, instance),
    { ok: true, rpc: 'post', args: { in_thread: other, through: id, body: 'Reply.', quoting: null } });
  assert.deepEqual(decide({ action: 'post', thread: other, character: id, body: 'Reply.', quote: other }, instance),
    { ok: true, rpc: 'post', args: { in_thread: other, through: id, body: 'Reply.', quoting: other } });
  assert.deepEqual(decide({ action: 'edit', post: other, character: id, body: 'Fixed.' }, instance),
    { ok: true, rpc: 'edit_post', args: { target: other, through: id, body: 'Fixed.' } });
  assert.deepEqual(decide({ action: 'spin', origin: other, character: id, title: 'Spun', body: '' }, instance),
    { ok: true, rpc: 'spin', args: { origin: other, through: id, title: 'Spun', body: '', at_post: null } });
  assert.deepEqual(decide({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'I was wrong.' }, instance),
    { ok: true, rpc: 'apologize', args: { in_move: other, through: id, title: 'Sorry', body: 'I was wrong.' } });
  assert.deepEqual(decide({ action: 'react', act: other, character: id, kind: 'fire' }, instance),
    { ok: true, rpc: 'react', args: { target: other, through: id, reaction: 'fire' } });
  // A post-local kind (a card added it to one post) is a well-formed `x-` key: the database, which holds the post's kinds, decides whether this post has it.
  assert.deepEqual(decide({ action: 'react', act: other, character: id, kind: 'x-1f480' }, instance),
    { ok: true, rpc: 'react', args: { target: other, through: id, reaction: 'x-1f480' } });
});

test('a play carries what it wraps as gift_card, gift_config, gift_how and gift_gear, apart from the box\'s own configuration; an open names the box', () => {
  const present = { ...splat, key: 'present', name: 'Present', wraps: true as const };
  const where: Instance = { ...instance, cards: [...instance.cards, present] };
  const play = (more: object = {}) => ({ action: 'playCard', card: 'present', character: id, target: other, ...more });
  const argsOf = (r: object) => (decide(r, where) as unknown as { args: object }).args;
  const base = { card: 'present', through: id, target: other, config: {}, message: '' };
  assert.deepEqual(argsOf(play({ gift: { kind: 'card', card: 'splat', config: { color: 'red' }, how: 'spring' } })),
    { ...base, gift_card: 'splat', gift_config: { color: 'red' }, gift_how: 'spring' }, 'a card to spring travels apart from config');
  assert.deepEqual(argsOf(play({ gift: { kind: 'card', card: 'splat', config: {}, how: 'give' } })),
    { ...base, gift_card: 'splat', gift_config: {}, gift_how: 'give' }, 'a card to give');
  assert.deepEqual(argsOf(play({ gift: { kind: 'gear', gear: 'hat' } })), { ...base, gift_how: 'give', gift_gear: 'hat' }, 'a gear is always given, and names no card');
  assert.deepEqual(argsOf(play()), base, 'no gift is no argument');
  const wrong = 'gift: is a card to play or give, or a gear';
  assert.equal(refusal2(play({ gift: 'splat' }), where), wrong);
  assert.equal(refusal2(play({ gift: { card: 'splat', config: {} } }), where), wrong, 'a card with no kind and no how is neither');
  assert.equal(refusal2(play({ gift: { kind: 'card', card: 7, config: {}, how: 'spring' } }), where), wrong);
  assert.equal(refusal2(play({ gift: { kind: 'card', card: 'splat', config: [], how: 'spring' } }), where), wrong);
  assert.equal(refusal2(play({ gift: { kind: 'card', card: 'splat', config: {}, how: 'lend' } }), where), wrong);
  assert.equal(refusal2(play({ gift: { kind: 'gear', gear: 7 } }), where), wrong);
  assert.equal(refusal2(play({ gift: { kind: 'gear' } }), where), wrong);
  assert.equal(refusal2(play({ gift: { kind: 'sock', gear: 'hat' } }), where), wrong);
  assert.deepEqual(decide({ action: 'openGift', box: other }, instance), { ok: true, rpc: 'open_gift', args: { box: other }, asService: true });
  assert.match(refusal({ action: 'openGift' }) ?? '', /^box:/);
});

test('a card that carries a reply sends the reply and its framing with the play; any other card sends neither', () => {
  const cutter = { ...splat, key: 'cutter', name: 'Cutter', replies: true as const };
  const where: Instance = { ...instance, cards: [...instance.cards, cutter] };
  const play = (card: string, more: object = {}) => ({ action: 'playCard', card, character: id, target: other, ...more });
  assert.deepEqual(decide(play('cutter', { body: 'Cutting in.', framing: [other, other, id] }), where),
    { ok: true, rpc: 'play_card', args: { card: 'cutter', through: id, target: other, config: {}, message: '', reply: 'Cutting in.', framing: [other, id] }, asService: true, needsTarget: true, play: 'cast' });
  assert.deepEqual((decide(play('cutter', { body: 'Cutting in.' }), where) as unknown as { args: object }).args,
    { card: 'cutter', through: id, target: other, config: {}, message: '', reply: 'Cutting in.' }, 'no framing is no argument');
  // A missing or blank reply is refused in the card's own plain words (the owner's answer on #594, 2026-11-13), the ones play_card says of one with no letter or digit.
  assert.equal(refusal2(play('cutter'), where), 'body: write the reply this card carries');
  assert.equal(refusal2(play('cutter', { body: '   ' }), where), 'body: write the reply this card carries');
  assert.equal(refusal2(play('cutter', { body: 7 }), where), 'body: write the reply this card carries');
  assert.equal(refusal2(play('cutter', { body: 'x'.repeat(51) }), where), 'body: is longer than 50 characters');
  const other2 = decide(play('splat', { body: 'Ignored.', framing: [id] }), where) as unknown as { args: object };
  assert.deepEqual(other2.args, { card: 'splat', through: id, target: other, config: {}, message: '' }, 'a card without the flag sends neither');
  assert.equal(refusal2(play('splat', { body: 'x'.repeat(500) }), where), '', 'and does not read the body');
});

test('framing passes through on a post, a thread start, a spin and an apology: the first five distinct ids, and nothing when there are none', () => {
  const six = [id, other, '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666'];
  assert.deepEqual(decide({ action: 'post', thread: other, character: id, body: 'R.', framing: [other, other, id] }, instance),
    { ok: true, rpc: 'post', args: { in_thread: other, through: id, body: 'R.', quoting: null, framing: [other, id] } });
  assert.deepEqual(decide({ action: 'startThread', board: 'general', character: id, title: 'T', body: 'B', framing: six }, instance),
    { ok: true, rpc: 'start_thread', args: { board_slug: 'general', through: id, title: 'T', body: 'B', framing: six.slice(0, 5) } });
  assert.deepEqual(decide({ action: 'spin', origin: other, character: id, title: 'S', body: '', framing: [id] }, instance),
    { ok: true, rpc: 'spin', args: { origin: other, through: id, title: 'S', body: '', at_post: null, framing: [id] } });
  assert.deepEqual(decide({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'B', framing: [id, id] }, instance),
    { ok: true, rpc: 'apologize', args: { in_move: other, through: id, title: 'Sorry', body: 'B', framing: [id] } });
  assert.deepEqual(decide({ action: 'post', thread: other, character: id, body: 'R.', framing: [] }, instance),
    { ok: true, rpc: 'post', args: { in_thread: other, through: id, body: 'R.', quoting: null } });
  assert.match(refusal({ action: 'post', thread: other, character: id, body: 'R.', framing: ['nope'] }) ?? '', /^framing:/);
  assert.match(refusal({ action: 'post', thread: other, character: id, body: 'R.', framing: 'x' }) ?? '', /^framing:/);
});

test('a request that is not one of the actions is refused', () => {
  assert.match(refusal({ action: 'delete', act: other }) ?? '', /^action:/);
  assert.match(refusal(null) ?? '', /^action:/);
  assert.match(refusal('post') ?? '', /^action:/);
});

test('ids that are not ids are refused, by the field they were given in', () => {
  assert.match(refusal({ action: 'post', thread: 'nope', character: id, body: 'x' }) ?? '', /^thread:/);
  assert.match(refusal({ action: 'post', thread: other, character: 7, body: 'x' }) ?? '', /^character:/);
  assert.match(refusal({ action: 'post', thread: other, character: id, body: 'x', quote: 'q' }) ?? '', /^quote:/);
});

test('a post\'s text is something, and no longer than the instance allows, counted in characters', () => {
  for (const blank of ['   ', '\n\t', '\u00a0', '\u200b\u200b', '\u3000\ufeff']) {
    assert.match(refusal({ action: 'post', thread: other, character: id, body: blank }) ?? '', /^body:.*empty/, JSON.stringify(blank));
  }
  assert.match(refusal({ action: 'post', thread: other, character: id, body: 'x'.repeat(51) }) ?? '', /^body:.*50/);
  assert.equal(refusal({ action: 'post', thread: other, character: id, body: 'x'.repeat(50) }), null);
  // Fifty emoji are fifty characters, though a hundred UTF-16 units: SQL's char_length counts the same way.
  assert.equal(refusal({ action: 'post', thread: other, character: id, body: '🔥'.repeat(50) }), null);
  assert.match(refusal({ action: 'edit', post: other, character: id, body: '' }) ?? '', /^body:/);
  assert.match(refusal({ action: 'post', thread: other, character: id, body: 7 }) ?? '', /^body:/);
});

test('a title is something, and no longer than the instance allows', () => {
  assert.match(refusal({ action: 'startThread', board: 'general', character: id, title: ' ', body: 'x' }) ?? '', /^title:/);
  assert.match(refusal({ action: 'spin', origin: other, character: id, title: 'x'.repeat(11) }) ?? '', /^title:.*10/);
  assert.match(refusal({ action: 'startThread', board: 'Not A Slug', character: id, title: 'x', body: 'x' }) ?? '', /^board:/);
});

test('a spin\'s own words may be empty, and are bounded like a post\'s', () => {
  assert.equal(refusal({ action: 'spin', origin: other, character: id, title: 'Spun' }), null);
  assert.match(refusal({ action: 'spin', origin: other, character: id, title: 'Spun', body: 'x'.repeat(51) }) ?? '', /^body:/);
});

// The post a spin was pressed on (docs/plans/2026-11-12-spin-at-post-design.md, section 1): an id or nothing, as a post's quote is.
test('a spin may name the post it was pressed on', () => {
  const at = (request: object) => { const d = decide({ action: 'spin', origin: other, character: id, title: 'Spun', ...request }, instance); return d.ok ? (d.args as { at_post?: unknown }).at_post : `${d.field}: ${d.why}`; };
  assert.equal(at({ at: id }), id);
  assert.equal(at({}), null);
  assert.match(String(at({ at: 'nope' })), /^at:/);
});

test('an apology names a move, and has a title and words of its own, bounded like a spin\'s', () => {
  assert.equal(refusal({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'x' }), null);
  assert.match(refusal({ action: 'apologize', character: id, title: 'Sorry', body: 'x' }) ?? '', /^move:/);
  assert.match(refusal({ action: 'apologize', move: 'nope', character: id, title: 'Sorry', body: 'x' }) ?? '', /^move:/);
  assert.match(refusal({ action: 'apologize', move: other, character: id, title: ' ', body: 'x' }) ?? '', /^title:/);
  assert.match(refusal({ action: 'apologize', move: other, character: id, title: 'x'.repeat(11), body: 'x' }) ?? '', /^title:.*10/);
  assert.match(refusal({ action: 'apologize', move: other, character: id, title: 'Sorry', body: '' }) ?? '', /^body:/);
  assert.match(refusal({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'x'.repeat(51) }) ?? '', /^body:/);
});

test('a reaction the instance does not have is refused', () => {
  assert.match(refusal({ action: 'react', act: other, character: id, kind: 'shrug' }) ?? '', /^kind:.*shrug/);
  assert.match(refusal({ action: 'react', act: other, character: id, kind: 'x-zz' }) ?? '', /^kind:.*x-zz/);
  assert.match(refusal({ action: 'react', act: other, character: id, kind: 'x-d83d-de00' }) ?? '', /^kind:/);
});

test('a card is bought from a slot at the price the screen showed, by the service, for the caller', () => {
  assert.deepEqual(decide({ action: 'buyCard', slot: other, price: 250 }, instance), { ok: true, rpc: 'buy_card', args: { slot: other, price: 250 }, asService: true });
  assert.match(refusal({ action: 'buyCard', slot: 'nothing', price: 250 }) ?? '', /^slot:/);
  assert.match(refusal({ action: 'buyCard', slot: other }) ?? '', /^price:/);
  assert.match(refusal({ action: 'buyCard', slot: other, price: 0 }) ?? '', /^price:/);
  assert.match(refusal({ action: 'buyCard', slot: other, price: 1.5 }) ?? '', /^price:/);
  assert.match(refusal({ action: 'buyCard', card: 'splat' }) ?? '', /^slot:/, 'a card is no longer bought by its key');
});

test('a pack is bought from a slot and names the slot and the price the screen showed', () => {
  assert.deepEqual(decide({ action: 'buyPack', slot: other, price: 300 }, instance), { ok: true, rpc: 'buy_pack', args: { slot: other, price: 300 }, asService: true });
  assert.match(refusal({ action: 'buyPack', slot: 'nothing', price: 300 }) ?? '', /^slot:/);
  assert.match(refusal({ action: 'buyPack', slot: other }) ?? '', /^price:/);
  assert.match(refusal({ action: 'buyPack', slot: other, price: -3 }) ?? '', /^price:/);
});

test('a play names the card, the character, the post and the caster\'s configuration; its price waits on the post', () => {
  assert.deepEqual(decide({ action: 'playCard', card: 'splat', character: id, target: other, config: { color: 'red' } }, instance),
    { ok: true, rpc: 'play_card', args: { card: 'splat', through: id, target: other, config: { color: 'red' }, message: '' }, asService: true, needsTarget: true, play: 'cast' });
  assert.equal((decide({ action: 'playCard', card: 'splat', character: id, target: other, message: 'Take that.' }, instance) as unknown as { args: { message: unknown } }).args.message, 'Take that.', 'the caster\'s message travels to the card\'s rules');
  assert.match(refusal({ action: 'playCard', card: 'nothing', character: id, target: other }) ?? '', /^card:/);
  const writing = { ...splat, key: 'typewriter', name: 'Typewriter', writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
  const where = (oldVoice: boolean): Instance => ({ ...instance, cards: [...instance.cards, writing], settings: { ...instance.settings, oldVoice } });
  assert.equal(decide({ action: 'playCard', card: 'typewriter', character: id, target: other }, where(true)).ok, true, 'a card that writes is played where the old voice runs');
  assert.equal(decide({ action: 'playCard', card: 'typewriter', character: id, target: other }, where(false)).ok, false, 'and refused where it does not');
  assert.match(refusal2({ action: 'playCard', card: 'typewriter', character: id, target: other }, where(false)), /^card: The old voice isn't running/);
  assert.match(refusal({ action: 'playCard', card: 'splat', character: id, target: 'x' }) ?? '', /^target:/);
});

test('a Set reads an optional `when` into its conditions, and refuses a shape that is not one', () => {
  const who = { except: true, characters: [id, other] };
  const base = { action: 'setCard', card: 'splat', character: id, target: other };
  assert.deepEqual(decide({ ...base, when: { says: 'nice try', passage: 'the punchline', who } }, instance),
    { ok: true, rpc: 'set_card', args: { card: 'splat', through: id, target: other, config: {}, conditions: { says: 'nice try', passage: 'the punchline', who } }, asService: true, needsTarget: true, play: 'set' });
  assert.deepEqual((decide({ ...base, when: { passage: 'x', who: null } }, instance) as unknown as { args: { conditions: unknown } }).args.conditions, { passage: 'x' });
  for (const empty of [undefined, null, {}]) assert.equal('conditions' in (decide({ ...base, when: empty }, instance) as unknown as { args: object }).args, false, JSON.stringify(empty));
  for (const bad of ['says', 3, ['x'], { says: 3 }, { passage: [] }, { who: 'me' }, { who: { characters: [id] } }, { who: { except: 'no', characters: [id] } }, { who: { except: false, characters: 'x' } }, { who: { except: false, characters: ['nope'] } }, { who: { except: false, characters: [3] } }]) {
    assert.match(refusal({ ...base, when: bad }) ?? '', /^when:/, JSON.stringify(bad));
  }
});

test('a Set names the card, the character, the post and the configuration, and carries no message; a Use is a play on the caller\'s own post', () => {
  assert.deepEqual(decide({ action: 'setCard', card: 'splat', character: id, target: other, config: { ink: 'red' } }, instance),
    { ok: true, rpc: 'set_card', args: { card: 'splat', through: id, target: other, config: { ink: 'red' } }, asService: true, needsTarget: true, play: 'set' });
  assert.deepEqual(decide({ action: 'setCard', card: 'splat', character: id, target: other }, instance),
    { ok: true, rpc: 'set_card', args: { card: 'splat', through: id, target: other, config: {} }, asService: true, needsTarget: true, play: 'set' });
  assert.deepEqual(decide({ action: 'useCard', card: 'splat', character: id, target: other, message: 'Mine.' }, instance),
    { ok: true, rpc: 'play_card', args: { card: 'splat', through: id, target: other, config: {}, message: 'Mine.' }, asService: true, needsTarget: true, play: 'use' });
  for (const action of ['setCard', 'useCard']) {
    assert.match(refusal({ action, card: 'nothing', character: id, target: other }) ?? '', /^card:/, action);
    assert.match(refusal({ action, card: 'splat', character: 'x', target: other }) ?? '', /^character:/, action);
    assert.match(refusal({ action, card: 'splat', character: id, target: 'x' }) ?? '', /^target:/, action);
  }
});

test('a take-back names the character and the set Act, and is the service\'s call for the account', () => {
  assert.deepEqual(decide({ action: 'takeBack', character: id, set: other }, instance),
    { ok: true, rpc: 'take_back', args: { through: id, set_act: other }, asService: true });
  assert.match(refusal({ action: 'takeBack', character: 'x', set: other }) ?? '', /^character:/);
  assert.match(refusal({ action: 'takeBack', character: id, set: 'x' }) ?? '', /^set:/);
  assert.match(refusal({ action: 'takeBack', character: id }) ?? '', /^set:/);
});

test('saving an effect\'s state names the play, the character and the state', () => {
  assert.deepEqual(decide({ action: 'saveEffect', play: other, character: id, state: { strokes: [] } }, instance),
    { ok: true, rpc: 'save_effect_state', args: { through: id, on_play: other, state: { strokes: [] } }, asService: true, needsCardOfPlay: true });
  assert.match(refusal({ action: 'saveEffect', play: other, character: id }) ?? '', /^state:/);
});

test('ending a card names the play, a uuid, and is the player\'s own call (the database asks whether the player is an admin)', () => {
  assert.deepEqual(decide({ action: 'reverseCard', play: other }, instance), { ok: true, rpc: 'reverse_card', args: { play: other } });
  assert.match(refusal({ action: 'reverseCard' }) ?? '', /^play:/);
  assert.match(refusal({ action: 'reverseCard', play: 'not-a-uuid' }) ?? '', /^play:/);
});

test('a Turn names the character, a class the instance has, how loud it is, and which of its classes it names; announced names its thread', () => {
  assert.deepEqual(decide({ action: 'turn', character: id, class: 'a', loudness: 'silent' }, instance),
    { ok: true, rpc: 'turn', args: { through: id, to_class: 'a', loudness: 'silent', show_from: false, show_to: false } });
  assert.deepEqual(decide({ action: 'turn', character: id, class: 'a', loudness: 'announced', showFrom: true, showTo: true, thread: other }, instance),
    { ok: true, rpc: 'turn', args: { through: id, to_class: 'a', loudness: 'announced', show_from: true, show_to: true, in_thread: other } });
  assert.deepEqual(decide({ action: 'turn', character: id, class: 'a', loudness: 'announced', showTo: true, thread: other }, instance),
    { ok: true, rpc: 'turn', args: { through: id, to_class: 'a', loudness: 'announced', show_from: false, show_to: true, in_thread: other } });
  // An announced Turn is posted at once, so it names where: refused before the call, as an unmask is.
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'announced', showTo: true }) ?? '', /^thread:/);
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'announced', thread: 'x' }) ?? '', /^thread:/);
  // A silent Turn is posted nowhere.
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'silent', thread: other }) ?? '', /^thread: a silent Turn is posted nowhere/);
  assert.match(refusal({ action: 'turn', character: id, class: 'ghost', loudness: 'silent' }) ?? '', /^class:/);
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'whispered' }) ?? '', /^loudness:/);
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'silent', showTo: true }) ?? '', /^showTo: a silent Turn names no class/);
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'silent', showFrom: true }) ?? '', /^showFrom: a silent Turn names no class/);
  assert.match(refusal({ action: 'turn', character: id, class: 'a', loudness: 'announced', thread: other, showTo: 'yes' }) ?? '', /^showTo:/);
});

test('a silent Turn waiting is announced by naming its character, a thread and what to name', () => {
  assert.deepEqual(decide({ action: 'announceTurn', character: id, thread: other, showFrom: true }, instance),
    { ok: true, rpc: 'announce_turn', args: { through: id, in_thread: other, show_from: true, show_to: false } });
  assert.deepEqual(decide({ action: 'announceTurn', character: id, thread: other }, instance),
    { ok: true, rpc: 'announce_turn', args: { through: id, in_thread: other, show_from: false, show_to: false } });
  assert.match(refusal({ action: 'announceTurn', character: id }) ?? '', /^thread:/);
  assert.match(refusal({ action: 'announceTurn', thread: other }) ?? '', /^character:/);
  assert.match(refusal({ action: 'announceTurn', character: id, thread: other, showTo: 'yes' }) ?? '', /^showTo:/);
});

test('a waiting Turn is withdrawn by naming its character', () => {
  assert.deepEqual(decide({ action: 'withdrawTurn', character: id }, instance), { ok: true, rpc: 'withdraw_turn', args: { through: id } });
  assert.match(refusal({ action: 'withdrawTurn' }) ?? '', /^character:/);
});

test('a character is made with a name, a class and pronouns only: no debut, no timing, no loudness', () => {
  assert.deepEqual(decide({ action: 'createCharacter', name: 'Dropped', class: 'a' }, instance),
    { ok: true, rpc: 'create_character', args: { name: 'Dropped', class: 'a', pronouns: null } });
  // An older client's debut fields are not sent on.
  assert.deepEqual(decide({ action: 'createCharacter', name: 'Dropped', class: 'a', timing: 'now', loudness: 'silent' }, instance),
    { ok: true, rpc: 'create_character', args: { name: 'Dropped', class: 'a', pronouns: null } });
  assert.match(refusal({ action: 'noSuchAction', character: id, timing: 'now', loudness: 'silent' }) ?? '', /^action:/);
});

test('a character is made with pronouns the way they are stored: lowered, or refused plainly', () => {
  const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
  assert.deepEqual(decide({ action: 'createCharacter', name: 'Hers', class: 'a', pronouns: { ...she, subject: ' SHE ' } }, instance),
    { ok: true, rpc: 'create_character', args: { name: 'Hers', class: 'a', pronouns: she } });
  assert.match(refusal({ action: 'createCharacter', name: 'Hers', class: 'a', pronouns: { ...she, subject: 'abcdefghijklm' } }) ?? '', /^pronouns: the subject has 13 characters; at most 12/);
  assert.match(refusal({ action: 'createCharacter', name: 'Hers', class: 'a', pronouns: { ...she, object: '' } }) ?? '', /^pronouns: the object is empty/);
  assert.match(refusal({ action: 'createCharacter', name: 'Hers', class: 'a', pronouns: 'she/her' }) ?? '', /^pronouns: the pronouns are not an object/);
});

test('a character is made with a name and one of the instance\'s classes; invites are made, sent again and spent', () => {
  assert.deepEqual(decide({ action: 'createCharacter', name: 'Masked One', class: 'a' }, instance),
    { ok: true, rpc: 'create_character', args: { name: 'Masked One', class: 'a', pronouns: null } });
  assert.match(refusal({ action: 'createCharacter', name: 'Masked One', class: 'z' }) ?? '', /^class:/);
  assert.match(refusal({ action: 'createCharacter', name: ' \u200b ', class: 'a' }) ?? '', /^name: is empty/);
  // What Postgres cannot hold at all: U+0000 and a surrogate with no partner; a whole pair is one character.
  for (const name of ['a\u0000b', 'a\ud800b', 'a\udc00b']) assert.match(refusal({ action: 'createCharacter', name, class: 'a' }) ?? '', /^name: can hold letters/, JSON.stringify(name));
  assert.equal(refusal({ action: 'createCharacter', name: 'a\u{1f600}b', class: 'a' }), null);
  assert.match(refusal({ action: 'createCharacter', name: 'n'.repeat(41), class: 'a' }) ?? '', /^name: is longer than 40/);
  assert.deepEqual(decide({ action: 'createInvite' }, instance), { ok: true, rpc: 'create_invite', args: {} });
  assert.deepEqual(decide({ action: 'reissueInvite', invite: 7 }, instance), { ok: true, rpc: 'reissue_invite', args: { invite: 7 } });
  assert.match(refusal({ action: 'reissueInvite', invite: '7' }) ?? '', /^invite:/);
  assert.match(refusal({ action: 'reissueInvite', invite: 1.5 }) ?? '', /^invite:/);
  assert.deepEqual(decide({ action: 'openAccount', invite: 'abc' }, instance), { ok: true, rpc: 'open_account', args: { code: 'abc' } });
  assert.deepEqual(decide({ action: 'openAccount' }, instance), { ok: true, rpc: 'open_account', args: { code: null } });
  assert.match(refusal({ action: 'openAccount', invite: 'x'.repeat(200) }) ?? '', /^invite:/);
  assert.match(refusal({ action: 'openAccount', invite: 7 }) ?? '', /^invite:/);
  // Trimmed as the database trims it, and held to the same hidden characters.
  assert.deepEqual(decide({ action: 'createCharacter', name: ` ${'n'.repeat(40)}  `, class: 'a' }, instance),
    { ok: true, rpc: 'create_character', args: { name: 'n'.repeat(40), class: 'a', pronouns: null } });
  for (const name of ['Mas\u200bk', 'Mask\u00a01', 'Mask  1', 'Mask\u202e1', 'Mask\t1', 'Mask\ufeff1', 'Mask\u3164', 'Mask\u{e0041}', 'Mask\u2800', 'Mask\u{1d173}']) {
    assert.match(refusal({ action: 'createCharacter', name, class: 'a' }) ?? '', /^name: can hold/, JSON.stringify(name));
  }
});

test('a reveal names its character and thread, and a line of its words, checked before the database is asked', () => {
  assert.deepEqual(decide({ action: 'unmask', character: id, thread: other, message: '  You knew.  ' }, instance),
    { ok: true, rpc: 'unmask', args: { through: id, in_thread: other, message: 'You knew.' } });
  assert.deepEqual(decide({ action: 'unmask', character: id, thread: other }, instance),
    { ok: true, rpc: 'unmask', args: { through: id, in_thread: other, message: '' } });
  // Two hundred characters, counted as characters: two hundred emoji are taken, and one more is not.
  assert.equal(refusal({ action: 'unmask', character: id, thread: other, message: '🔥'.repeat(200) }), null);
  assert.match(refusal({ action: 'unmask', character: id, thread: other, message: 'x'.repeat(201) }) ?? '', /^message: the message is at most 200 characters/);
  assert.match(refusal({ action: 'unmask', character: id, thread: other, message: 7 }) ?? '', /^message:/);
  assert.match(refusal({ action: 'unmask', character: id, thread: 'x' }) ?? '', /^thread:/);
  assert.match(refusal({ action: 'unmask', thread: other }) ?? '', /^character:/);
  // The class is The System's to read, never the request's.
  assert.deepEqual(decide({ action: 'unmask', character: id, thread: other, class: 'a' }, instance),
    { ok: true, rpc: 'unmask', args: { through: id, in_thread: other, message: '' } });
});

test('a play beyond a post names its reach and its target, and a character play the post it was played from', () => {
  const third = '33333333-3333-4333-8333-333333333333';
  assert.deepEqual(decide({ action: 'playCard', card: 'sparkle', character: id, reach: 'character', target: other, post: third }, instance),
    { ok: true, rpc: 'play_card', args: { card: 'sparkle', through: id, target: other, config: {}, message: '', reach: 'character', from_post: third }, asService: true, needsTarget: true, play: 'cast' });
  assert.deepEqual(decide({ action: 'playCard', card: 'sparkle', character: id, reach: 'thread', target: other }, instance),
    { ok: true, rpc: 'play_card', args: { card: 'sparkle', through: id, target: other, config: {}, message: '', reach: 'thread' }, asService: true, needsTarget: true, play: 'cast' });
  assert.match(refusal({ action: 'playCard', card: 'sparkle', character: id, reach: 'character', target: other }) ?? '', /^post: is not an id/);
  assert.match(refusal({ action: 'useCard', card: 'sparkle', character: id, reach: 'thread', target: 'x' }) ?? '', /^target:/);
});

test('a board card names the thread it is played in, and a malformed one is refused before SQL', () => {
  const thread = '44444444-4444-4444-8444-444444444444';
  assert.deepEqual(decide({ action: 'playCard', card: 'quake', character: id, reach: 'board', target: other, boardThread: thread }, instance),
    { ok: true, rpc: 'play_card', args: { card: 'quake', through: id, target: other, config: {}, message: '', reach: 'board', in_board_thread: thread }, asService: true, needsTarget: true, play: 'cast' });
  // None named is the database's to refuse, in words that name the board.
  assert.deepEqual(decide({ action: 'playCard', card: 'quake', character: id, reach: 'board', target: other }, instance),
    { ok: true, rpc: 'play_card', args: { card: 'quake', through: id, target: other, config: {}, message: '', reach: 'board' }, asService: true, needsTarget: true, play: 'cast' });
  assert.match(refusal({ action: 'playCard', card: 'quake', character: id, reach: 'board', target: other, boardThread: 'x' }) ?? '', /^boardThread: is not an id/);
});

test('a request with a reach the card lacks is refused before SQL', () => {
  assert.equal(refusal({ action: 'playCard', card: 'splat', character: id, reach: 'character', target: other, post: other }), 'reach: this card lands on a post');
  assert.equal(refusal({ action: 'playCard', card: 'sparkle', character: id, reach: 'board', target: other }), 'reach: this card lands on a character or a thread');
  assert.equal(refusal({ action: 'playCard', card: 'sparkle', character: id, reach: 'room', target: other }), 'reach: is a post, a character, a thread or a board');
  assert.equal(refusal({ action: 'playCard', card: 'sparkle', character: id, target: other }), 'reach: this card lands on a character or a thread', 'no reach is a post\'s');
  assert.equal(refusal({ action: 'setCard', card: 'splat', character: id, reach: 'thread', target: other }), 'reach: a card is set face down on a post');
});

test('a gift names the character, the drive and a whole amount, and is the service\'s', () => {
  assert.deepEqual(decide({ action: 'donate', character: id, drive: other, amount: 25 }, instance), { ok: true, rpc: 'donate', args: { through: id, drive: other, amount: 25 }, asService: true });
  assert.match(refusal({ action: 'donate', character: 'x', drive: other, amount: 25 }) ?? '', /^character:/);
  assert.match(refusal({ action: 'donate', character: id, drive: 'x', amount: 25 }) ?? '', /^drive:/);
  assert.match(refusal({ action: 'donate', character: id, drive: other }) ?? '', /^amount:/);
  assert.match(refusal({ action: 'donate', character: id, drive: other, amount: 0 }) ?? '', /^amount:/);
  assert.match(refusal({ action: 'donate', character: id, drive: other, amount: 2.5 }) ?? '', /^amount:/);
});

// A surface card (docs/plans/2026-11-11-graffiti-plan.md, Task 3): a fixture, since the engine names no instance's card.
const dab = { strokes: [{ width: 0.01, aspect: 1, points: [[0.5, 0.5]] }] };
const wall = { ...splat, key: 'wall', name: 'Wall', surface: { limitKey: 'wall.limit', mostLive: 48, validateDraw: (i: unknown) => ({ ok: true as const, value: { strokes: [], payload: i as Record<string, unknown> } }), validateWash: (i: unknown) => ({ ok: true as const, value: { strokes: [], payload: i as Record<string, unknown> } }) } };
const walled: Instance = { ...instance, cards: [splat, sparkle, wall] };

test('a draw and a wash name the character, the play and the drawing, and are the service\'s call for the account, read against the card that holds the wall', () => {
  assert.deepEqual(decide({ action: 'draw', character: id, play: other, input: dab }, walled),
    { ok: true, rpc: 'draw_on_surface', args: { through: id, play: other, input: dab }, asService: true, needsSurface: true });
  assert.deepEqual(decide({ action: 'wash', character: id, play: other, input: dab }, walled),
    { ok: true, rpc: 'wash_surface', args: { through: id, play: other, input: dab }, asService: true, needsSurface: true });
  for (const action of ['draw', 'wash']) {
    assert.match(refusal2({ action, character: 'x', play: other, input: dab }, walled), /^character:/);
    assert.match(refusal2({ action, character: id, play: 'x', input: dab }, walled), /^play:/);
    assert.match(refusal2({ action, character: id, play: other }, walled), /^input:/);
  }
});

test('a surface card is played with its first draw, and refused before SQL without one; a set and a card with no surface carry none', () => {
  const play = { action: 'playCard', card: 'wall', character: id, target: other };
  assert.equal(refusal2(play, walled), 'first: draw your tag first');
  const cast = decide({ ...play, first: dab }, walled);
  assert.ok(cast.ok && cast.rpc === 'play_card' && cast.needsTarget === true);
  assert.deepEqual(cast.ok && cast.args.first, dab);
  const set = decide({ action: 'setCard', card: 'wall', character: id, target: other, first: dab }, walled);
  assert.ok(set.ok && !('first' in set.args), 'a set carries no drawing: a surface card is never set, which decideSet refuses');
  const plain = decide({ action: 'playCard', card: 'splat', character: id, target: other, first: dab }, walled);
  assert.ok(plain.ok && !('first' in plain.args), 'a card with no surface is sent no drawing');
});

// Polls (docs/plans/2026-11-20-polls-plan.md, Task 4).
const draft = { question: 'Which?', options: ['A', 'B'], pick: 1, secret: false, lasts: { unit: 'day', count: 1 } };
test('a poll rides on a post, a thread or an edit as the draft the database reads; a ballot and a close are decided into their functions', () => {
  assert.deepEqual(decide({ action: 'post', thread: other, character: id, body: 'Reply.', poll: draft }, instance),
    { ok: true, rpc: 'post', args: { in_thread: other, through: id, body: 'Reply.', quoting: null, poll: draft } });
  assert.deepEqual(decide({ action: 'startThread', board: 'general', character: id, title: 'Hello', body: 'First.', poll: draft }, instance),
    { ok: true, rpc: 'start_thread', args: { board_slug: 'general', through: id, title: 'Hello', body: 'First.', poll: draft } });
  assert.deepEqual(decide({ action: 'edit', post: other, character: id, body: 'Fixed.', poll: draft }, instance),
    { ok: true, rpc: 'edit_post', args: { target: other, through: id, body: 'Fixed.', poll: draft } });
  assert.deepEqual(decide({ action: 'edit', post: other, character: id, body: 'Fixed.', poll: { removed: true } }, instance),
    { ok: true, rpc: 'edit_post', args: { target: other, through: id, body: 'Fixed.', poll: { removed: true } } });
  assert.deepEqual(decide({ action: 'castBallot', poll: other, character: id, picks: [1, 0] }, instance), { ok: true, rpc: 'cast_ballot', args: { poll: other, through: id, picks: [1, 0] } });
  assert.deepEqual(decide({ action: 'castBallot', poll: other, character: id, picks: [] }, instance), { ok: true, rpc: 'cast_ballot', args: { poll: other, through: id, picks: [] } });
  assert.deepEqual(decide({ action: 'closePoll', poll: other, character: id }, instance), { ok: true, rpc: 'close_poll', args: { poll: other, through: id } });
  assert.deepEqual(decide({ action: 'closePollAsAdmin', poll: other }, instance), { ok: true, rpc: 'close_poll_as_admin', args: { poll: other } });
});
test('a poll that is not a draft, and picks that are not option numbers, are refused with their field', () => {
  assert.equal(refusal({ action: 'post', thread: other, character: id, body: 'x', poll: { ...draft, options: ['A'] } }), 'poll: a poll has 2 to 10 options');
  assert.equal(refusal({ action: 'post', thread: other, character: id, body: 'x', poll: 'yes' }), 'poll: question is empty');
  assert.equal(refusal({ action: 'startThread', board: 'general', character: id, title: 'Hi', body: 'x', poll: { ...draft, secret: 'no' } }), "poll: a poll's ballots are public or secret");
  assert.equal(refusal({ action: 'post', thread: other, character: id, body: 'x', poll: { removed: true } }), 'poll: question is empty', 'only an edit removes a poll');
  assert.equal(refusal({ action: 'edit', post: other, character: id, body: 'x', poll: { removed: false } }), 'poll: question is empty');
  assert.match(refusal({ action: 'castBallot', poll: other, character: id, picks: '1' })!, /^picks: /);
  assert.match(refusal({ action: 'castBallot', poll: other, character: id, picks: [1.5] })!, /^picks: /);
  assert.match(refusal({ action: 'castBallot', poll: other, character: id })!, /^picks: /);
  assert.match(refusal({ action: 'castBallot', poll: 'x', character: id, picks: [0] })!, /^poll: /);
  assert.match(refusal({ action: 'closePoll', poll: other })!, /^character: /);
});

// A spin and an apology may name their board (docs/plans/2026-11-25-spin-board-plan.md, Task 2): absent or null sends
// no board_slug, so the server's default holds; a slug is sent as board_slug; anything else is refused as a thread's
// start refuses it.
test('a spin may name a board by its slug, or leave it to the server', () => {
  const spun = { ok: true, rpc: 'spin', args: { origin: other, through: id, title: 'Spun', body: '', at_post: null } };
  assert.deepEqual(decide({ action: 'spin', origin: other, character: id, title: 'Spun', body: '' }, instance), spun);
  assert.deepEqual(decide({ action: 'spin', origin: other, character: id, title: 'Spun', body: '', board: null }, instance), spun);
  assert.deepEqual(decide({ action: 'spin', origin: other, character: id, title: 'Spun', body: '', board: 'off-topic' }, instance),
    { ...spun, args: { ...spun.args, board_slug: 'off-topic' } });
  assert.equal(refusal({ action: 'spin', origin: other, character: id, title: 'Spun', board: 'Off Topic!' }), 'board: is not a board');
  assert.equal(refusal({ action: 'spin', origin: other, character: id, title: 'Spun', board: 7 }), 'board: is not a board');
});

test('an apology may name a board by its slug, or leave it to the server', () => {
  const sorry = { ok: true, rpc: 'apologize', args: { in_move: other, through: id, title: 'Sorry', body: 'B' } };
  assert.deepEqual(decide({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'B' }, instance), sorry);
  assert.deepEqual(decide({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'B', board: null }, instance), sorry);
  assert.deepEqual(decide({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'B', board: 'general' }, instance),
    { ...sorry, args: { ...sorry.args, board_slug: 'general' } });
  assert.equal(refusal({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'B', board: 'Off Topic!' }), 'board: is not a board');
  assert.equal(refusal({ action: 'apologize', move: other, character: id, title: 'Sorry', body: 'B', board: 7 }), 'board: is not a board');
});

// The Trading Post's three moves (docs/plans/2026-11-21-trading-post-plan.md, Task 6): written by the service for the caller, shape-checked in Task 1's words before any call.
const tradeInstance: Instance = { ...instance, gear: [{ key: 'stache', name: 'Fake Stache', line: 'x', rarity: 'common' }], packs: [{ key: 'starter', contents: ['splat'] }] };
const trades = (request: unknown) => { const d = decide(request, tradeInstance); return d.ok ? null : `${d.field}: ${d.why}`; };

test('an offer is posted, taken and withdrawn by the service for the caller, who is never the request\'s', () => {
  const give = [{ item: 'card', card: 'splat', n: 2 }, { item: 'pack', pack: other }];
  const want = [{ exact: { item: 'gear', gear: 'stache' }, n: 1 }, { group: { item: 'card', rarity: 'rare' }, n: 3 }];
  assert.deepEqual(decide({ action: 'postOffer', give, want, who: other }, tradeInstance), { ok: true, rpc: 'post_offer', args: { give, want }, asService: true });
  const picks = [[{ item: 'gear', gear: 'stache', n: 1 }], [{ item: 'card', card: 'splat', n: 3 }]];
  assert.deepEqual(decide({ action: 'takeOffer', offer: other, picks, who: other }, tradeInstance), { ok: true, rpc: 'take_offer', args: { offer: other, picks }, asService: true });
  assert.deepEqual(decide({ action: 'withdrawOffer', offer: other, who: other }, tradeInstance), { ok: true, rpc: 'withdraw_offer', args: { offer: other }, asService: true });
});

test('a bad offer is refused before any call, in offerProblem\'s words with the instance\'s names', () => {
  const ok = [{ exact: { item: 'gear', gear: 'stache' }, n: 1 }];
  assert.equal(trades({ action: 'postOffer', give: [], want: ok }), 'offer: Add at least one thing to give.');
  assert.equal(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat', n: 1 }], want: [] }), 'offer: Ask for at least one thing.');
  assert.equal(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat', n: 0 }], want: ok }), 'offer: Each count is a whole number, 1 or more.');
  assert.equal(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat' }], want: ok }), 'offer: Each count is a whole number, 1 or more.');
  assert.equal(trades({ action: 'postOffer', give: [{ item: 'card', card: 'nope', n: 1 }], want: ok }), 'offer: There\'s no card called "nope".');
  assert.equal(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat', n: 1 }, { item: 'card', card: 'splat', n: 1 }], want: ok }), 'offer: "Splat" is on two give lines; use one line.');
  assert.equal(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat', n: 61 }], want: ok }), 'offer: You can give at most 60 copies; this has 61.');
  assert.match(trades({ action: 'postOffer', give: 'splat', want: ok }) ?? '', /^offer: /);
  assert.match(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat', n: 1 }], want: [{ nothing: 1 }] }) ?? '', /^offer: /);
  assert.match(trades({ action: 'postOffer', give: [{ item: 'pack', pack: 'not-an-id' }], want: ok }) ?? '', /^offer: /);
  assert.match(trades({ action: 'postOffer', give: [{ item: 'card', card: 'splat', n: 1 }], want: [{ group: { item: 'card', play: 'keep' }, n: 1 }] }) ?? '', /^offer: Keep cards/);
});

test('picks are refused before any call when they are not lines of copies, and an offer is named by its id', () => {
  const pick = { item: 'card', card: 'splat', n: 1 };
  assert.match(trades({ action: 'takeOffer', offer: 'nope', picks: [[pick]] }) ?? '', /^offer: /);
  assert.match(trades({ action: 'takeOffer', offer: other, picks: 'splat' }) ?? '', /^picks: /);
  assert.match(trades({ action: 'takeOffer', offer: other, picks: [pick] }) ?? '', /^picks: /);
  assert.equal(trades({ action: 'takeOffer', offer: other, picks: [[{ ...pick, n: 0 }]] }), 'picks: Each pick is a whole number of copies, 1 or more.');
  assert.equal(trades({ action: 'takeOffer', offer: other, picks: [[{ item: 'pack', pack: id, n: 2 }]] }), 'picks: A pack is picked as one copy.');
  assert.match(trades({ action: 'takeOffer', offer: other, picks: [[{ item: 'pack', pack: 'x', n: 1 }]] }) ?? '', /^picks: /);
  assert.match(trades({ action: 'takeOffer', offer: other, picks: [[{ item: 'thing', n: 1 }]] }) ?? '', /^picks: /);
  assert.match(trades({ action: 'withdrawOffer', offer: 'nope' }) ?? '', /^offer: /);
});

test('the action and picksProblem share one shape check for a pick, so their words cannot drift', async () => {
  const { pickShapeProblem, picksProblem } = await import('./trades.ts');
  const bad = { item: 'card' as const, card: 'splat', n: 0 };
  assert.equal(pickShapeProblem(bad), 'Each pick is a whole number of copies, 1 or more.');
  assert.equal(pickShapeProblem({ item: 'pack', pack: id, n: 2 }), 'A pack is picked as one copy.');
  assert.equal(pickShapeProblem({ item: 'card', card: 'splat', n: 1 }), null);
  const held = { cards: [], gear: [], packs: [] };
  assert.equal(picksProblem([{ exact: { item: 'card', card: 'splat' }, n: 1 }], [[{ item: 'card', card: 'splat', n: 0 }]], held), pickShapeProblem(bad));
});

test('a retired reaction kind is refused, and a live one and a local key are not', () => {
  const withOld = { ...instance, reactions: [...instance.reactions, { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative' as const, retired: true as const }] };
  assert.deepEqual(decide({ action: 'react', act: other, character: id, kind: 'old-hat' }, withOld), { ok: false, field: 'kind', why: 'the reaction "old-hat" is retired' });
  assert.equal(decide({ action: 'react', act: other, character: id, kind: 'fire' }, withOld).ok, true);
  assert.equal(decide({ action: 'react', act: other, character: id, kind: 'x-1f480' }, withOld).ok, true);
});

test('the Pound\'s actions call their functions with the character, and a letter with its class and trimmed words', () => {
  const character = '11111111-1111-4111-8111-111111111111';
  const cls = instance.classes[0]!.key;
  const of = (request: object) => decide(request, instance);
  assert.deepEqual(of({ action: 'giveUp', character }), { ok: true, rpc: 'give_up', args: { of_character: character } });
  assert.deepEqual(of({ action: 'reclaim', character }), { ok: true, rpc: 'reclaim', args: { of_character: character } });
  assert.deepEqual(of({ action: 'writeLetter', character, class: cls, text: '  Please.  ' }), { ok: true, rpc: 'write_letter', args: { of_character: character, as_class: cls, body: 'Please.' } });
  assert.equal(of({ action: 'writeLetter', character, class: cls, text: ` ${'x'.repeat(LETTER_MAX)} ` }).ok, true);
  for (const [bad, field] of [[{ class: cls, text: '   ' }, 'text'], [{ class: cls, text: 7 }, 'text'], [{ class: cls, text: 'x'.repeat(LETTER_MAX + 1) }, 'text'], [{ class: 'nope', text: 'Please.' }, 'class'], [{ text: 'Please.' }, 'class']] as const) {
    const out = of({ action: 'writeLetter', character, ...bad });
    assert.equal(!out.ok && out.field, field, JSON.stringify(bad).slice(0, 60));
  }
  for (const action of ['giveUp', 'reclaim', 'writeLetter']) {
    const out = of({ action, character: 'not an id', class: cls, text: 'Please.' });
    assert.equal(!out.ok && out.field, 'character', action);
  }
});

test('settle names the press it asks about, and ONCE covers every action but those whose second send is harmless or whose answer is not kept', () => {
  const press = '12345678-1234-4123-8123-123456789012';
  assert.deepEqual(decide({ action: 'settle', request: press }, instance), { ok: true, rpc: 'settle_request', args: { request: press } });
  assert.match(refusal({ action: 'settle', request: 'x' }) ?? '', /^request:/);
  assert.match(refusal({ action: 'settle' }) ?? '', /^request:/);
  assert.deepEqual(ACTION_NAMES.filter((name) => !ONCE.has(name)).sort(), ['createInvite', 'openAccount', 'reissueInvite', 'saveEffect', 'settle']);
});

test('the SQL suite checks every function an action is written by for one overload that answers jsonb (supabase/tests/0570-requests.sql)', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const written = [...read('./actions.ts').matchAll(/rpc: '([a-z_]+)'/g)].map((m) => m[1]!).filter((fn) => fn !== 'settle_request');
  const list = /foreach fn in array array\[([^\]]*)\]/.exec(read('../../supabase/tests/0570-requests.sql'))![1]!;
  assert.deepEqual([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort(), [...new Set([...written, 'play_surface_card'])].sort());
});
