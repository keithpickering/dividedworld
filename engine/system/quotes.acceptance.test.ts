// Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 5): placeQuotes, which turns a persona's marker into a real quote of a post it was shown. Pure code; nothing is mocked.
// Not decided by the Spec, so not asserted: the whitespace of `said`, and of a body where a marker or a quote was taken out beyond the one blank line at most; `before` and `after` of a trim other than the words' bound; the trims of a broken marker;
// how many trims the board's limit writes when it drops two quotes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, type BbNode } from '../bbcode/parse.ts';
import { holds, quoteNorm, quotePieces, quoteSource, quoteWords } from '../bbcode/quoted.ts';
import { placeQuotes, QUOTE_WORDS_MOST, QUOTES_MOST, type QuotablePost } from './quotes.ts';

const act = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = (seq: number, own: string, body: string = own): QuotablePost => Object.freeze({ act: act(seq), seq, own, body });
const POSTS = Object.freeze([post(12, 'Well, honestly, SMB3 is overrated and you know it.'), post(13, 'The second post talks about water levels.'), post(14, 'Alpha bravo charlie.')]);
const place = (words: string, posts: readonly QuotablePost[] = POSTS, o: { wordsMost?: number; postMaxLength?: number } = {}) =>
  placeQuotes(words, { posts, wordsMost: o.wordsMost ?? 2000, postMaxLength: o.postMaxLength ?? 20_000 });
const quote = (seq: number, words: string) => `[quote=${act(seq)}]${words}[/quote]`;
const flat = (s: string) => s.split(/\s+/).filter(Boolean).join(' ');
const named = (r: ReturnType<typeof place>) => r.trims.map((t) => `${t.path}:${t.predicate}`);
/** The words inside each quote the board draws in `body`, by the post's seq, in order. */
const quotes = (body: string) => [...body.matchAll(/\[quote=00000000-0000-4000-8000-0*(\d+)\]([\s\S]*?)\[\/quote\]/g)].map((m) => ({ seq: Number(m[1]), words: m[2]! }));
/** No quote tag of any kind. */
const none = (body: string, what: string) => assert.ok(!/\[\/?quote/i.test(body), `${what}: ${body}`);
/** Text that no post can be taken to hold: the marker and it go, the words around stay. */
const gone = (words: string, around: string, what: string, posts?: readonly QuotablePost[]) => {
  const r = place(words, posts);
  assert.equal(flat(r.body), around, `${what}: the body`);
  assert.equal(flat(r.said), around, `${what}: said`);
  assert.deepEqual(named(r), ['words:quoteFound'], `${what}: the trim`);
};

test('the bounds are five quotes and 280 characters', () => {
  assert.equal(QUOTES_MOST, 5, 'QUOTES_MOST');
  assert.equal(QUOTE_WORDS_MOST, 280, 'QUOTE_WORDS_MOST');
});

test('a marker is written as a quote on a line of its own, with the answer on the next', () => {
  const r = place('[quote #14]Alpha bravo charlie[/quote] I disagree.');
  assert.equal(r.body, `${quote(14, 'Alpha bravo charlie')}\nI disagree.`);
  assert.equal(flat(r.said), 'I disagree.', 'said holds the persona\'s own words alone');
  assert.deepEqual(r.trims, []);
});

test('a blank line stands before a quote that words come before', () => {
  const r = place('Hello.\n[quote #14]Alpha bravo charlie[/quote]\nNo.\n[quote #13]water levels[/quote]\nYes.');
  assert.equal(r.body, `Hello.\n\n${quote(14, 'Alpha bravo charlie')}\nNo.\n\n${quote(13, 'water levels')}\nYes.`);
  assert.equal(flat(r.said), 'Hello. No. Yes.');
  assert.equal(place('Hello. [quote #14]Alpha[/quote] No.').body, `Hello.\n\n${quote(14, 'Alpha')}\nNo.`, 'a marker in the middle of a line');
});

test('each way of writing the number names the post', () => {
  for (const opener of ['[quote #13]', '[quote=13]', '[quote=#13]', '[quote post #13]', '[QUOTE #13]']) {
    const r = place(`${opener}water levels[/quote] ok`, [post(12, 'water levels'), post(13, 'water levels')]);
    assert.equal(r.body, `${quote(13, 'water levels')}\nok`, opener);
    assert.deepEqual(r.trims, [], opener);
  }
});

test('an opener that names no number quotes the one post that holds the passage, and none where several do', () => {
  for (const opener of ['[quote]', '[quote=Spritey]', `[quote=${act(13)}]`]) {
    assert.equal(place(`${opener}water levels[/quote] ok`).body, `${quote(13, 'water levels')}\nok`, `${opener}: one post holds it`);
    gone(`Before. ${opener}water levels[/quote] After.`, 'Before. After.', `${opener}: two posts hold it`, [post(12, 'water levels'), post(13, 'water levels')]);
  }
});

test('words with no marker come back as they were, trimmed', () => {
  const r = place('  Just   talking.\n\nTo everyone.  ');
  assert.equal(r.body, 'Just   talking.\n\nTo everyone.');
  assert.equal(r.said, 'Just   talking.\n\nTo everyone.');
  assert.deepEqual(r.trims, []);
});

test('a passage that differs in capitals, punctuation or spacing is written with the post\'s own words', () => {
  for (const passage of ['HONESTLY smb3 is overrated', 'honestly smb3 is over rated', 'honestly... SMB-3, is overrated']) {
    const r = place(`[quote #12]${passage}[/quote] ok`);
    assert.equal(r.body, `${quote(12, 'honestly, SMB3 is overrated')}\nok`, passage);
    assert.deepEqual(r.trims, [], passage);
  }
  assert.equal(place('[quote #20]café time[/quote] ok', [post(20, 'It is cafe\u0301 time now.')]).body.includes('time'), true, 'a passage composed where the post is decomposed is found');
  assert.equal(quotes(place('[quote #20]café time[/quote] ok', [post(20, 'It is cafe\u0301 time now.')]).body)[0]?.words.normalize('NFC'), 'café time');
});

test('the words written hold against the post, so the board draws them as real', () => {
  const posts = [post(21, 'This is [b]really[/b] bad,\n\n  and   [i]then[/i] some.'), post(22, 'Soooooooooooo good, I mean it.')];
  for (const [seq, passage] of [[21, 'this is really bad and then some'], [22, 'Soooooooooooo good, I mean it']] as const) {
    const r = place(`[quote #${seq}]${passage}[/quote] ok`, posts);
    const written = quotes(r.body);
    assert.equal(written.length, 1, `${seq}: one quote in ${r.body}`);
    const own = posts.find((p) => p.seq === seq)!.own;
    assert.ok(holds(quoteSource(parse(own)), quotePieces(quoteNorm(quoteWords(parse(written[0]!.words))))), `${seq}: the board would call it forged: ${written[0]!.words}`);
    assert.ok(written[0]!.words.length > 0, `${seq}: words`);
  }
});

test('a match begins and ends at a word\'s edge', () => {
  const posts = [post(30, 'We concatenate strings.')];
  gone('Before. [quote #30]cat[/quote] After.', 'Before. After.', 'inside a word', posts);
  gone('Before. [quote #30]concat[/quote] After.', 'Before. After.', 'the start of a word', posts);
  gone('Before. [quote #30]nate strings[/quote] After.', 'Before. After.', 'the end of a word', posts);
  assert.equal(place('[quote #31]cat[/quote] ok', [post(31, 'Concatenate, said the cat.')]).body, `${quote(31, 'cat')}\nok`, 'a later place where it is a word');
});

test('a passage must be in the post as written and as shown', () => {
  gone('Before. [quote #40]secret middle[/quote] After.', 'Before. After.', 'words a card covers', [post(40, 'Open, secret middle, end.', 'Open, [covered], end.')]);
  gone('Before. [quote #41]card wrote this[/quote] After.', 'Before. After.', 'words a card wrote', [post(41, 'Open words here.', 'card wrote this here.')]);
});

test('a passage no post holds goes with its marker, and the words around it stay', () => {
  gone('Before. [quote #12]nobody said this[/quote] After.', 'Before. After.', 'not found');
});

test('with the wrong number, the one other post that holds the passage is quoted', () => {
  for (const n of [12, 99]) {
    const r = place(`[quote #${n}]water levels[/quote] ok`);
    assert.equal(r.body, `${quote(13, 'water levels')}\nok`, `#${n}`);
  }
});

test('with the wrong number, a passage that none or several posts hold is not quoted', () => {
  gone('Before. [quote #14]water levels[/quote] After.', 'Before. After.', 'two other posts hold it', [post(12, 'water levels'), post(13, 'water levels'), post(14, 'other')]);
  gone('Before. [quote #99]water levels[/quote] After.', 'Before. After.', 'no number of a post, two hold it', [post(12, 'water levels'), post(13, 'water levels')]);
  gone('Before. [quote #12]fire levels[/quote] After.', 'Before. After.', 'none holds it');
});

const LONG = Array.from({ length: 100 }, (_, i) => `w${String(i).padStart(3, '0')}`).join(' '); // 100 words of four characters
const run = (length: number) => `${'abcd '.repeat(60)}`.slice(0, length - 3) + 'end'; // exactly `length` characters, ending at a word

test('a passage of 280 characters is quoted whole', () => {
  const passage = run(280);
  assert.equal(passage.length, 280);
  const r = place(`[quote #50]${passage}[/quote] ok`, [post(50, passage)]);
  assert.equal(r.body, `${quote(50, passage)}\nok`);
  assert.deepEqual(r.trims, []);
});

test('a passage past 280 characters is cut at a word and ends with an ellipsis', () => {
  for (const passage of [run(281), LONG]) {
    const r = place(`[quote #50]${passage}[/quote] ok`, [post(50, passage)]);
    const words = quotes(r.body)[0]?.words ?? '';
    assert.ok(words.endsWith('…'), `${passage.length}: ends with …: ${words}`);
    const kept = words.slice(0, -1).trimEnd();
    assert.ok(kept.length <= 280 && kept.length > 260, `${passage.length}: kept ${kept.length} characters`);
    assert.ok(passage.startsWith(`${kept} `), `${passage.length}: cut at a word: ${kept}`);
    assert.deepEqual(named(r), ['words:quoteLength(280)'], `${passage.length}: the trim`);
  }
});

const SIX = [1, 2, 3, 4, 5, 6].map((n) => post(n, `passage number ${n}`));
const six = (ns: readonly number[]) => ns.map((n) => `[quote #${n}]passage number ${n}[/quote]\nanswer ${n}.`).join('\n\n');

test('five quotes are all written', () => {
  const r = place(six([1, 2, 3, 4, 5]), SIX);
  assert.deepEqual(quotes(r.body).map((q) => q.seq), [1, 2, 3, 4, 5]);
  assert.deepEqual(r.trims, []);
});

test('the sixth quote goes and its answer stays', () => {
  const r = place(six([1, 2, 3, 4, 5, 6]), SIX);
  assert.deepEqual(quotes(r.body).map((q) => q.seq), [1, 2, 3, 4, 5]);
  assert.ok(r.body.includes('answer 6.'), r.body);
  assert.ok(!r.body.includes('passage number 6'), r.body);
  assert.deepEqual(named(r), ['words:quotes(5)']);
});

test('a marker that is not found is not one of the five', () => {
  const r = place(`[quote #1]nobody said this[/quote]\nfirst.\n\n${six([1, 2, 3, 4, 5])}`, SIX);
  assert.deepEqual(quotes(r.body).map((q) => q.seq), [1, 2, 3, 4, 5]);
  assert.deepEqual(named(r), ['words:quoteFound']);
});

test('the words\' bound does not count the quotes', () => {
  const answer = 'x'.repeat(29) + '.';
  const r = place(`[quote #12]honestly, SMB3 is overrated and you know it[/quote] ${answer}`, POSTS, { wordsMost: 30 });
  assert.equal(r.body, `${quote(12, 'honestly, SMB3 is overrated and you know it')}\n${answer}`, 'the words are exactly at the bound');
  assert.deepEqual(r.trims, []);
});

test('past the words\' bound the words are cut at a sentence, and each quote after the cut goes', () => {
  const words = '[quote #14]Alpha[/quote]\nFirst answer is here.\n\n[quote #13]water levels[/quote]\nSecond answer that runs on and on without a stop for a long while\n\n[quote #12]overrated[/quote]\nThird.';
  const r = place(words, POSTS, { wordsMost: 30 });
  assert.equal(r.body, `${quote(14, 'Alpha')}\nFirst answer is here.`);
  assert.equal(r.said, 'First answer is here.');
  assert.deepEqual(named(r), ['words:maxLength(30)']);
  assert.deepEqual([r.trims[0]?.before, r.trims[0]?.after], [place(words).said.length, r.said.length], 'before and after are the lengths of said');
});

test('the trim of the words\' bound says the lengths of the words before and after', () => {
  const words = 'First answer is here. Second answer that runs on and on without a stop for a long while';
  const r = place(words, POSTS, { wordsMost: 30 });
  assert.equal(r.said, 'First answer is here.');
  assert.deepEqual(r.trims, [{ path: 'words', predicate: 'maxLength(30)', before: words.length, after: 'First answer is here.'.length }]);
});

test('the board\'s limit drops the last quote, then the one before, and keeps the answers', () => {
  const words = '[quote #12]honestly, SMB3 is overrated and you know it[/quote] one.\n[quote #13]The second post talks about water levels[/quote] two.';
  const first = quote(12, 'honestly, SMB3 is overrated and you know it');
  const whole = `${first}\none.\n\n${quote(13, 'The second post talks about water levels')}\ntwo.`;
  assert.equal(place(words, POSTS, { postMaxLength: whole.length }).body, whole, 'exactly at the limit nothing goes');
  const cut = place(words, POSTS, { postMaxLength: whole.length - 1 });
  assert.deepEqual(named(cut), [`words:maxLength(${whole.length - 1})`], 'the trim of the board\'s limit');
  const less = cut.body;
  assert.ok(less.length <= whole.length - 1, less);
  assert.deepEqual(quotes(less).map((q) => q.seq), [12], 'the last quote alone goes');
  assert.ok(less.includes('one.') && less.includes('two.'), less);
  const both = place(words, POSTS, { postMaxLength: first.length - 1 });
  assert.ok(named(both).includes(`words:maxLength(${first.length - 1})`), `the trim where both go: ${named(both)}`);
  const least = both.body;
  none(least, 'both go');
  assert.equal(flat(least), 'one. two.');
});

test('an opener with no closer goes and the words after it stay', () => {
  const r = place('Look. [quote #14]Alpha bravo is a phrase.');
  none(r.body, 'the opener');
  assert.equal(flat(r.body), 'Look. Alpha bravo is a phrase.');
});

test('a closer with no opener goes', () => {
  const r = place('Look.[/quote] Done.');
  none(r.body, 'the closer');
  assert.equal(flat(r.body), 'Look. Done.');
});

test('an opener inside a passage goes and is no part of it', () => {
  const r = place('[quote #14]Alpha [quote]bravo charlie[/quote] ok.');
  assert.equal(r.body, `${quote(14, 'Alpha bravo charlie')}\nok.`);
});

test('with no posts no quote is written', () => {
  const r = place('Before. [quote #12]SMB3 is overrated[/quote] After.', []);
  none(r.body, 'no posts');
  assert.equal(flat(r.body), 'Before. After.');
});

test('a quote may end the post', () => {
  const r = place('Yes. [quote #14]Alpha[/quote]');
  assert.equal(r.body, `Yes.\n\n${quote(14, 'Alpha')}`);
  const alone = place('[quote #14]Alpha[/quote]');
  assert.equal(alone.body, quote(14, 'Alpha'));
  assert.equal(alone.said.trim(), '');
  assert.deepEqual(alone.trims, []);
});

test('words that would read as a tag show as typed', () => {
  const r = place('[quote #60]press [b] for bold[/quote] ok', [post(60, 'Just press [noparse][b][/noparse] for bold, friend.')]);
  assert.ok(quoteSource(parse(r.body)).includes('press [b] for bold'), `the tag is shown as typed: ${r.body}`);
  const types: string[] = [];
  const walk = (nodes: readonly BbNode[]) => { for (const n of nodes) { types.push(n.type); if ('children' in n) walk(n.children); } };
  walk(parse(r.body));
  assert.deepEqual([types.includes('quote'), types.includes('bold')], [true, false], r.body);
});

test('the input is not changed, and the same input gives the same answer', () => {
  const posts = [{ act: act(14), seq: 14, own: 'Alpha bravo charlie.', body: 'Alpha bravo charlie.' }];
  const given = { posts, wordsMost: 100, postMaxLength: 1000 };
  const before = structuredClone(given);
  const one = placeQuotes('[quote #14]alpha BRAVO[/quote] ok', given);
  const two = placeQuotes('[quote #14]alpha BRAVO[/quote] ok', given);
  assert.deepEqual(given, before);
  assert.deepEqual(two, one);
  assert.equal(one.body, `${quote(14, 'Alpha bravo')}\nok`);
});

test('a passage with no letter or digit is matched as quoteNorm leaves it', () => {
  const posts = [post(70, 'Wait, what ?!?! You did it.'), post(71, 'Plain words here.')];
  const r = place('[quote #70]?!?![/quote] ok', posts);
  assert.equal(r.body, `${quote(70, '?!?!')}\nok`);
  assert.deepEqual(r.trims, []);
  const spaced = quotes(place('[quote #72]:-( :-([/quote] ok', [post(72, 'Oh no :-(   :-( again.')]).body);
  assert.equal(quoteNorm(spaced[0]?.words ?? ''), ':-( :-(', 'spacing that quoteNorm folds');
  gone('Before. [quote #70]!!![/quote] After.', 'Before. After.', 'no post holds it', posts);
});

test('where a marker or a quote is taken out, no more than one blank line stands in its place', () => {
  const tidy = (body: string, what: string) => assert.ok(!/\n[^\S\n]*\n[^\S\n]*\n/.test(body), `${what}: ${JSON.stringify(body)}`);
  for (const [what, gap] of [['a passage not found', '[quote #12]nobody said this[/quote]'], ['a closer with no opener', '[/quote]'], ['an opener with no closer', '[quote]']] as const) {
    const body = place(`Before.\n\n${gap}\n\nAfter.`).body;
    assert.equal(flat(body), 'Before. After.', what);
    tidy(body, what);
  }
  const sixth = place(`${six([1, 2, 3, 4, 5])}\n\n[quote #6]passage number 6[/quote]\n\nanswer 6.`, SIX).body;
  assert.equal(quotes(sixth).length, 5, sixth);
  assert.ok(sixth.includes('answer 6.'), sixth);
  tidy(sixth, 'the sixth quote');
  const first = quote(14, 'Alpha');
  const limited = place('[quote #14]Alpha[/quote]\none.\n\n[quote #13]water levels[/quote]\n\ntwo.', POSTS, { postMaxLength: first.length + 20 }).body;
  assert.deepEqual(quotes(limited).map((q) => q.seq), [14], limited);
  tidy(limited, 'a quote the board\'s limit drops');
});
