// The six chatter cases of the check (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): a Boss, two Mods and three members, on the saved meetings' own threads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatterCases, type ChatterCase } from './chatter-cases.ts';
import { withOldPrompts } from './old-prompts.ts';
import { boardFacts, situations } from './situations.ts';
import { instance } from '../index.ts';
import { chatterPrompt, POOL_PREMISE, TURN_PREMISE } from '../../../engine/system/chatter.ts';
import type { Situation } from '../../../engine/rehearsal/situation.ts';

const excerptsOf = (key: string) => (situations.find((s) => s.key === key)!.digest['excerpts'] as { list: { act: string; thread: string; character: string; text: string; cut: boolean }[] }).list;

test('six cases: a Boss, two Mods and three members, each in the office it held in that meeting; two answer a player and one a bit', () => {
  const cases = chatterCases(instance);
  assert.deepEqual(cases.map((c) => c.input.office).sort(), ['boss', 'member', 'member', 'member', 'mod', 'mod']);
  assert.equal(new Set(cases.map((c) => c.key)).size, 6);
  for (const c of cases) assert.equal(situations.find((s) => s.key === c.situation)!.offices[c.staff], c.input.office, c.key);
  assert.equal(cases.filter((c) => c.answers === 'a player').length, 2);
  assert.equal(cases.filter((c) => c.answers === 'a bit').length, 1);
});

test('each case shows its thread\'s own words and the persona it is given, and marks the post it answers', () => {
  const planted = { ...instance, system: { ...instance.system, roster: instance.system.roster.map((p) => ({ ...p, selfPrompt: `I am the planted ${p.key}.` })) } };
  const cases = chatterCases(planted);
  assert.equal(cases.length, 6);
  for (const c of cases) {
    const { system, message } = chatterPrompt(c.input);
    assert.ok(system.includes(`I am the planted ${c.staff}.`), `${c.key}: the persona`);
    const posts = c.input.read!.posts;
    assert.ok(posts.length >= 1, `${c.key}: a thread to read`);
    for (const p of posts) {
      const saved = excerptsOf(c.situation).find((e) => e.act === p.act);
      assert.ok(saved, `${c.key}: a post that was not saved`);
      // A post the database cut to its excerpt length is marked as cut, since the persona is told every post is whole.
      assert.equal(p.body, saved.cut ? `${saved.text}…` : saved.text, c.key);
    }
    assert.ok(message.includes(posts.at(-1)!.name), `${c.key}: who wrote`);
    // A pick that answers nobody is a chain pick, which in the game quotes its thread's newest post and reads it first (engine/system/pool.ts).
    assert.equal(c.input.read!.answered.length, 1, `${c.key}: the post it writes on`);
    if (c.answers === undefined) assert.deepEqual([c.input.trigger, c.input.read!.answered[0]], ['chain', posts.at(-1)!.act], c.key);
    assert.equal(c.duty, c.answers === undefined ? 'chatter' : 'conversation', c.key);
    assert.deepEqual(c.input.memory, situations.find((s) => s.key === c.situation)!.memory[c.staff] ?? null, `${c.key}: its memory`);
  }
});

test('no case that answers a player or a bit answers a staff character', () => {
  const cases = chatterCases(instance);
  assert.equal(cases.length, 6);
  for (const c of cases.filter((x) => x.answers !== undefined)) {
    const staff = new Set(situations.find((s) => s.key === c.situation)!.characters.filter((x) => x.staff).map((x) => x.id));
    for (const act of c.input.read!.answered) assert.ok(!staff.has(excerptsOf(c.situation).find((e) => e.act === act)!.character), c.key);
  }
});

/** The saved meetings with everything a case could read planted in them: an earlier diary day and a last one, a card in the diary, a loose end, a long name. */
const LONG = 'Ann of the very long and over-the-top title that goes on past sixty characters';
function planted() {
  const copies = structuredClone(situations) as Situation[];
  for (const s of copies) {
    const annie = s.characters.find((c) => !c.staff)!;
    (annie as { name: string }).name = LONG;
    for (const staff of Object.keys(s.offices)) {
      const day = (on: number, words: string, act: unknown) => ({ slot: new Date(Date.parse(s.slot) - on * 86_400_000).toISOString(), stance: 'shrug', about: null, reason: `${words} reason`, feeling: null, items: [{ line: words, act }] });
      const card = { act: BEHIND, kind: 'card', title: null, play: { card: 'planted-card', config: {}, state: null, by: 'someone', at: s.since } };
      (s.days as Record<string, unknown>)[staff] = { day: [day(3, `${staff} older day`, null), day(2, `${staff} newest day`, card)], looseEnds: [{ act: BEHIND, line: `${staff} owes a ladder`, raisedAt: new Date(Date.parse(s.slot) - 2 * 86_400_000).toISOString(), carried: 1, newest: null, lastDay: false }] };
      (s.memory as Record<string, unknown>)[staff] = { hobby: { name: `${staff} collects corks`, since: '2026-11-01', from: 'Ann' }, opinions: [{ character: annie.id, score: 2, note: 'the hat' }], grudges: [], realWorld: [], marks: [] };
    }
  }
  const careers = Object.fromEntries(instance.system.roster.map((p) => [p.key, { led: [{ how: 'rotation', since: '2026-11-01T00:00:00.000Z', until: null, season: 7 }], offices: [] }]));
  return { situations: copies, boardFacts: { ...boardFacts, careers } };
}
const BEHIND = '55555555-5555-4555-8555-555555555555';
const tuned = {
  ...instance,
  settings: { ...instance.settings, postMaxLength: 321, titleMaxLength: 9, recap: { ...instance.settings.recap, diaryDays: 1 } },
  cards: [...instance.cards, { ...instance.cards[0]!, key: 'planted-card', name: 'The Planted Card', seen: () => 'the planted card did its trick' }],
  system: { ...instance.system, roster: instance.system.roster.map((p) => ({ ...p, length: { usual: `as long as ${p.key} likes`, most: 5000 } })) },
};
const told = (c: ChatterCase) => { const p = chatterPrompt(c.input); return `${p.system}\n${p.message}`; };

test('what a saved meeting holds of a persona reaches its prompt: its memory, career, last diary days, loose ends, the card in them and the limits', () => {
  const from = planted();
  const cases = chatterCases(tuned, from);
  assert.equal(cases.length, 6);
  for (const c of cases) {
    const prompt = told(c);
    const s = from.situations.find((x) => x.key === c.situation)!;
    for (const [what, words] of [
      ['the memory', `${c.staff} collects corks`], ['a name, cut as the game cuts it, with its pronouns', `${LONG.slice(0, 60)} (`], ['the career', 'Season 7'], ['the diary', `${c.staff} newest day`],
      ['the card in the diary', 'the planted card did its trick'], ['the loose end', `${c.staff} owes a ladder Raised 2 days ago`], ['the usual length', `as long as ${c.staff} likes`],
      ['the longest post', 'never more than 321 characters'], ['the premise', c.answers === undefined ? POOL_PREMISE : TURN_PREMISE], ['the first post\'s number', '[post #1]'],
      ['no card on offer', 'No card is on offer today'], ['the title, cut to the board\'s limit', `Thread: "${(s.digest['threads'] as { list: { thread: string; title: string }[] }).list.find((t) => t.thread === excerptsOf(c.situation).find((e) => e.act === c.input.read!.posts[0]!.act)!.thread)!.title.slice(0, 8)}`],
    ] as const) assert.ok(prompt.includes(words), `${c.key}: ${what}`);
    for (const [what, words] of [['a name past sixty characters', LONG], ['a diary day past the limit', `${c.staff} older day`], ['notes, which are not saved', 'Your notes since']] as const) assert.ok(!prompt.includes(words), `${c.key}: ${what}`);
  }
});

test('a persona with no saved diary or memory is told of none', () => {
  const from = planted();
  const cases = chatterCases(instance, { ...from, situations: from.situations.map((s) => ({ ...s, days: {}, memory: {} })) });
  assert.equal(cases.length, 6);
  for (const c of cases) for (const heading of ['Your diary.', 'What you have left hanging', 'What you remember']) assert.ok(!told(c).includes(heading), `${c.key}: ${heading}`);
});

test('a post by the persona\'s own character is marked as its own, and no other is', () => {
  const from = planted();
  const merge = from.situations.find((s) => s.key === 'belt-and-merge')!;
  const own = merge.characters.find((c) => c.staff && c.name === instance.system.roster.find((p) => p.key === 'ontopic')!.name)!;
  const saved = (merge.digest['excerpts'] as { list: { act: string; character: string }[] }).list;
  saved.find((e) => e.act.startsWith('0e55093c'))!.character = own.id;
  const posts = chatterCases(instance, from).find((c) => c.key === 'boss-merge-motion')!.input.read!.posts;
  assert.deepEqual(posts.map((p) => p.marks.you), [false, true]);
});

test('a card the instance no longer has, in a saved diary, is still told and stops nothing', () => {
  const from = planted();
  for (const s of from.situations) for (const d of Object.values(s.days) as { day: { items: { act: { play: { card: string } } | null }[] }[] }[]) for (const day of d.day) for (const item of day.items) if (item.act) item.act.play.card = 'a-card-since-gone';
  const cases = chatterCases(instance, from);
  for (const c of cases) assert.ok(/\[A card was played, [^\]]+\]/.test(told(c)), c.key);
});

test('the new side is told the instance\'s whole never-amplify list, as the game tells it, and the old side none of it', () => {
  const { realWorld } = instance.system;
  assert.ok(realWorld.length > 0);
  for (const c of chatterCases(instance)) for (const entry of realWorld) assert.ok(chatterPrompt(c.input).system.includes(`- ${entry}`), `${c.key}: ${entry}`);
  for (const c of chatterCases(withOldPrompts(instance))) for (const entry of realWorld) assert.ok(!told(c).includes(entry), `${c.key}: ${entry}`);
});

test('a chain pick, told the staff have gone back and forth in a thread it is not part of, is told the truth: two staff posts to read, and none saved there is its own', () => {
  const chains = chatterCases(instance).filter((c) => c.input.trigger === 'chain');
  assert.equal(chains.length, 3);
  for (const c of chains) {
    const s = situations.find((x) => x.key === c.situation)!;
    const byId = new Map(s.characters.map((x) => [x.id, x]));
    const read = new Set(c.input.read!.posts.map((p) => p.act));
    const thread = excerptsOf(c.situation).find((e) => read.has(e.act))!.thread;
    const self = instance.system.roster.find((p) => p.key === c.staff)!.name;
    // Every saved meeting is looked at: one may hold a post of the thread that another left out.
    const own = situations.flatMap((x) => excerptsOf(x.key).filter((e) => e.thread === thread && x.characters.find((y) => y.id === e.character)?.name === self));
    assert.deepEqual(own.map((e) => e.act), [], `${c.key}: a post of its own`);
    const staff = excerptsOf(c.situation).filter((e) => read.has(e.act) && byId.get(e.character)!.staff);
    assert.ok(staff.length >= 2, `${c.key}: ${staff.length} staff posts to read`);
  }
});
