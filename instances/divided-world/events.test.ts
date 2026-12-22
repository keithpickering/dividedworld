/**
 * Divided World's Random Event lines, each filled with every name it can draw, as the dialog fills it: the article before a name is the one a reader
 * says. The check decides that for itself, never by asking the engine's own rule: by the name's first letter, or, where a letter does not settle the
 * sound, by a person's answer in `SPOKEN`. A new name of that kind fails here until somebody says it aloud and writes it down.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EventLine } from '../../engine/rules/cosmetics.ts';
import { eventWords } from '../../engine/ui/copy-words.ts';
import { instance } from './index.ts';

type Fill = (line: string, item: string) => readonly string[];

/** How a name is said, where its first letter alone does not tell: "three-dee glasses", "four-dee chess", "ultra". */
const SPOKEN: Readonly<Record<string, 'a' | 'an'>> = {
  '3D Glasses': 'a', '4D Chess': 'a', 'Ultra Happy Heart': 'an', THIS: 'a', '"I Really Wish I Weren\'t Here Right Now!" Button': 'an',
  '"FIRST!" Pin': 'a',
};
/** A name whose first letter does not settle its sound: a number, a u, "eu", "ew", "on" (one), "ou" (ouija), or a silent h. */
const UNSURE = /^(?:[^a-z]|u|eu|ew|on|ou|hou|hon|hei|her)/iu;
/** A name that begins with capitals, or with one letter alone, which may be spelled out (MVP, X-Ray). */
const CAPITALS = /^[A-Z](?![a-z])/u;

/** Every name an event line can be filled with: the one item it names, or any that is not found only through such a line. */
function namesFor(line: EventLine): readonly string[] {
  const items: readonly { readonly key: string; readonly name: string; readonly eventOnly?: true }[] = line.outcome === 'gear' ? instance.gear : line.outcome === 'card' ? instance.cards : [];
  return items.filter((i) => (line.item === undefined ? i.eventOnly !== true : i.key === line.item)).map((i) => i.name);
}

/** What is wrong with a line filled with a name: an article that does not suit it, or a name nobody has said how to say. */
function problem(line: EventLine, name: string, fill: Fill): string | null {
  const before = fill(line.text, name)[0]!;
  const article = /(?<![\p{L}\p{N}'’-])(an?) $/iu.exec(before)?.[1]?.toLowerCase();
  if (article === undefined) return null;
  const bare = name.replace(/^["“'‘(]+/u, '');
  const said = SPOKEN[name] ?? (UNSURE.test(bare) || CAPITALS.test(bare) ? null : /^[aeio]/iu.test(bare) ? 'an' : 'a');
  if (said === null) return `"${name}" may not sound as it is spelled: say it aloud, and write "a" or "an" for it in SPOKEN`;
  return article === said ? null : `${line.key} says "${before}${name}"`;
}

const problems = (fill: Fill) => instance.events.lines.flatMap((line) => namesFor(line).map((name) => problem(line, name, fill)).filter((p) => p !== null));

test('every gear and card line says the right article before every name it can draw', () => {
  const filled = instance.events.lines.filter((l) => l.outcome !== 'line');
  assert.ok(filled.length > 0);
  for (const line of filled) assert.ok(namesFor(line).length > 0, `${line.key} draws no name`);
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
