import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, MAX_PICTURE_WORDS } from './parse.ts';
import { picturesIn, withPictureWords } from './picture-words.ts';

const URL_A = 'https://x.example/a.png';
const PLAIN = `[img]${URL_A}[/img]`;
const back = (words: string): string | undefined => picturesIn(withPictureWords(PLAIN, 0, words))[0]?.words;

test('words come back as cleaned: blanks at the ends, every line break and control character, quote marks', () => {
  assert.equal(back('  my son  '), 'my son');
  assert.equal(back('a\r\nb\rc\u2028d\u2029e\u0085f\tg\u0000h'), 'a b c d e f g h');
  assert.equal(back('""hi""'), '""hi""');
  assert.equal(back('"'), '"');
  assert.equal(back('""'), '""');
  assert.equal(back('" a "'), '" a "');
  assert.equal(back('"200"'), '"200"');
  assert.equal(back('a=b [/img] @[x](y)'), 'a=b (/img) @(x)(y)');
});

test('words that are blank give a plain [img]', () => {
  for (const blank of ['', '   ', '\n\t\u2028', '\u200b\u2060']) assert.equal(withPictureWords(`[img=old]${URL_A}[/img]`, 0, blank), PLAIN, JSON.stringify(blank));
});

test('the cut never splits a surrogate pair, and the full stop or quote marks never push the words past the most', () => {
  assert.equal(back(`${'x'.repeat(MAX_PICTURE_WORDS - 1)}\u{1F600}`), 'x'.repeat(MAX_PICTURE_WORDS - 1));
  /* One that ends just at the cut is kept whole, and so is a letter above the surrogates. */
  for (const last of ['\u{1F600}', '\uff01']) {
    const whole = `${'x'.repeat(MAX_PICTURE_WORDS - last.length)}${last}`;
    assert.equal(back(`${whole}y`), whole);
  }
  const digits = back('1'.repeat(400))!;
  assert.equal(digits, `${'1'.repeat(MAX_PICTURE_WORDS - 1)}.`);
  const quoted = `"${'q'.repeat(298)}"`;
  assert.equal(back(quoted), quoted);
  assert.equal(back(`200${' '.repeat(400)}a`), '200.');
});

test('the tag name stays as the player typed it, and an old size gives way to the words', () => {
  assert.equal(withPictureWords(`[IMG=200x100]${URL_A}[/IMG]`, 0, 'my son'), `[IMG=my son]${URL_A}[/IMG]`);
  assert.equal(withPictureWords(`[Img=old]${URL_A}[/img]`, 0, ''), `[Img]${URL_A}[/img]`);
});

test('a picture number out of range leaves the draft as it was', () => {
  for (const at of [-1, 1, 7, 0.5]) assert.equal(withPictureWords(PLAIN, at, 'x'), PLAIN, String(at));
});

test('a picture inside a typed quote, a list, a link or a spoiler counts; one in a quote of a post does not, even when the quote is never closed', () => {
  const draft = `[quote=Ann]${PLAIN}[/quote][list][*]${PLAIN}[/list][url=https://y.example/]${PLAIN}[/url][spoiler]${PLAIN}`;
  assert.equal(picturesIn(draft).length, 4);
  assert.deepEqual(picturesIn(`[quote=00000000-0000-4000-8000-000000000001][b]${PLAIN}`), []);
  assert.equal(parse(draft).length > 0, true);
});
