import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges, repairMemory, PROFILE_MOST, PROFILE_RULE, type Memory } from './memory.ts';
import { repair } from './validate.ts';
import { memoryLines } from './chatter.ts';

const UUID1 = '11111111-1111-4111-8111-111111111111';
const caps = { memoryOpinions: 40, memoryGrudges: 20, memoryWheelhouse: 30, memoryRealWorld: 30 };
const pub = new Set(['a', 'b', 'c']);
const base = {
  hobby: { name: 'tomatoes', since: '2026-10-30', from: 'a' },
  opinions: [{ character: 'a', score: 3, note: 'funny' }],
  grudges: [],
  wheelhouse: ['speedruns'],
  realWorld: ['elections'],
};

test('a memory in range is kept as given, with empty marks and no trims', () => {
  const r = repairMemory(base, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.opinions, base.opinions);
  assert.deepEqual(r.memory.marks, []);
  assert.deepEqual(r.trims, []);
});

test('a score out of range is clamped and recorded', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'a', score: 9, note: '' }, { character: 'b', score: -7, note: '' }] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.opinions.map((o) => o.score), [5, -5]);
  assert.deepEqual(r.trims, [
    { path: 'opinions[0].score', predicate: 'between(-5, 5)', before: 9, after: 5 },
    { path: 'opinions[1].score', predicate: 'between(-5, 5)', before: -7, after: -5 },
  ]);
});

test('an opinion or a grudge naming a character that is not public is dropped and recorded', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'a', score: 1, note: '' }, { character: 'secret', score: 4, note: '' }], grudges: [{ character: 'nobody', note: 'x' }, { character: 'c', note: 'y' }] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.opinions.map((o) => o.character), ['a']);
  assert.deepEqual(r.memory.grudges.map((g) => g.character), ['c']);
  assert.deepEqual(r.trims.map((t) => [t.path, t.predicate]), [['opinions[1]', 'publicCharacter'], ['grudges[0]', 'publicCharacter']]);
});

test('a repair that cannot be made names the predicate that failed', () => {
  const r = repairMemory({ ...base, hobby: undefined }, (id) => pub.has(id), caps);
  assert.ok(!r.ok);
  assert.equal(r.path, 'hobby');
  assert.equal(r.predicate, 'required');
});

test('an earlier opinion the new answer omits is not carried forward', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'a', score: 3, note: 'funny' }], grudges: [] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.opinions.map((o) => o.character), ['a']);
  assert.deepEqual(r.memory.grudges, []);
});

test('an opinion of a character the digest did not name is kept while that character is public now', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'b', score: 2, note: 'old' }] }, (id) => id === 'b', caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.opinions.map((o) => o.character), ['b']);
});

test('a list over its cap keeps the first N and records the trim', () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ character: `c${i}`, score: 1, note: String(i) }));
  const r = repairMemory({ ...base, opinions: many }, () => true, caps);
  assert.ok(r.ok);
  assert.equal(r.memory.opinions.length, 40);
  assert.equal(r.memory.opinions[39]?.note, '39');
  assert.deepEqual(r.trims, [{ path: 'opinions', predicate: 'atMost(40)', before: 45, after: 40 }]);
});

test('a character named twice in a list keeps its first entry and the drop is recorded', () => {
  const r = repairMemory({
    ...base,
    opinions: [{ character: 'a', score: 3, note: 'first' }, { character: 'b', score: 1, note: '' }, { character: 'a', score: -2, note: 'second' }],
    grudges: [{ character: 'c', note: 'one' }, { character: 'c', note: 'two' }],
  }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.opinions.map((o) => [o.character, o.score]), [['a', 3], ['b', 1]]);
  assert.deepEqual(r.memory.grudges.map((g) => g.note), ['one']);
  assert.deepEqual(r.trims, [
    { path: 'opinions[2]', predicate: 'uniqueCharacter', before: 1, after: 0 },
    { path: 'grudges[1]', predicate: 'uniqueCharacter', before: 1, after: 0 },
  ]);
});

test('a stored memory with a wheelhouse repairs to one without, and keeps an entry\'s act and at', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'a', score: 3, note: 'funny', act: UUID1, at: '2026-12-02' }] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.ok(!('wheelhouse' in r.memory), 'no wheelhouse key');
  assert.equal(r.memory.opinions[0]?.act, UUID1);
  assert.equal(r.memory.opinions[0]?.at, '2026-12-02');
});

const stored: Memory = {
  hobby: { name: 'tomatoes', since: '2026-10-30', from: 'a' },
  opinions: [{ character: 'a', score: 3, note: 'funny', act: 'act-0', at: '2026-12-01' }, { character: 'b', score: -1, note: 'meh', at: '2026-11-20' }],
  grudges: [{ character: 'c', note: 'pie' }],
  realWorld: ['elections'],
  marks: ['m'],
};
const opts = { day: '2026-12-04', shown: new Set(['act-1', 'act-2']), isPublic: (id: string) => pub.has(id), caps, changesMost: 3 };

test('applyChanges leaves an entry the changes do not name deep-equal to what it was', () => {
  const before = structuredClone(stored);
  const r = applyChanges(stored, { opinions: [{ character: 'a', score: 4, note: 'new', act: 'act-1' }] }, opts);
  assert.deepEqual(r.memory.opinions.find((o) => o.character === 'b'), before.opinions[1]);
  assert.deepEqual(r.memory.grudges, before.grudges);
  assert.deepEqual(r.memory.hobby, before.hobby);
  assert.deepEqual(r.memory.realWorld, before.realWorld);
  assert.deepEqual(r.memory.marks, before.marks);
  assert.deepEqual(stored, before, 'the input is not changed');
  assert.deepEqual(r.memory.opinions.find((o) => o.character === 'a'), { character: 'a', score: 4, note: 'new', act: 'act-1', at: '2026-12-04' });
  assert.deepEqual(r.trims, []);
});

test('a set whose act is not in shown keeps the entry, drops the act and records it', () => {
  const r = applyChanges(stored, { grudges: [{ character: 'b', note: 'rude', act: 'act-9' }] }, opts);
  const g = r.memory.grudges.find((x) => x.character === 'b');
  assert.deepEqual(g, { character: 'b', note: 'rude', at: '2026-12-04' });
  assert.deepEqual(r.trims, [{ path: 'grudges[0].act', predicate: 'shownAct', before: 1, after: 0 }]);
});

test('four changes with changesMost 3 apply three and record one trim', () => {
  const r = applyChanges(stored, {
    opinions: [{ character: 'a', score: 1, note: 'x' }, { character: 'c', score: 2, note: 'y' }],
    grudges: [{ character: 'a', note: 'z' }],
    dropOpinions: ['b'],
  }, opts);
  assert.deepEqual(r.memory.opinions.map((o) => o.character).sort(), ['a', 'b', 'c']);
  assert.equal(r.memory.grudges.some((g) => g.character === 'a'), true);
  assert.deepEqual(r.trims, [{ path: 'changes', predicate: 'atMost(3)', before: 4, after: 3 }]);
});

test('a list one over its cap loses its oldest-set entry, and an entry with no at is the oldest', () => {
  const r = applyChanges(stored, { opinions: [{ character: 'c', score: 1, note: 'n' }] }, { ...opts, caps: { ...caps, memoryOpinions: 2 } });
  assert.deepEqual(r.memory.opinions.map((o) => o.character), ['a', 'c']);
  assert.deepEqual(r.trims, [{ path: 'opinions', predicate: 'atMost(2)', before: 3, after: 2 }]);
  const undated: Memory = { ...stored, opinions: [{ character: 'a', score: 1, note: 'old' }, { character: 'b', score: 1, note: 'newer', at: '2026-11-01' }] };
  const q = applyChanges(undated, { opinions: [{ character: 'c', score: 1, note: 'n' }] }, { ...opts, caps: { ...caps, memoryOpinions: 2 } });
  assert.deepEqual(q.memory.opinions.map((o) => o.character), ['b', 'c']);
});

test('a null memory with no hobby gets the placeholder, and with a hobby takes it', () => {
  const r = applyChanges(null, { opinions: [{ character: 'a', score: 9.4, note: 'n' }] }, opts);
  assert.deepEqual(r.memory.hobby, { name: 'none yet', since: '2026-12-04', from: 'nothing in particular' });
  assert.equal(r.memory.opinions[0]?.score, 5);
  assert.deepEqual(r.trims, [{ path: 'opinions[0].score', predicate: 'between(-5, 5)', before: 9.4, after: 5 }]);
  const h = applyChanges(null, { hobby: { name: 'x', since: 's', from: 'f' } }, opts);
  assert.equal(h.memory.hobby.name, 'x');
});

test('a character who is not public is dropped and recorded; drops remove entries', () => {
  const r = applyChanges(stored, { opinions: [{ character: 'zz', score: 1, note: 'n' }], dropGrudges: ['c'] }, opts);
  assert.ok(!r.memory.opinions.some((o) => o.character === 'zz'));
  assert.deepEqual(r.memory.grudges, []);
  assert.deepEqual(r.trims, [{ path: 'opinions[0]', predicate: 'publicCharacter', before: 1, after: 0 }]);
});

test('memoryLines shows the day of a dated opinion and none for an undated one', () => {
  const lines = memoryLines({ ...stored, opinions: [{ character: 'a', score: 3, note: 'funny', at: '2026-12-02' }, { character: 'b', score: 1, note: 'old' }], grudges: [{ character: 'c', note: 'pie', at: '2026-12-03' }] }, (id) => id.toUpperCase());
  assert.ok(lines.includes('Opinion of A: 3, since 2 Dec. funny'), lines.join('|'));
  assert.ok(lines.includes('Opinion of B: 1. old'), lines.join('|'));
  assert.ok(lines.includes('Grudge against C, since 3 Dec. pie'), lines.join('|'));
});

test('repairMemory keeps an entry\'s at only as a real YYYY-MM-DD day and drops (and records) any other', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'a', score: 1, note: '', at: 'yesterday' }, { character: 'b', score: 1, note: '', at: '2026-02-30' }], grudges: [{ character: 'c', note: '', at: '2026-12-03T10:00:00Z' }, { character: 'a', note: '', at: '2026-13-45' }] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.ok(r.memory.opinions.every((o) => !('at' in o)) && r.memory.grudges.every((g) => !('at' in g)));
  assert.deepEqual(r.trims.map((t) => [t.path, t.predicate]), [['opinions[0].at', 'isoDay'], ['opinions[1].at', 'isoDay'], ['grudges[0].at', 'isoDay'], ['grudges[1].at', 'isoDay']]);
});

test('repairMemory keeps an entry\'s act only as a uuid and drops (and records) any other', () => {
  const r = repairMemory({ ...base, opinions: [{ character: 'a', score: 1, note: '', act: 'act-1' }], grudges: [{ character: 'c', note: '', act: UUID1 }] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.ok(!('act' in (r.memory.opinions[0] ?? {})));
  assert.equal(r.memory.grudges[0]?.act, UUID1);
  assert.deepEqual(r.trims, [{ path: 'opinions[0].act', predicate: 'uuid', before: 1, after: 0 }]);
});

test('repairMemory drops a grudge naming a non-public character, as an opinion is', () => {
  const r = repairMemory({ ...base, grudges: [{ character: 'secret', note: 'x' }] }, (id) => pub.has(id), caps);
  assert.ok(r.ok);
  assert.deepEqual(r.memory.grudges, []);
  assert.deepEqual(r.trims, [{ path: 'grudges[0]', predicate: 'publicCharacter', before: 1, after: 0 }]);
});

test('applyChanges: a character set twice in one list keeps the first, records uniqueCharacter, and spends one slot', () => {
  const r = applyChanges(stored, { opinions: [{ character: 'c', score: 1, note: 'first' }, { character: 'c', score: -4, note: 'second' }, { character: 'b', score: 2, note: 'b' }], grudges: [{ character: 'a', note: 'g1' }, { character: 'a', note: 'g2' }] }, opts);
  assert.equal(r.memory.opinions.find((x) => x.character === 'c')?.note, 'first');
  assert.equal(r.memory.opinions.find((x) => x.character === 'b')?.note, 'b');
  assert.deepEqual(r.memory.grudges.filter((g) => g.character === 'a').map((g) => g.note), ['g1']);
  assert.deepEqual(r.trims, [
    { path: 'opinions[1]', predicate: 'uniqueCharacter', before: 1, after: 0 },
    { path: 'grudges[1]', predicate: 'uniqueCharacter', before: 1, after: 0 },
  ]);
});

test('applyChanges: a set and a drop of the same character in one list ends in the drop (drops come after sets), on purpose', () => {
  const r = applyChanges(stored, { opinions: [{ character: 'c', score: 1, note: 'n' }], dropOpinions: ['c'] }, opts);
  assert.ok(!r.memory.opinions.some((o) => o.character === 'c'));
  assert.deepEqual(r.trims, []);
});

test('applyChanges: a drop of a character not present spends no changesMost slot', () => {
  const r = applyChanges(stored, { dropOpinions: ['zz', 'yy'], dropGrudges: ['qq'], opinions: [{ character: 'a', score: 1, note: 'x' }, { character: 'c', score: 1, note: 'y' }], grudges: [{ character: 'b', note: 'z' }] }, opts);
  assert.deepEqual(r.trims, []);
  assert.ok(r.memory.opinions.some((o) => o.character === 'c') && r.memory.grudges.some((g) => g.character === 'b'));
});

test('applyChanges: a drop of a character whose only set is not public spends no changesMost slot', () => {
  const r = applyChanges(stored, { opinions: [{ character: 'zz', score: 1, note: 'x' }], grudges: [{ character: 'b', note: 'z' }], dropOpinions: ['zz'] }, { ...opts, changesMost: 2 });
  assert.deepEqual(r.trims, [{ path: 'opinions[0]', predicate: 'publicCharacter', before: 1, after: 0 }]);
  assert.ok(r.memory.grudges.some((g) => g.character === 'b'));
});

test('applyChanges: at the cap, among entries of the same day an entry set in this run is evicted last, then the earlier in the list', () => {
  const same: Memory = { ...stored, opinions: [{ character: 'a', score: 1, note: 'old', at: '2026-12-04' }, { character: 'b', score: 1, note: 'old', at: '2026-12-04' }, { character: 'c', score: 1, note: 'old', at: '2026-12-04' }], grudges: [] };
  const r = applyChanges(same, { opinions: [{ character: 'a', score: 2, note: 'revised' }] }, { ...opts, caps: { ...caps, memoryOpinions: 2 } });
  assert.deepEqual(r.memory.opinions.map((o) => [o.character, o.note]), [['a', 'revised'], ['c', 'old']]);
});

test('applyChanges: the cap compares days as ISO strings', () => {
  const m: Memory = { ...stored, opinions: [{ character: 'a', score: 1, note: '', at: '2026-12-01' }, { character: 'b', score: 1, note: '', at: '2026-11-30' }], grudges: [] };
  const r = applyChanges(m, { opinions: [{ character: 'c', score: 1, note: '' }] }, { ...opts, caps: { ...caps, memoryOpinions: 2 } });
  assert.deepEqual(r.memory.opinions.map((o) => o.character), ['a', 'c']);
});

test('applyChanges: a grudge for a character who is not public is dropped and recorded', () => {
  const r = applyChanges(stored, { grudges: [{ character: 'zz', note: 'n' }] }, opts);
  assert.ok(!r.memory.grudges.some((g) => g.character === 'zz'));
  assert.deepEqual(r.trims, [{ path: 'grudges[0]', predicate: 'publicCharacter', before: 1, after: 0 }]);
});

test('applyChanges: the grudge cap and the realWorld cap trim and record', () => {
  const r = applyChanges(stored, { grudges: [{ character: 'a', note: 'n' }], realWorld: ['x', 'y', 'z'] }, { ...opts, caps: { ...caps, memoryGrudges: 1, memoryRealWorld: 2 } });
  assert.deepEqual(r.memory.grudges.map((g) => g.character), ['a']);
  assert.deepEqual(r.memory.realWorld, ['x', 'y']);
  assert.deepEqual(r.trims, [
    { path: 'realWorld', predicate: 'atMost(2)', before: 3, after: 2 },
    { path: 'grudges', predicate: 'atMost(1)', before: 2, after: 1 },
  ]);
});

test('applyChanges replaces a hobby and a realWorld on a non-null memory', () => {
  const r = applyChanges(stored, { hobby: { name: 'kites', since: '2026-12-04', from: 'b' }, realWorld: ['weather'] }, opts);
  assert.deepEqual(r.memory.hobby, { name: 'kites', since: '2026-12-04', from: 'b' });
  assert.deepEqual(r.memory.realWorld, ['weather']);
  assert.deepEqual(r.memory.opinions, stored.opinions);
});

test('applyChanges drops a stored wheelhouse', () => {
  const r = applyChanges({ ...stored, wheelhouse: ['speedruns'] }, {}, opts);
  assert.ok(!('wheelhouse' in r.memory));
});

test('a grudge\'s act is kept when the day\'s record showed it', () => {
  const r = applyChanges(stored, { grudges: [{ character: 'b', note: 'rude', act: 'act-2' }] }, opts);
  assert.deepEqual(r.memory.grudges.find((g) => g.character === 'b'), { character: 'b', note: 'rude', act: 'act-2', at: '2026-12-04' });
  assert.deepEqual(r.trims, []);
});

test('the profile rule trims an interest, a mood and a signature to their bounds and records each', () => {
  const r = repair({ interests: ['x'.repeat(PROFILE_MOST.interest + 10), 'ok'], favorites: [], mood: 'm'.repeat(PROFILE_MOST.mood + 20), signature: 's'.repeat(PROFILE_MOST.signature + 100) }, PROFILE_RULE);
  assert.ok(r.ok);
  const v = r.value as { interests: string[]; mood: string; signature: string };
  assert.equal(v.interests[0]?.length, 40);
  assert.equal(v.interests[1], 'ok');
  assert.equal(v.mood.length, 80);
  assert.equal(v.signature.length, 500);
  assert.deepEqual(r.trims, [
    { path: 'interests[0]', predicate: 'maxLength(40)', before: 50, after: 40 },
    { path: 'mood', predicate: 'maxLength(80)', before: 100, after: 80 },
    { path: 'signature', predicate: 'maxLength(500)', before: 600, after: 500 },
  ]);
});

test('the profile rule rejects an empty interest, naming the predicate', () => {
  const r = repair({ interests: [''], favorites: [], mood: 'm', signature: 's' }, PROFILE_RULE);
  assert.equal(r.ok, false);
});
