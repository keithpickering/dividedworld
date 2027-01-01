// Acceptance for Task 4 of docs/plans/2027-01-01-picture-descriptions-plan.md: a picture's words in its tag, and the draft that holds them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from './parse.ts';
import { visibleText } from './visible.ts';
import { picturesIn, withPictureWords } from './picture-words.ts';

const URL_A = 'https://x.example/a.png';
const URL_B = 'https://x.example/b.png';
const img = (value: string, address = URL_A) => `[img=${value}]${address}[/img]`;
const picture = (words?: string) => (words === undefined ? { type: 'img', src: URL_A } : { type: 'img', src: URL_A, words });

test('1 the words of a picture are on its node, without a pair of quote marks, trimmed', () => {
  assert.deepEqual(parse(img('my son')), [picture('my son')]);
  assert.deepEqual(parse(img('"my son"')), [picture('my son')]);
  assert.deepEqual(parse(img('  my son  ')), [picture('my son')]);
  assert.deepEqual(parse(img('the "big" one')), [picture('the "big" one')]);
});

test('1 the words are cut to 300 characters, never through a surrogate pair', () => {
  assert.deepEqual(parse(img('y'.repeat(300))), [picture('y'.repeat(300))]);
  assert.deepEqual(parse(img('y'.repeat(400))), [picture('y'.repeat(300))]);
  assert.deepEqual(parse(img(`${'x'.repeat(299)}\u{1F600}tail`)), [picture('x'.repeat(299))]);
});

test('2 an empty value, and a value that is only a size, show the picture with no words', () => {
  for (const body of [`[img]${URL_A}[/img]`, img(''), img('  '), img('200'), img('200x100'), img('200X100'), img('200 x 100'), img('200×100'), img('200px'), img('50%'), img('"200"'), img('"200x100"')]) {
    assert.deepStrictEqual(parse(body), [picture()], body);
  }
});

test('3 [holds] a tag with words and a bad address or no closer is text', () => {
  for (const body of ['[img=words]javascript:alert(1)[/img]', `[img=words]${URL_A}`]) {
    const tree = parse(body);
    assert.equal(tree.some((n) => n.type === 'img'), false, body);
    assert.equal(tree[0]?.type, 'text', body);
    assert.ok(visibleText(tree).startsWith('[img=words]'), body);
  }
});

test('4 the words are in no visible text', () => {
  for (const value of ['my son', '"my son"', '200x100', '200X100', '200px', '"200"', 'y'.repeat(400)]) {
    const withWords = visibleText(parse(`a ${img(value)} b`));
    assert.equal(withWords, visibleText(parse(`a [img]${URL_A}[/img] b`)), value);
  }
});

test('8 picturesIn gives the draft\'s pictures in order, with empty words where there are none', () => {
  assert.deepEqual(picturesIn('no pictures here'), []);
  assert.deepEqual(picturesIn(`a [img]${URL_A}[/img] b [quote=Ann]c[/quote] ${img('my son', URL_B)} [code][img]${URL_A}[/img][/code]`), [
    { at: 0, address: URL_A, words: '' },
    { at: 1, address: URL_B, words: 'my son' },
  ]);
});

const QUOTE = `[quote=00000000-0000-4000-8000-000000000001][img]${URL_A}[/img][/quote]`;

test('8 a picture inside a quote of a post is left out and not counted', () => {
  const draft = `${QUOTE} mine [img]${URL_B}[/img]`;
  assert.deepEqual(picturesIn(draft), [{ at: 0, address: URL_B, words: '' }]);
  const next = withPictureWords(draft, 0, 'my son');
  assert.ok(next.startsWith(`${QUOTE} mine [img=`), next);
  assert.deepEqual(picturesIn(next), [{ at: 0, address: URL_B, words: 'my son' }]);
});

const TWO = `x [b]one[/b] [img]${URL_A}[/img] y [img]${URL_B}[/img] z`;

test('9 withPictureWords gives one picture its words and changes nothing else', () => {
  const next = withPictureWords(TWO, 1, 'my son');
  assert.deepEqual(picturesIn(next), [{ at: 0, address: URL_A, words: '' }, { at: 1, address: URL_B, words: 'my son' }]);
  assert.ok(next.startsWith(`x [b]one[/b] [img]${URL_A}[/img] y [img=`), next);
  assert.ok(next.endsWith(`]${URL_B}[/img] z`), next);
  assert.equal(withPictureWords(next, 1, ''), TWO);
  assert.equal(picturesIn(withPictureWords(next, 1, 'another'))[1]?.words, 'another');
});

const back = (words: string): string | undefined => picturesIn(withPictureWords(`[img]${URL_A}[/img]`, 0, words))[0]?.words;

test('9 brackets become parentheses, a line break a space, and quote marks around the whole are kept', () => {
  assert.equal(back('a [b] c'), 'a (b) c');
  assert.equal(back('a\nb'), 'a b');
  assert.equal(back('"hi"'), '"hi"');
});

test('9 the words are cut to 300 characters', () => {
  assert.equal(back('z'.repeat(400)), 'z'.repeat(300));
});

test('9 words that are only a size come back with a full stop after them', () => {
  for (const size of ['200', '200x100', '200X100', '200 x 100', '200×100', '200px', '50%']) {
    assert.equal(back(size), `${size}.`, size);
    const tree = parse(withPictureWords(`[img]${URL_A}[/img]`, 0, size));
    assert.deepEqual(tree, [picture(`${size}.`)], size);
  }
});
