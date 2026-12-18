import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWikitext, firstReleases, longestSharedRun, onPlatforms, platformOf, releasesOnPlatforms, wikidataFacts, yearFacts } from './parse.ts';

// The builder's own tests for the calendar's parsers: realistic wikitext shapes the acceptance pack does not spell out.

test('cleanWikitext handles a link inside a template inside a ref, and a comment', () => {
  assert.equal(cleanWikitext('Hit<ref>{{cite|title=[[X|Y]]}}</ref> big<!-- hidden --> today'), 'Hit big today');
});

test('cleanWikitext removes nested templates and keeps an Abbr first argument in any case', () => {
  assert.equal(cleanWikitext('A {{small|B {{nowrap|C}}}} D {{abbr|CD|Compact Disc}}'), 'A D CD');
});

test('cleanWikitext decodes a non-breaking space entity and keeps external link labels', () => {
  assert.equal(cleanWikitext('one&nbsp;two [http://example.invalid label]'), 'one two label');
});

test('yearFacts: a cell with style attributes before the pipe, and a link with a pipe inside it, are not split', () => {
  const text = `==Hardware releases==
{| class="wikitable sortable"
! Month !! Day !! Console
|-
| style="text-align:center" | March || 4 || [[Nintendo Entertainment System|NES]]
|}`;
  const facts = yearFacts(text, 1985);
  assert.equal(facts.length, 1);
  assert.equal(facts[0]!.day, '03-04');
  assert.deepEqual(facts[0]!.names, ['Nintendo Entertainment System']);
  assert.equal(facts[0]!.source, 'Wikipedia: 1985 in video games');
});

test('yearFacts: a rowspan on the day column carries too, and a row with no day is skipped', () => {
  const text = `== Hardware releases ==
{|
! Month !! Day !! Console
|-
| June || rowspan="2" | 5 || [[Alpha]]
|-
| June || [[Beta]]
|-
| July || || [[Gamma]]
|}`;
  const facts = yearFacts(text, 1990);
  assert.deepEqual(facts.map((f) => `${f.day} ${f.names[0]}`).sort(), ['06-05 Alpha', '06-05 Beta']);
});

test('yearFacts: a release table under a deeper heading inherits the section, and a reference in a cell is cleaned', () => {
  const text = `== Games released ==
=== January–March ===
{| class="wikitable"
! Month !! Day !! Title !! Platform(s)
|-
| January || 9 || ''[[Game One]]''<ref>src</ref> || [[Windows|Win]], Mac
|}
== Reception ==
{|
! Month !! Day !! Title !! Platform
|-
| May || 1 || [[Nope]] || X
|}`;
  const facts = yearFacts(text, 1995);
  assert.equal(facts.length, 1);
  assert.deepEqual(facts[0]!.names, ['Game One']);
  assert.equal(platformOf(facts[0]!), 'Win, Mac');
  assert.doesNotMatch(facts[0]!.text, /ref|src/);
});

test('yearFacts: a release table dated by one Date cell reads "Month D"', () => {
  const text = `== Notable releases ==
{|
! Date !! Game !! Platform
|-
| August 12 || [[Chrono Trigger]] || SNES
|}`;
  const facts = yearFacts(text, 1995);
  assert.equal(facts.length, 1);
  assert.equal(facts[0]!.day, '08-12');
  assert.equal(facts[0]!.kind, 'release');
});

test('yearFacts: bullets with a wikilinked or bold date are read, and a sentence beginning with a month is not a date', () => {
  const text = `== Events ==
* '''May 11''' – [[E3]] opens in Los Angeles.
* [[May 12]] – Day two.
* May has been a long month for [[Sega]].
`;
  assert.deepEqual(yearFacts(text, 1995).map((f) => f.day).sort(), ['05-11', '05-12']);
});

test('yearFacts: event bullets name every distinct link target, skipping files and categories', () => {
  const text = '== Events ==\n* May 11 – [[E3]] shows [[Sega|Sega]] and [[E3]] [[File:x.png|thumb]] [[Category:Y]].\n';
  assert.deepEqual(yearFacts(text, 1995)[0]!.names, ['E3', 'Sega']);
});

test('yearFacts: a Deaths bullet with no link at its start names the words before the first comma', () => {
  const facts = yearFacts('== Deaths ==\n* June 2 – An unlinked person, 90, maker of [[A Game]].\n', 1995);
  assert.equal(facts.length, 1);
  assert.deepEqual(facts[0]!.names, ['An unlinked person']);
});

test('yearFacts: the bankrupt prefix and word forms, not other words, make a business', () => {
  const text = '== Major events ==\n{|\n! Date !! Event\n|-\n| April 1 || The firm entered bankruptcy.\n|-\n| April 2 || A merger was discussed.\n|}\n';
  const facts = yearFacts(text, 2000);
  assert.equal(facts.find((f) => f.day === '04-01')!.kind, 'business');
  assert.equal(facts.find((f) => f.day === '04-02')!.kind, 'event');
});

test('yearFacts: an empty page gives nothing', () => {
  assert.deepEqual(yearFacts('', 2000), []);
});

test('wikidataFacts: a malformed binding and a missing results block are skipped, not thrown on', () => {
  assert.deepEqual(wikidataFacts({}, 'business'), []);
  assert.deepEqual(wikidataFacts(null, 'birthday'), []);
  const odd = { results: { bindings: [{ x: { value: 'http://www.wikidata.org/entity/Q7' } }, { x: { value: 'http://www.wikidata.org/entity/Q8' }, xLabel: { value: 'Ok' }, d: { value: 'not a date' } }] } };
  assert.deepEqual(wikidataFacts(odd, 'business'), []);
});

test('firstReleases: a release without a name passes, and input order is kept', () => {
  const mk = (names: string[], day: string, year: number) => ({ day, year, kind: 'release', names, text: '', source: 's' });
  const kept = firstReleases([mk([], '01-01', 2000), mk(['B'], '02-02', 2001), mk(['A'], '03-03', 2002), mk(['B'], '01-01', 2003)]);
  assert.deepEqual(kept.map((f) => `${f.names[0] ?? '-'} ${f.year}`), ['- 2000', 'B 2001', 'A 2002']);
});

test('longestSharedRun: empty strings share nothing, and apostrophes join a word', () => {
  assert.equal(longestSharedRun('', 'a b'), 0);
  assert.equal(longestSharedRun("Mario's world", 'marios world map'), 2);
});

test('platformOf gives the text after the last en dash, or nothing', () => {
  assert.equal(platformOf({ day: '01-01', year: 1, kind: 'release', names: [], text: 'A – B – GCN', source: '' }), 'GCN');
  assert.equal(platformOf({ day: '01-01', year: 1, kind: 'event', names: [], text: 'A', source: '' }), '');
});

// ---- review fixes

const table = (heading: string, rows: string) => `== ${heading} ==\n{|\n! Date !! Event\n${rows}|}\n`;

test('yearFacts: a table under Lawsuits, Legal, Deaths or Business takes the section\'s kind', () => {
  assert.equal(yearFacts(table('Lawsuits', '|-\n| May 1 || [[A]] sues [[B]].\n'), 1999)[0]!.kind, 'legal');
  assert.equal(yearFacts(table('Legal', '|-\n| May 1 || A ruling.\n'), 1999)[0]!.kind, 'legal');
  assert.equal(yearFacts(table('Business', '|-\n| May 1 || A thing happens.\n'), 1999)[0]!.kind, 'business');
  const death = yearFacts(table('Deaths', '|-\n| May 1 || [[Some Person|S. Person]], 70, designer of [[A Game]].\n'), 1999)[0]!;
  assert.equal(death.kind, 'memorial');
  assert.deepEqual(death.names, ['Some Person']);
});

test('yearFacts: a table under Events is an event, or a business by the keyword', () => {
  const facts = yearFacts(table('Events', '|-\n| May 1 || A show opens.\n|-\n| May 2 || A firm was founded.\n'), 1999);
  assert.deepEqual(facts.map((f) => f.kind).sort(), ['business', 'event']);
});

test('releasesOnPlatforms keeps a release only when it is the game\'s first, then filters by platform', () => {
  const rel = (name: string, year: number, platform: string) => ({ day: '01-01', year, kind: 'release', names: [name], text: `${name} – ${platform}`, source: 's' });
  const kept = releasesOnPlatforms([rel('Game', 1990, 'Windows'), rel('Game', 1991, 'SNES'), rel('Other', 1991, 'SNES')], ['SNES']);
  assert.deepEqual(kept.map((f) => f.names[0]), ['Other']);
  const all = releasesOnPlatforms([rel('Game', 1990, 'Windows'), rel('Game', 1991, 'SNES')], []);
  assert.equal(all.length, 1);
});

test('onPlatforms matches whole words in the platform cell, in any case, and passes other kinds', () => {
  const r = (platform: string) => ({ day: '01-01', year: 1, kind: 'release', names: ['G'], text: `NES Quest – ${platform}`, source: '' });
  assert.equal(onPlatforms(r('SNES'), ['NES']), false);
  assert.equal(onPlatforms(r('snes, nes'), ['NES']), true);
  assert.equal(onPlatforms(r('Genesis'), ['nes', 'genesis']), true);
  assert.equal(onPlatforms(r('GCN'), []), true);
  assert.equal(onPlatforms({ ...r('GCN'), kind: 'event' }, ['NES']), true);
});

test('cleanWikitext joins an inline tag\'s edges and separates at a block tag', () => {
  assert.equal(cleanWikitext('H<sub>2</sub>O'), 'H2O');
  assert.equal(cleanWikitext('one<br>two'), 'one two');
  assert.equal(cleanWikitext('a<p>b</p>c'), 'a b c');
});

test('cleanWikitext: an Abbr whose first argument is a piped link, and a File link with a caption link, nest correctly', () => {
  assert.equal(cleanWikitext('{{Abbr|[[A|B]]|long form}} ok'), 'B ok');
  assert.equal(cleanWikitext('x [[File:x.png|thumb|cap [[Inner|in]] text]] y'), 'x y');
  assert.equal(cleanWikitext('x [[Category:Y]] y'), 'x y');
});

test('yearFacts: a File link with a nested link in its caption adds no names', () => {
  const text = '== Events ==\n* May 11 – [[E3]] [[File:x.png|thumb|cap [[Inner]]]] opens.\n';
  assert.deepEqual(yearFacts(text, 1995)[0]!.names, ['E3']);
  assert.equal(yearFacts(text, 1995)[0]!.text, 'E3 opens.');
});

test('yearFacts reads a hyphen range, and an em dash separator with a hyphen range', () => {
  const text = '== Events ==\n* June 8-9 – Hyphen range, en dash separator.\n* July 2-4 — Em dash separator.\n* August 5–6 - En range, hyphen separator.\n';
  assert.deepEqual(yearFacts(text, 2001).map((f) => f.day).sort(), ['06-08', '07-02', '08-05']);
});

test('yearFacts: a header row with one ! cell per line, and header cells with attributes', () => {
  const text = `== Hardware releases ==
{|
! scope="col" | Console
! style="width:5%" | Day
! scope="col" class="x" | Month
|-
| [[Saturn]]
| 12
| January
|}`;
  const facts = yearFacts(text, 1994);
  assert.equal(facts.length, 1);
  assert.equal(facts[0]!.day, '01-12');
  assert.deepEqual(facts[0]!.names, ['Saturn']);
});

// ---- real page shapes (lines taken from the pages' wikitext)

test('yearFacts reads a "Notable deaths" heading and a "Month D, YYYY –" date, naming the person and never a later game', () => {
  const text = `==Notable deaths==
<!-- All deaths must be either a blue-linked article -->
* January 25, 2015 – Colin Wyckoff, 20, ''[[Garry's Mod]]'' YouTuber known online as kitty0706.<ref>{{Cite web |date=2015-01-29 |title=Fans Pay Tribute}}</ref>
* February 1, 2015 – [[Monty Oum]], 33, animator for [[Midway Games]] and ''[[Afro Samurai (video game)|Afro Samurai]]''.
`;
  const facts = yearFacts(text, 2015);
  assert.deepEqual(facts.map((f) => `${f.kind} ${f.day}`), ['memorial 01-25', 'memorial 02-01']);
  assert.deepEqual(facts[0]!.names, ['Colin Wyckoff']);
  assert.deepEqual(facts[1]!.names, ['Monty Oum']);
});

test('yearFacts reads a "D Month –" date, with no space after the star, and a hyphen separator', () => {
  const text = `==Business==
*15 July – [[Tom Kalinske]] announces he will leave his position.<ref name="x"/>
*7 September - [[Sega]] opens [[SegaWorld London]].
* 1 October – A third.
`;
  assert.deepEqual(yearFacts(text, 1996).map((f) => f.day), ['07-15', '09-07', '10-01']);
  assert.equal(yearFacts(text, 1996)[0]!.text, 'Tom Kalinske announces he will leave his position.');
});

test('yearFacts reads a "Month D–D, YYYY –" range', () => {
  const text = '==Events==\n* May 11–13, 1995 – A show.\n';
  assert.deepEqual(yearFacts(text, 1995).map((f) => `${f.day} ${f.text}`), ['05-11 A show.']);
});

test('yearFacts still gives nothing for a month-only or season-only line in any of the new forms', () => {
  const text = '==Notable deaths==\n* March – Someone, 50.\n==Events==\n* Summer 1995 – A thing.\n* 1995 – A year.\n*May – Month only.\n';
  assert.deepEqual(yearFacts(text, 1995), []);
});

test('yearFacts gives nothing for undated Lawsuits bullets, as the pages list them', () => {
  const text = `===Lawsuits===
* Nintendo vs [[Prima Publishing]]: Nintendo sues Prima over copyrights to maps.
* [[Uri Geller]] v. Nintendo; Geller sues Nintendo.
`;
  assert.deepEqual(yearFacts(text, 1997), []);
});

test('yearFacts reads release headings as the pages word them, and not a film and television release list', () => {
  const t = (heading: string) => `==${heading}==\n{|\n! Month !! Day !! Title !! Platform\n|-\n| May || 1 || [[G]] || NES\n|}\n`;
  for (const h of ['Notable releases', 'Notable releases in 1994', 'Game releases', 'Game releases in 2007']) assert.equal(yearFacts(t(h), 1994).length, 1, h);
  assert.deepEqual(yearFacts(t('Video game-based film and television releases'), 1994), []);
});
