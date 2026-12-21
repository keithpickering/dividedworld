// The feed reader keeps an item's link (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 1; boundary engine/system/feed.ts):
// `feedLink` says whether an address is one a post may carry, `feedItems` gives each item's title with its link, and `feedTitles`
// stays the titles of those items. The reader is pure; nothing here fetches anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEED_LINK_MOST, feedItems, feedLink, feedTitles } from './feed.ts';

const A = 'https://a.example';
const link = (url: string) => `<item><title>A</title><link>${url}</link></item>`;
const linkOf = (xml: string) => {
  const items = feedItems(xml, 5);
  assert.equal(items.length, 1, JSON.stringify(items));
  return items[0]!.link;
};

test('FEED_LINK_MOST is 400', () => {
  assert.equal(FEED_LINK_MOST, 400);
});

test('feedLink: the Spec\'s table', () => {
  assert.equal(feedLink('https://example.com/a?b=1&c=2'), 'https://example.com/a?b=1&c=2');
  assert.equal(feedLink('  https://example.com/a  '), 'https://example.com/a');
  assert.equal(feedLink('http://example.com'), 'http://example.com');
  assert.equal(feedLink('ftp://example.com/a'), null);
  assert.equal(feedLink('javascript:alert(1)'), null);
  assert.equal(feedLink('/relative/path'), null);
  assert.equal(feedLink('https://example.com/a b'), null);
  assert.equal(feedLink('https://example.com/[url]'), null);
  assert.equal(feedLink('https://example.com/a.'), null);
  assert.equal(feedLink('https://'), null);
  assert.equal(feedLink('https://example.com/' + 'x'.repeat(400)), null);
  assert.equal(feedLink(''), null);
});

test('feedLink: the scheme is http or https, in lower case, and the host is not empty', () => {
  assert.equal(feedLink('http://example.com/a'), 'http://example.com/a');
  assert.equal(feedLink('https://example.com/a'), 'https://example.com/a');
  assert.equal(feedLink('HTTPS://example.com/a'), null);
  assert.equal(feedLink('Http://example.com/a'), null);
  assert.equal(feedLink('//example.com/a'), null);
  assert.equal(feedLink('example.com/a'), null);
  assert.equal(feedLink('data:text/html,hello'), null);
  assert.equal(feedLink('http://'), null);
  assert.equal(feedLink('   '), null);
});

test('feedLink: at most FEED_LINK_MOST characters, counted once trimmed', () => {
  const at = 'https://example.com/' + 'x'.repeat(FEED_LINK_MOST - 'https://example.com/'.length);
  assert.equal(at.length, FEED_LINK_MOST);
  assert.equal(feedLink(at), at);
  assert.equal(feedLink(`  ${at}\n`), at);
  assert.equal(feedLink(at + 'x'), null);
});

test('feedLink: no whitespace, no control character, and none of [ ] < > " \\ or a backtick', () => {
  for (const bad of [
    'https://example.com/a\tb', 'https://example.com/a\nb', 'https://example.com/a\r\nb', 'https://example.com/a\u00a0b', 'https://example.com/a\u2003b',
    'https://example.com/a\u0000b', 'https://example.com/a\u0007b', 'https://example.com/a\u001fb', 'https://example.com/a\u007fb',
    'https://example.com/a[b', 'https://example.com/a]b', 'https://example.com/a<b', 'https://example.com/a>b', 'https://example.com/a"b',
    'https://example.com/a\\b', 'https://example.com/a`b', 'https://example.com/<script>', 'https://example.com/a?b=[1]',
  ]) assert.equal(feedLink(bad), null, JSON.stringify(bad));
  // What is left of the characters that are allowed.
  for (const good of ['https://example.com/a-b_c~d', 'https://example.com/a%20b', 'https://example.com/a#frag', 'https://example.com:8080/a', 'https://example.com/a*b', 'https://example.com/a$&b', 'https://example.com/a|b'])
    assert.equal(feedLink(good), good, good);
});

test('feedLink: an address the board would link only a part of is no link', () => {
  // Written after "Source: " the board's parser stops before a trailing . , ! ? ; : or a ) with no ( before it, and links no address with a user name in it.
  for (const partial of ['https://example.com/a.', 'https://example.com/a)', 'https://example.com/a,', 'https://example.com/a!', 'https://example.com/a?', 'https://example.com/a;', 'https://example.com/a:', 'https://example.com/(a))', 'https://user@example.com/a'])
    assert.equal(feedLink(partial), null, partial);
  // A bracket pair inside is the address's own.
  assert.equal(feedLink('https://example.com/a(b)'), 'https://example.com/a(b)');
  assert.equal(feedLink('https://example.com/a(b)c'), 'https://example.com/a(b)c');
  assert.equal(feedLink('https://example.com/a/'), 'https://example.com/a/');
});

test('feedItems: an RSS item\'s link is its <link> text', () => {
  assert.deepEqual(feedItems('<item><title>A</title><link>https://a.example/1</link></item>', 5), [{ title: 'A', link: 'https://a.example/1' }]);
  assert.deepEqual(feedItems(`<rss><channel><item><link>${A}/2</link><title>B</title></item></channel></rss>`, 5), [{ title: 'B', link: `${A}/2` }]);
});

test('feedItems: a CDATA link is unwrapped and an escaped one is decoded', () => {
  assert.equal(linkOf('<item><title>A</title><link><![CDATA[https://a.example/1?x=1&y=2]]></link></item>'), 'https://a.example/1?x=1&y=2');
  assert.equal(linkOf('<item><title>A</title><link>https://a.example/1?x=1&amp;y=2</link></item>'), 'https://a.example/1?x=1&y=2');
  assert.equal(linkOf('<item><title>A</title><link>https://a.example/1?x=1&#38;y=2</link></item>'), 'https://a.example/1?x=1&y=2');
  // What decodes to a character a link may not hold is no link.
  assert.equal(linkOf('<item><title>A</title><link>https://a.example/a&lt;b</link></item>'), null);
  assert.equal(linkOf('<item><title>A</title><link>https://a.example/a&#91;b</link></item>'), null);
});

test('feedItems: the spaces and lines around an RSS link are not part of it', () => {
  assert.equal(linkOf(`<item><title>A</title><link>\n   ${A}/1\n  </link></item>`), `${A}/1`);
  assert.equal(linkOf(`<item><title>A</title><link><![CDATA[ ${A}/1 ]]></link></item>`), `${A}/1`);
});

test('feedItems: the RSS link is the first <link> that has text', () => {
  assert.equal(linkOf(`<item><title>A</title><link></link><link>${A}/2</link></item>`), `${A}/2`);
  assert.equal(linkOf(`<item><title>A</title><link>${A}/1</link><link>${A}/2</link></item>`), `${A}/1`);
});

test('feedItems: an Atom entry\'s link is the href of its first <link> with no rel or rel alternate; any other rel is passed over', () => {
  assert.equal(linkOf(`<entry><title>A</title><link rel="self" href="${A}/feed"/><link href="${A}/1"/></entry>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link rel="alternate" type="text/html" href="${A}/1"/></entry>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link href="${A}/1" rel="alternate"/></entry>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link rel="enclosure" href="${A}/file.mp3"/><link rel="alternate" href="${A}/1"/></entry>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link rel="enclosure" href="${A}/file.mp3"/><link rel="replies" href="${A}/r"/><link href="${A}/1"></link></entry>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link href="${A}/1"/><link href="${A}/2"/></entry>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link rel="self" href="${A}/feed"/></entry>`), null);
  assert.equal(linkOf(`<entry><title>A</title><link rel="enclosure" href="${A}/file.mp3"/></entry>`), null);
});

test('feedItems: a <link> is read in either form whichever element holds it, and the first one feedLink accepts is the item\'s link', () => {
  assert.equal(linkOf(`<item><title>A</title><link href="${A}/1"/></item>`), `${A}/1`);
  assert.equal(linkOf(`<entry><title>A</title><link>${A}/1</link></entry>`), `${A}/1`);
  assert.equal(linkOf(`<item><title>A</title><link>javascript:alert(1)</link><link>${A}/2</link></item>`), `${A}/2`);
  assert.equal(linkOf(`<entry><title>A</title><link href="javascript:alert(1)"/><link href="${A}/2"/></entry>`), `${A}/2`);
  assert.equal(linkOf(`<item><title>A</title><link>https://a.example/a b</link><link href="${A}/2"/><link>${A}/3</link></item>`), `${A}/2`);
  assert.equal(linkOf(`<item><title>A</title><link href="${A}/h"/><link>${A}/t</link></item>`), `${A}/h`);
  assert.equal(linkOf(`<item><title>A</title><link>${A}/t</link><link href="${A}/h"/></item>`), `${A}/t`);
  assert.equal(linkOf(`<entry><title>A</title><link rel="self" href="${A}/s"/><link>${A}/t</link></entry>`), `${A}/t`);
  assert.equal(linkOf(`<item><title>A</title><link>javascript:alert(1)</link><link>ftp://a.example/2</link></item>`), null);
});

test('feedItems: an Atom href has its entities decoded, and is held to feedLink', () => {
  assert.equal(linkOf(`<entry><title>A</title><link href="${A}/1?x=1&amp;y=2"/></entry>`), `${A}/1?x=1&y=2`);
  assert.equal(linkOf('<entry><title>A</title><link href="javascript:alert(1)"/></entry>'), null);
  assert.equal(linkOf(`<entry><title>A</title><link href="${A}/a b"/></entry>`), null);
});

test('feedItems: an item with no usable link has link null, and nothing is invented for it', () => {
  assert.equal(linkOf(`<item><title>Control</title><link>${A}/ok</link></item>`), `${A}/ok`, 'a usable link is kept');
  assert.deepEqual(feedItems('<item><title>A</title></item>', 5), [{ title: 'A', link: null }]);
  assert.equal(linkOf('<item><title>A</title><link>javascript:alert(1)</link></item>'), null);
  assert.equal(linkOf('<item><title>A</title><link>ftp://a.example/1</link></item>'), null);
  assert.equal(linkOf('<item><title>A</title><link>/relative</link></item>'), null);
  assert.equal(linkOf('<item><title>A</title><link>https://a.example/a b</link></item>'), null);
  assert.equal(linkOf('<item><title>A</title><link>https://a.example/a.</link></item>'), null);
  assert.equal(linkOf(`<item><title>A</title><link>${A}/${'x'.repeat(400)}</link></item>`), null);
  assert.equal(linkOf('<item><title>A</title><link></link></item>'), null);
  assert.equal(linkOf('<item><title>A</title><link/></item>'), null);
  assert.equal(linkOf('<entry><title>A</title><link/></entry>'), null);
  assert.equal(linkOf('<entry><title>A</title><link rel="alternate"/></entry>'), null);
});

test('feedItems: a link in the item\'s title or description is no link of the item', () => {
  assert.equal(linkOf(`<item><title>A ${A}/1</title><description>${A}/2</description></item>`), null);
  assert.equal(linkOf(`<item><title>A</title><description>${A}/2</description><link>${A}/3</link></item>`), `${A}/3`);
});

test('feedItems: an item with no title, or an empty one, is skipped whatever its link; its link stays beside its own title', () => {
  assert.deepEqual(feedItems(`<item><link>${A}/1</link></item>`, 5), []);
  assert.deepEqual(feedItems(`<item><title>  </title><link>${A}/1</link></item>`, 5), []);
  assert.deepEqual(feedItems(`<entry><link href="${A}/1"/></entry>`, 5), []);
  assert.deepEqual(feedItems(`<item><link>${A}/1</link></item><item><title>Second</title><link>${A}/2</link></item>`, 5), [{ title: 'Second', link: `${A}/2` }]);
});

test('feedItems: each item has its own link; a link is never taken from a neighbor', () => {
  const xml = `<rss><channel>
    <item><title>One</title><link>${A}/1</link></item>
    <item><title>Two</title></item>
    <item><title>Three</title><link>${A}/3</link></item>
    <item><title>Four</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;
  assert.deepEqual(feedItems(xml, 10), [
    { title: 'One', link: `${A}/1` }, { title: 'Two', link: null }, { title: 'Three', link: `${A}/3` }, { title: 'Four', link: null },
  ]);
  const atom = `<feed><entry><title>One</title><link href="${A}/1"/></entry><entry><title>Two</title></entry><entry><title>Three</title><link href="${A}/3"/></entry></feed>`;
  assert.deepEqual(feedItems(atom, 10), [{ title: 'One', link: `${A}/1` }, { title: 'Two', link: null }, { title: 'Three', link: `${A}/3` }]);
});

test('feedItems: items and entries come in document order, under the same limit and the same most as the titles', () => {
  const xml = `<rss><item><title>One</title><link>${A}/1</link></item><item><link>${A}/x</link></item><entry><title>Two</title><link href="${A}/2"/></entry><item><title>Three is a long title</title><link>${A}/3</link></item><item><title>Four</title><link>${A}/4</link></item></rss>`;
  assert.deepEqual(feedItems(xml, 3), [{ title: 'One', link: `${A}/1` }, { title: 'Two', link: `${A}/2` }, { title: 'Three is a long title', link: `${A}/3` }]);
  assert.deepEqual(feedItems(xml, 10).map((i) => i.title), ['One', 'Two', 'Three is a long title', 'Four']);
  assert.deepEqual(feedItems(xml, 0), []);
  // `most` cuts a title, never a link.
  assert.deepEqual(feedItems(xml, 3, 5), [{ title: 'One', link: `${A}/1` }, { title: 'Two', link: `${A}/2` }, { title: 'Three', link: `${A}/3` }]);
});

test('feedItems: the scan stays linear: a feed of many items with no link, and of unclosed <link tags, costs no more than its length', () => {
  const last = `<item><title>Last</title><link>${A}/last</link></item>`;
  const many = `<rss>${'<item><title>T</title></item>'.repeat(20_000)}${last}</rss>`;
  let t = Date.now();
  const a = feedItems(many, 30_000);
  assert.ok(Date.now() - t < 4000, `20,000 items took ${Date.now() - t} ms`);
  assert.equal(a.length, 20_001);
  assert.equal(a.at(-1)!.link, `${A}/last`, 'the last item\'s link was found');
  assert.equal(a[0]!.link, null);
  const unclosed = `<rss><item><title>Open</title>${'<link '.repeat(40_000)}</item>${last}</rss>`;
  t = Date.now();
  const b = feedItems(unclosed, 10);
  assert.ok(Date.now() - t < 4000, `40,000 unclosed <link tags took ${Date.now() - t} ms`);
  assert.deepEqual(b.map((i) => i.title), ['Open', 'Last']);
  assert.equal(b[0]!.link, null);
  assert.equal(b[1]!.link, `${A}/last`, 'the item after the unclosed tags still has its link');
  const hrefs = `<rss><item><title>Open</title>${'<link href="'.repeat(30_000)}</item>${last}</rss>`;
  t = Date.now();
  const c = feedItems(hrefs, 10);
  assert.ok(Date.now() - t < 4000, `30,000 unclosed hrefs took ${Date.now() - t} ms`);
  assert.equal(c.at(-1)!.link, `${A}/last`);
});

test('[holds] feedTitles is the titles of feedItems, for every input', () => {
  const inputs = [
    '',
    'no feed here',
    '<item><title>A</title><link>https://a.example/1</link></item>',
    '<rss><item><link>https://a.example/x</link></item><item><title> Spaced   out </title></item><entry><title><![CDATA[Fancy & <b>bold</b>]]></title><link href="https://a.example/2"/></entry></rss>',
    `<rss>${Array.from({ length: 12 }, (_, i) => `<item><title>Item ${i} ${'x'.repeat(i * 30)}</title><link>https://a.example/${i}</link></item>`).join('')}</rss>`,
    '<item><title>Unclosed',
    '<item><title>A</title><link>https://a.example/1</link>',
    '<entry><title>Atom</title><link rel="self" href="https://a.example/s"/></entry><entry><title>&amp; &lt;tag&gt;</title></entry>',
  ];
  for (const xml of inputs) {
    for (const [limit, most] of [[0, 200], [1, 200], [5, 10], [30, 200], [3, 1]] as const) {
      assert.deepEqual(feedTitles(xml, limit, most), feedItems(xml, limit, most).map((i) => i.title), `${limit} ${most} ${xml.slice(0, 40)}`);
    }
    assert.deepEqual(feedTitles(xml, 7), feedItems(xml, 7).map((i) => i.title));
  }
});
