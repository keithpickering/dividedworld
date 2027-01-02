/** Acceptance for Task 1 of docs/plans/2027-01-02-staff-drawings-plan.md: a drawing's address in a post. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, type BbNode } from './parse.ts';
import { visibleText } from './visible.ts';
import { picturesIn } from './picture-words.ts';

const LONG = 'a'.repeat(80);
const img = (body: string) => parse(body).map((n) => (n.type === 'img' ? { type: n.type, src: n.src, ...(n.words === undefined ? {} : { words: n.words }) } : n));
/** Every node is text, and together they are the body. */
function isText(body: string): void {
  const nodes: readonly BbNode[] = parse(body);
  assert.deepEqual([...new Set(nodes.map((n) => n.type))], ['text'], body);
  assert.equal(nodes.map((n) => (n.type === 'text' ? n.text : '')).join(''), body);
}

test('1. a drawing address in [img] is a picture', () => {
  assert.deepEqual(img('[img]drawing:a1-b2.png[/img]'), [{ type: 'img', src: 'drawing:a1-b2.png' }]);
});

test('1. a name of 80 characters is a picture', () => {
  assert.deepEqual(img(`[img]drawing:${LONG}.png[/img]`), [{ type: 'img', src: `drawing:${LONG}.png` }]);
});

test('1. a drawing takes the player words', () => {
  assert.deepEqual(img('[img=my words]drawing:a1-b2.png[/img]'), [{ type: 'img', src: 'drawing:a1-b2.png', words: 'my words' }]);
});

test('1. blanks around the address are trimmed', () => {
  assert.deepEqual(img('[img]  drawing:a1-b2.png \n[/img]'), [{ type: 'img', src: 'drawing:a1-b2.png' }]);
});

test('2. [holds] a bad drawing address is text', () => {
  for (const address of ['drawing:', 'drawing:A.png', 'drawing:a.gif', 'drawing:a/b.png', 'drawing:../a.png', 'drawing:a.png?x=1', `drawing:${'a'.repeat(81)}.png`, 'Drawing:a.png']) {
    isText(`[img]${address}[/img]`);
  }
});

test('3. [holds] a drawing address is no video and no link', () => {
  isText('[video]drawing:a.png[/video]');
  isText('[url]drawing:a.png[/url]');
});

test('4. the visible text of a drawing is a gap', () => {
  assert.equal(visibleText(parse('a [img=words]drawing:a.png[/img] b')), 'a \n b');
});

test('8. picturesIn lists a drawing with its words', () => {
  assert.deepEqual(picturesIn('[img=x]drawing:a.png[/img]'), [{ at: 0, address: 'drawing:a.png', words: 'x' }]);
});
