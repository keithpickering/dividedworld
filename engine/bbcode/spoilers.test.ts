import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, type BbNode } from './parse.ts';
import { PLAIN_FIXTURES } from './plain.fixtures.ts';
import { BLOCK_SPOILER as B, holds, INLINE_SPOILER as I, quoteHeld, quoteSource, SPOILER_END as C, SPOILER_TITLED as T } from './quoted.ts';
import { keepSpoilers, readMarks, selectionTyped, spoiled, titledFrom } from './spoilers.ts';

const Q = '11111111-2222-3333-4444-555555555555';
const real = (words: string, post: string): boolean => (quoteHeld(parse(`[quote=${Q}]${words}[/quote]`)).get(Q) ?? [['\0']]).every((pieces) => holds(quoteSource(parse(post)), pieces));
/** The quote of the first `words` in `post`'s source. */
const kept = (post: string, words: string): string => {
  const read = spoiled(parse(post))!;
  const from = read.text.indexOf(words);
  assert.ok(from >= 0, `${words} is not in ${read.text}`);
  const made = keepSpoilers(read, from, from + words.length);
  assert.ok(real(made, post), `forged: ${made}`);
  return made;
};
const PLOT = 'Look: [spoiler=Plot]The butler did it.[/spoiler] ok';

test('words from a block spoiler stay in it: its title where they start it, `…` where they start partway in', () => {
  assert.equal(kept(PLOT, 'The butler did it.'), '[spoiler=Plot]The butler did it.[/spoiler]');
  assert.equal(kept(PLOT, 'The butler'), '[spoiler=Plot]The butler[/spoiler]');
  assert.equal(kept(PLOT, 'butler did'), '[spoiler=…]butler did[/spoiler]');
  assert.equal(kept(PLOT, 'did it. ok'), '[spoiler=…]did it.[/spoiler] ok');
  assert.equal(kept(PLOT, 'Plot The'), '[spoiler=Plot]The[/spoiler]');
  assert.equal(kept('a [spoiler=Big plot]x y[/spoiler]', 'plot x'), '[spoiler=Big plot]x[/spoiler]');
  assert.equal(kept('[spoiler]x y[/spoiler]', 'x'), '[spoiler]x[/spoiler]');
});

test('words from an inline spoiler stay in one, wherever they start', () => {
  const post = 'It was [ispoiler]the old butler[/ispoiler] again';
  assert.equal(kept(post, 'the old butler'), '[ispoiler]the old butler[/ispoiler]');
  assert.equal(kept(post, 'old'), '[ispoiler]old[/ispoiler]');
  assert.equal(kept(post, 'was the old'), 'was [ispoiler]the old[/ispoiler]');
  assert.equal(kept(post, 'butler again'), '[ispoiler]butler[/ispoiler] again');
});

test('a quote that runs across a spoiler hides only what was hidden, and words outside one are as typed', () => {
  assert.equal(kept(PLOT, 'Look: Plot The butler did it. ok'), PLOT);
  assert.equal(kept(PLOT, 'Look:'), 'Look:');
  assert.equal(kept(PLOT, 'ok'), 'ok');
  assert.equal(kept(PLOT, 'Look: Plot'), 'Look: Plot', 'a title hides nothing');
  assert.equal(kept('a [spoiler=T][/spoiler] b', 'a T b'), 'a T b');
  assert.equal(kept('a [ispoiler] [/ispoiler] b', 'a b'), 'a b');
  assert.equal(kept('[spoiler=One]a b[/spoiler] [spoiler=Two]c d[/spoiler]', 'b Two c'), '[spoiler=…]b[/spoiler] [spoiler=Two]c[/spoiler]');
  assert.equal(kept('[noparse][b][/noparse] [ispoiler][noparse][i]x[/noparse][/ispoiler]', '[b] [i]x'), '[noparse][b] [/noparse][ispoiler][noparse][i]x[/noparse][/ispoiler]');
});

test('spoilers in spoilers', () => {
  const post = '[spoiler=Out]a b [spoiler=In]c d[/spoiler] e [ispoiler]f g[/ispoiler][/spoiler] h';
  assert.equal(kept(post, 'a b In c'), '[spoiler=Out]a b [spoiler=In]c[/spoiler][/spoiler]');
  assert.equal(kept(post, 'c d'), '[spoiler=…][spoiler=In]c d[/spoiler][/spoiler]');
  assert.equal(kept(post, 'd e f'), '[spoiler=…]d e [ispoiler]f[/ispoiler][/spoiler]', 'only one title may be a cut, so the outer spoiler holds both');
  assert.equal(kept(post, 'g h'), '[spoiler=…][ispoiler]g[/ispoiler][/spoiler] h');
  assert.equal(kept('[spoiler=A][spoiler=B]x y[/spoiler][/spoiler]', 'x'), '[spoiler=…][spoiler=B]x[/spoiler][/spoiler]');
  const deep = `${'[spoiler=s]'.repeat(16)}x y${'[/spoiler]'.repeat(16)}`;
  assert.equal(kept(deep, `${'s '.repeat(8)}x`.slice(0, 1)), 's');
  const all = spoiled(parse(deep))!;
  assert.ok(real(keepSpoilers(all, 0, all.text.length), deep), 'nested to the parser\'s cap');
});

test('a title that was cut away with the post\'s leading dots is `…`', () => {
  assert.equal(kept('[spoiler=...]x y[/spoiler]', 'x y'), '[spoiler=…]x y[/spoiler]');
  assert.equal(kept('... [ispoiler]x[/ispoiler] ...', 'x'), '[ispoiler]x[/ispoiler]');
  assert.equal(kept('a [ispoiler]x ...[/ispoiler]', 'x'), '[ispoiler]x[/ispoiler]');
});

test('a title in double quotes is written in a second pair, since the parser takes one off', () => {
  assert.equal(kept('[spoiler=""Rosebud""]a sled[/spoiler]', 'a sled'), '[spoiler=""Rosebud""]a sled[/spoiler]');
  assert.equal(kept('[spoiler= "Rosebud"]a sled[/spoiler]', 'a sled'), '[spoiler=""Rosebud""]a sled[/spoiler]');
  assert.equal(kept('[spoiler= ""]a sled[/spoiler]', 'a sled'), '[spoiler=""""]a sled[/spoiler]');
  assert.equal(kept('[spoiler="]a sled[/spoiler]', 'a sled'), '[spoiler="]a sled[/spoiler]');
  assert.equal(kept('[spoiler="Rosebud" x]a sled[/spoiler]', 'a sled'), '[spoiler="Rosebud" x]a sled[/spoiler]');
  assert.equal(selectionTyped(`${B}"t"${T}\nx\n${C}`), '[spoiler=""t""]x[/spoiler]');
});

test('a long run of one character is squashed across a spoiler\'s edge as it is in the source', () => {
  const post = 'hello Wow!!!!![ispoiler]!!!!! no[/ispoiler]';
  assert.equal(kept(post, 'hello'), 'hello');
  assert.equal(kept(post, 'Wow!!!!!!!! no'), 'Wow!!!!![ispoiler]!!! no[/ispoiler]');
  assert.equal(kept('zzzzzz[ispoiler]zz[/ispoiler]z[ispoiler]zzz[/ispoiler]zz b', 'zzzzzzzz b'), 'zzzzzz[ispoiler]zz[/ispoiler] b');
  assert.equal(kept('zzzzzzzz[ispoiler]z x[/ispoiler]', 'zzzzzzzz x'), 'zzzzzzzz [ispoiler]x[/ispoiler]');
  assert.equal(kept('zzzzzzzz[ispoiler]z [/ispoiler]x', 'zzzzzzzz x'), 'zzzzzzzz x');
  assert.equal(kept('zzzzz [ispoiler]zzzzz[/ispoiler]', 'zzzzz zzzzz'), 'zzzzz [ispoiler]zzzzz[/ispoiler]');
  assert.equal(kept('😀😀😀😀😀[ispoiler]😀😀😀😀😀[/ispoiler]', '😀'.repeat(8)), '😀😀😀😀😀[ispoiler]😀😀😀[/ispoiler]');
});

test('the dots a post opens or ends on are dropped with a spoiler\'s edge in them, as they are from the source', () => {
  assert.equal(kept('hello [ispoiler]wait..[/ispoiler].', 'hello wait'), 'hello [ispoiler]wait[/ispoiler]');
  assert.equal(kept('hi ..[ispoiler]..[/ispoiler]', 'hi'), 'hi');
  assert.equal(kept('..[ispoiler].. hi[/ispoiler]', 'hi'), '[ispoiler]hi[/ispoiler]');
  assert.equal(kept('[ispoiler]..[/ispoiler].. hi', 'hi'), 'hi');
  assert.equal(kept('..[spoiler=T]x[/spoiler]', '.. T x'), '.. [spoiler=T]x[/spoiler]');
  assert.equal(kept('a [ispoiler]x..[/ispoiler]. b', 'x... b'), '[ispoiler]x..[/ispoiler]. b', 'dots inside the post stay');
});

test('titles that may not be written are `…`', () => {
  const read = spoiled(parse('a [spoiler=Big plot]x y[/spoiler]'))!;
  const x = read.text.indexOf('x');
  assert.equal(titledFrom(read, x), 2);
  assert.equal(titledFrom(read, x + 2), x + 2);
  assert.equal(titledFrom(read, 0), 0);
  assert.equal(keepSpoilers(read, x, x + 1, undefined, false), '[spoiler=…]x[/spoiler]');
  assert.equal(keepSpoilers(read, x - 5, x + 1, undefined, false), '[spoiler=…plot]x[/spoiler]');
  assert.equal(keepSpoilers(read, 0, x + 1, undefined, false), 'a [spoiler=Big plot]x[/spoiler]');
  const two = spoiled(parse('[spoiler=A][spoiler=B]x[/spoiler][/spoiler]'))!;
  assert.equal(keepSpoilers(two, 4, 5, undefined, false), '[spoiler=…]x[/spoiler]');
});

test('every fixture\'s spoilers are laid on its own source, and a post whose are not is said to have none to read', () => {
  for (const f of PLAIN_FIXTURES) {
    const tree = parse(f.body);
    const read = spoiled(tree);
    assert.equal(read?.text, quoteSource(tree), f.name);
    assert.ok(real(keepSpoilers(read!, 0, read!.text.length), f.body) || quoteSource(tree).includes('\ufdd0'), f.name);
  }
  assert.equal(spoiled(parse('e[ispoiler]\u0301x[/ispoiler]')), null);
});

test('a marked selection is read back as its words and spoilers', () => {
  assert.deepEqual(readMarks(`a ${B}t${T}x ${I}y`).spans, [{ from: 2, words: 3, to: 6, inline: false }, { from: 5, words: 5, to: 6, inline: true }]);
  assert.equal(selectionTyped(`a\n${B}t${T}\nx\n${C}\nb`), 'a\n[spoiler=t]x[/spoiler]\nb');
  assert.equal(selectionTyped(`a\n${B}t${T}\n${C}`), 'a\nt');
  assert.equal(selectionTyped('see [b]'), '[noparse]see [b][/noparse]');
});

/** Each word of a tree, and whether a spoiler hides it. */
const hiddenIn = (nodes: readonly BbNode[], under = false): Map<string, boolean> => {
  const out = new Map<string, boolean>();
  for (const n of nodes) {
    if (n.type === 'text' || n.type === 'noparse') for (const w of n.text.match(/w\d+/g) ?? []) out.set(w, under);
    const inner = n.type === 'list' ? n.items.flat() : 'children' in n ? n.children : [];
    for (const [w, h] of hiddenIn(inner, under || n.type === 'spoiler' || n.type === 'ispoiler')) out.set(w, h);
  }
  return out;
};

test('any run of any post: the quote is real, no hidden word is shown, and no other word is hidden', () => {
  let seed = 5;
  const next = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed / 0x7fffffff) * n); };
  let hid = 0;
  for (let i = 0; i < 1500; i++) {
    let word = 0;
    const tag = ['[spoiler=A title]', '[spoiler]', '[ispoiler]', '[/spoiler]', '[/ispoiler]', '[/spoiler]', '[/ispoiler]', '[b]', '[/b]', '[list][*]', '[/list]'];
    const post = Array.from({ length: 4 + next(14) }, () => (next(2) === 0 ? tag[next(tag.length)]! : ` w${word++} `)).join('');
    const tree = parse(post);
    const read = spoiled(tree)!;
    const words = [...read.text.matchAll(/w\d+/g)];
    if (words.length === 0) continue;
    const a = next(words.length);
    const b = a + next(words.length - a);
    const made = keepSpoilers(read, words[a]!.index, words[b]!.index + words[b]![0].length);
    assert.ok(real(made, post), `${made} of ${post}`);
    const was = hiddenIn(tree);
    const is = hiddenIn(parse(made));
    assert.deepEqual([...is.keys()], words.slice(a, b + 1).map((w) => w[0]), `${made} of ${post}`);
    for (const [w, h] of is) {
      assert.equal(h, was.get(w), `${w} in ${made} of ${post}`);
      if (h) hid++;
    }
  }
  assert.ok(hid > 500, `only ${hid} hidden words`);
});
