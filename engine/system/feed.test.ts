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

const within = (ms: number, run: () => void) => {
  const started = performance.now();
  run();
  const took = performance.now() - started;
  assert.ok(took < ms, `took ${took} ms`);
};

test('feedItems: many CDATA openers with no close are read in linear time, in a link and in a title', () => {
  const opens = '<![CDATA['.repeat(60000);
  within(1000, () => assert.equal(feedItems(`<item><title>T</title><link>${opens}</link></item>`, 5)[0]!.link, null));
  within(1000, () => assert.deepEqual(feedTitles(`<item><title>${opens}</title></item>`, 5).length, 1));
});

test('feedItems: CDATA is unwrapped section by section, escaping & and < inside it, and an unclosed opener stays text', () => {
  const t = (inner: string) => feedTitles(`<item><title>${inner}</title></item>`, 5)[0];
  assert.equal(t('<![CDATA[a & b < c]]>'), 'a & b < c');
  assert.equal(t('x <![CDATA[<i>1</i>]]> y <![CDATA[2 &amp; 3]]> z'), 'x <i>1</i> y 2 &amp; 3 z');
  assert.equal(t('<![CDATA[one]]> then <![CDATA[open'), 'one then <![CDATA[open');
  assert.equal(t('<![CDATA[<![CDATA[x]]>'), '<![CDATA[x');
});

test('feedItems: <link> opens with no close cost no more than the item\'s length', () => {
  within(1000, () => assert.equal(feedItems(`<item><title>T</title>${'<link>'.repeat(60000)}</item>`, 5)[0]!.link, null));
});

test('feedItems: link forms, Atom with no rel, rel with stray case and space, self-closing, and & in CDATA', () => {
  const A = 'https://a.example';
  const one = (xml: string) => feedItems(xml, 5)[0]!.link;
  assert.equal(one(`<entry><title>T</title><link href="${A}/n"/></entry>`), `${A}/n`);
  assert.equal(one(`<entry><title>T</title><link rel=" Alternate " href="${A}/r"/></entry>`), `${A}/r`);
  assert.equal(one(`<item><title>T</title><link/><link>${A}/2</link></item>`), `${A}/2`);
  assert.equal(one(`<item><title>T</title><link><![CDATA[${A}/?a=1&b=2]]></link></item>`), `${A}/?a=1&b=2`);
  assert.equal(one(`<item><title>T</title><link><![CDATA[${A}/?a=1&amp;b=2]]></link></item>`), `${A}/?a=1&amp;b=2`);
});

test('feedItems: an attribute is read only where it is an attribute, never out of another one\'s value', () => {
  const A = 'https://a.example';
  const one = (xml: string) => feedItems(xml, 5)[0]!.link;
  assert.equal(one(`<entry><title>T</title><link title=" rel='alternate'" rel="self" href="${A}/feed"/></entry>`), null);
  assert.equal(one(`<entry><title>T</title><link title=" href='${A}/x'" rel="self"/></entry>`), null);
  assert.equal(one(`<item><title>T</title><link title=" href='${A}/x'">${A}/text</link></item>`), `${A}/text`);
  assert.equal(one(`<entry><title>T</title><link HREF='${A}/q' rel=alternate /></entry>`), `${A}/q`);
  assert.equal(one(`<entry><title>T</title><link href="${A}/1" href="${A}/2"/></entry>`), `${A}/1`);
  // An href with no value is still the element's href: the element is in the Atom form and holds no address, so its
  // text is not read in its place.
  assert.equal(one(`<item><title>T</title><link href>${A}/t</link></item>`), null);
  // A stray `=` starts no attribute and takes no value, a name with no value takes none from the next attribute,
  // spaces may stand around the `=`, and a bare value may end the tag.
  assert.equal(one(`<entry><title>T</title><link = href="${A}/e"/></entry>`), `${A}/e`);
  assert.equal(one(`<entry><title>T</title><link download href="${A}/v"/></entry>`), `${A}/v`);
  assert.equal(one(`<entry><title>T</title><link href = "${A}/s"/></entry>`), `${A}/s`);
  assert.equal(one(`<entry><title>T</title><link href=${A}/b></entry>`), `${A}/b`);
});

test('feedItems: a huge tag is read in linear time', () => {
  within(1000, () => feedItems(`<item><title>T</title><link${' '.repeat(1000000)}></link></item>`, 5));
  within(1000, () => feedItems(`<item><title>T</title><link${' a=""'.repeat(200000)}></link></item>`, 5));
  within(1000, () => feedItems(`<item><title>T</title><link${' ='.repeat(200000)}></link></item>`, 5));
});
