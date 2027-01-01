import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excerptNotes, hasPictureNote, PICTURE_WORDS, pictureNotes } from './pictures.ts';

const note = (what: string) => `[picture, which you cannot see: ${what}]`;
const NOTE = note('wiggler.gif from i.example.com');
const HOST = note('from i.example.com');

test('a name that is blank once cleaned gives the host form, and the cut counts code points', () => {
  assert.equal(pictureNotes('[img]https://i.example.com/%20%09[/img]'), HOST);
  const name = '😀'.repeat(61);
  assert.equal(pictureNotes(`[img]https://i.example.com/${name}[/img]`), note(`${'😀'.repeat(60)}… from i.example.com`));
});

test('an address the URL reader refuses is still noted, and never shown whole', () => {
  assert.equal(pictureNotes('[img]https://1.2.3.999/a%20b.gif?key=secret[/img]'), note('a b.gif from 1.2.3.999'));
});

test('a note is found by its opening words', () => {
  assert.equal(hasPictureNote(`a ${NOTE}`), true);
  assert.equal(hasPictureNote('a picture'), false);
  assert.ok(PICTURE_WORDS.startsWith('A note like [picture, which you cannot see: …]'), PICTURE_WORDS);
});

test('a text that was not cut is noted as any body is', () => {
  const open = 'x [img]https://i.example.com/wiggler.gif';
  assert.equal(excerptNotes(open, false), open);
  assert.equal(excerptNotes('[img]https://i.example.com/wiggler.gif[/img]', false), NOTE);
});

test('a cut inside a picture names the file only when its name is known whole', () => {
  for (const [tail, want] of [
    ['https://i.example.com/wiggler.gif?ex=67&hm=0a1b', NOTE],
    ['https://i.example.com/wiggler.gif#a', NOTE],
    ['https://i.example.com/wiggler.gif[', NOTE],
    ['https://i.example.com/wiggler.gif[/im', NOTE],
    ['https://i.example.com/wiggler.gif[/img', NOTE],
    [' https://i.example.com/wiggler.gif?ex=1', NOTE],
    ['https://i.example.com/attachments/123/wiggl', HOST],
    ['https://i.example.com/', HOST],
    ['https://i.example.com?ex=1', HOST],
    ['https://i.example.com[/', HOST],
  ] as const) assert.equal(excerptNotes(`look [IMG]${tail}`, true), `look ${want}`, tail);
});

test('a cut before the host is whole drops the unfinished tag', () => {
  for (const tail of ['', ' ', 'h', 'http', 'https:', 'https:/', 'https://', 'https://i.exa']) {
    assert.equal(excerptNotes(`look [img]${tail}`, true), 'look', tail);
  }
});

test('a cut text keeps what is no unfinished picture', () => {
  for (const text of [
    'type [img] around an address',
    '[img]ftp://i.example.com/a.gif',
    '[img]https://i.example.com/a.gif and then words',
    '[code]write [img]https://i.example.com/a.gif',
    '[noparse][img]https://i.exa',
    '[noparse][code]x[/noparse] [code][img]https://i.example.com/a.gif?x',
    '[img]https://i.example.com and then words',
    'no picture at all',
  ]) assert.equal(excerptNotes(text, true), text, text);
});

test('a cut text notes its whole pictures too, and reads past a closed code block', () => {
  assert.equal(excerptNotes('[img]https://i.example.com/wiggler.gif[/img] and [img]https://i.example.com/two', true), `${NOTE} and ${HOST}`);
  assert.equal(excerptNotes('[code]x[/code] [img]https://i.example.com/wiggler.gif?a', true), `[code]x[/code] ${NOTE}`);
});

test('a host no name server could hold is cut, so a note has a longest', () => {
  const host = `${'a'.repeat(1_000)}.example.com`;
  assert.equal(pictureNotes(`[img]https://${host}/x.gif[/img]`), `[picture, which you cannot see: x.gif from ${'a'.repeat(253)}…]`);
});

test('a cut text whose unclosed tag holds an address no picture may have is left as written', () => {
  const text = 'see [img]https://ann:word@i.example.com/a.gif?x';
  assert.equal(excerptNotes(text, true), text);
});
