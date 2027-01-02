import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../index.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { calendarProblems } from '../../../engine/system/calendar.ts';

/** The instance's server-only content (instances/divided-world/server.ts), imported by a path the type check does not
 * resolve, so this file type-checks before the file exists: a case then fails on its assertion that it does. */
const SERVER_FILE = '../server' + '.ts';
async function serverCalendar(): Promise<{ readonly memorialYears: number; readonly entries: unknown } | undefined> {
  let mod: { server?: { calendar?: { memorialYears: number; entries: unknown } } } | undefined;
  try { mod = await import(SERVER_FILE); } catch { mod = undefined; }
  assert.ok(mod?.server, 'the instance gives its server-only content in instances/divided-world/server.ts');
  return mod.server.calendar;
}

const TODAY = [
  { name: 'Nintendo Life', url: 'https://www.nintendolife.com/feeds/latest' },
  { name: 'Rock Paper Shotgun', url: 'https://www.rockpapershotgun.com/feed' },
  { name: 'Ars Technica: Gaming', url: 'https://feeds.arstechnica.com/arstechnica/gaming' },
];
const OLD_LINE = 'real tragedies, deaths and illnesses, including any among the community';
const NEW_LINE = 'real tragedies, deaths and illnesses among the community, or recent ones';
const REAL_WORLD_BEFORE = [
  'party politics, elections and politicians',
  'religion and what people believe',
  'wars, terrorism and real disasters, and the people hurt by them',
  OLD_LINE,
  'sexuality, gender identity and anyone\'s body',
  'race, ethnicity and nationality as a joke or a grievance',
  'self-harm, suicide and mental health crises',
  'harassment and real feuds between the people behind the characters',
  'the real names of anyone but public figures, and the accounts, workplaces or addresses of any person',
  'crime and court cases about real people',
];

test('the feeds are the three of today, then the two itch.io feeds, in that order', () => {
  assert.deepEqual(instance.system.feeds.map((f) => ({ name: f.name, url: f.url })), [
    ...TODAY,
    { name: 'itch.io: new fangames', url: 'https://itch.io/games/newest/tag-fangame.xml' },
    { name: 'itch.io: new Mario games', url: 'https://itch.io/games/newest/tag-mario.xml' },
  ]);
});

test('the real-world list holds the new deaths line and not the old, its other nine lines unchanged in order', () => {
  const lines = [...instance.system.realWorld];
  assert.ok(lines.includes(NEW_LINE), 'the new line');
  assert.ok(!lines.includes(OLD_LINE), 'not the old line');
  assert.ok(lines.includes('crime and court cases about real people'), 'the crime line stays');
  assert.deepEqual(lines.filter((l) => l !== NEW_LINE), REAL_WORLD_BEFORE.filter((l) => l !== OLD_LINE));
});

test('the calendar is held 10 years for a memorial', async () => {
  assert.equal((await serverCalendar())?.memorialYears, 10);
});

test('the calendar has entries and no problem', async () => {
  const calendar = await serverCalendar();
  assert.ok(calendar !== undefined, 'the instance has a calendar');
  assert.ok(Array.isArray(calendar.entries));
  assert.deepEqual(calendarProblems(calendar), []);
});

test('[holds] the instance has no problem', () => {
  assert.deepEqual(instanceProblems(instance), []);
});
