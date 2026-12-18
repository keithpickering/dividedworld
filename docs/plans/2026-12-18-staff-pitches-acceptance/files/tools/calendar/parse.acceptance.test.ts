import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWikitext, firstReleases, longestSharedRun, wikidataFacts, yearFacts } from './parse.ts';

const SOURCE = 'Wikipedia: 2001 in video games';
const byKind = (facts: ReturnType<typeof yearFacts>, kind: string) => facts.filter((f) => f.kind === kind);
const brief = (facts: ReturnType<typeof yearFacts>) => facts.map((f) => `${f.kind} ${f.day}`).sort();

// ---- cleanWikitext

test('cleanWikitext turns [[A|B]] into B and [[A]] into A', () => {
  assert.equal(cleanWikitext('The [[Sega Saturn|Saturn]] and the [[Dreamcast]] came out.'), 'The Saturn and the Dreamcast came out.');
});

test('cleanWikitext strips bold and italic quotes', () => {
  assert.equal(cleanWikitext("''Sonic'' and '''Mario''' met"), 'Sonic and Mario met');
});

test('cleanWikitext removes refs, with a body and self-closed', () => {
  assert.equal(cleanWikitext('Sony bought it<ref name="a">A source.</ref> in May<ref name="b" />.'), 'Sony bought it in May.');
});

test('cleanWikitext removes templates, except Abbr, which becomes its first argument', () => {
  assert.equal(cleanWikitext('Released {{cite web|url=http://x.example|title=Y}}today'), 'Released today');
  assert.equal(cleanWikitext('On the {{Abbr|NES|Nintendo Entertainment System}} first'), 'On the NES first');
});

test('cleanWikitext removes HTML tags, collapses whitespace and trims', () => {
  assert.equal(cleanWikitext('  one <br /> two\n\n   <small>three</small>  '), 'one two three');
});

// ---- yearFacts

const HARDWARE = `
==Hardware releases==
{| class="wikitable"
! Month
! Day
! Console
|-
| rowspan="2" | January
| 12
| [[Sega Saturn]]
|-
| 25
| [[PlayStation (console)|PlayStation]]
|-
| February
| 3
| [[Dreamcast|Sega Dreamcast]]
|}

==Other==
* March 3 – A bullet in a section nobody reads.
`;

test('yearFacts reads the hardware table, carrying a rowspan month to the rows under it', () => {
  const facts = yearFacts(HARDWARE, 2001);
  assert.equal(facts.length, 3);
  assert.ok(facts.every((f) => f.kind === 'hardware' && f.year === 2001 && f.source === SOURCE));
  assert.deepEqual(facts.map((f) => f.day).sort(), ['01-12', '01-25', '02-03']);
  assert.deepEqual(facts.find((f) => f.day === '01-12')!.names, ['Sega Saturn']);
  assert.deepEqual(facts.find((f) => f.day === '01-25')!.names, ['PlayStation (console)']);
  assert.deepEqual(facts.find((f) => f.day === '02-03')!.names, ['Dreamcast']);
});

test('yearFacts gives a fact\'s text cleaned, with no wiki markup', () => {
  assert.ok(yearFacts(HARDWARE, 2001).length > 0);
  for (const f of yearFacts(HARDWARE, 2001)) {
    assert.equal(typeof f.text, 'string');
    assert.doesNotMatch(f.text, /\[\[|\]\]|\{\{|<ref/);
  }
});

const EVENTS_TABLE = `
=== Major events ===
{| class="wikitable"
! Date
! Event
|-
| March 4
| [[Nintendo]] announces the [[Nintendo GameCube|GameCube]] at a trade show.
|-
| May 20
| [[Sony]] acquires [[Naughty Dog]].
|-
| June 9
| The studio went bankrupt.
|}
`;

test('yearFacts reads the major events table: an event, or a business when the text says acquired and the like', () => {
  const facts = yearFacts(EVENTS_TABLE, 2001);
  assert.equal(facts.length, 3);
  assert.equal(facts.find((f) => f.day === '03-04')!.kind, 'event');
  assert.equal(facts.find((f) => f.day === '05-20')!.kind, 'business');
  assert.equal(facts.find((f) => f.day === '06-09')!.kind, 'business');
  assert.ok(facts.every((f) => f.source === SOURCE && f.year === 2001));
});

test('yearFacts reads the business words acquired, merged, founded, closed and defunct, and does not read other words', () => {
  const rows = [['merged', true], ['founded', true], ['closed', true], ['defunct', true], ['acquires', true], ['acquired', true], ['announces', false]] as const;
  const wikitext = '== Major events ==\n{|\n! Date\n! Event\n' + rows.map(([w], i) => `|-\n| April ${i + 1}\n| The company ${w} a thing.\n`).join('') + '|}\n';
  const facts = yearFacts(wikitext, 2001);
  assert.equal(facts.length, rows.length);
  rows.forEach(([, business], i) => assert.equal(facts.find((f) => f.day === `04-0${i + 1}`)!.kind, business ? 'business' : 'event'));
});

const BULLETS = `
== Events ==
* January 5 – The [[Xbox]] is shown on stage.
* March 3-5 – A convention is held.
* In the spring – A line dated only by season.
* Late 2001 – A line dated only by year.
* June – A line dated only by month.

== Business ==
* July 10 – [[Sega]] merges two studios.
* A business bullet with no date.

== Lawsuits ==
* August 7 – [[Nintendo]] sues a clone maker.

== Legal ==
* September 1 – A ruling is handed down.

== Deaths ==
* October 15 – [[Some Designer|S. Designer]], 80, game designer.

== Reception ==
* November 11 – A dated bullet in a section that is not read.
`;

test('yearFacts reads dated bullets of Events, Business, Lawsuits, Legal and Deaths, and nothing else', () => {
  const facts = yearFacts(BULLETS, 2001);
  assert.deepEqual(brief(facts), ['business 07-10', 'event 01-05', 'event 03-03', 'legal 08-07', 'legal 09-01', 'memorial 10-15']);
  assert.ok(facts.every((f) => f.source === SOURCE && f.year === 2001));
});

test('yearFacts keeps the first day of a range, "March 3-5"', () => {
  assert.ok(yearFacts(BULLETS, 2001).some((f) => f.kind === 'event' && f.day === '03-03'));
  assert.ok(!yearFacts(BULLETS, 2001).some((f) => f.day === '03-05'));
});

test('yearFacts names a death by the person\'s link target', () => {
  const death = byKind(yearFacts(BULLETS, 2001), 'memorial');
  assert.equal(death.length, 1);
  assert.deepEqual(death[0]!.names, ['Some Designer']);
  assert.doesNotMatch(death[0]!.text, /\[\[|\]\]/);
});

test('yearFacts reads headings at any level', () => {
  const text = '= Deaths =\n* May 1 – [[A One]], 70.\n==== Lawsuits ====\n* May 2 – A suit.\n';
  assert.deepEqual(brief(yearFacts(text, 1999)), ['legal 05-02', 'memorial 05-01']);
});

test('yearFacts ends a section at the next heading', () => {
  const text = '== Deaths ==\n* May 1 – [[A One]], 70.\n== Reception ==\n* May 2 – [[B Two]], 71.\n';
  assert.deepEqual(brief(yearFacts(text, 1999)), ['memorial 05-01']);
});

const RELEASES = `
== Games released ==
{| class="wikitable"
! Month
! Day
! Title
! Platform
|-
| rowspan="2" | March
| 8
| ''[[Pikmin]]''
| GCN
|-
| 15
| ''[[Some Game (video game)|Some Game]]''
| Windows
|}
`;

test('yearFacts reads a release table: a release for each row with a month and a day, the platform kept in text', () => {
  const facts = yearFacts(RELEASES, 2001);
  assert.equal(facts.length, 2);
  assert.ok(facts.every((f) => f.kind === 'release' && f.year === 2001 && f.source === SOURCE));
  const pikmin = facts.find((f) => f.day === '03-08')!;
  assert.deepEqual(pikmin.names, ['Pikmin']);
  assert.match(pikmin.text, /GCN/);
  const other = facts.find((f) => f.day === '03-15')!;
  assert.deepEqual(other.names, ['Some Game (video game)']);
  assert.match(other.text, /Windows/);
});

const HARDWARE_INLINE = `
==Hardware releases==
{| class="wikitable"
! Month !! Day !! Console
|-
| rowspan="2" | January || 12 || [[Sega Saturn]]
|-
| 25 || [[PlayStation (console)|PlayStation]]
|-
| February || 3 || [[Dreamcast|Sega Dreamcast]]
|}
`;

test('yearFacts reads cells split by || on a line, with a rowspan month carried', () => {
  const facts = yearFacts(HARDWARE_INLINE, 2001);
  assert.equal(facts.length, 3);
  assert.ok(facts.every((f) => f.kind === 'hardware'));
  assert.deepEqual(facts.map((f) => f.day).sort(), ['01-12', '01-25', '02-03']);
  assert.deepEqual(facts.find((f) => f.day === '01-25')!.names, ['PlayStation (console)']);
  assert.deepEqual(facts.find((f) => f.day === '02-03')!.names, ['Dreamcast']);
});

test('yearFacts finds a table\'s columns by its header words, not by position', () => {
  const text = `
==Hardware releases==
{| class="wikitable"
! Console !! Day !! Month
|-
| [[Sega Saturn]] || 12 || January
|-
| [[Dreamcast|Sega Dreamcast]]
| 3
| rowspan="1" | February
|}

== Games released ==
{| class="wikitable"
! Platform !! Game !! Day !! Month
|-
| GCN || ''[[Pikmin]]'' || 8 || March
|}
`;
  const facts = yearFacts(text, 2001);
  assert.equal(facts.length, 3);
  const saturn = facts.find((f) => f.kind === 'hardware' && f.day === '01-12')!;
  assert.deepEqual(saturn.names, ['Sega Saturn']);
  assert.deepEqual(facts.find((f) => f.kind === 'hardware' && f.day === '02-03')!.names, ['Dreamcast']);
  const pikmin = facts.find((f) => f.kind === 'release')!;
  assert.equal(pikmin.day, '03-08');
  assert.deepEqual(pikmin.names, ['Pikmin']);
  assert.match(pikmin.text, /GCN/);
});

test('yearFacts reads the dash forms of a dated bullet: an en dash range, and an em dash or hyphen before the text', () => {
  const text = '== Events ==\n* March 3–5 – En dash range.\n* April 6 — Em dash.\n* May 7 - Hyphen.\n* June 8-9 - Hyphen range.\n';
  assert.deepEqual(brief(yearFacts(text, 2001)), ['event 03-03', 'event 04-06', 'event 05-07', 'event 06-08']);
});

test('[holds] yearFacts gives nothing for a line dated only by month, season or year, or for any other section', () => {
  const text = '== Events ==\n* June – month only.\n* Summer – season only.\n* 2001 – year only.\n== Trivia ==\n* June 3 – dated, but in no section read.\n';
  assert.deepEqual(yearFacts(text, 2001), []);
});

test('yearFacts leaves undated Business bullets out and keeps the dated ones', () => {
  const text = '== Business ==\n* Undated news.\n* April 2 – Dated news.\n';
  assert.deepEqual(brief(yearFacts(text, 2001)), ['business 04-02']);
});

// ---- wikidataFacts

const sparql = (...rows: [string, string, string][]) => ({
  head: { vars: ['x', 'xLabel', 'd'] },
  results: { bindings: rows.map(([q, label, d]) => ({
    x: { type: 'uri', value: `http://www.wikidata.org/entity/${q}` },
    xLabel: { type: 'literal', value: label },
    d: { type: 'literal', datatype: 'http://www.w3.org/2001/XMLSchema#dateTime', value: d },
  })) },
});

test('wikidataFacts makes a fact of each result: its label, its day and year, its item', () => {
  const facts = wikidataFacts(sparql(['Q8093', 'Nintendo', '1889-09-23T00:00:00Z'], ['Q1234', 'Shigeru Miyamoto', '1952-11-16T00:00:00Z']), 'business');
  assert.equal(facts.length, 2);
  const n = facts.find((f) => f.names[0] === 'Nintendo')!;
  assert.equal(n.day, '09-23');
  assert.equal(n.year, 1889);
  assert.equal(n.kind, 'business');
  assert.deepEqual(n.names, ['Nintendo']);
  assert.equal(n.source, 'Wikidata: Q8093');
  const m = facts.find((f) => f.names[0] === 'Shigeru Miyamoto')!;
  assert.equal(m.source, 'Wikidata: Q1234');
});

test('wikidataFacts takes the kind it is asked for', () => {
  const facts = wikidataFacts(sparql(['Q1', 'Some Person', '1960-01-02T00:00:00Z']), 'birthday');
  assert.equal(facts.length, 1);
  assert.equal(facts[0]!.kind, 'birthday');
  assert.equal(facts[0]!.day, '01-02');
});

test('wikidataFacts keeps no result whose label is only a Q id', () => {
  const facts = wikidataFacts(sparql(['Q5', 'Q99999', '1970-05-05T00:00:00Z'], ['Q6', 'Real Name', '1970-05-06T00:00:00Z']), 'birthday');
  assert.deepEqual(facts.map((f) => f.names[0]), ['Real Name']);
});

// ---- firstReleases

const fact = (kind: string, day: string, year: number, name: string) => ({ day, year, kind, names: [name], text: `${name} ${year}`, source: SOURCE });

test('firstReleases keeps, for each release name, only its earliest dated fact', () => {
  const kept = firstReleases([
    fact('release', '05-01', 1999, 'Game A'),
    fact('release', '03-01', 1998, 'Game A'),
    fact('release', '12-31', 1998, 'Game A'),
    fact('release', '01-01', 2000, 'Game B'),
  ]);
  assert.deepEqual(kept.map((f) => `${f.names[0]} ${f.year}-${f.day}`).sort(), ['Game A 1998-03-01', 'Game B 2000-01-01']);
});

test('firstReleases picks the earlier day when a name has two releases in one year', () => {
  const kept = firstReleases([fact('release', '09-09', 2001, 'Game C'), fact('release', '02-02', 2001, 'Game C')]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0]!.day, '02-02');
});

test('firstReleases passes the other kinds as they are, even with a release\'s name', () => {
  const others = [fact('event', '01-01', 2001, 'Game A'), fact('event', '01-02', 2002, 'Game A'), fact('hardware', '04-04', 2003, 'Game A'), fact('birthday', '05-05', 1960, 'Someone')];
  const kept = firstReleases([fact('release', '05-01', 1999, 'Game A'), ...others]);
  assert.equal(kept.length, 5);
  for (const o of others) assert.ok(kept.some((k) => k.kind === o.kind && k.day === o.day && k.year === o.year));
});

// ---- longestSharedRun

test('longestSharedRun counts the words of the longest run both share', () => {
  assert.equal(longestSharedRun('Sony acquires Naughty Dog.', 'Naughty Dog is acquired by Sony'), 2);
});

test('longestSharedRun compares words lower-cased with punctuation stripped', () => {
  assert.equal(longestSharedRun('Hello, World!', 'hello world'), 2);
  assert.equal(longestSharedRun('It\'s a Sega, game.', 'a SEGA game'), 3);
});

test('longestSharedRun needs the words to run on, in both', () => {
  assert.equal(longestSharedRun('a b c d', 'x b c y d'), 2);
  assert.equal(longestSharedRun('one two three four', 'one two three four'), 4);
});
