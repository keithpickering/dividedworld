import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionIds, parse, type BbNode, type QuoteSpan } from '../bbcode/parse.ts';
import { holds, quoteHeld, quoteSource } from '../bbcode/quoted.ts';
import { coveredBody } from './cover.ts';
import type { ReadPlay } from './extras.ts';
import { placeQuotes, type QuotablePost } from './quotes.ts';
import { pictureNotes } from './pictures.ts';

const act = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = (seq: number, own: string, body: string = own): QuotablePost => ({ act: act(seq), seq, own, body });
const place = (words: string, posts: readonly QuotablePost[], o: { wordsMost?: number; postMaxLength?: number } = {}) =>
  placeQuotes(words, { posts, wordsMost: o.wordsMost ?? 2000, postMaxLength: o.postMaxLength ?? 20_000 });
const quote = (seq: number, words: string): string => `[quote=${act(seq)}]${words}[/quote]`;
const flat = (s: string): string => s.split(/\s+/).filter(Boolean).join(' ');
const predicates = (r: ReturnType<typeof place>): string[] => r.trims.map((t) => t.predicate);
/** What each written quote holds, in order. */
const written = (body: string): string[] => [...body.matchAll(/\[quote=[0-9a-f-]{36}\]([\s\S]*?)\[\/quote\]/g)].map((m) => m[1]!);

/** An id with no long run of one digit, which a quote's source would cut. */
const NAMED = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const ALPHA = [post(12, 'Alpha bravo charlie.'), post(13, 'Delta echo foxtrot.')];

test('marker spellings a model might write all name the post', () => {
  const two = [post(12, 'water levels'), post(13, 'water levels')];
  for (const [open, close] of [
    ['[quote: #13]', '[/quote]'], ['[ quote #13 ]', '[ / quote ]'], ['[Quote=“#13”]', '[/QUOTE]'], ["[quote='post 13']", '[/quote #13]'], ['[quote=[post #13]]', '[/quote]'],
    ['[quote [post #13]]', '[/quote]'], ['[quote13]', '[/quote]'], ['[quote #13]', '[/quote'], ['[quote #13]', '[/quote\n'], ['[quote post13]', '[/quote]'],
  ] as const) {
    const r = place(`${open}water levels${close} ok`.replace('[/quote ok', '[/quote] ok'), two);
    assert.equal(flat(r.body), `${quote(13, 'water levels')} ok`, `${open} ${close}`);
  }
  assert.equal(place('[quote #13]water levels[/quote', two).body, quote(13, 'water levels'), 'a closer cut off at the end of the words');
});

test('an opener with no bracket of its own is only its head', () => {
  for (const open of ['[quote #13 ', '[quote=13 ', '[quote: post #13 ', '[quote post #13\n']) {
    const r = place(`${open}water levels[/quote] ok`, [post(12, 'water levels'), post(13, 'water levels')]);
    assert.equal(r.body, `${quote(13, 'water levels')}\nok`, JSON.stringify(open));
  }
  const long = 'w'.repeat(81);
  assert.equal(place(`[quote ${long}] Alpha bravo`, ALPHA).said, `${long}] Alpha bravo`, 'an attribute past 80 characters is words');
  assert.equal(place('[quote post office opens] now', ALPHA).said, 'post office opens now', 'an unclosed attribute of words stays, "post" and all');
  assert.equal(place('[quote post office opens late', ALPHA).said, 'post office opens late', 'and so does a head with no number');
});

test('a number stands alone or names nothing', () => {
  for (const open of ['[quote=Spritey #13]', '[quote #13, Ann]', '[quote=]']) {
    const r = place(`${open}water levels[/quote] ok`, [post(12, 'water levels'), post(13, 'water levels')]);
    assert.deepEqual(predicates(r), ['quoteFound'], open);
  }
});

test('"quoted" and "quoting" in brackets are words', () => {
  const words = '[quoted from memory] and [quoting Ann, post #3] said [quotes] too.';
  const r = place(words, ALPHA);
  assert.equal(r.body, words);
  assert.deepEqual(r.trims, []);
});

test('an unclosed opener keeps the words written in its attribute, and only those', () => {
  assert.equal(place('[quote #12: I agree with that]', ALPHA).said, 'I agree with that');
  assert.equal(place('So. [quote #12 - not at all]', ALPHA).said, 'So. not at all');
  for (const open of ['[quote #12]', '[quote post #12]', '[quote=Some Name]', '[quote=#12]', '[quote Spritey]']) assert.equal(place(`Yes ${open} no`, ALPHA).said, 'Yes no', open);
});

test('a marker inside an unclosed opener\'s attribute goes, and the words around it stay', () => {
  for (const inner of ['[quote=Bob]', `[quote=${act(12)}]`, '[ Quote #12 ]']) assert.equal(place(`[quote he said ${inner} loudly] ok`, ALPHA).body, 'he said loudly ok', inner);
});

test('a missing closer before a later quote keeps the answer and quotes the later one', () => {
  const r = place('[quote #12]Alpha bravo\nMy answer.\n[quote #13]echo foxtrot[/quote] more', ALPHA);
  assert.equal(r.body, `Alpha bravo\nMy answer.\n\n${quote(13, 'echo foxtrot')}\nmore`);
  assert.deepEqual(r.trims, []);
  const lost = place('[quote #12: well then]\nMy answer.\n[quote #13]nobody said it[/quote] more', ALPHA);
  assert.equal(flat(lost.body), 'well then My answer. more');
  assert.deepEqual(lost.trims, [{ path: 'words', predicate: 'quoteFound', before: 'nobody said it'.length, after: 0 }]);
});

test('a quote of a Japanese or Thai sentence may be its middle', () => {
  for (const [own, passage] of [['私は水のステージが大好きです。', '水のステージ'], ['ผมชอบด่านน้ำมากที่สุด', 'ชอบด่านน้ำ']] as const) {
    assert.equal(place(`[quote #1]${passage}[/quote] ok`, [post(1, own)]).body, `${quote(1, passage)}\nok`, passage);
  }
});

test('a Thai passage is not split from its vowel mark, and a vowel sign is part of a Hindi word', () => {
  assert.deepEqual(predicates(place('[quote #1]ผมชอบน[/quote]', [post(1, 'ผมชอบน้ำ')])), ['quoteFound']);
  assert.deepEqual(predicates(place('[quote #1]की किताब[/quote]', [post(1, 'यह का किताब है')])), ['quoteFound']);
  assert.equal(place('[quote #1]का किताब[/quote]', [post(1, 'यह का किताब है')]).body, quote(1, 'का किताब'));
});

test('one common word: the named post, or the only post that holds it, and never inside a longer word', () => {
  const posts = [post(1, 'No, the other one.'), post(2, 'Nobody knows the trouble.')];
  assert.equal(place('[quote #2]the[/quote]', posts).body, quote(2, 'the'));
  assert.deepEqual(predicates(place('[quote]the[/quote]', posts)), ['quoteFound']);
  assert.equal(place('[quote]no[/quote]', posts).body, quote(1, 'No'));
  assert.deepEqual(predicates(place('[quote]know[/quote]', posts)), ['quoteFound']);
});

test('of a passage that is in a post twice, the copy written as the passage is wins', () => {
  assert.equal(place('[quote #1]so it goes![/quote]', [post(1, 'So, it goes. And so it goes!')]).body, quote(1, 'so it goes!'));
  assert.equal(place('[quote #1]SO IT GOES[/quote]', [post(1, 'So, it goes. And so it goes!')]).body, quote(1, 'So, it goes'), 'else the first');
});

test('where a card covers the first copy, the words of the one still shown are written', () => {
  assert.equal(place('[quote #1]so it goes[/quote]', [post(1, 'So, it goes. And so it goes!', 'Xx, xx xxxx. And so it goes!')]).body, quote(1, 'so it goes'));
  assert.deepEqual(predicates(place('[quote #1]so it goes[/quote]', [post(1, 'So it goes.', 'So it goesss.')])), ['quoteFound'], 'what is shown is held to word edges too');
  assert.deepEqual(predicates(place('[quote #1]so it goes[/quote]', [post(1, 'So it goes.', 'Also it goes.')])), ['quoteFound']);
});

test('an exact copy keeps its closing mark and its emoji', () => {
  for (const passage of ['is it?', '¿is it?', 'is it 🎉🎉', '"is it"']) {
    assert.equal(place(`[quote #1]${passage}[/quote]`, [post(1, `Well ${passage} then`)]).body, quote(1, passage), passage);
  }
  assert.equal(place('[quote #1]is it?![/quote]', [post(1, 'is it?')]).body, quote(1, 'is it?'));
  assert.equal(place('[quote #1]is it 🎉[/quote]', [post(1, 'is it 🎊')]).body, quote(1, 'is it'), 'half an emoji is never taken');
});

test('passages with no letter: emoji, private use, nothing, dots and half an emoji', () => {
  const posts = [post(1, 'Go 🎉🎊 now \ue000\ue001 ok')];
  assert.equal(place('[quote #1]🎉🎊[/quote]', posts).body, quote(1, '🎉🎊'));
  assert.equal(place('[quote #1]\ue000\ue001[/quote]', posts).body, quote(1, '\ue000\ue001'));
  assert.equal(place('[quote #1]🎉\ufe0f[/quote]', [post(1, 'a 🎉\ufe0f b')]).body, quote(1, '🎉\ufe0f'));
  for (const passage of ['', '  ', '...', '…', '\ud83c', '\udf89', '\ufdd0', '🎈']) {
    const r = place(`A [quote #1]${passage}[/quote] B`, posts);
    assert.equal(flat(r.body), 'A B', JSON.stringify(passage));
    assert.deepEqual(predicates(r), ['quoteFound'], JSON.stringify(passage));
  }
  assert.deepEqual(predicates(place('[quote #1]🎈[/quote]', [post(1, '🎈', 'xx')])), ['quoteFound'], 'covered emoji');
});

test('capitals that change length agree', () => {
  assert.deepEqual(predicates(place('[quote #1]STRASSE ΟΔΟΣ[/quote]', [post(1, 'Die Straße, οδός')])), ['quoteFound'], 'an accent is not a capital');
  assert.equal(place('[quote #1]DIE STRASSE[/quote]', [post(1, 'Die Straße.')]).body, quote(1, 'Die Straße'));
  assert.equal(place('[quote #1]ΟΔΟΣ[/quote]', [post(1, 'η οδος εδώ')]).body, quote(1, 'οδος'));
  assert.deepEqual(predicates(place('[quote #1]stras[/quote]', [post(1, 'Die Straße.')])), ['quoteFound'], 'a match does not end inside one letter');
  assert.deepEqual(predicates(place('[quote #1]se[/quote]', [post(1, 'aß e')])), ['quoteFound'], 'nor start inside one');
});

test('a long run of one letter is found however long either side wrote it', () => {
  for (const [own, passage] of [['so OOOOOoooooooo good', 'so oooooooooooooooo good'], ['Nooooooooooooo way', 'nOOOOOOOOOoooooooooooooo way']] as const) {
    assert.equal(written(place(`[quote #1]${passage}[/quote]`, [post(1, own)]).body).length, 1, own);
  }
});

test('a marker inside code, noparse or an inline spoiler writes no quote', () => {
  for (const tag of ['code', 'noparse', 'ispoiler']) {
    const r = place(`Look [${tag}][quote #12]Alpha[/quote][/${tag}] ok\n[quote #13]Delta[/quote]`, ALPHA);
    assert.ok(!r.body.includes(act(12)), r.body);
    assert.deepEqual(written(r.body), ['Delta'], tag);
    assert.deepEqual(r.trims, [{ path: 'words', predicate: 'quoteDrawn', before: 1, after: 0 }], tag);
  }
});

test('a quote the board would not draw takes no good quote of the same post with it', () => {
  const r = place('Look [code][quote #12]Alpha[/quote][/code] ok\n[quote #12]charlie[/quote] yes', ALPHA);
  assert.deepEqual(written(r.body), ['charlie'], r.body);
  assert.deepEqual(r.trims, [{ path: 'words', predicate: 'quoteDrawn', before: 1, after: 0 }]);
});

test('quoted words that would end the quote or a noparse early are written as typed', () => {
  for (const own of ['type [noparse][/quote][/noparse] to end it', 'type [noparse][/NOPARSE[/noparse]] to end it', 'type [noparse][b]x[/noparse][noparse][/noparse][/noparse] to end it']) {
    const src = quoteSource(parse(own));
    const r = place(`[quote #1]${own.replaceAll(/\[\/?noparse\]/gi, '')}[/quote] ok`, [post(1, own)]);
    for (const pieces of quoteHeld(parse(r.body)).get(act(1)) ?? []) assert.ok(holds(src, pieces), r.body);
    assert.ok(r.body.endsWith('ok'), r.body);
  }
  const closer = place('[quote #1]press /quote now[/quote]', [post(1, 'press [noparse][/quote][/noparse] now')]);
  assert.deepEqual(quoteHeld(parse(closer.body)).get(act(1)), [['press [/quote] now']]);
});

test('words that show a mention as text are kept, quoted as typed: the quote names nobody', () => {
  const own = `hi @[noparse][1ce](${NAMED})[/noparse] there`;
  const r = place(`[quote #1]hi @[noparse][1ce](${NAMED})[/noparse] there[/quote]\nanswer`, [post(1, own)]);
  assert.equal(r.body, `${quote(1, `[noparse]hi @[1ce](${NAMED}) there[/noparse]`)}\nanswer`);
  assert.deepEqual(r.trims, []);
  assert.deepEqual(mentionIds(r.said), []);
  assert.ok(!types(parse(r.body)).includes('mention'), r.body);
});

test('a quote tag split around a marker does not join into one', () => {
  const r = place(`[quo[quote]te=${act(13)}]Delta[/quo[/quote]te]`, ALPHA);
  assert.ok(!/\[\/?quote/i.test(r.body), r.body);
  assert.equal(quoteHeld(parse(r.body)).size, 0);
  assert.equal(place('a[/quote]b', ALPHA).said, 'a b');
  assert.equal(place('a[/quote].', ALPHA).said, 'a.');
  assert.equal(place('水[/quote]水', ALPHA).said, '水水');
  assert.equal(place('a[/quote]水', ALPHA).said, 'a水');
  assert.equal(place('a \n [/quote] b', ALPHA).said, 'a\nb');
});

test('a long passage is cut between characters where a language has no spaces', () => {
  const own = '水の中'.repeat(120);
  const r = place(`[quote #1]${own}[/quote]`, [post(1, own)]);
  assert.equal(written(r.body)[0], `${own.slice(0, 280)}…`);
  assert.deepEqual(r.trims, [{ path: 'words', predicate: 'quoteLength(280)', before: 360, after: 280 }]);
  const thai = `${'ก'.repeat(279)}ก้${'ข'.repeat(20)}`.replace(/ก{9,279}/, 'กข'.repeat(140).slice(0, 279));
  const cut = written(place(`[quote #1]${thai}[/quote]`, [post(1, thai)]).body)[0]!;
  assert.equal(cut, `${thai.slice(0, 279)}…`, 'not between a consonant and its mark');
});

test('one giant word is cut at 280, never between the halves of a character', () => {
  for (const [own, kept] of [['ab'.repeat(200), 'ab'.repeat(140)], [`a${'𝐀𝐁'.repeat(100)}`, `a${'𝐀𝐁'.repeat(69)}𝐀`]] as const) {
    assert.equal(written(place(`[quote #1]${own}[/quote]`, [post(1, own)]).body)[0], `${kept}…`);
  }
});

test('the cut drops the punctuation left at its end, and never leaves a quote empty', () => {
  const own = `${'abcd '.repeat(54)}word, - ${'tail '.repeat(10)}`.trim();
  assert.equal(written(place(`[quote #1]${own}[/quote]`, [post(1, own)]).body)[0], `${'abcd '.repeat(54)}word, -`.slice(0, -3) + '…');
  const marks = ', - '.repeat(100).trim();
  assert.ok(written(place(`[quote #1]${marks}[/quote]`, [post(1, marks)]).body)[0]!.length > 200);
});

test('a board limit smaller than the words alone cuts the words at a sentence under one trim', () => {
  const r = place('[quote #12]Alpha[/quote] One is here. Two is a much longer sentence than one.', ALPHA, { postMaxLength: 20 });
  assert.equal(r.body, 'One is here.');
  assert.equal(r.said, 'One is here.');
  assert.deepEqual(predicates(r), ['maxLength(20)']);
  assert.equal(r.trims[0]!.after, 12);
});

test('a passage does not run across quotes nested too deep to show', () => {
  const own = `alpha ${`[quote=${NAMED}]`.repeat(17)}x${'[/quote]'.repeat(17)} bravo`;
  assert.ok(quoteSource(parse(own)).includes('\ufdd0'), 'the post has a cut');
  assert.deepEqual(predicates(place('[quote #1]alpha bravo[/quote]', [post(1, own)])), ['quoteFound']);
});

test('a match may start on a capital that folds to two units, and a noncharacter in a passage is dropped', () => {
  assert.equal(place('[quote #1]İstanbul[/quote]', [post(1, 'to İstanbul')]).body, quote(1, 'İstanbul'));
  assert.equal(place('[quote #12]Al\ufdd0pha[/quote]', ALPHA).body, quote(12, 'Alpha'));
});

test('a quote straight after a quote goes on the next line, and an Act id with letters is matched in any case', () => {
  assert.equal(place('[quote #12]Alpha[/quote]\n\n[quote #13]Delta[/quote]', ALPHA).body, `${quote(12, 'Alpha')}\n${quote(13, 'Delta')}`);
  for (const id of [NAMED, NAMED.toUpperCase()]) assert.equal(place('[quote #1]words[/quote]', [{ act: id, seq: 1, own: 'words', body: 'words' }]).body, `[quote=${id}]words[/quote]`);
});

test('a closer that lost its bracket takes none of the answer with it', () => {
  for (const closer of ['[/quote', '[/quote #12]', '[/quote=Spritey]', '[/QUOTE post #12 ]']) assert.equal(place(`[quote #12]Alpha${closer} I disagree, strongly :-]`, ALPHA).body, `${quote(12, 'Alpha')}\nI disagree, strongly :-]`, closer);
});

test('vowel points a reader may leave out are not part of an Arabic or Hebrew word', () => {
  for (const [own, passage] of [['\u0645\u064e\u0631\u0652\u062d\u064e\u0628\u064b\u0627 \u0628\u0650\u0643\u064f\u0645\u0652', '\u0645\u0631\u062d\u0628\u0627 \u0628\u0643\u0645'], ['\u05e9\u05b8\u05c1\u05dc\u05d5\u05b9\u05dd \u05dc\u05b8\u05da\u05b0', '\u05e9\u05dc\u05d5\u05dd \u05dc\u05da']] as const) {
    const p = post(1, `${own} ok`);
    const real = quoteSource(parse(own));
    assert.equal(place(`[quote #1]${passage}[/quote]`, [p]).body, quote(1, real), 'the post has them');
    assert.equal(place(`[quote #1]${own}[/quote]`, [post(1, `${passage} ok`)]).body, quote(1, passage), 'the passage has them');
  }
  assert.equal(place('[quote #1]\u05e2\u05dc[/quote]', [post(1, '\u05e2\u05dc\u05be\u05e4\u05e0\u05d9')]).body, quote(1, '\u05e2\u05dc'), 'a hyphen is not a point');
});

test('a long number is not taken for one with another digit, and a run in mixed capitals is one run', () => {
  assert.deepEqual(predicates(place('[quote #1]100,000,000 dollars[/quote] ok', [post(1, 'I owe 1,000,000,000 dollars')])), ['quoteFound']);
  assert.equal(place('[quote #1]nooooooooooo[/quote]', [post(1, 'Well, NOooooooooo.')]).body, quote(1, 'NOoooooooo'));
});

test('a passage copied with its tags is found, and written in the post\'s own words', () => {
  const p = post(1, 'This is [b]really[/b] bad, [url=https://a.example/]see here[/url]. Press [noparse][b][/noparse] twice.');
  assert.equal(place('[quote #1]This is [b]really[/b] bad, [url=https://a.example/]see here[/url][/quote] ok', [p]).body, `${quote(1, 'This is really bad, see here')}\nok`);
  assert.equal(place('[quote #1]Press [noparse][b][/noparse] twice[/quote] ok', [p]).body, `${quote(1, '[noparse]Press [b] twice[/noparse]')}\nok`);
  assert.equal(place('[quote #1]Press [b] twice[/quote] ok', [p]).body, `${quote(1, '[noparse]Press [b] twice[/noparse]')}\nok`, 'as it stands comes first');
  assert.deepEqual(predicates(place('[quote #1]This is [b]really[/b] good[/quote] ok', [p])), ['quoteFound']);
});

test('words a post quotes are not its own: they are quoted from the post that said them, or not at all', () => {
  const said = post(1, 'I love water levels, honestly.');
  for (const [open, close] of [['', ''], ['[b]', '[/b]'], ['[list][*]', '[/list]'], ['[spoiler=s]', '[/spoiler]']]) {
    const answered = post(2, `So. ${open}[quote=${act(1)}]I love water levels[/quote]${close} You are wrong.`);
    assert.equal(place('[quote #2]I love water levels[/quote] ok', [said, answered]).body, `${quote(1, 'I love water levels')}\nok`, open);
    assert.deepEqual(predicates(place('[quote #2]I love water levels[/quote] ok', [answered])), ['quoteFound'], open);
    assert.deepEqual(predicates(place('[quote #2]water levels You are wrong[/quote] ok', [said, answered])), ['quoteFound'], `${open}: across its edge`);
    assert.deepEqual(predicates(place('[quote #2]So. You are wrong[/quote] ok', [said, answered])), ['quoteFound'], `${open}: over it`);
    assert.equal(place('[quote #2]You are wrong[/quote] ok', [said, answered]).body, `${quote(2, 'You are wrong')}\nok`, `${open}: beside it`);
  }
  assert.deepEqual(predicates(place('[quote #2]secret[/quote] ok', [post(2, `secret [quote=${act(1)}]secret[/quote]`, `[covered] [quote=${act(1)}]secret[/quote]`)])), ['quoteFound'], 'an inner quote does not show what a card covers');
});

test('a closer put after the answer: the opening lines the post holds are the quote, and the rest stays', () => {
  const p = post(1, 'Alpha bravo charlie.\n\nDelta echo foxtrot.\nGolf hotel.');
  const kept = (words: string, body: string, posts = [p]) => { const r = place(words, posts); assert.equal(r.body, body, words); assert.deepEqual(predicates(r), ['quoteClosed'], words); };
  kept('[quote #1]Alpha bravo\nMy answer.[/quote]', `${quote(1, 'Alpha bravo')}\nMy answer.`);
  kept('Hm.\n[quote #1]alpha bravo charlie\n\ndelta ECHO\n\nMy answer.\nMore.[/quote]\n ', `Hm.\n\n${quote(1, 'Alpha bravo charlie. Delta echo')}\nMy answer.\nMore.`);
  kept('[quote #1]Alpha [i]bravo[/i]\nAlpha is wrong.[/quote]', `${quote(1, 'Alpha bravo')}\nAlpha is wrong.`);
  kept('[quote #7]Golf hotel.\nMy answer.[/quote]', `${quote(1, 'Golf hotel.')}\nMy answer.`);
  assert.deepEqual(place('[quote #1]Alpha bravo\nMine.[/quote]', [p]).trims, [{ path: 'words', predicate: 'quoteClosed', before: 'Alpha bravo\nMine.'.length, after: 'Alpha bravo'.length }]);
  const two = place('[quote #1]Alpha bravo\nMy answer.[/quote]\n\n[quote #1]Golf hotel[/quote] Yes.', [p]);
  assert.equal(two.body, `${quote(1, 'Alpha bravo')}\nMy answer.\n\n${quote(1, 'Golf hotel')}\nYes.`, 'the next marker straight after it');
  const wrong = place('[quote #1]Alpha bravo charlie.\nDelta said awful things.[/quote] I agree.\n[quote #1]Golf hotel[/quote]', [p]);
  assert.equal(wrong.body, `I agree.\n\n${quote(1, 'Golf hotel')}`, 'an answer after the closer: the passage was misquoted, and none of it is the answer');
  assert.deepEqual(predicates(wrong), ['quoteFound']);
  assert.deepEqual(predicates(place('[quote #1]Alpha bravo my answer.[/quote]', [p])), ['quoteFound'], 'never in the middle of a line');
  assert.deepEqual(predicates(place('[quote #1]My answer.\nAlpha bravo[/quote]', [p])), ['quoteFound'], 'opening lines alone');
  assert.deepEqual(predicates(place('[quote #1]\nMy answer.[/quote]', [p])), ['quoteFound'], 'a blank line is no words');
  const long = 'word '.repeat(80).trim();
  assert.deepEqual(predicates(place(`[quote #1]${long}\nMy answer.[/quote]`, [post(1, long)])), ['quoteClosed', 'quoteLength(280)']);
});

test('a doubled closer is no way past the late closer: what follows is measured to the next opener, stray closers aside', () => {
  const p = post(1, 'Alpha bravo charlie.\n\nDelta echo foxtrot.\nGolf hotel.');
  for (const closers of ['[/quote][/quote]', '[/quote]\n[/quote] [/quote', '[/quote][/quote][/quote][/quote]']) {
    const r = place(`[quote #1]Alpha bravo charlie.\nDelta said awful.${closers} I agree.`, [p]);
    assert.equal(r.body, 'I agree.', closers);
    assert.deepEqual(predicates(r), ['quoteFound'], closers);
    const later = place(`[quote #1]Alpha bravo charlie.\nDelta said awful.${closers} I agree.\n[quote #1]Golf hotel[/quote]`, [p]);
    assert.equal(later.body, `I agree.\n\n${quote(1, 'Golf hotel')}`, closers);
    const nothing = place(`[quote #1]Alpha bravo\nMy answer.${closers} \n`, [p]);
    assert.equal(nothing.body, `${quote(1, 'Alpha bravo')}\nMy answer.`, `${closers}: no words behind them, so the closer stood after the answer`);
  }
});

/* ------------------------------------------------------------------------------------------------- mentions ---- */

const GARY = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const PEACH = 'F00DF00D-1111-4222-8333-000000000001';
const gary = `@[Goomba Gary](${GARY})`;
const peach = `@[Peach](${PEACH})`;
const TAXI = post(2, `World is only good because ${gary} says so. Yoshi is a taxi with feelings, and ${gary} still owes him a fare.`);
/** The quote is written, and the board's own check holds it against the post. */
const real = (words: string, p: QuotablePost, expected: string): void => {
  const r = place(`[quote #${p.seq}]${words}[/quote] ok`, [p]);
  assert.equal(r.body, `${quote(p.seq, expected)}\nok`, words);
  assert.deepEqual(r.trims, [], words);
  const held = quoteHeld(parse(r.body)).get(p.act);
  assert.ok(held, words);
  for (const pieces of held) assert.ok(holds(quoteSource(parse(p.own)), pieces), words);
};
const lost = (words: string, p: QuotablePost): void => {
  const r = place(`[quote #${p.seq}]${words}[/quote] ok`, [p]);
  assert.equal(r.body, 'ok', words);
  assert.deepEqual(predicates(r), ['quoteFound'], words);
};

test('a mention copied as it is drawn is found, and written as the post stores it', () => {
  real('World is only good because @Goomba Gary says so.', TAXI, `World is only good because ${gary} says so.`);
  real('Yoshi is a taxi with feelings, and @Goomba Gary still owes him a fare.', TAXI, `Yoshi is a taxi with feelings, and ${gary} still owes him a fare.`);
  for (const name of ['Goomba Gary', '@goomba GARY', gary, `@[goomba gary](${GARY.toUpperCase()})`]) real(`only good because ${name} says so`, TAXI, `only good because ${gary} says so`);
  real('@Goomba Gary says so.', TAXI, `${gary} says so.`);
  real('only good because @Goomba Gary', TAXI, `only good because ${gary}`);
  const two = post(3, `Then ${gary} paid ${peach}, twice.`);
  real('Then @Goomba Gary paid @Peach, twice.', two, `Then ${gary} paid ${peach}, twice.`);
  real(`${gary} paid ${peach}`, two, `${gary} paid ${peach}`);
  real('[b]Then[/b] @Goomba Gary paid', post(4, `[i]Then[/i] [b]${gary}[/b] paid`), `Then ${gary} paid`);
});

test('a mention is one whole thing: another character, part of a name, or a passage that leaves it out is not found', () => {
  lost('only good because @Peach says so', TAXI);
  lost(`only good because @[Goomba Gary](${PEACH}) says so`, TAXI);
  lost('only good because says so', TAXI);
  lost('only good because @ says so', TAXI);
  lost('Gary says so', TAXI);
  lost('only good because @Goomba', TAXI);
  lost('only good because @Goomba Garys', TAXI);
  lost(`Goomba Gary ${GARY.slice(0, 8)}`, TAXI);
  lost(`only good because ${gary} says so`, post(5, 'only good because Goomba Gary says so'));
});

test('a mention inside noparse is text, and stays text', () => {
  const p = post(6, `type [noparse]${gary}[/noparse] to call ${peach}`);
  for (const words of [`type ${gary} to call @Peach`, `type [noparse]${gary}[/noparse] to call ${peach}`]) {
    const r = place(`[quote #6]${words}[/quote] ok`, [p]);
    assert.deepEqual(r.trims, [], words);
    assert.deepEqual(types(parse(r.body)).filter((t) => t === 'mention'), ['mention'], r.body);
    assert.equal(written(r.body)[0], `[noparse]type ${gary} to call [/noparse]${peach}`, words);
  }
});

test('text around a mention that reads as a tag is covered, and the mention is not', () => {
  const p = post(7, `[noparse][b] and [/noparse]${gary}[noparse] said [i][/noparse]`);
  real('[b] and @Goomba Gary said [i]', p, `[noparse][b] and [/noparse]${gary}[noparse] said [i][/noparse]`);
});

test('words a card covers beside a mention are not quoted, and a name in the post does not show them', () => {
  const p = post(8, `${gary} is Gary the taxi`, `${gary} is xxxx xxx xxxx`);
  lost('Gary the taxi', p);
  lost('@Goomba Gary is Gary', p);
  real('@Goomba Gary is', p, `${gary} is`);
});

test('the 280 is counted on the words as drawn, and no cut falls inside a mention', () => {
  const filler = 'abcd '.repeat(54); // 270 characters, so `@Goomba Gary` straddles the 280th
  const p = post(9, `${filler}${gary} and more words after it`);
  const r = place(`[quote #9]${filler}@Goomba Gary and more words after it[/quote]`, [p]);
  assert.equal(written(r.body)[0], `${filler.trimEnd()}…`);
  assert.deepEqual(r.trims, [{ path: 'words', predicate: 'quoteLength(280)', before: 270 + '@Goomba Gary and more words after it'.length, after: 269 }]);
  const fits = post(10, `${'abcd '.repeat(53)}${gary} and more words after it`); // 265 + 12 is within 280, though the stored form is not
  const kept = place(`[quote #10]${'abcd '.repeat(53)}@Goomba Gary and more words after it[/quote]`, [fits]);
  assert.equal(written(kept.body)[0], `${'abcd '.repeat(53)}${gary}…`);
  const odd = post(11, `${'x '.repeat(130)}@[a - b - c - d - e - f -](${GARY}) tail tail tail`);
  const cut = place(`[quote #11]${'x '.repeat(130)}@a - b - c - d - e - f - tail tail tail[/quote]`, [odd]);
  assert.equal(written(cut.body)[0], `${'x '.repeat(130).trimEnd()}…`, 'a space in a name is no place to cut');
});

test('silly bounds do not throw', () => {
  for (const wordsMost of [0, Number.NaN, -1]) for (const postMaxLength of [0, 1, -1, Number.NaN]) {
    const r = place('[quote #12]Alpha[/quote] words here', ALPHA, { wordsMost, postMaxLength });
    assert.ok(!(r.body.length > Math.max(0, postMaxLength)), `${wordsMost} ${postMaxLength}: ${r.body}`);
  }
  assert.equal(place('[quote #12]Alpha[/quote]', ALPHA, { wordsMost: 0 }).body, quote(12, 'Alpha'));
});

/* ---------------------------------------------------------------------------------------------- generated cases ---- */

function random(seed: number) {
  let s = seed >>> 0;
  const next = (): number => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n: number): number => Math.floor(next() * n);
  const pick = <T>(list: readonly T[]): T => list[int(list.length)]!;
  const some = <T>(n: number, f: () => T): T[] => Array.from({ length: n }, f);
  return { next, int, pick, some };
}
type Rng = ReturnType<typeof random>;

const WORDS = ['cat', 'the', 'Water', 'levels', 'SMB3', '42', 'Straße', 'οδός', 'की', 'किताब', '水の', 'ステージ', 'ชอบ', 'น้ำ', 'café', 'cafe\u0301', '🎉', '👨‍👩‍👧', '?!', '...', '—', ',', 'a', 'o'.repeat(12), 'x'.repeat(400), '\ue000', 'don\'t', '𝐀𝐁'];
const MARKUP = [
  (w: string) => `[b]${w}[/b]`, (w: string) => `[color=red]${w}[/color]`, (w: string) => `[spoiler=s]${w}[/spoiler]`, (w: string) => `[noparse][/quote] [b] ${w}[/noparse]`,
  (w: string) => `[code]${w}[/code]`, (w: string) => `[quote=${act(2)}]${w}[/quote]`, (w: string) => `[list][*]${w}[*]two[/list]`, (w: string) => `[img]https://a.example/${encodeURIComponent('x')}.png[/img] ${w}`,
  (w: string) => `@[Ann](${NAMED}) ${w}`, (w: string) => `${w} @[Goomba Gary](${NAMED})`, (w: string) => `@[Goomba Gary](${NAMED}) ${w} @[Ann](${NAMED})`, (w: string) => `@[noparse][1ce](${NAMED})[/noparse] ${w}`, (w: string) => `[/b] [quote ${w}`, (w: string) => `[noparse][/noparse[/noparse] ${w}`,
];
const prose = (r: Rng, n: number): string => r.some(n, () => (r.next() < 0.12 ? r.pick(MARKUP)(r.pick(WORDS)) : r.pick(WORDS)) + r.pick([' ', ' ', ' ', '', '. ', '\n', '\n\n'])).join('').trim();

function thread(r: Rng): QuotablePost[] {
  return r.some(1 + r.int(4), () => 0).map((_, i) => {
    const own = prose(r, 3 + r.int(r.next() < 0.1 ? 120 : 20));
    const covers = () => { const from = r.int(40); return [{ from, to: from + 1 + r.int(12), words: r.pick(['cat', '[b]', 'the card wrote', '']) }]; };
    const body = r.next() < 0.4 ? coveredBody(own, [{ card: 'c', config: {}, state: {} } as unknown as ReadPlay], covers, 40_000) : own;
    return post(i + 1, own, body);
  });
}

/** A body with a private-use character for the words of each real quote in it: what is left is the post's own. */
function ownWords(body: string): string {
  const spans: QuoteSpan[] = [];
  parse(body, spans);
  let out = '';
  let at = 0;
  for (const s of spans.sort((a, b) => a.from - b.from)) if (s.from >= at) { out += `${body.slice(at, s.from)}\ue001`; at = s.to; }
  return out + body.slice(at);
}

/** A body's words as they are drawn: a mention as `@` and its name. */
const asDrawn = (nodes: readonly BbNode[]): BbNode[] => nodes.map((n): BbNode => {
  if (n.type === 'mention') return { type: 'noparse', text: `@${n.name}` };
  if (n.type === 'list') return { ...n, items: n.items.map(asDrawn) };
  return 'children' in n ? { ...n, children: asDrawn(n.children) } : n;
});
const drawnSource = (nodes: readonly BbNode[]): string => quoteSource(asDrawn(nodes));

const OPENERS = ['[quote #N]', '[quote=N]', '[QUOTE post #N]', '[quote=[post #N]]', '[quote #N ', '[quote]', '[quote=Spritey]', '[ quote: N ]'];
function passageOf(r: Rng, p: QuotablePost): string {
  if (r.next() < 0.2) { const from = r.int(p.body.length); return p.body.slice(from, from + r.int(60)).replace(/\[\s*\/?\s*quote/gi, ''); }
  const src = drawnSource(parse(p.own));
  const from = r.int(src.length + 1);
  const space = src.indexOf(' ', from);
  const start = r.next() < 0.7 && space >= 0 ? space + 1 : from;
  const end = src.indexOf(' ', start + r.int(r.next() < 0.1 ? 600 : 40));
  const cut = src.slice(start, end < 0 ? src.length : end);
  return r.pick([cut, cut, cut, cut.toUpperCase(), cut.replace(/[.,!?]/g, ''), cut.replaceAll(' ', '  '), `${cut}!`, `${cut} never said`, cut.slice(1, -1), '']).replace(/\[\/?quote/gi, '');
}

/** The persona's words, and the tokens planted in its own answers (never inside a marker or a passage). */
function answer(r: Rng, posts: readonly QuotablePost[]): { words: string; tokens: string[] } {
  const tokens: string[] = [];
  const late: string[] = [];
  const parts: string[] = [];
  const token = (): string => { const t = `zq${tokens.length}qz`; tokens.push(t); return t; };
  const tagged = (t: string): string => r.pick([t, t, t, `[b]${t}[/b]`, `[code]${t}[/code]`, `[noparse]${t}`, `[ispoiler] ${t} `, `[spoiler] ${t}`, `[i][i][i][i][i][i][i][i][i][i][i][i][i][i][i][i]${t}`]);
  let open = false; // an opener with no closer waits: a stray closer now would close it over an answer
  for (let n = 1 + r.int(9); n > 0; n--) {
    const p = r.pick(posts);
    const opener = r.pick(OPENERS).replace('N', String(r.next() < 0.85 ? p.seq : r.int(9)));
    const kind = r.next();
    if (kind < 0.12) {
      // The closer after the answer: where the passage alone is found, the answer stays, if nothing but blanks and stray closers comes before the next opener.
      const passage = passageOf(r, p);
      const t = `late${n}etal`;
      if (written(place(`${opener}${passage}[/quote]`, posts).body).length > 0) late.push(t);
      parts.push(`${opener}${passage}\n${t}[/quote]`);
      open = false;
    } else if (kind < 0.55) { const marker = `${opener}${passageOf(r, p)}${r.pick(['[/quote]', '[/quote]', '[/Quote #1]', '[ /quote ]'])}`; parts.push(r.next() < 0.06 ? `[${r.pick(['code', 'noparse', 'ispoiler'])}]${marker}` : marker); open = false; }
    else if (kind < 0.65) { parts.push(opener.trimEnd()); open = true; }
    else if (kind < 0.72 && !open) parts.push(r.pick(['[/quote]', '[/quote', '[/quot]']));
    else parts.push(tagged(token()));
    parts.push(r.pick([' ', '\n', '\n\n', '', '. ']));
  }
  const words = parts.join('');
  // Stray closers on the way hide nothing: what counts is whether words stand before the next opener.
  const last = (t: string): boolean => /^(?:\s*\[\s*\/\s*quote(?!\p{L})(?:(?:=[^[\]\n]*|[^\S\n]*(?:post[^\S\n]*)?#?\d*[^\S\n]*)\])?)*\s*($|\[\s*quote(?!\p{L}))/iu.test(words.slice(words.indexOf(`${t}[/quote]`) + `${t}[/quote]`.length));
  return { words, tokens: [...tokens, ...late.filter(last)] };
}

const types = (nodes: readonly BbNode[]): string[] => nodes.flatMap((n) => [n.type, ...('children' in n ? types(n.children) : n.type === 'list' ? n.items.flatMap(types) : [])]);
const TAG = /\[\/?quote(?!\p{L})/iu;

test('generated threads and answers: every quote written is real and was shown, nothing else is lost, and no bound is passed', () => {
  let quoted = 0;
  let named = 0;
  const cases = 1500;
  for (let seed = 1; seed <= cases; seed++) {
    const r = random(seed);
    const posts = thread(r);
    const { words, tokens } = answer(r, posts);
    const wordsMost = r.next() < 0.15 ? r.int(80) : 2000;
    const postMaxLength = r.next() < 0.15 ? 1 + r.int(400) : 20_000;
    const why = (what: string): string => `seed ${seed}: ${what}`;
    const got = placeQuotes(words, { posts, wordsMost, postMaxLength });
    const tree = parse(got.body);
    let drawn = 0;
    for (const [id, list] of quoteHeld(tree)) {
      const p = posts.find((x) => x.act === id);
      assert.ok(p, why(`a quote of no post: ${got.body}`));
      for (const pieces of list) {
        drawn++;
        assert.ok(holds(quoteSource(parse(p.own)), pieces), why(`forged: ${pieces.join('|')}`));
        assert.ok(holds(quoteSource(parse(ownWords(p.own))), pieces), why(`not the post's own words: ${pieces.join('|')}`));
        assert.ok(holds(quoteSource(parse(ownWords(p.body))), pieces), why(`not shown: ${pieces.join('|')}`));
      }
    }
    for (const n of tree) {
      if (n.type !== 'quote') continue;
      const p = posts.find((x) => x.act === n.act)!;
      // What a reader sees in the quote, names and all, is a run of what they see in the post: no name is added, dropped or changed.
      const seen = drawnSource(n.children).replace(/…$/, '');
      assert.ok(drawnSource(parse(p.own)).includes(seen), why(`not as the post draws it: ${seen}`));
      if (types(n.children).includes('mention')) named++;
    }
    if (drawn > 0) quoted++;
    assert.ok(drawn <= 5, why('more than five'));
    assert.ok(!types(tree).includes('counterfeit'), why(`counterfeit: ${got.body}`));
    const bare = got.body.replace(/\[noparse\][\s\S]*?\[\/noparse\]/gi, '').replace(/\[quote=0{8}-[0-9a-f-]{27}\]|\[\/quote\]/g, '');
    assert.ok(!TAG.test(bare), why(`a marker left over: ${got.body}`));
    assert.ok(!TAG.test(got.said), why(`a quote in said: ${got.said}`));
    assert.ok(got.body.length <= postMaxLength, why('past the board\'s limit'));
    assert.ok(got.said.length <= wordsMost, why('past the words\' bound'));
    if (!got.trims.some((t) => t.predicate.startsWith('maxLength'))) for (const t of tokens) assert.ok(got.said.includes(t), why(`lost ${t}: ${JSON.stringify(words)} gave ${JSON.stringify(got.said)}`));
  }
  assert.ok(quoted > cases / 4, `only ${quoted} of ${cases} wrote a quote`);
  assert.ok(named > cases / 30, `only ${named} quotes held a mention`);
});

test('the cost stays small on long posts of hostile shapes and an answer full of markers', () => {
  const shapes = ['a '.repeat(10_000), 'ab'.repeat(10_000), 'ab ab, AB. '.repeat(1800), '['.repeat(20_000), '[b]x[/b] '.repeat(2200), 'ß! '.repeat(6600)];
  const posts = shapes.map((own, i) => post(i + 1, own, i % 2 ? own : `${own.slice(0, 10_000)} covered`));
  const markers = [...shapes.map((s, i) => `[quote #${i + 1}]${s.slice(0, 40)}[/quote]`), '[quote]ab ab[/quote]', '[quote]Ab, ab[/quote]', '[quote]nothing[/quote]', '[quote [', '[/quote [', '[quote #1]', '[[[['];
  let words = `[quote #3]${'ab ab '.repeat(300)}[/quote]`;
  for (let i = 0; words.length < 6000; i++) words += `${markers[i % markers.length]} ok `;
  for (const answerWords of [words, '[quote '.repeat(900), '[quote #1]'.repeat(600), `[quote ${'a'.repeat(6000)}`, `[quote #1]${'z\n'.repeat(3000)}[/quote]`, `[quote]${'[b]\n'.repeat(1500)}[/quote]`, `[quote=${' '.repeat(4000)}more`, `[quote:${' '.repeat(4000)}more`, `[quote=${' '.repeat(78)}x`.repeat(70)]) {
    const started = performance.now();
    place(answerWords, posts);
    const ms = performance.now() - started;
    assert.ok(ms < 3000, `${answerWords.slice(0, 20)}: ${ms} ms`);
  }
  // A whole read window of one giant word, and hundreds of markers for a letter that stands only inside it.
  const window = Array.from({ length: 60 }, (_, i) => post(i + 1, 'ab'.repeat(10_000)));
  const started = performance.now();
  place('[quote]b[/quote]'.repeat(375), window);
  const ms = performance.now() - started;
  assert.ok(ms < 3000, `a full window: ${ms} ms`);
});

test('the cost stays small where a long passage could stand at every word of long posts, and none of those places will do', () => {
  const covered = (own: string, body: string): QuotablePost[] => Array.from({ length: 10 }, (_, i) => post(i + 1, own, body));
  const late = (line: string): string => `[quote #1]${Array.from({ length: 140 }, () => line).join('\n')}[/quote]`;
  const a = 'a '.repeat(10_000);
  const many = Array.from({ length: 100 }, (_, i) => `[quote #1]${'a '.repeat(20 + i)}\nzz[/quote]`).join('');
  const cases: readonly (readonly [string, string, QuotablePost[]])[] = [
    ['covered', late('a a a a a a a a a a'), covered(a, 'other words')],
    ['covered, in other capitals', late('A a a a a a a a a a'), covered(a, 'other words')],
    ['shown with other punctuation', late('a a a a a a a a a a'), covered(a, a.replaceAll('a ', 'a, '))],
    ['many late closers', many, covered(a, a.replaceAll('a ', 'a, '))],
    ['a two-letter word', late('ha ha ha ha ha ha ha ha ha ha'), covered('ha '.repeat(6600), 'other words')],
    ['an unspaced script', late('水の中水の中水の中水の中'), covered('水の中'.repeat(6600), 'other words')],
    ['posts full of mentions', late(Array.from({ length: 8 }, () => '@Goomba Gary').join(' ')), covered(`${gary} `.repeat(330), `${gary}, `.repeat(330))],
    ['an unspaced script, shown with other punctuation', late('水の中水の中水の中水の中'), covered('水の中'.repeat(6600), '水の中、'.repeat(5000))],
  ];
  for (const [name, words, posts] of cases) {
    const started = performance.now();
    place(words, posts);
    const ms = performance.now() - started;
    assert.ok(ms < 2000, `${name}: ${ms} ms`);
  }
});

test('an answer whose searches have read all they may still finds a copy near, and gives up on one far behind covered copies', () => {
  const a = 'a '.repeat(10_000);
  const spent = Array.from({ length: 120 }, (_, i) => `[quote #1]${'a '.repeat(20 + i)}\nzz[/quote]`).join('');
  const posts = [post(1, a, a.replaceAll('a ', 'a, ')), post(2, `${'So, it goes. '.repeat(1500)}So it goes.`, 'Covered. So it goes.'), post(3, 'Alpha bravo charlie.')];
  assert.deepEqual(written(place('[quote #2]so it goes[/quote]', posts).body), ['So it goes'], 'alone');
  assert.deepEqual(written(place(`${spent}[quote #2]so it goes[/quote]`, posts).body), []);
  assert.deepEqual(written(place(`${spent}[quote #3]alpha bravo[/quote]`, posts).body), ['Alpha bravo']);
});

test('a copy shown after many covered copies of a short passage is still found', () => {
  const own = 'So it goes. '.repeat(1600);
  const body = `${'Xx xx xxxx. '.repeat(1500)}${'So it goes. '.repeat(100)}`;
  assert.equal(place('[quote #1]so it goes[/quote]', [post(1, own, body)]).body, quote(1, 'So it goes'));
});

/* ---------------------------------------------------------------------------------------- spoilers (#2815) ---- */

const PLOT = 'Look: [spoiler=Plot]The butler did it.[/spoiler] ok';

test('words from inside a spoiler are quoted in the spoiler', () => {
  for (const [own, passage, want] of [
    [PLOT, 'The butler did it.', '[spoiler=Plot]The butler did it.[/spoiler]'],
    [PLOT, 'butler did', '[spoiler=…]butler did[/spoiler]'],
    [PLOT, '[spoiler=Plot]The butler[/spoiler]', '[spoiler=Plot]The butler[/spoiler]'],
    [PLOT, '[spoiler=…]butler did it.[/spoiler] ok', '[spoiler=…]butler did it.[/spoiler] ok'],
    [PLOT, 'Look:', 'Look:'],
    ['[spoiler=""Rosebud""]a sled[/spoiler]', 'a sled', '[spoiler=""Rosebud""]a sled[/spoiler]'],
    ['hello [ispoiler]wait..[/ispoiler].', 'hello wait', 'hello [ispoiler]wait[/ispoiler]'],
    ['hello Wow!!!!![ispoiler]!!!!! no[/ispoiler]', 'hello', 'hello'],
    ['It was [ispoiler]the butler[/ispoiler] again', 'was the butler', 'was [ispoiler]the butler[/ispoiler]'],
    ['[spoiler]ask @[Ann](a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d) now[/spoiler]', 'ask @Ann', '[spoiler]ask @[Ann](a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d)[/spoiler]'],
  ] as const) {
    const r = place(`[quote #1]${passage}[/quote] wow`, [post(1, own)]);
    assert.equal(r.body, `${quote(1, want)}\nwow`, passage);
    assert.deepEqual(r.trims, [], passage);
    assert.ok(quoteHeld(parse(r.body)).get(act(1))!.every((pieces) => holds(quoteSource(parse(own)), pieces)), passage);
  }
});

test('a quote cut at 280 characters closes the spoiler it is cut in, and counts the words alone', () => {
  const words = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
  for (const [open, close] of [['[spoiler=Plot]', '[/spoiler]'], ['[ispoiler]', '[/ispoiler]']] as const) {
    const r = place(`[quote #1]${words}[/quote] wow`, [post(1, `${open}${words}${close}`)]);
    const [made] = written(r.body);
    assert.ok(made!.startsWith(`${open}word0 `) && made!.endsWith(`…${close}`), made);
    const inner = made!.slice(open.length, -close.length - 1);
    assert.ok(words.startsWith(`${inner} `) && inner.length <= 280 && inner.length > 270, inner);
    assert.deepEqual(predicates(r), ['quoteLength(280)']);
  }
});

test('a title a card covers is not written, and the words after it still are', () => {
  const r = place('[quote #1]The butler[/quote]', [post(1, PLOT, 'Look: [spoiler=████]The butler did it.[/spoiler] ok')]);
  assert.equal(r.body, quote(1, '[spoiler=…]The butler[/spoiler]'));
});

test('a post whose spoilers cannot be laid on its words is not quoted', () => {
  const r = place('[quote #1]rest of it[/quote] wow', [post(1, 'e[ispoiler]\u0301x[/ispoiler] rest of it')]);
  assert.equal(r.body, 'wow');
  assert.deepEqual(predicates(r), ['quoteFound']);
});

test('a word a card covers is not let through because a picture\'s file is named for it', () => {
  const own = 'wiggler is here [img]https://i.example.com/wiggler.gif[/img]';
  const covered = own.replace('wiggler is', '####### is');
  const shown: QuotablePost = { ...post(1, own, covered.replace(/\[img\].*\[\/img\]/, '[picture, which you cannot see: wiggler.gif from i.example.com]')), unnoted: covered };
  assert.deepEqual(written(place('[quote #1]wiggler[/quote] ha', [shown]).body), []);
  assert.deepEqual(written(place('[quote #1]is here[/quote] ha', [shown]).body), ['is here']);
});

test('a player\'s words for a picture are never quoted as the post\'s words', () => {
  const own = 'Look here [img=the two headed wiggler]https://x.example/a.png[/img] friends';
  const posts = [post(12, own, pictureNotes(own))];
  for (const shown of [posts, [{ ...posts[0]!, unnoted: own }]]) {
    for (const passage of ['the two headed wiggler', 'two headed', 'The player\'s own words for it']) {
      const r = place(`[quote #12]${passage}[/quote] ok`, shown);
      assert.deepEqual(r.quoted, [], passage);
      assert.equal(r.body, 'ok', passage);
    }
    assert.deepEqual(place('[quote #12]Look here[/quote] ok', shown).quoted, [act(12)]);
  }
});

test('a machine\'s description of a picture is never quoted as the post\'s words', () => {
  const own = 'Look here [img]https://x.example/a.png[/img] friends';
  const noted = pictureNotes(own, () => ({ description: 'A two headed caterpillar', motion: 'Its shoes step', words: 'EAT AT JOE' }));
  const shown: QuotablePost = { ...post(12, own, noted), unnoted: own };
  for (const passage of ['A two headed caterpillar', 'two headed', 'Its shoes step', 'EAT AT JOE', 'A machine describes it']) {
    const r = place(`[quote #12]${passage}[/quote] ok`, [shown]);
    assert.deepEqual(r.quoted, [], passage);
    assert.equal(r.body, 'ok', passage);
  }
  assert.deepEqual(place('[quote #12]Look here[/quote] ok', [shown]).quoted, [act(12)]);
});
