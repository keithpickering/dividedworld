/**
 * Divided World's Random Event lines, each filled with every name it can draw, as the dialog fills it: the article before a name is the one a reader
 * says. The check decides that for itself, never by asking the engine's own rule: by the name's first letter, or, where a letter does not settle the
 * sound, by a person's answer in `SPOKEN`. A new name of that kind fails here until somebody says it aloud and writes it down.
 *
 * A gear that is a pair is filled as one, and two more checks hold its setting: a gear whose name ends in "s" is marked `pair` or listed in `SINGULAR`
 * by a person, and no line that can draw a pair puts a word between its article and `{item}`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EventLine, GearRules } from '../../engine/rules/cosmetics.ts';
import { eventWords } from '../../engine/ui/copy-words.ts';
import { instance } from './index.ts';

type Fill = (line: string, item: string, pair?: boolean) => readonly string[];

/** How a name is said, where its first letter alone does not tell: "three-dee glasses", "four-dee chess", "ultra". */
const SPOKEN: Readonly<Record<string, 'a' | 'an'>> = {
  '3D Glasses': 'a', '4D Chess': 'a', 'Ultra Happy Heart': 'an', THIS: 'a', '"I Really Wish I Weren\'t Here Right Now!" Button': 'an',
  '"FIRST!" Pin': 'a',
};
/** A name whose first letter does not settle its sound: a number, a u, "eu", "ew", "on" (one), "ou" (ouija), or a silent h. */
const UNSURE = /^(?:[^a-z]|u|eu|ew|on|ou|hou|hon|hei|her)/iu;
/** A name that begins with capitals, or with one letter alone, which may be spelled out (MVP, X-Ray). */
const CAPITALS = /^[A-Z](?![a-z])/u;

/** Gear names ending in "s" that a person has said are one thing each, so not spoken of as a pair. */
const SINGULAR: readonly string[] = [];

type Item = { readonly key: string; readonly name: string; readonly eventOnly?: true; readonly pair?: true };

/** Every item an event line can be filled with: the one it names, or any that is not found only through such a line. */
function itemsFor(line: EventLine, gear: readonly GearRules[] = instance.gear): readonly Item[] {
  const items: readonly Item[] = line.outcome === 'gear' ? gear : line.outcome === 'card' ? instance.cards : [];
  return items.filter((i) => (line.item === undefined ? i.eventOnly !== true : i.key === line.item));
}

/** What is wrong with a line filled with a name: an article that does not suit it, or a name nobody has said how to say. */
function problem(line: EventLine, name: string, fill: Fill, pair?: boolean): string | null {
  const before = fill(line.text, name, pair)[0]!;
  /* Before a pair the article is said of the pair, whatever the name's first letter. */
  if (pair === true) {
    const written = /(?<![\p{L}\p{N}'’-])(an?)( pair of)? $/iu.exec(before);
    return written === null || (written[1]!.toLowerCase() === 'a' && written[2] !== undefined) ? null : `${line.key} says "${before}${name}"`;
  }
  const article = /(?<![\p{L}\p{N}'’-])(an?) $/iu.exec(before)?.[1]?.toLowerCase();
  if (article === undefined) return null;
  const bare = name.replace(/^["“'‘(]+/u, '');
  const said = SPOKEN[name] ?? (UNSURE.test(bare) || CAPITALS.test(bare) ? null : /^[aeio]/iu.test(bare) ? 'an' : 'a');
  if (said === null) return `"${name}" may not sound as it is spelled: say it aloud, and write "a" or "an" for it in SPOKEN`;
  return article === said ? null : `${line.key} says "${before}${name}"`;
}

const problems = (fill: Fill) => instance.events.lines.flatMap((line) => itemsFor(line).map((i) => problem(line, i.name, fill, i.pair)).filter((p) => p !== null));

/** What is wrong with a gear's name and its setting: a name ending in "s", closing marks aside, that nobody has said is a pair or one thing. */
function pluralProblem(gear: Pick<GearRules, 'name' | 'pair'>, singular: readonly string[] = SINGULAR): string | null {
  const plural = /s$/iu.test(gear.name.replace(/[^\p{L}\p{N}]+$/u, ''));
  return !plural || gear.pair === true || singular.includes(gear.name) ? null : `"${gear.name}" ends in "s": set \`pair\` on it, or list it in SINGULAR if it is one thing`;
}

/** What is wrong with a gear line that can draw a pair: a word between the article and `{item}`, which leaves the article as written ("a loose Shades"). */
function looseProblem(line: EventLine, gear: readonly GearRules[] = instance.gear): string | null {
  if (line.outcome !== 'gear' || !itemsFor(line, gear).some((i) => i.pair === true)) return null;
  return /(?<![\p{L}\p{N}'’-])an? +[^\s{}]+ +\{item\}/iu.test(line.text) ? `${line.key} puts a word between the article and {item}, and can draw a pair: "${line.text}"` : null;
}

test('every gear and card line says the right article before every name it can draw', () => {
  const filled = instance.events.lines.filter((l) => l.outcome !== 'line');
  assert.ok(filled.length > 0);
  for (const line of filled) assert.ok(itemsFor(line).length > 0, `${line.key} draws no name`);
  assert.deepEqual(problems(eventWords), []);
});

test('the check is red when a line keeps the article it was written with: a Orange Beanie in park-bench', () => {
  const asWritten: Fill = (text) => text.split('{item}');
  const said = (key: string, name: string) => problem(instance.events.lines.find((l) => l.key === key)!, name, asWritten);
  assert.equal(said('park-bench', 'Orange Beanie'), 'park-bench says "You find a Orange Beanie"');
  assert.equal(said('mail', 'Autocorrect'), 'mail says "A Autocorrect"');
  assert.equal(said('park-bench', 'Beanie'), null);
  assert.equal(problem({ key: 'quoted', outcome: 'gear', text: 'It says "a {item}".' }, 'Orange Beanie', asWritten), 'quoted says "It says "a Orange Beanie"');
  assert.notDeepEqual(problems(asWritten), []);
});

test('the check asks about a name whose letter does not settle its sound', () => {
  const line = instance.events.lines.find((l) => l.key === 'park-bench')!;
  for (const name of ['Unicorn Horn', '8 Ball', 'Hourglass', 'MVP Jacket', 'X-Ray Specs', 'Ouija Board', 'One-Hit Wonder']) assert.match(problem(line, name, eventWords) ?? '', /say it aloud/u, name);
});

test('every gear whose name ends in "s" is marked a pair, or listed as one thing', () => {
  assert.ok(instance.gear.length > 0);
  assert.deepEqual(instance.gear.map((g) => pluralProblem(g)).filter((p) => p !== null), []);
});

test('the plural check is red on Shades with no pair setting, and an entry in SINGULAR or the setting answers it', () => {
  const said = '"Shades" ends in "s": set `pair` on it, or list it in SINGULAR if it is one thing';
  assert.equal(pluralProblem({ name: 'Shades' }), said);
  assert.notEqual(pluralProblem({ name: 'SHADES' }), null);
  assert.notEqual(pluralProblem({ name: '"Shades"!' }), null);
  assert.equal(pluralProblem({ name: 'Shades', pair: true }), null);
  assert.equal(pluralProblem({ name: 'Shades' }, ['Shades']), null);
  assert.equal(pluralProblem({ name: 'Beanie' }), null);
});

test('no gear line that can draw a pair puts a word between the article and the name', () => {
  assert.deepEqual(instance.events.lines.map((l) => looseProblem(l)).filter((p) => p !== null), []);
});

test('the loose-word check is red on a loose {item} that can draw Shades, and green on park-bench', () => {
  const shades: readonly GearRules[] = [{ key: 'shades', name: 'Shades', line: 'Indoors.', rarity: 'common', pair: true }];
  const loose: EventLine = { key: 'coat', outcome: 'gear', text: 'You find a loose {item} in a coat pocket.' };
  assert.equal(looseProblem(loose, shades), 'coat puts a word between the article and {item}, and can draw a pair: "You find a loose {item} in a coat pocket."');
  assert.notEqual(looseProblem({ ...loose, text: 'An old {item}.' }, shades), null);
  assert.equal(looseProblem(loose, [{ key: 'cap', name: 'Cap', line: 'A cap.', rarity: 'common' }]), null);
  assert.equal(looseProblem(instance.events.lines.find((l) => l.key === 'park-bench')!, shades), null);
});

test('the article check is red on a pair filled without its setting: a Shades in park-bench', () => {
  const line = instance.events.lines.find((l) => l.key === 'park-bench')!;
  assert.equal(problem(line, 'Shades', (text, item) => eventWords(text, item), true), 'park-bench says "You find a Shades"');
  assert.equal(problem(line, 'Shades', eventWords, true), null);
});
