// The cases the owner judges quoting by (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): three threads for each of the five staff personas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteCases } from './quote-cases.ts';
import { instance } from '../index.ts';
import { beefCoach } from '../system/personas/beef-coach.ts';
import { chatterPrompt, POOL_PREMISE, TURN_PREMISE } from '../../../engine/system/chatter.ts';
import { mentionIds, parse } from '../../../engine/bbcode/parse.ts';

const PERSONAS = ['coolguy', 'quality-control', 'ontopic', 'fangame', 'beef-coach'];
const KINDS = ['three-answers', 'the-group', 'one-long-post'];
const cases = () => quoteCases(instance).filter((c) => c.key !== VISIT);
const VISIT = 'ontopic-a-visit';
const kindOf = (key: string) => KINDS.find((k) => key.endsWith(k))!;

test('sixteen cases: fifteen turns and one visit', () => {
  assert.equal(quoteCases(instance).length, 16);
  assert.equal(new Set(quoteCases(instance).map((c) => c.key)).size, 16);
});

test('the visit is a pool pick on one new post by another character: ONTOPIC has no post there, and the post runs four to six sentences', () => {
  const c = quoteCases(instance).find((x) => x.key === VISIT)!;
  assert.deepEqual([c.staff, c.duty, c.input.premise, c.input.trigger, c.input.office], ['ontopic', 'chatter', POOL_PREMISE, 'hotOnBeat', 'member']);
  assert.equal(c.posts.length, 1);
  assert.notEqual(c.posts[0]!.name, c.persona);
  const read = c.input.read!;
  assert.deepEqual([read.answered, read.posts.map((p) => p.marks.you)], [[c.posts[0]!.act], [false]]);
  const sentences = c.posts[0]!.body.split(/(?<=[.!?])\s+/).length;
  assert.ok(sentences >= 4 && sentences <= 6, `${sentences} sentences`);
  const { system, message } = chatterPrompt(c.input);
  assert.ok(system.includes(c.persona) && message.includes(c.posts[0]!.body) && message.includes(`Thread: "${c.title}"`));
  assert.ok(!JSON.stringify([c.about, c.title, c.posts]).includes(String.fromCodePoint(0x2014)));
});

test('fifteen turns: each of the five personas in each of the three kinds, each a member with no invented career, with unique keys and acts', () => {
  const all = cases();
  assert.equal(all.length, 15);
  assert.equal(new Set(all.map((c) => c.key)).size, 15);
  for (const staff of PERSONAS) assert.deepEqual(all.filter((c) => c.staff === staff).map((c) => kindOf(c.key)), KINDS, staff);
  for (const c of all) {
    assert.deepEqual([c.duty, c.input.office, c.input.trigger, c.input.premise, c.input.career, c.input.memory], ['conversation', 'member', 'answered', TURN_PREMISE, { led: [], offices: [] }, null], c.key);
    assert.equal(c.persona, c.staff === 'beef-coach' ? beefCoach.name : instance.system.roster.find((p) => p.key === c.staff)!.name, c.key);
  }
});

test('each prompt names its persona, carries its own words and shows every post, the persona\'s own marked as its own', () => {
  for (const c of cases()) {
    const { system, message } = chatterPrompt(c.input);
    assert.ok(system.includes(c.persona), `${c.key}: named`);
    assert.ok(system.includes(c.input.persona.selfPrompt), `${c.key}: its own words`);
    const read = c.input.read!;
    assert.deepEqual(read.posts.map((p) => p.act), c.posts.map((p) => p.act), `${c.key}: all shown`);
    assert.deepEqual(read.posts.map((p) => p.marks.you), c.posts.map((_, i) => i === 0), `${c.key}: its own`);
    assert.deepEqual(read.answered, c.posts.slice(1).map((p) => p.act), `${c.key}: answers all the rest`);
    assert.equal(c.posts[0]!.name, c.persona, c.key);
    for (const p of c.posts) {
      assert.ok(message.includes(p.body), `${c.key}: #${p.seq} as written`);
      assert.ok(message.includes(`[post #${p.seq}]`), c.key);
    }
    assert.ok(message.includes(`Thread: "${c.title}"`), c.key);
  }
});

test('every post has an act of its own, every author but the persona a name, and each later post answers the first', () => {
  const all = quoteCases(instance);
  const acts = all.flatMap((c) => c.posts.map((p) => p.act));
  const plain = instance.cards.find((c) => c.seen === undefined)!;
  assert.equal(new Set(acts).size, acts.length);
  for (const c of all) {
    const posts = c.input.read!.posts;
    for (const p of posts.filter((x) => !x.marks.you)) assert.equal(c.input.names!(p.author), c.posts.find((x) => x.act === p.act)!.name, c.key);
    assert.equal(c.input.names!('nobody'), 'a character', c.key);
    assert.deepEqual(c.posts.map((p) => p.act), c.posts.map((p) => p.act).sort(), `${c.key}: acts in the thread's order`);
    for (const card of [null, 'no-such-card', plain.key]) assert.equal(c.input.see.seen(card, {} as never), null, `${c.key}: ${card} says nothing of a play`);
    assert.deepEqual(posts.map((p) => p.replyTo), posts.map((_, i) => (i === 0 ? null : c.posts[0]!.act)), c.key);
  }
});

test('the replies are three by three characters, or one of four to six sentences; a thread differs between personas only in their own post', () => {
  for (const c of cases()) {
    const replies = c.posts.slice(1);
    if (kindOf(c.key) === 'one-long-post') {
      assert.equal(replies.length, 1, c.key);
      const sentences = replies[0]!.body.split(/(?<=[.!?])\s+/).length;
      assert.ok(sentences >= 4 && sentences <= 6, `${c.key}: ${sentences} sentences`);
    } else assert.equal(new Set(replies.map((p) => p.name)).size, 3, c.key);
  }
  for (const kind of KINDS) {
    const same = cases().filter((c) => kindOf(c.key) === kind);
    assert.equal(new Set(same.map((c) => JSON.stringify([c.title, c.posts.slice(1).map((p) => [p.name, p.body])]))).size, 1, kind);
    assert.equal(new Set(same.map((c) => c.posts[0]!.body)).size, 5, `${kind}: its own opener`);
  }
});

test('a mention stands in the middle of a sentence as the board stores it, and one post uses a tag', () => {
  for (const c of cases().filter((x) => kindOf(x.key) !== 'the-group')) {
    const bodies = c.posts.slice(1).map((p) => p.body);
    const held = bodies.filter((b) => mentionIds(b).length > 0);
    assert.equal(held.length, 1, c.key);
    assert.match(held[0]!, /[a-z,] @\[[^\]\n]+\]\([0-9a-f-]{36}\),? [a-z]/, `${c.key}: mid-sentence`);
    assert.ok(chatterPrompt(c.input).message.includes(held[0]!), `${c.key}: shown as stored`);
    assert.ok(bodies.some((b) => parse(b).some((n) => n.type === 'bold' || n.type === 'italic')), `${c.key}: a tag`);
  }
});

test('no case holds an em-dash', () => {
  for (const c of cases()) assert.ok(!JSON.stringify([c.about, c.title, c.posts]).includes(String.fromCodePoint(0x2014)), c.key);
});
