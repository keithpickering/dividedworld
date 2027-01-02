import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excerpt, EXCERPT_WORDS, noteExcerpt } from './excerpt.ts';
import { pictureNotes } from './pictures.ts';

test('a text at or under the bound, not cut, comes back on one line and unchanged', () => {
  assert.equal(excerpt('It was me all along', 40), 'It was me all along');
  assert.equal(excerpt('one\n two\t three', 40), 'one two three');
  assert.equal(excerpt('abcde', 5), 'abcde');
});

test('a text over the bound is cut at a word, ends in an ellipsis and is never longer than the bound plus one', () => {
  const out = excerpt('I made Plumber Platformer and it is great', 20);
  assert.equal(out, 'I made Plumber…');
  assert.ok(out.length <= 21);
  const solid = excerpt('x'.repeat(50), 10);
  assert.equal(solid, `${'x'.repeat(10)}…`);
});

test('a text under the bound that the source already cut ends in an ellipsis, back to its last whole word', () => {
  assert.equal(excerpt('I made Plumber Platfo', 1000, true), 'I made Plumber…');
  assert.equal(excerpt('Platfo', 1000, true), 'Platfo…');
});

test('the sentence that says what an ellipsis means is fixed', () => {
  assert.equal(EXCERPT_WORDS, 'An excerpt that ends in … was shortened by the game for space; its author wrote more.');
});

test('an empty or blank text stays empty, cut or not', () => {
  assert.equal(excerpt('', 10), '');
  assert.equal(excerpt('   \n ', 10, true), '');
});

test('a cut text that ends with a picture note keeps the whole note', () => {
  const text = 'look [picture, which you cannot see: a.gif from i.example.com]';
  assert.equal(excerpt(text, 1000, true), `${text}…`);
});

test('a cut that would fall inside a picture note leaves the whole note out', () => {
  const note = '[picture, which you cannot see: wiggler.gif from i.example.com]';
  for (const most of [6, 14, 30, 5 + note.length - 1]) assert.equal(excerpt(`look ${note} tail`, most), 'look…', String(most));
  assert.equal(excerpt(`look ${note} tail`, 5 + note.length), `look ${note}…`);
  assert.equal(excerpt(`look ${note}!tail`, 5 + note.length), `look ${note}…`);
  assert.equal(excerpt(`${note} ${note} tail`, note.length + 20), `${note}…`);
  assert.equal(excerpt(`${note} tail`, 20), `${note}…`, 'a note that opens the text is kept whole');
});

test('a word cut that would back into a note takes all of it, whatever follows the note', () => {
  const note = '[picture, which you cannot see: w.gif from i.example.com]';
  assert.equal(excerpt(`look [spoiler]${note}[/spoiler]`, 300, true), `look [spoiler]${note}…`);
  assert.equal(excerpt(`look ${note}. Then more`, 5 + note.length + 1), `look ${note}…`);
  assert.equal(excerpt(`look ${note} and mo`, 300, true), `look ${note} and…`);
});

/** The longest note a picture can have: its name, its host and its player's words each cut at their most, the name of characters two units long. */
const longest = pictureNotes(`[img=${'w'.repeat(400)}]https://${'a'.repeat(300)}.example.com/${'😀'.repeat(70)}[/img]`);
/** Words typed in a note's shape, `length` characters in all: 32 of its opening and the bracket that ends it are not words. */
const typed = (length: number) => `[picture, which you cannot see: ${'word '.repeat(length).slice(0, length - 33)}]`;

test('the longest note a picture can have is kept whole where it opens the text', () => {
  assert.equal(longest.length, 749);
  assert.equal(excerpt(`${longest} tail`, 20), `${longest}…`);
});

test('words a player typed in the shape of a note are cut as any words are once they are longer than a note can be', () => {
  assert.equal(excerpt(`${typed(longest.length)} tail`, 20), `${typed(longest.length)}…`, 'as long as a note can be');
  assert.equal(excerpt(`${typed(longest.length + 1)} tail`, 20), '[picture, which you…');
  assert.equal(excerpt(`look ${typed(longest.length + 1)} tail`, 20), 'look [picture…');
});

test('no excerpt is longer than its bound or the longest note, and its ellipsis', () => {
  for (const most of [20, 600, 4_000]) for (const length of [100, longest.length, longest.length + 1, 5_000, 19_983]) for (const before of ['', 'look ']) {
    const out = excerpt(`${before}${typed(length)} and more words`, most);
    assert.ok(out.length <= Math.max(most, longest.length) + 1, `${most}, ${length}: ${out.length}`);
  }
});

const described = (length: number) => () => ({ description: 'w'.repeat(length), motion: '', words: '' });
const BODY = `lol [img]https://i.example.com/a.gif[/img] so true`;
const SHORT = 'lol [picture, which you cannot see: a.gif from i.example.com] so true';

test('an excerpt tells a description where it fits, and keeps the short note where it would not', () => {
  assert.equal(noteExcerpt(BODY, 1_000, false, described(20)), `lol [picture. A machine describes it: ${'w'.repeat(20)}] so true`);
  assert.equal(noteExcerpt(BODY, 300, false, described(600)), SHORT, 'after other words');
  assert.equal(noteExcerpt('[img]https://i.example.com/a.gif[/img] so true', 300, false, described(600)), SHORT.slice(4), 'at the start it is not let run past the bound');
  assert.equal(noteExcerpt(BODY, 300, false), SHORT);
});

test('a description never takes the place of the player\'s own words in an excerpt', () => {
  const own = 'I resign from the council. '.repeat(60);
  for (const body of [`[img]https://i.example.com/a.gif[/img] ${own}`, `${own.slice(0, 300)}[img]https://i.example.com/a.gif[/img] ${own}`]) {
    assert.equal(noteExcerpt(body, 1_000, false, described(560)), noteExcerpt(body, 1_000, false));
  }
  const short = `[img]https://i.example.com/a.gif[/img] ${own.slice(0, 200)}`;
  assert.ok(noteExcerpt(short, 1_000, false, described(560)).includes('A machine describes it'), 'where the player\'s words all fit beside it, it is told');
});
