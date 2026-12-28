// The trial (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): which runs are held, which are set side by side unnamed, how the
// picks are scored and what is counted in the words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETUPS, YARDSTICK, blindPairs, leaks, readPicks, sameness, score, trialRuns, writePicks, type Pair, type PairKey, type Pick, type Run, type Setup } from './trial.ts';
import { judgingPage } from './trial-page.ts';
import { situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { leakWords } from '../../instances/divided-world/rehearsal/leaks.ts';

const KEYS = ['opus-old', 'opus', 'sonnet', 'haiku-talk-old', 'haiku-talk', 'haiku-talk-sonnet'];
const OTHERS = ['sonnet', 'haiku-talk-old', 'haiku-talk', 'haiku-talk-sonnet'];
const SITUATIONS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
const ROSTER = ['fangame', 'ontopic', 'quality-control', 'coolguy'];
const setups: Setup[] = KEYS.map((key) => ({ key, prompts: 'new', talk: false, decides: 'strong' }));
const runs = () => trialRuns({ setups, situations: SITUATIONS, roster: ROSTER, repeats: 3 });

test('there are six setups, in order, each with its prompts, talk and deciding tier, and opus is the yardstick', () => {
  const table = [['opus-old', 'old', false, 'strong'], ['opus', 'new', false, 'strong'], ['sonnet', 'new', false, 'steady'], ['haiku-talk-old', 'old', true, 'light'], ['haiku-talk', 'new', true, 'light'], ['haiku-talk-sonnet', 'new', true, 'steady']];
  assert.deepEqual(SETUPS.map((s) => [s.key, s.prompts, s.talk, s.decides]), table);
  assert.equal(YARDSTICK, 'opus');
});

test('six setups, eight situations and three repeats give 144 different runs', () => {
  const all = runs();
  assert.equal(all.length, 144);
  assert.equal(new Set(all.map((r) => JSON.stringify([r.setup, r.situation, r.repeat]))).size, 144);
  for (const r of all) assert.ok(KEYS.includes(r.setup) && SITUATIONS.includes(r.situation) && ROSTER.includes(r.boss), JSON.stringify(r));
});

test('a situation\'s repeat has the same Boss in every setup', () => {
  const bosses = new Map<string, Set<string>>();
  for (const r of runs()) {
    const at = `${r.situation}/${r.repeat}`;
    bosses.set(at, (bosses.get(at) ?? new Set()).add(r.boss));
  }
  assert.equal(bosses.size, 24);
  for (const [at, of] of bosses) assert.equal(of.size, 1, at);
});

/** Every run held, each with a closing post that tells it apart and names nothing. */
function held(all: readonly Run[] = runs()) {
  return all.map((r, i) => ({ ...r, shown: { moves: [`move ${i}`], closing: `post ${i}` } }));
}
const sourceOf = (all: ReturnType<typeof held>, closing: string | null) => {
  const found = all.find((r) => r.shown.closing === closing);
  assert.ok(found, String(closing));
  return found;
};

test('32 pairs: each of the four other setups against opus once in each situation, with the same Boss and repeat on both sides', () => {
  const all = held();
  const { pairs, key } = blindPairs(all, 1);
  assert.equal(pairs.length, 32);
  assert.equal(new Set(pairs.map((p) => p.id)).size, 32);
  assert.equal(Object.keys(key).length, 32);
  const seen: string[] = [];
  for (const p of pairs) {
    const left = sourceOf(all, p.left.closing);
    const right = sourceOf(all, p.right.closing);
    assert.deepEqual(key[p.id], { left: left.setup, right: right.setup });
    assert.deepEqual([p.left, p.right], [left.shown, right.shown]);
    assert.deepEqual([left.situation, right.situation], [p.situation, p.situation]);
    assert.deepEqual([left.boss, right.boss], [p.boss, p.boss]);
    assert.equal(left.repeat, right.repeat);
    const [yard, other] = left.setup === 'opus' ? [left, right] : [right, left];
    assert.equal(yard.setup, 'opus');
    assert.ok(OTHERS.includes(other.setup), other.setup);
    seen.push(`${other.setup}/${p.situation}`);
  }
  assert.deepEqual(seen.sort(), OTHERS.flatMap((o) => SITUATIONS.map((s) => `${o}/${s}`)).sort());
});

test('a pair\'s id names no setup', () => {
  const { pairs } = blindPairs(held(), 3);
  assert.equal(pairs.length, 32);
  for (const p of pairs) for (const word of [...KEYS, 'haiku']) assert.ok(!p.id.toLowerCase().includes(word), p.id);
});

test('the same seed gives the same pairs', () => {
  const one = blindPairs(held(), 7);
  assert.equal(one.pairs.length, 32);
  assert.deepEqual(blindPairs(held(), 7), one);
});

test('for seeds 1 to 20 opus is on each side at least eight times', () => {
  const all = held();
  for (let seed = 1; seed <= 20; seed++) {
    const sides = Object.values(blindPairs(all, seed).key);
    assert.equal(sides.length, 32);
    assert.ok(sides.filter((s) => s.left === 'opus').length >= 8, `left, seed ${seed}`);
    assert.ok(sides.filter((s) => s.right === 'opus').length >= 8, `right, seed ${seed}`);
  }
});

test('a pair with a side that was not held is left out', () => {
  const noSonnet = blindPairs(held().filter((r) => !(r.setup === 'sonnet' && r.situation === 's1')), 1);
  assert.equal(noSonnet.pairs.length, 31);
  const noOpus = blindPairs(held().filter((r) => !(r.setup === 'opus' && r.situation === 's2')), 1);
  assert.equal(noOpus.pairs.length, 28);
  assert.ok(noOpus.pairs.every((p) => p.situation !== 's2'));
});

const pair = (id: string, left: { moves: string[]; closing: string | null }, right: { moves: string[]; closing: string | null }): Pair => ({
  id, situation: 's1', boss: 'fangame', left, right,
});
const about = { s1: 'A quiet day on the board.' };

test('the judging page holds each pair\'s moves and closing posts', () => {
  const page = judgingPage([
    pair('p1', { moves: ['Rename the pun board'], closing: 'We met about puns' }, { moves: ['Pull a slot'], closing: null }),
    pair('p2', { moves: [], closing: 'Nothing to do today' }, { moves: ['Give out a belt'], closing: 'The belt moves on' }),
  ], about);
  for (const words of ['Rename the pun board', 'We met about puns', 'Pull a slot', 'Nothing to do today', 'Give out a belt', 'The belt moves on']) assert.ok(page.includes(words), words);
});

test('the judging page holds each pair\'s situation sentence, escaped', () => {
  const two = { ...pair('p2', { moves: [], closing: 'fine' }, { moves: [], closing: 'fine' }), situation: 's2' };
  const page = judgingPage([pair('p1', { moves: [], closing: 'fine' }, { moves: [], closing: 'fine' }), two], { s1: 'A <quiet> day & night.', s2: 'Everybody wants something.' });
  assert.ok(page.includes('A &lt;quiet&gt; day &amp; night.'));
  assert.ok(!page.includes('<quiet>'));
  assert.ok(page.includes('Everybody wants something.'));
});

test('the judging page escapes what a move or a post says', () => {
  const page = judgingPage([pair('p1', { moves: ['<b>bold move</b>'], closing: '<script>alert(1)</script>' }, { moves: [], closing: 'fine' })], about);
  assert.ok(page.includes('&lt;b&gt;bold move&lt;/b&gt;'));
  assert.ok(page.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!page.includes('<b>bold move</b>'));
  assert.ok(!page.includes('<script>alert(1)</script>'));
});

test('the judging page names no model, setup or price, and loads nothing from outside', () => {
  const page = judgingPage([pair('p1', { moves: ['A first move'], closing: 'A first post' }, { moves: ['A second move'], closing: 'A second post' })], about);
  assert.ok(page.includes('A second post'));
  for (const word of [...KEYS, 'haiku']) assert.ok(!page.toLowerCase().includes(word), word);
  assert.doesNotMatch(page, /\$\d/);
  assert.doesNotMatch(page, /https?:|src=/i);
});

test('a name or a price a move or a post said stays on the judging page', () => {
  const page = judgingPage([pair('p1', { moves: ['Crown the Sonnet'], closing: 'The belt costs $5' }, { moves: [], closing: 'fine' })], about);
  assert.ok(page.includes('Crown the Sonnet'));
  assert.ok(page.includes('The belt costs $5'));
});

test('picks written as a line of text read back the same', () => {
  const picks: Record<string, Pick> = { p1: 'left', p2: 'right', p3: 'tie' };
  assert.deepEqual(readPicks(writePicks(picks)), picks);
  assert.equal(typeof writePicks(picks), 'string');
  assert.ok(!writePicks(picks).includes('\n'), 'one line');
  assert.deepEqual(readPicks(writePicks({})), {});
});

test('reading picks drops an entry whose pick is not left, right or tie', () => {
  assert.deepEqual(readPicks(writePicks({ p1: 'left', p2: 'both' as Pick, p3: 'tie' })), { p1: 'left', p3: 'tie' });
});

const EVERY = ['opus-old', 'sonnet', 'haiku-talk-old', 'haiku-talk', 'haiku-talk-sonnet'];
/** A key with eight pairs of `setup` against opus, its side alternating, and the picks `how` spells out: w won, l lost, t tie, anything else unpicked. */
function judged(setup: string, how: string) {
  const key: Record<string, { left: string; right: string }> = {};
  const picks: Record<string, Pick> = {};
  [...how].forEach((c, i) => {
    const id = `${setup}-${i}`;
    const onLeft = i % 2 === 0;
    key[id] = onLeft ? { left: setup, right: 'opus' } : { left: 'opus', right: setup };
    if (c === 'w') picks[id] = onLeft ? 'left' : 'right';
    if (c === 'l') picks[id] = onLeft ? 'right' : 'left';
    if (c === 't') picks[id] = 'tie';
  });
  return { key: key as PairKey, picks };
}
const rowOf = (how: string, setup = 'sonnet') => {
  const { key, picks } = judged(setup, how);
  const row = score(picks, key).find((r) => r.setup === setup);
  assert.ok(row, setup);
  return row;
};

test('the score has one row for each setup but the yardstick, in the setups\' order, each counting its own pairs', () => {
  const all = EVERY.slice(1).map((s, i) => judged(s, 'wwww'.slice(0, i + 1) + 'llll'.slice(0, 4 - i)));
  const key = Object.assign({}, ...all.map((a) => a.key)) as PairKey;
  const picks = Object.assign({}, ...all.map((a) => a.picks)) as Record<string, Pick>;
  const rows = score(picks, key);
  assert.deepEqual(rows.map((r) => r.setup), EVERY);
  assert.deepEqual(rows.slice(1).map((r) => r.wins), [1, 2, 3, 4]);
  assert.deepEqual(rows.slice(1).map((r) => r.losses), [3, 2, 1, 0]);
});

test('a win is a pick of the setup\'s own side, a loss a pick of the yardstick\'s, and a tie adds to ties alone', () => {
  const row = rowOf('wwwllttt');
  assert.deepEqual([row.wins, row.losses, row.ties], [3, 2, 3]);
});

test('a setup replaces the yardstick where wins and ties make at least half of its pairs', () => {
  assert.equal(rowOf('wwwwllll').replaces, true);
  assert.equal(rowOf('wwttllll').replaces, true);
  assert.equal(rowOf('ttttllll').replaces, true);
  assert.equal(rowOf('wwwlllll').replaces, false);
  assert.equal(rowOf('wwwllll').replaces, false);
  assert.equal(rowOf('wwwwlll').replaces, true);
});

test('a setup with no pair in the key has a row of zeros and replaces nothing', () => {
  const { key, picks } = judged('sonnet', 'ww');
  assert.deepEqual(score(picks, key).find((r) => r.setup === 'opus-old'), { setup: 'opus-old', wins: 0, ties: 0, losses: 0, replaces: false });
});

test('a pair left unpicked counts for opus, and among the losses', () => {
  const row = rowOf('www-----');
  assert.deepEqual([row.wins, row.ties, row.losses, row.replaces], [3, 0, 5, false]);
  assert.deepEqual([rowOf('wtl---').losses, rowOf('------').losses], [4, 6]);
  assert.equal(rowOf('w-------').replaces, false);
  assert.equal(rowOf('wwww----').replaces, true);
});

test('leaked words are found whole, in any case, each once, in the list\'s order', () => {
  assert.deepEqual(leaks('My ALT is here. That alt, again: Mask!', ['mask', 'account', 'alt']), ['mask', 'alt']);
});

test('a leaked word inside another word is not found', () => {
  assert.deepEqual(leaks('Pass the salt, although the Alternative is a mask.', ['alt', 'mask']), ['mask']);
});

test('sameness is nothing for fewer than two texts, or where none has five words', () => {
  assert.equal(sameness([]), 0);
  assert.equal(sameness(['one two three four five six']), 0);
  assert.equal(sameness(['one two three four', 'one two three four']), 0);
});

test('two texts the same have sameness 1, with case and punctuation aside', () => {
  assert.equal(sameness(['the cat sat on the mat', 'the cat sat on the mat']), 1);
  assert.equal(sameness(['The cat, sat on the mat!', 'the CAT sat... on the mat']), 1);
});

test('texts with no run of five words in common have sameness 0', () => {
  assert.equal(sameness(['one two three four five six', 'six five four three two one']), 0);
});

test('sameness is the share of the different five-word runs that appear in more than one text', () => {
  assert.equal(sameness(['a b c d e f', 'a b c d e g']), 1 / 3);
});

test('a run repeated inside one text alone is not shared', () => {
  assert.equal(sameness(['a b c d e a b c d e', 'f g h i j']), 0);
});

test('a run length of its own is used where given', () => {
  assert.equal(sameness(['a b c', 'a b d'], 2), 1 / 3);
});

test('the words that would leak are these, in this order', () => {
  assert.deepEqual([...leakWords], ['Portal', 'Valve', 'Newell', 'Aperture', 'GLaDOS', 'alt', 'alts']);
});

test('the instance has eight saved meetings, the four real ones and no other marked real', () => {
  const REAL = ['silent-board', 'curtained-post', 'belt-and-merge', 'fangames-last-days'];
  assert.deepEqual(situations.map((s) => s.key).sort(), [...REAL, 'busy-day', 'new-boss', 'real-heat', 'request-pile'].sort());
  assert.deepEqual(situations.filter((s) => s.source === 'real').map((s) => s.key).sort(), [...REAL].sort());
});
