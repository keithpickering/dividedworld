/**
 * Item titles, each with its link, out of a feed (system design, section 4): plain code reads outside material, no
 * model searches the web. An RSS 2.0 `<item><title>` or an Atom `<entry><title>` is read with a few patterns, not a
 * parser, because a feed is somebody else's markup and the meeting wants nothing from it but a title and where it came
 * from: a link is kept now (an RSS `<link>`'s text or an Atom `<link>`'s `href`, the first one `feedLink` accepts), but
 * it is never followed or fetched, no description is kept, and no markup is passed on. CDATA is unwrapped, the five XML
 * entities and numeric references are decoded, tags inside a title are dropped, whitespace is collapsed, and each title
 * is cut to `most` characters. At most `limit` items come back; an empty title is skipped, whatever its link.
 *
 * Pure: it reads its arguments and nothing else.
 */

import { parse } from '../bbcode/parse.ts';

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] === '#') {
        const code = name[1]!.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    });
}

/** The next `<name` at or after `from` whose name ends there (a space, `>` or `/` follows), or -1. */
function nextOpen(low: string, name: string, from: number): number {
  for (let i = low.indexOf(`<${name}`, from); i !== -1; i = low.indexOf(`<${name}`, i + 1)) {
    if (/[\s>/]/.test(low[i + name.length + 1] ?? '')) return i;
  }
  return -1;
}

/** The index of the `</name\s*>` at or after `from`, and the index just past it; null when there is none. */
function nextClose(low: string, name: string, from: number): [number, number] | null {
  for (let i = low.indexOf(`</${name}`, from); i !== -1; i = low.indexOf(`</${name}`, i + 1)) {
    let j = i + name.length + 2;
    while (j < low.length && /\s/.test(low[j]!)) j++;
    if (low[j] === '>') return [i, j + 1];
  }
  return null;
}

/**
 * The text of the first `<title>` between `from` and `to`, or null. The search runs on the item's own slice, never past
 * `to`: an indexOf over the whole document from inside every item is quadratic in the number of items, so a feed of
 * many title-less items would cost seconds.
 */
function innerTitle(low: string, xml: string, from: number, to: number): string | null {
  const seg = low.slice(from, to);
  const open = nextOpen(seg, 'title', 0);
  if (open === -1) return null;
  const end = seg.indexOf('>', open);
  if (end === -1) return null;
  const close = nextClose(seg, 'title', end + 1);
  return close ? xml.slice(from + end + 1, from + close[0]) : null;
}

/** The most characters a kept link may have. */
export const FEED_LINK_MOST = 400;

/**
 * `raw`, trimmed, when it is an address a post may carry as it stands, else null: at most `FEED_LINK_MOST` characters,
 * `http://` or `https://` with a host, no whitespace, control character or `[ ] < > " \` or backtick, and written after
 * "Source: " the board's parser links all of it and nothing but it (so an address it would link only a part of is none).
 */
export function feedLink(raw: string): string | null {
  const link = raw.trim();
  if (link.length > FEED_LINK_MOST || !/^https?:\/\//.test(link)) return null;
  if (/[\s\u0000-\u001f\u007f[\]<>"\\`]/.test(link)) return null;
  try {
    if (new URL(link).host === '') return null;
  } catch {
    return null;
  }
  const links = parse(`Source: ${link}`).filter((n) => n.type === 'autolink');
  const only = links[0];
  return links.length === 1 && only?.type === 'autolink' && only.text === link ? link : null;
}

/**
 * `text` with each `<![CDATA[ … ]]>` section replaced by its contents, `&` and `<` escaped so that decoding gives them
 * back as written. An indexOf walk, not a pattern: an opener with no `]]>` after it has none for any later opener
 * either, so the walk stops there and many openers cost no more than the text's length.
 */
function unwrapCdata(text: string): string {
  const parts: string[] = [];
  let at = 0;
  for (;;) {
    const open = text.indexOf('<![CDATA[', at);
    if (open === -1) break;
    const close = text.indexOf(']]>', open + 9);
    if (close === -1) break;
    parts.push(text.slice(at, open), text.slice(open + 9, close).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
    at = close + 3;
  }
  parts.push(text.slice(at));
  return parts.join('');
}

/**
 * `text` with each `<` through the next `>` replaced by a space. A walk, not `/<[^>]*>/g`: a `<` with no `>` after it has
 * none for any later `<` either, so the walk stops there, where the pattern would rescan to the end from every one.
 */
function dropTags(text: string): string {
  const parts: string[] = [];
  let at = 0;
  for (;;) {
    const open = text.indexOf('<', at);
    if (open === -1) break;
    const close = text.indexOf('>', open + 1);
    if (close === -1) break;
    parts.push(text.slice(at, open), ' ');
    at = close + 1;
  }
  parts.push(text.slice(at));
  return parts.join('');
}

/**
 * The value of attribute `name` in the tag text `tag`, or null: the first real occurrence, read by walking the tag's
 * attributes in order (a name, then an optional `=` and a quoted or bare value), so a quoted value that happens to hold
 * `rel='alternate'` is a value and never an attribute. Each step moves forward, so the cost is the tag's length.
 */
function attr(tag: string, name: string): string | null {
  const space = (c: string | undefined) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';
  const n = tag.length;
  let i = 1;
  while (i < n && !space(tag[i]) && tag[i] !== '/') i++; // the element's own name
  while (i < n) {
    while (i < n && (space(tag[i]) || tag[i] === '/')) i++;
    const start = i;
    while (i < n && !space(tag[i]) && tag[i] !== '=' && tag[i] !== '/') i++;
    const key = tag.slice(start, i).toLowerCase();
    if (i === start) {
      i++; // a stray character that starts no name: step over it
      continue;
    }
    while (i < n && space(tag[i])) i++;
    let value: string | null = null;
    if (tag[i] === '=') {
      i++;
      while (i < n && space(tag[i])) i++;
      const quote = tag[i];
      if (quote === '"' || quote === "'") {
        const close = tag.indexOf(quote, i + 1);
        if (close === -1) return null; // an unterminated value runs to the end of the tag, so nothing follows it
        value = tag.slice(i + 1, close);
        i = close + 1;
      } else {
        const from = i;
        while (i < n && !space(tag[i])) i++;
        value = tag.slice(from, i);
      }
    }
    if (key === name) return value ?? '';
  }
  return null;
}

/**
 * The first `<link>` between `from` and `to` whose address `feedLink` accepts, or null. Like `innerTitle` it searches the
 * item's own slice only, and each tag is passed once: the next search starts after the tag just read, and a `<link>` with
 * no close ends the search for text, so unclosed tags cost no more than the slice's length.
 */
function innerLink(low: string, xml: string, from: number, to: number): string | null {
  const seg = low.slice(from, to);
  let pos = 0;
  let closes = true;
  for (;;) {
    const open = nextOpen(seg, 'link', pos);
    if (open === -1) return null;
    const end = seg.indexOf('>', open);
    if (end === -1) return null;
    const tag = xml.slice(from + open, from + end);
    pos = end + 1;
    let candidate: string | null = null;
    const href = attr(tag, 'href');
    if (href !== null) {
      const rel = attr(tag, 'rel');
      if (rel === null || rel.trim().toLowerCase() === 'alternate') candidate = decode(href);
    } else if (!tag.endsWith('/') && closes) {
      const close = nextClose(seg, 'link', pos);
      if (!close) closes = false;
      else {
        candidate = decode(unwrapCdata(xml.slice(from + pos, from + close[0])));
        pos = close[1];
      }
    }
    const link = candidate === null ? null : feedLink(candidate);
    if (link !== null) return link;
  }
}

export interface FeedItem {
  readonly title: string;
  readonly link: string | null;
}

export function feedItems(xml: string, limit: number, most = 200): FeedItem[] {
  const out: FeedItem[] = [];
  // A linear scan, not a pattern: a feed of unclosed tags must not cost more than its length. Names are matched on an
  // ASCII-lowered copy, which keeps every index the same.
  const low = xml.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const names = ['item', 'entry'] as const;
  const next: number[] = [-2, -2];
  let pos = 0;
  while (out.length < limit) {
    // The next opening tag of either name, in document order; each name's position is looked for again only once passed.
    let which = -1;
    for (let k = 0; k < 2; k++) {
      if (next[k]! !== -1 && next[k]! < pos) next[k] = nextOpen(low, names[k]!, pos);
      if (next[k]! === -2) next[k] = nextOpen(low, names[k]!, pos);
      if (next[k]! !== -1 && (which === -1 || next[k]! < next[which]!)) which = k;
    }
    if (which === -1) break;
    const name = names[which]!;
    const open = next[which]!;
    const tagEnd = low.indexOf('>', open);
    if (tagEnd === -1) break;
    const close = nextClose(low, name, tagEnd + 1);
    // An opening tag with no close after it has no close for any later one of its name either.
    if (!close) break;
    pos = close[1];
    // A title is the first <title> inside the item or entry.
    const t = innerTitle(low, xml, tagEnd + 1, close[0]);
    if (t === null) continue;
    const inner = unwrapCdata(t);
    const title = decode(dropTags(inner)).replace(/\s+/g, ' ').trim();
    if (title !== '') out.push({ title: title.length > most ? title.slice(0, most) : title, link: innerLink(low, xml, tagEnd + 1, close[0]) });
  }
  return out;
}

export function feedTitles(xml: string, limit: number, most = 200): string[] {
  return feedItems(xml, limit, most).map((i) => i.title);
}
