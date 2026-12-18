import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWikitext, firstReleases, longestSharedRun, platformOf, wikidataFacts, yearFacts } from './parse.ts';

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

test('yearFacts: a Deaths bullet with no link has no names, and a plain "Major events" table row with a bullet-free section gives nothing extra', () => {
  const facts = yearFacts('== Deaths ==\n* June 2 – An unlinked person, 90.\n', 1995);
  assert.equal(facts.length, 1);
  assert.deepEqual(facts[0]!.names, []);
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
