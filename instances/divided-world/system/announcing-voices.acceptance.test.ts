// Acceptance tests for Task 4 of the move announcement voice plan: the four voices and their stock lines. Written from the Spec before the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../index.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';

const KEYS = ['fangame', 'ontopic', 'quality-control', 'coolguy'] as const;
// `announcing` is read through a cast, so the file type-checks on a base whose Persona has no such field.
type Person = (typeof instance.system.roster)[number] & { readonly announcing?: unknown };
const person = (key: string): Person => {
  const p = instance.system.roster.find((r) => r.key === key);
  assert.ok(p, `no persona ${key}`);
  return p as Person;
};
const announcing = (key: string): string => {
  const a = person(key).announcing;
  assert.equal(typeof a, 'string', `${key} has no announcing`);
  return a as string;
};
const lines = (who: string, key: string): readonly string[] => {
  const set = (person(who).stockLines as unknown as Record<string, readonly string[] | undefined>)[key];
  assert.ok(set && set.length > 0, `${who} has no ${key} lines`);
  return set;
};

const STARS = '★★★★★ (5/5)';
const RATED_KEYS = ['moveLanded', 'moveMet', 'moveExpired', 'moveReversed', 'moveUnmet', 'moveOverturned', 'bossFarewell', 'bossArrival', 'ruleSet'];
/**
 * A rating other than five of five: a hollow star, a run of stars that is not five long, a score of 0 to 4 out of 5, any score out of 10, or a count of 0 to 4 stars in words or digits.
 * "Five stars" said in words is the same rating, so a line may say it.
 */
const OTHER_RATING = /☆|(?<!★)(★{1,4}|★{6,})(?!★)|(?<![\d.])[0-4](\.\d+)?\s*\/\s*5\b|\/\s*10\b|\b(one|two|three|four)[\s-]+stars?\b|(?<![\d.])[0-4](\.\d+)?[\s-]*stars?\b/iu;

test('each of the four personas has an announcing of 1 to 1,000 characters on one line', () => {
  for (const key of KEYS) {
    const a = announcing(key);
    assert.ok(a.trim().length > 0 && a.length <= 1000, `${key}: ${a.length} characters`);
    assert.doesNotMatch(a, /[\n\v\f\r\u0085\u2028\u2029]/u, `${key}: one line`);
  }
});

test('no two personas announce the same way', () => {
  assert.equal(new Set(KEYS.map(announcing)).size, KEYS.length);
});

test('ONTOPIC\'s announcing holds its five-star rating', () => {
  assert.ok(announcing('ontopic').includes(STARS), announcing('ontopic'));
});

test('every one of ONTOPIC\'s stock lines about its own acts begins with five stars and holds no other rating', () => {
  for (const key of RATED_KEYS) {
    for (const line of lines('ontopic', key)) {
      assert.ok(line.startsWith(`${STARS} `), `${key}: ${line}`);
      assert.doesNotMatch(line.slice(STARS.length), OTHER_RATING, `${key}: ${line}`);
    }
  }
});

test('ONTOPIC\'s board descriptions hold no star and no score out of five', () => {
  for (const line of lines('ontopic', 'boardDescription')) {
    assert.doesNotMatch(line, /[★☆]/u, line);
    assert.ok(!line.includes('/5'), line);
  }
});

test('[holds] ONTOPIC still rates below five somewhere in its superseded, filed, dismissed and upheld lines', () => {
  const all = ['moveSuperseded', 'visitFiled', 'reportDismissed', 'appealUpheld'].flatMap((key) => lines('ontopic', key));
  assert.ok(all.some((line) => /\b[0-4](\.\d)?\s*\/\s*5\b|☆/u.test(line)), all.join('\n'));
});

test('QC-1000\'s stock lines about its own acts hold no score, no score sheet and no verdict in capitals', () => {
  for (const key of ['moveLanded', 'moveMet', 'moveExpired', 'moveReversed', 'moveUnmet', 'ruleSet', 'bossFarewell', 'bossArrival', 'boardDescription']) {
    for (const line of lines('quality-control', key)) {
      assert.doesNotMatch(line, /\/\s*10\b/u, `${key}: ${line}`);
      for (const word of ['Gameplay', 'Graphics', 'Replay Value', 'ACCEPTED', 'DECLINED']) assert.ok(!line.includes(word), `${key} holds ${word}: ${line}`);
    }
  }
});

test('the machine\'s three thread titles name the slot', () => {
  const titles = instance.system.threadTitles;
  assert.equal(titles['flashSale'], 'Flash sale: {slotName}!');
  assert.equal(titles['repriceSlot'], 'Machine notice: {slotName} has a new price');
  assert.equal(titles['pullSlot'], 'Machine notice: {slotName} is pulled');
});

test('[holds] every stock line of the four personas is at most 280 characters as written', () => {
  for (const who of KEYS) {
    for (const [key, set] of Object.entries(person(who).stockLines as unknown as Record<string, readonly string[]>)) {
      for (const line of set) assert.ok(line.length <= 280, `${who} ${key}: ${line.length} characters: ${line}`);
    }
  }
});

test('[holds] Divided World has no problem', () => {
  assert.deepEqual(instanceProblems(instance), []);
});
