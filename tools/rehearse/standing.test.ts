// The moves that stand, in plain words and by name (standing.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standingLines, type StandingNames } from './standing.ts';

const U = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const names: StandingNames = {
  boards: new Map([[U(1), 'Video Games'], [U(2), 'Off Topic']]),
  characters: new Map([[U(3), 'Ann']]),
  threads: new Map([[U(4), { title: 'Pineapple', board: 'General' }]]),
  groups: new Map([['trial', 'Trial Members']]),
  trophies: new Map([['belt', 'Hardcore Belt']]),
  slots: new Map([[U(5), 'Whoops!']]),
  staff: new Map([['mem-x', 'Memmy']]),
};
const move = (kind: string, params: Record<string, unknown>) => ({ kind, params, why: 'Because.' });
const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-/i;

test('each move that stands is its label, the move in words by name and its why, with no id', () => {
  const lines = standingLines([
    move('renameBoard', { board: U(1), name: 'Puns', premise: 'p' }),
    move('mergeBoard', { board: U(1), into: U(2) }),
    move('moveThread', { thread: U(4), board: U(2) }),
    move('conferGroup', { group: 'trial', character: U(3).toUpperCase(), board: U(1) }),
    move('awardTrophy', { trophy: 'belt', character: U(3) }),
    move('pullSlot', { slot: U(5) }),
    move('setRule', { board: null, predicate: 'bbcodeTag', param: 'b', band: 'minor' }),
    move('nameSuccessor', { boss: 'mem-x' }),
  ], [], names);
  assert.deepEqual(lines.map((l) => l.replace(/Set a house rule for every board: .*\. Why/, 'RULE. Why')), [
    'The Boss renamed this board. Rename Video Games to Puns. Why: Because.',
    'Merged a board. Merge Video Games into Off Topic. Why: Because.',
    'Moved a thread. Move Pineapple from General to Off Topic. Why: Because.',
    'The Boss moved a member. Put Ann in Trial Members, barred from Video Games (planned). Why: Because.',
    'The Boss gave out a trophy. Give Ann the trophy Hardcore Belt. Why: Because.',
    'The Boss pulled a card from the machine. Pull Whoops! from the machine. Why: Because.',
    'Set a rule. RULE. Why: Because.',
    'The Boss named its successor. Name Memmy as the next Boss. Why: Because.',
  ]);
});

test('an id nobody can name falls to a plain stand-in, and one in a why is taken out', () => {
  const lines = standingLines([
    move('renameBoard', { board: U(9), name: 'Puns' }),
    move('awardTrophy', { trophy: 'belt', character: U(9) }),
    move('moveThread', { thread: U(9), board: U(9) }),
    { ...move('flashSale', { slot: U(9), hours: 3 }), why: `For\n${U(3)} now.` },
    move('moveThread', { thread: U(4), board: { role: 'minus', beat: 'opening' } }),
  ], [], names);
  assert.equal(lines.length, 5);
  assert.match(lines[4]!, / to a board an earlier beat made\. Why/);
  for (const line of lines) assert.doesNotMatch(line, UUID_ANYWHERE, line);
  assert.match(lines[2]!, /Move a thread to a board\. Why/);
  assert.ok(lines[3]!.endsWith('Why: For now.'), lines[3]);
});

test('a bundle\'s parts name the board another part makes, never by its role or an id', () => {
  const lines = standingLines([], [[
    { ...move('createBoard', { name: 'World -1', premise: 'p' }), role: 'minus' },
    { ...move('moveThread', { thread: U(4), board: { role: 'minus' } }), role: null },
    { ...move('mergeBoard', { board: U(2), into: { role: 'minus' } }), role: null },
    { ...move('renameBoard', { board: { role: 'minus' }, name: 'World -2' }), role: null },
    { ...move('setRule', { board: { role: 'minus' }, predicate: 'bbcodeTag', param: 'b', band: 'minor' }), role: null },
    { ...move('mergeBoard', { board: { role: 'old', beat: 'split' }, into: U(1) }), role: null },
  ]], names);
  assert.equal(lines.length, 6);
  assert.ok(lines[1]!.includes('to World -1.'), lines[1]);
  assert.ok(lines[2]!.includes('Merge Off Topic into World -1.'), lines[2]);
  assert.ok(lines[3]!.includes('Rename World -1 to World -2.'), lines[3]);
  assert.ok(lines[4]!.includes('Set a rule on World -1:'), lines[4]);
  assert.ok(lines[5]!.includes('into Video Games.'), lines[5]);
  for (const line of lines) assert.doesNotMatch(line, /role|\bminus\b|split/, line);
});
