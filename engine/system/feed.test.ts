import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEED_LINK_MOST, feedItems, feedLink, feedTitles } from './feed.ts';

test('RSS item titles are read, CDATA unwrapped, entities decoded, markup dropped, and the channel\'s own title left out', () => {
  const xml = `<rss><channel><title>The Site</title>
    <item><title>Plain &amp; simple</title><link>https://x</link><description>never read</description></item>
    <item><title><![CDATA[Cdata <b>stays</b> literal &amp; raw]]></title></item>
    <item><title>Num &#233;ric &#x41; &bogus; <i>tag</i></title></item>
    <item><link>no title</link></item>
    <item><title>   </title></item></channel></rss>`;
  assert.deepEqual(feedTitles(xml, 10), ['Plain & simple', 'Cdata <b>stays</b> literal &amp; raw', 'Num éric A &bogus; tag']);
});

test('Atom entries are read, the list and each title are capped, and a title that is not text is nothing', () => {
  const xml = `<feed><title>Feed</title>${Array.from({ length: 5 }, (_, i) => `<entry><title type="html">Entry ${i} ${'x'.repeat(300)}</title></entry>`).join('')}</feed>`;
  const titles = feedTitles(xml, 3, 20);
  assert.equal(titles.length, 3);
  assert.ok(titles.every((t) => t.length === 20));
  assert.deepEqual(feedTitles('not xml at all', 5), []);
  assert.deepEqual(feedTitles('<item><title>&#0;&#xD800;</title></item>', 5), []);
});

test('a feed of unclosed tags is read in linear time and yields nothing', () => {
  const xml = '<item>'.repeat(60000);
  const started = performance.now();
  assert.deepEqual(feedTitles(xml, 10), []);
  assert.ok(performance.now() - started < 200, `took ${performance.now() - started} ms`);
});

test('an item of unclosed titles is read in linear time too', () => {
  const xml = `<item>${'<title>'.repeat(60000)}</item>`;
  const started = performance.now();
  assert.deepEqual(feedTitles(xml, 10), []);
  assert.ok(performance.now() - started < 200);
});

test('many items without a title, or with an unclosed one, are read in linear time', () => {
  for (const xml of ['<item></item>'.repeat(30000), '<item><title>x</item>'.repeat(19000), `${'<item></item>'.repeat(29000)}<item><title>Last</title></item>`]) {
    const started = performance.now();
    const titles = feedTitles(xml, 10);
    const took = performance.now() - started;
    assert.deepEqual(titles, xml.endsWith('<title>Last</title></item>') ? ['Last'] : []);
    assert.ok(took < 200, `took ${took} ms`);
  }
});

test('feedLink: accepts http and https addresses, refuses the rest', () => {
  assert.equal(FEED_LINK_MOST, 400);
  assert.equal(feedLink('https://example.com/a?b=1&c=2'), 'https://example.com/a?b=1&c=2');
  assert.equal(feedLink('  https://example.com/a  '), 'https://example.com/a');
  assert.equal(feedLink('http://example.com'), 'http://example.com');
  for (const bad of ['ftp://example.com/a', 'javascript:alert(1)', '/relative/path', 'https://example.com/a b', 'https://example.com/[url]', 'https://example.com/a.', 'https://', '', 'https://example.com/' + 'x'.repeat(400)])
    assert.equal(feedLink(bad), null, bad);
});

test('feedItems: RSS text, CDATA, Atom href with rel, and the first acceptable link wins', () => {
  const A = 'https://a.example';
  const one = (xml: string) => feedItems(xml, 5)[0]!.link;
  assert.equal(one(`<item><title>T</title><link>${A}/1?x=1&amp;y=2</link></item>`), `${A}/1?x=1&y=2`);
  assert.equal(one(`<item><title>T</title><link><![CDATA[ ${A}/c ]]></link></item>`), `${A}/c`);
  assert.equal(one(`<entry><title>T</title><link rel="self" href="${A}/s"/><link rel="alternate" href="${A}/h&amp;q"/></entry>`), `${A}/h&q`);
  assert.equal(one(`<entry><title>T</title><link rel="enclosure" href="${A}/s"/></entry>`), null);
  assert.equal(one(`<item><title>T</title><link>javascript:alert(1)</link><link>${A}/2</link></item>`), `${A}/2`);
  assert.equal(one(`<item><title>T</title><linkfoo>${A}/x</linkfoo></item>`), null);
  assert.equal(one('<item><title>T</title></item>'), null);
  assert.deepEqual(feedItems(`<item><link>${A}/1</link></item>`, 5), []);
});

test('feedTitles equals the titles of feedItems', () => {
  const xml = '<item><title>A</title><link>https://a.example/1</link></item><entry><title>B</title></entry><item><link>x</link></item>';
  assert.deepEqual(feedTitles(xml, 5), feedItems(xml, 5).map((i) => i.title));
  assert.deepEqual(feedTitles(xml, 1, 0), feedItems(xml, 1, 0).map((i) => i.title));
});

test('feedItems: unclosed <link tags are read in linear time', () => {
  const xml = `<item><title>T</title>${'<link '.repeat(40000)}</item><item><title>U</title><link>https://a.example/u</link></item>`;
  const started = performance.now();
  const items = feedItems(xml, 5);
  assert.ok(performance.now() - started < 1000, `took ${performance.now() - started} ms`);
  assert.deepEqual(items.map((i) => i.link), [null, 'https://a.example/u']);
});
