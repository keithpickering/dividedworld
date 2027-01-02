/** Acceptance for Task 6 of docs/plans/2027-01-02-staff-drawings-plan.md: the end of a post that holds a drawing. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingTail } from './drawing.ts';
import { MAX_PICTURE_WORDS, parse } from '../bbcode/parse.ts';

const tail = (o: Partial<Parameters<typeof drawingTail>[0]> = {}) => drawingTail({ file: 'a1-b2.png', shows: 'A red hill.', caption: 'Level one', credits: [], ...o });
function picture(body: string): { src: string; words: string | undefined } {
  const first = parse(body)[0];
  assert.ok(first?.type === 'img', `the first node is not a picture: ${body}`);
  return { src: first.src, words: first.words };
}

test('1. the picture, the caption on the next line, then each credit once on a line of its own', () => {
  assert.equal(tail({ credits: ['Art by Ann', 'Art by Bo', 'Art by Ann'] }),
    '[img=A red hill.]drawing:a1-b2.png[/img]\nLevel one\n[size=1]Art by Ann[/size]\n[size=1]Art by Bo[/size]');
});

test('1. with no caption there is no line for it', () => {
  assert.equal(tail({ caption: '' }), '[img=A red hill.]drawing:a1-b2.png[/img]');
  assert.equal(tail({ caption: '', credits: ['Art by Ann'] }), '[img=A red hill.]drawing:a1-b2.png[/img]\n[size=1]Art by Ann[/size]');
});

test('1. parsed, its first node is the picture with those words', () => {
  assert.deepEqual(picture(tail({ shows: '"A hill," it said.' })), { src: 'drawing:a1-b2.png', words: '"A hill," it said.' });
});

test('2. long words are cut at a word to what the tag can hold', () => {
  const shows = 'green hill '.repeat(60).trim();
  const { src, words } = picture(tail({ shows }));
  assert.equal(src, 'drawing:a1-b2.png');
  assert.ok(words !== undefined && words.length > 250 && words.length <= MAX_PICTURE_WORDS, `${words?.length}`);
  assert.match(words.replace(/…$/, ''), /^green hill( green| hill)*$/);
});

test('2. brackets become parentheses and the words are one line', () => {
  assert.equal(picture(tail({ shows: 'A [/img] sign\non a [hill]\r\nat noon' })).words, 'A (/img) sign on a (hill) at noon');
});

test('2. words that would read as a size still give a picture with words', () => {
  for (const shows of ['200', '200x100', '50%']) {
    const { src, words } = picture(tail({ shows }));
    assert.equal(src, 'drawing:a1-b2.png');
    assert.ok(words?.startsWith(shows), `${shows}: ${words}`);
  }
});

test('2. a caption can hold no tag', () => {
  assert.equal(tail({ caption: '[quote]x[/quote] [url=http://a.example]y[/url]' }),
    '[img=A red hill.]drawing:a1-b2.png[/img]\n(quote)x(/quote) (url=http://a.example)y(/url)');
});
