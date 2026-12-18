// The digest shows the meeting its material (docs/plans/2026-12-18-staff-pitches-plan.md, Task 4): the Outside items numbered,
// an On this day section from the calendar, and the week's pitches with what became of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIGEST_PARTS, renderDigest, type Digest, type DigestPitch } from './digest.ts';
import type { CalendarEntry } from './calendar.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const small: Digest = {
  since: '2026-12-17T00:00:00Z',
  until: '2026-12-18T00:00:00Z',
  threads: [],
  standings: [],
  moves: [],
  boards: [],
  boardDays: 21,
  quotes: [],
  bossReactions: [],
  excerpts: [],
  conversations: [],
  characters: [],
};

const entry = (year: number, kind: CalendarEntry['kind'], line: string): CalendarEntry => ({ day: '12-18', year, kind, names: ['Someone'], line, source: 'Wikipedia: test' });
const pitch = (over: Partial<DigestPitch> = {}): DigestPitch => ({ id: 1, staff: 'fangame', subject: 'Is SMB3 overrated?', board: 'video-games', state: 'open', why: null, at: '2026-12-16T10:00:00Z', thread: null, replies: null, reactions: null, ...over });

const section = (text: string, title: string): string[] => {
  const lines = text.split('\n');
  const from = lines.indexOf(`## ${title}`);
  if (from < 0) return [];
  const rest = lines.slice(from + 1);
  const next = rest.findIndex((l) => l.startsWith('## '));
  return next < 0 ? rest : rest.slice(0, next);
};
const longestRun = (text: string, ch: string): number => Math.max(0, ...(text.match(new RegExp(`${ch}+`, 'g')) ?? []).map((m) => m.length));

/* ------------------------------------------------------------------ Outside ---- */

test('the Outside items are numbered in the order shown', () => {
  const text = renderDigest(small, null, ['First headline', 'Second headline', 'Third headline']);
  assert.deepEqual(section(text, 'Outside').filter((l) => l !== ''), ['- [f1] First headline', '- [f2] Second headline', '- [f3] Third headline']);
});

test('[holds] an empty Outside section still says nothing came from outside', () => {
  assert.ok(renderDigest(small, null, []).includes('Nothing from outside.'));
});

/* ------------------------------------------------------------------ On this day ---- */

test('with days given, an On this day section follows Outside, one numbered line each, in the order given', () => {
  const days = [entry(1985, 'release', 'Super Mario Bros. came out in Japan.'), entry(2001, 'hardware', 'A console launched.'), entry(1990, 'release', 'A sequel came out.')];
  const text = renderDigest(small, null, ['A headline'], undefined, {}, days);
  assert.ok(text.indexOf('## On this day') > text.indexOf('## Outside'), 'after Outside');
  assert.deepEqual(section(text, 'On this day').filter((l) => l !== ''), [
    '- [d1] 1985 (release): Super Mario Bros. came out in Japan.',
    '- [d2] 2001 (hardware): A console launched.',
    '- [d3] 1990 (release): A sequel came out.',
  ]);
});

test('with an empty days list the section reads "Nothing on this day."', () => {
  const text = renderDigest(small, null, ['A headline'], undefined, {}, []);
  assert.ok(text.indexOf('## On this day') > text.indexOf('## Outside'), 'after Outside');
  assert.ok(section(text, 'On this day').includes('Nothing on this day.'), JSON.stringify(section(text, 'On this day')));
});

test('[holds] with days left out there is no On this day section', () => {
  const text = renderDigest(small, null, ['A headline']);
  assert.ok(!text.includes('On this day'));
  assert.ok(!text.includes('Nothing on this day.'));
});

test('a calendar line is one line of at most 200 characters', () => {
  const text = renderDigest(small, null, [], undefined, {}, [entry(1985, 'event', `${'c'.repeat(150)}\n\n${'d'.repeat(150)}`)]);
  const rows = section(text, 'On this day').filter((l) => l !== '');
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.ok(rows[0]!.startsWith('- [d1] 1985 (event): '));
  assert.ok(longestRun(rows[0]!, 'c') === 150, 'a line break becomes a space and the line is whole up to its clip');
  assert.ok(rows[0]!.slice('- [d1] 1985 (event): '.length).length <= 200, String(rows[0]!.length));
  assert.ok(longestRun(rows[0]!, 'd') <= 50, 'the rest is cut');
});

/* ------------------------------------------------------------------ Pitches ---- */

test('a written pitch reads with its thread\'s title, its replies and its reactions', () => {
  const text = renderDigest({ ...small, pitches: [pitch({ state: 'written', thread: { id: id(5), title: 'Is SMB3 overrated? A thread' }, replies: 3, reactions: 5 })] }, null, []);
  const rows = section(text, 'Pitches').filter((l) => l !== '');
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.ok(rows[0]!.startsWith('- fangame: "Is SMB3 overrated?" (written)'), rows[0]);
  assert.ok(rows[0]!.includes('Is SMB3 overrated? A thread'), rows[0]);
  assert.ok(rows[0]!.includes('3 replies'), rows[0]);
  assert.ok(rows[0]!.includes('5 reactions'), rows[0]);
});

test('a passed, lapsed or dropped pitch reads with its why, and an open one with nothing after its state', () => {
  const text = renderDigest({
    ...small,
    pitches: [
      pitch({ id: 4, staff: 'ontopic', subject: 'Reviewing reviews', state: 'passed', why: 'Not my scene.' }),
      pitch({ id: 3, staff: 'fangame', subject: 'Old news', state: 'lapsed', why: 'the next meeting came before it was written' }),
      pitch({ id: 2, staff: 'fangame', subject: 'Closed board', state: 'dropped', why: 'no board would take the thread' }),
      pitch({ id: 1, staff: 'ontopic', subject: 'Waiting one', state: 'open' }),
    ],
  }, null, []);
  const rows = section(text, 'Pitches').filter((l) => l !== '');
  assert.equal(rows.length, 4, JSON.stringify(rows));
  assert.ok(rows[0]!.startsWith('- ontopic: "Reviewing reviews" (passed)') && rows[0]!.includes('Not my scene.'), rows[0]);
  assert.ok(rows[1]!.startsWith('- fangame: "Old news" (lapsed)') && rows[1]!.includes('the next meeting came before it was written'), rows[1]);
  assert.ok(rows[2]!.startsWith('- fangame: "Closed board" (dropped)') && rows[2]!.includes('no board would take the thread'), rows[2]);
  assert.equal(rows[3], '- ontopic: "Waiting one" (open)');
});

test('with no pitches the section says so', () => {
  const text = renderDigest({ ...small, pitches: [] }, null, []);
  assert.ok(section(text, 'Pitches').includes('No pitches in the last seven days.'), JSON.stringify(section(text, 'Pitches')));
});

test('a digest from a database before the part has no Pitches section, and the part is said to be unread when it is missing', () => {
  const part = DIGEST_PARTS.find((p) => p.fn === 'digest_pitches');
  assert.ok(part, 'DIGEST_PARTS lists digest_pitches');
  const quiet = renderDigest(small, null, []);
  assert.ok(!quiet.includes('## Pitches'));
  const unread = renderDigest({ ...small, missing: [part.key] }, null, []);
  assert.ok(!unread.includes('## Pitches'));
  assert.match(unread, /could not be read today/);
});

test('a subject, a thread title and a why are each one line of at most 200 characters', () => {
  const text = renderDigest({
    ...small,
    pitches: [
      pitch({ id: 1, subject: `${'s'.repeat(150)}\n${'t'.repeat(150)}` }),
      pitch({ id: 2, staff: 'ontopic', state: 'written', subject: 'Short', thread: { id: id(7), title: `${'h'.repeat(300)}` }, replies: 1, reactions: 0 }),
      pitch({ id: 3, staff: 'quality-control', state: 'passed', subject: 'Other', why: `${'w'.repeat(150)}\n\n${'x'.repeat(150)}` }),
    ],
  }, null, []);
  const rows = section(text, 'Pitches').filter((l) => l !== '');
  assert.equal(rows.length, 3, JSON.stringify(rows));
  assert.ok(rows[0]!.includes(`"${'s'.repeat(150)} ${'t'.repeat(50)}"`), 'a line break collapses and the subject is clipped at 200');
  assert.ok(longestRun(rows[1]!, 'h') > 0 && longestRun(rows[1]!, 'h') <= 200, String(longestRun(rows[1]!, 'h')));
  assert.ok(longestRun(rows[2]!, 'w') === 150 && longestRun(rows[2]!, 'x') <= 50, rows[2]);
});
