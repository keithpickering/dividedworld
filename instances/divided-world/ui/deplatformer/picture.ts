/**
 * The picture of a post that Deplatformer's tower wears (docs/plans/2027-01-01-deplatformer-plan.md, Task 5): the row as a canvas WebGL will take. A copy of the row stands in an SVG's `foreignObject`, and the SVG is
 * drawn into a canvas (the bench: docs/research/2026-12-31-deplatformer/snap.js).
 * - The SVG is a `data:` URL: Chromium taints a canvas a `blob:` one was drawn into.
 * - The SVG is the row's own size and the canvas draws it larger. A scale inside the SVG (a viewBox) is not given to a positioned, turned or filtered element by WebKit, which draws those at half size.
 *
 * An SVG image loads nothing and sees no sheet or root of the page's, so all the copy shows goes in with it:
 * - the page's rules that match anything in the row or above it, each media query decided as it is now, viewport units in px, and `:root` meaning the shell that stands for `html`;
 * - the row's ancestors as shells with their class and data and no box, so that a selector that leans on them matches, with the inherited values the row gets written on the nearest;
 * - the fonts the row is set in and the pictures it shows as `data:` URLs, fetched only where the site's policy lets (`allowed`), and what cannot be read left as an empty box of its size;
 * - what a clone loses: a canvas's drawing, a video's frame, a picture's chosen source, what a form holds, where a box is scrolled, and where an animation stands.
 *
 * Nothing here changes the row (a fold's turn is taken off while it is measured, and put back: `unturned`). A copy is made in a document of its own, so that making one loads nothing. Nothing carries an id: a reference by `#` to one has nothing to find, so what a `<use>` points at is put in
 * its place and a paint, filter, mask or clip that points at one is dropped. A face the page added with the FontFace API has no rule to read: the glass's are asked for by name (`glassFacesOf`).
 */
import { unturned } from '../../../../engine/ui/cards/body.ts';
import { glassFacesOf } from '../../../../engine/ui/glass/apply.ts';
import { dressAs, laidOut, movingIn, NEVER, OVER_THE_SET, shellOf, shiftBy, sourceOf, stillIt, stillRules, styleOf } from '../row-copy.ts';

export interface Picture { readonly canvas: HTMLCanvasElement; /** The row's size in px, and the canvas's px to one of them. */ readonly w: number; readonly h: number; readonly scale: number }

type How = { readonly leave?: string };

/** The longest a file or an image is waited for; past it the picture goes without. */
export const TIMEOUT = 5000;
/** The files kept for the page, since many posts share a face and an avatar: at most this many, and this many characters between them. A failure is not kept. */
const MOST_FILES = 64;
const MOST_CHARS = 24_000_000;
/** The draws before two passes are given up on agreeing. */
const TRIES = 6;

const XHTML = 'http://www.w3.org/1999/xhtml';
const SVG = 'http://www.w3.org/2000/svg';
/** What XML 1.0 has no way to write, a lone half of a surrogate pair among it. */
const UNWRITABLE = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
const writable = (text: string): string => text.replace(UNWRITABLE, '');
/** A name XML takes, less the colon: a name with one is a namespace's, and only the namespaces the parser itself gave are kept. */
const NAME = /^[A-Za-z_\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF][\w.\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF-]*$/;

const within = <T>(work: Promise<T>, stop?: () => void): Promise<T> => new Promise((done, fail) => {
  const timer = setTimeout(() => { stop?.(); fail(new Error('timed out')); }, TIMEOUT);
  work.then(done, fail).finally(() => clearTimeout(timer));
});

/* What is fetched. */

/** Whether the site's policy lets the page read `url` (web/headers.ts, `connect-src`: the site itself and Supabase): a fetch it refuses is reported as a violation, so it is never made. An instance whose Supabase stands on a domain of its own is not read here. */
export function allowed(url: string): boolean {
  let at: URL;
  try { at = new URL(url, document.baseURI); } catch { return false; }
  return (at.origin === location.origin && /^https?:$/.test(at.protocol)) || (at.protocol === 'https:' && at.hostname.endsWith('.supabase.co'));
}

const files = new Map<string, Promise<string | null>>();
let held = 0;
const sizes = new Map<string, number>();

async function read(url: string): Promise<string> {
  const stop = new AbortController();
  const answer = await within(fetch(url, { signal: stop.signal }), () => stop.abort());
  if (!answer.ok) throw new Error(`${answer.status}`);
  const bytes = new Uint8Array(await within(answer.arrayBuffer(), () => stop.abort()));
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${(answer.headers.get('content-type') ?? '').split(';')[0] || 'application/octet-stream'};base64,${btoa(text)}`;
}

/** `url` as a `data:` URL, or null where it cannot be had. */
function dataOf(url: string): Promise<string | null> {
  /* No address reads as the page's own, and the page would be fetched and worn as a picture. */
  if (url.trim() === '') return Promise.resolve(null);
  if (url.startsWith('data:')) return Promise.resolve(url);
  if (!allowed(url)) return Promise.resolve(null);
  const at = new URL(url, document.baseURI).href;
  const had = files.get(at);
  if (had) return had;
  const made = read(at).then((data) => {
    held += data.length;
    sizes.set(at, data.length);
    /* The oldest of those that are in go first. One still on its way is not counted yet, so it is not let go: it would be counted when it came and never taken off. */
    for (const [old, size] of sizes) {
      if (sizes.size <= MOST_FILES && held <= MOST_CHARS) break;
      held -= size;
      sizes.delete(old);
      files.delete(old);
    }
    return data;
  }, () => { files.delete(at); return null; });
  files.set(at, made);
  return made;
}

/* CSS text. */

const URLS = /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)"'\s]*))\s*\)/gi;
const urlIn = (m: RegExpMatchArray): string => (m[1] ?? m[2] ?? m[3] ?? '').replace(/\\(?:([\da-f]{1,6})\s?|(.))/gi, (_, code: string | undefined, as: string) => (code ? String.fromCodePoint(Math.min(parseInt(code, 16), 0x10FFFF)) : as));
/** A url as CSS writes one: what would end the string, or break its line, escaped. */
const written = (url: string): string => `url("${url.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}")`;
/** Nothing, where a picture was: an image that paints nothing, so that a mask that cannot be had hides what it would have cut and not the whole of a solid box. */
const NOTHING = 'linear-gradient(#0000,#0000)';

/** The urls of `css` made whole against `base`: a sheet's are its own, and in the copy they stand in no sheet. */
const wholeUrls = (css: string, base: string): string => css.replace(URLS, (...m) => {
  const url = urlIn(m as unknown as RegExpMatchArray);
  if (url === '' || url.startsWith('#') || url.startsWith('data:')) return m[0] as string;
  try { return written(new URL(url, base).href); } catch { return m[0] as string; }
});

/** Viewport units as px of the window: in the SVG they would be the row's. */
function inPx(css: string): string {
  const w = window.innerWidth, h = window.innerHeight;
  const of: Record<string, number> = { vw: w, vh: h, vmin: Math.min(w, h), vmax: Math.max(w, h) };
  return css.replace(/(?<![\w.-])(-?(?:\d*\.)?\d+)[dsl]?(vw|vh|vmin|vmax)(?![\w-])/g, (_, n: string, unit: string) => `${(Number(n) * of[unit]!) / 100}px`);
}

/** Every url in `css` as a `data:` URL, or as nothing where it cannot be had or points by `#` at an id no copy carries. */
async function inlined(css: string): Promise<string> {
  const urls = [...new Set([...css.matchAll(URLS)].map(urlIn))];
  const data = new Map(await Promise.all(urls.map(async (url) => [url, url.startsWith('#') || url === '' ? null : await dataOf(url)] as const)));
  return css.replace(URLS, (...m) => { const d = data.get(urlIn(m as unknown as RegExpMatchArray)); return d ? written(d) : NOTHING; });
}

/* The page's rules. */

/** A pseudo-element: a selector is matched without it, since no element is one. */
const PSEUDO = /::?(?:before|after|first-line|first-letter)\b|::[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?/g;
const bare = (selector: string): string => selector.replace(PSEUDO, (_, at: number, all: string) => (/(?:^|[\s>+~,(])$/.test(all.slice(0, at)) ? '*' : ''));

interface Face { readonly family: string; readonly weight: readonly [number, number]; readonly style: string; readonly range: string; readonly src: string; readonly rest: string }
/**
 * A rule the CSSOM gives back with holes: where a shorthand holds a `var()` and a longhand of it is set after it (a button's `border`, then its `border-color`), Chromium writes the other longhands as nothing, and the
 * shorthand is gone. What the holes stood for is written on what the rule matches, from its computed style.
 */
interface Holed { readonly selector: string; readonly names: readonly string[] }
const HOLE = /(?:^|[;{])\s*(?!--)([a-z-]+):\s*(?=;)/g;
interface Sheets { readonly css: string[]; readonly faces: Face[]; readonly frames: Map<string, string>; readonly holed: Holed[] }

const unquoted = (family: string): string => family.trim().replace(/^(["'])(.*)\1$/, '$2').toLowerCase();

/** What of the page's rules the copy takes: those whose selector matches the row, something in it or something above it. */
function rulesFor(row: HTMLElement): Sheets {
  const out: Sheets = { css: [], faces: [], frames: new Map(), holed: [] };
  const above: Element[] = [];
  for (let up = row.parentElement; up; up = up.parentElement) above.push(up);
  /* Nearly every rule names a class the row has not, and asking the page about each is most of a picture's cost: a selector with no branch whose classes are all here is passed over unasked. */
  const classes = new Set([row, ...above, ...row.querySelectorAll('*')].flatMap((el) => [...el.classList]));
  const possible = (selector: string): boolean => selector.includes('\\') || selector.replace(/\[[^\]]*\]|"[^"]*"|'[^']*'/g, '').replace(/\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, '').split(',')
    .some((branch) => [...branch.matchAll(/\.([\w-]+)/g)].every((m) => classes.has(m[1]!)));
  const matches = (selector: string): boolean => {
    if (!possible(selector)) return false;
    try {
      const plain = bare(selector);
      return row.matches(plain) || row.querySelector(plain) !== null || above.some((el) => el.matches(plain));
    } catch { return true; /* A selector this engine cannot ask about is kept: the copy's engine reads it the same. */ }
  };
  const applies = (media: string | undefined): boolean => !media || (globalThis.matchMedia?.(media).matches ?? false);

  const walk = (rules: Iterable<CSSRule> | ArrayLike<CSSRule>, base: string, into: string[], nested: boolean): void => {
    for (const rule of Array.from(rules as ArrayLike<CSSRule>)) {
      const r = rule as CSSRule & { selectorText?: string; style?: CSSStyleDeclaration; cssRules?: CSSRuleList; media?: MediaList; styleSheet?: CSSStyleSheet | null; name?: string; layerName?: string | null };
      /* A style rule's text is not asked for: writing it out is the cost, and it is an at-rule's alone that says what kind one is. */
      const kind = r.selectorText === undefined ? /^\s*@([\w-]+)/.exec(r.cssText)?.[1] ?? '' : '';
      const inner = (): string[] => { const made: string[] = []; walk(r.cssRules ?? [], base, made, nested); return made; };
      if (r.selectorText !== undefined) {
        if (!nested && !matches(r.selectorText)) continue;
        const kids: string[] = [];
        walk(r.cssRules ?? [], base, kids, true);
        const holes = [...r.style!.cssText.matchAll(HOLE)].map((m) => m[1]!);
        if (holes.length && !nested) out.holed.push({ selector: r.selectorText, names: holes });
        into.push(`${r.selectorText.replace(/:root\b/g, '[data-dw-root]')} { ${wholeUrls(r.style!.cssText, base)} ${kids.join('\n')} }`);
      } else if (kind === '' && r.style) into.push(wholeUrls(r.style.cssText, base));
      else if (kind === 'media') { if (applies(r.media!.mediaText)) into.push(...inner()); }
      else if (kind === 'import') {
        if (!applies(r.media!.mediaText) || !r.styleSheet) continue;
        const made: string[] = [];
        sheet(r.styleSheet, made);
        into.push(r.layerName === undefined || r.layerName === null ? made.join('\n') : `@layer ${r.layerName} {\n${made.join('\n')}\n}`);
      } else if (kind === 'font-face') {
        const value = (name: string): string => r.style!.getPropertyValue(name);
        const [from, to = from] = (value('font-weight') || '400').replace('normal', '400').replace('bold', '700').split(/\s+/).map(Number);
        const rest = ['ascent-override', 'descent-override', 'line-gap-override', 'size-adjust', 'font-stretch', 'font-display', 'font-feature-settings', 'font-variation-settings']
          .flatMap((name) => (value(name) ? [`${name}: ${value(name)};`] : [])).join(' ');
        out.faces.push({ family: unquoted(value('font-family')), weight: [from!, to!], style: value('font-style') || 'normal', range: value('unicode-range'), src: wholeUrls(value('src'), base), rest });
      } else if (kind.endsWith('keyframes')) out.frames.set(r.name!, r.cssText);
      else if (kind === 'property' || kind === 'counter-style') into.push(r.cssText);
      else if (r.cssRules) {
        /* A layer, a supports, a container or a scope: its head stays as it is, and a layer stays though nothing in it matches, since its place orders the layers. */
        const head = r.cssText.slice(0, r.cssText.indexOf('{'));
        const made: string[] = [];
        walk(r.cssRules, base, made, nested || kind === 'scope');
        if (made.length || kind === 'layer') into.push(`${head}{\n${made.join('\n')}\n}`);
      } else if (kind === 'layer') into.push(r.cssText);
    }
  };
  const sheet = (one: CSSStyleSheet, into: string[]): void => {
    if (one.disabled || !applies(one.media?.mediaText)) return;
    let rules: CSSRuleList;
    try { rules = one.cssRules; } catch { return; /* A sheet from elsewhere cannot be read. */ }
    walk(rules, one.href ?? document.baseURI, into, false);
  };
  for (const one of [...Array.from(document.styleSheets), ...(document.adoptedStyleSheets ?? [])]) sheet(one, out.css);
  for (const { family, file, weight, style } of glassFacesOf(document)) {
    out.faces.push({ family: unquoted(family), weight: [weight, weight], style, range: '', src: wholeUrls(`url(${JSON.stringify(file)})`, document.baseURI), rest: '' });
  }
  return out;
}

/* The faces. */

const inRange = (range: string, codes: readonly number[]): boolean => {
  const spans = range.split(',').flatMap((part) => {
    const m = /^\s*u\+([\da-f?]+)(?:-([\da-f]+))?\s*$/i.exec(part);
    return m ? [[parseInt(m[1]!.replace(/\?/g, '0'), 16), parseInt(m[2] ?? m[1]!.replace(/\?/g, 'f'), 16)] as const] : [];
  });
  return spans.length === 0 || codes.some((c) => spans.some(([from, to]) => c >= from && c <= to));
};

interface Setting { readonly families: readonly string[]; readonly weight: number; readonly style: string }

/** The faces the row is set in: of each family it names and for each weight and style, those nearest it whose range holds any of the row's characters. */
function facesFor(faces: readonly Face[], set: readonly Setting[], codes: readonly number[]): Face[] {
  const used = new Set<Face>();
  const apart = (face: Face, weight: number) => Math.max(0, face.weight[0] - weight, weight - face.weight[1]);
  for (const { families, weight, style } of set) {
    for (const family of families) {
      const own = faces.filter((face) => face.family === family && inRange(face.range, codes));
      const styled = own.filter((face) => face.style.startsWith(style));
      const from = styled.length ? styled : own;
      const near = Math.min(...from.map((face) => apart(face, weight)));
      for (const face of from) if (apart(face, weight) === near) used.add(face);
    }
  }
  return faces.filter((face) => used.has(face));
}

/** A face with the first of its files that can be had, or nothing where none can. */
async function faceRule(face: Face): Promise<string> {
  for (const part of face.src.match(/url\((?:"(?:\\.|[^"\\])*"|[^)]*)\)(?:\s*format\([^)]*\))?/g) ?? []) {
    const url = urlIn([...part.matchAll(URLS)][0]!);
    const data = await dataOf(url);
    if (data) return `@font-face { font-family: ${JSON.stringify(face.family)}; src: ${part.replace(URLS, () => `url("${data}")`)}; font-weight: ${face.weight.join(' ')}; font-style: ${face.style};${face.range ? ` unicode-range: ${face.range};` : ''} ${face.rest} }`;
  }
  return '';
}

/** Writes on each copy what a holed rule gave its original; a pseudo-element's, which has no inline style, in a rule of its own. */
function filled(row: HTMLElement, holed: readonly Holed[], made: Made): string[] {
  const rules: string[] = [];
  let marked = 0;
  for (const { selector, names } of holed) {
    for (const one of selector.split(/,(?![^(]*\))/)) {
      const pseudo = /::?(before|after)\s*$/.exec(one)?.[0];
      let found: Element[] = [];
      try { const plain = bare(one.trim()); found = [...(row.matches(plain) ? [row] : []), ...row.querySelectorAll(plain)]; } catch { continue; }
      for (const el of found) {
        const copy = made.copies.get(el);
        if (!copy) continue;
        const read = styleOf(el, pseudo);
        const values = names.flatMap((name) => (read(name) ? [[name, writable(read(name))] as const] : []));
        if (!pseudo) for (const [name, value] of values) copy.style.setProperty(name, value);
        else {
          const mark = copy.getAttribute('data-dw-holed') ?? `${marked++}`;
          copy.setAttribute('data-dw-holed', mark);
          rules.push(`[data-dw-holed="${mark}"]${pseudo} { ${values.map(([name, value]) => `${name}: ${value};`).join(' ')} }`);
        }
      }
    }
  }
  return rules;
}

/* The copy. */

const DROPPED = new Set(['script', 'noscript', 'template', 'style', 'link', 'meta', 'base', 'source', 'track']);
const PLAYERS = new Set(['iframe', 'audio', 'object', 'embed']);

/** A canvas that holds `source` at most twice the size it stands at, as a `data:` URL; null where there is nothing, or it cannot be read. */
function snapshot(el: Element, size: { readonly w: number; readonly h: number }): string | null {
  const source = sourceOf(el);
  if (!source) return null;
  const k = size.w > 0 && size.h > 0 ? Math.min(1, (2 * size.w) / source.w, (2 * size.h) / source.h) : 1;
  const canvas = sheetOf(Math.max(1, Math.round(source.w * k)), Math.max(1, Math.round(source.h * k)));
  try {
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.drawImage(source.image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch { return null; /* A canvas that holds a picture from elsewhere. */ }
}

/** A canvas of this size: what is drawn from and what is drawn to. Never put on the page. */
function sheetOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Holds a copy to the size its original was laid out at; one with no size is left to its own. */
function sized(copy: HTMLElement, size: { readonly w: number; readonly h: number }): void {
  if (!(size.w > 0 && size.h > 0)) return;
  for (const [name, value] of [['width', `${size.w}px`], ['height', `${size.h}px`], ['min-width', '0px'], ['min-height', '0px'], ['max-width', 'none'], ['max-height', 'none'], ['box-sizing', 'border-box']] as const) copy.style.setProperty(name, value, 'important');
}

interface Made {
  /** The document the copy is made in: it loads nothing. */
  readonly doc: Document;
  readonly copies: Map<Element, HTMLElement>;
  /** What the copy is set in, each family, weight and style once. */
  readonly set: Map<string, Setting>;
  readonly codes: Set<number>;
  /** The pictures to fetch: each writes its `data:` URL, or stands the empty box. */
  readonly waiting: Promise<void>[];
  /** The row itself is never left out: `leave` names what is in it. */
  readonly row: HTMLElement;
  readonly leave: string | undefined;
}

function setIn(el: Element, made: Made): void {
  for (const pseudo of [undefined, '::before', '::after']) {
    const read = styleOf(el, pseudo);
    const family = read('font-family'), weight = Number(read('font-weight')) || 400, style = read('font-style') || 'normal';
    if (family) made.set.set(`${family}|${weight}|${style}`, { families: family.split(',').map(unquoted), weight, style });
    const content = pseudo ? read('content') : '';
    for (const c of content) made.codes.add(c.codePointAt(0)!);
  }
}

/** The element's attributes that XML takes, cleaned, and none of those a copy never carries. */
function attributes(from: Element, to: Element, made: Made): void {
  for (const { name, localName, namespaceURI, value } of from.attributes) {
    if (NEVER.has(name) || name === 'inert' || name === 'xmlns' || name.startsWith('xmlns:') || !NAME.test(localName)) continue;
    if (namespaceURI === null && name.includes(':')) continue;
    if (name === 'srcset' || name === 'sizes' || name === 'loading' || name === 'decoding') continue;
    /* A style is written through the CSSOM, below: the site's policy refuses one written as an attribute. */
    if (name === 'style') continue;
    let text = writable(value);
    /* A presentation attribute that points at an id, here or in another file: nothing is there to find. */
    if (/url\(/i.test(text)) { if (name !== 'fill' && name !== 'stroke') continue; text = 'none'; }
    /* An address the element would load by: an `img`'s and an SVG image's are written where they are fetched, and any other is not carried. */
    const addressed = ['src', 'poster', 'background'].includes(localName) || (localName === 'href' && from.namespaceURI === SVG && !['a', 'image', 'feImage'].includes(from.localName));
    if (addressed && !/^(data:|#)/.test(text)) continue;
    to.setAttributeNS(namespaceURI, name, text);
  }
  const own = (from as HTMLElement).style?.cssText;
  if (own) (to as HTMLElement).style.cssText = writable(inPx(wholeUrls(own, document.baseURI)));
}

/** What stands for an element that cannot be copied as it is: a plain box, dressed and held as the original was. */
function box(el: Element, tag: 'div' | 'img', made: Made): HTMLElement {
  const stand = made.doc.createElement(tag);
  dressAs(el, stand, tag === 'img');
  for (const { name } of [...stand.attributes]) if (NEVER.has(name) || !NAME.test(name) || name === 'srcdoc') stand.removeAttribute(name);
  const size = laidOut(el, el.getBoundingClientRect());
  sized(stand, size);
  if (PLAYERS.has(el.localName) && (size.w === 0 || size.h === 0)) stand.style.display = 'none';
  made.copies.set(el, stand);
  return stand;
}

/** A canvas, a picture or a video: an `img` of what it shows, or an empty box of its size where that cannot be read. */
function pictured(el: Element, made: Made): HTMLElement {
  const size = laidOut(el, el.getBoundingClientRect());
  let url = '';
  if (el instanceof HTMLImageElement) url = el.currentSrc || (el.getAttribute('src')?.trim() ? el.src : '');
  if (el instanceof HTMLImageElement && !url.startsWith('blob:')) {
    const stand = box(el, 'img', made);
    stand.removeAttribute('src');
    made.waiting.push(dataOf(url).then((data) => {
      if (data) stand.setAttribute('src', data);
      else stand.replaceWith(empty(el, stand, made));
    }));
    return stand;
  }
  const data = snapshot(el, size);
  const stand = box(el, data ? 'img' : 'div', made);
  if (data) stand.setAttribute('src', data);
  return stand;
}

/** The box that takes an image's place, with all the image's stand-in was given. */
function empty(el: Element, stand: HTMLElement, made: Made): HTMLElement {
  const blank = made.doc.createElement('div');
  for (const { name, value } of stand.attributes) if (name !== 'style' && name !== 'alt') blank.setAttribute(name, value);
  blank.style.cssText = stand.style.cssText;
  made.copies.set(el, blank);
  return blank;
}

/** An SVG `<use>` of something in the page by its id, which no copy carries: what it points at, in its place. */
function used(el: Element, made: Made, seen: ReadonlySet<Element>): Node | null {
  const ref = el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';
  const target = ref.startsWith('#') ? document.getElementById(ref.slice(1)) : null;
  if (!target || seen.has(target)) return null;
  const inside = new Set(seen).add(target);
  const symbol = target.localName === 'symbol';
  const outer = made.doc.createElementNS(SVG, symbol ? 'svg' : 'g');
  if (symbol && target.hasAttribute('viewBox')) outer.setAttribute('viewBox', target.getAttribute('viewBox')!);
  attributes(el, outer, made);
  outer.removeAttribute('href');
  outer.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
  if (!symbol) {
    const [x, y] = [el.getAttribute('x') ?? '0', el.getAttribute('y') ?? '0'];
    if (x !== '0' || y !== '0') outer.setAttribute('transform', `${outer.getAttribute('transform') ?? ''} translate(${x} ${y})`.trim());
    const shape = copyOf(target, made, inside);
    if (shape) outer.append(shape);
  } else for (const kid of target.childNodes) { const shape = copyOf(kid, made, inside); if (shape) outer.append(shape); }
  return outer;
}

function copyOf(node: Node, made: Made, seen: ReadonlySet<Element> = new Set()): Node | null {
  if (node instanceof Text) {
    const text = writable(node.data);
    for (const c of text) made.codes.add(c.codePointAt(0)!);
    return made.doc.createTextNode(text);
  }
  if (!(node instanceof Element) || DROPPED.has(node.localName) || node.matches(OVER_THE_SET) || (made.leave && node !== made.row && node.matches(made.leave))) return null;
  setIn(node, made);
  if (PLAYERS.has(node.localName)) return box(node, 'div', made);
  if (node.localName === 'img' || node.localName === 'video' || node.localName === 'canvas') return pictured(node, made);
  if (node.localName === 'use') return used(node, made, seen);
  const copy = made.doc.createElementNS(node.namespaceURI, NAME.test(node.localName) ? node.localName : 'span') as HTMLElement;
  attributes(node, copy, made);
  made.copies.set(node, copy);
  if (node.namespaceURI === SVG && (node.localName === 'image' || node.localName === 'feImage')) {
    const href = copy.getAttribute('href') ?? copy.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    copy.removeAttribute('href');
    copy.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
    if (href && !href.startsWith('#')) made.waiting.push(dataOf(href).then((data) => { if (data) copy.setAttribute('href', data); }));
  }
  if (node instanceof HTMLTextAreaElement) {
    const text = writable(node.value);
    for (const c of text) made.codes.add(c.codePointAt(0)!);
    copy.textContent = text;
    return copy;
  }
  for (const kid of node.childNodes) { const its = copyOf(kid, made, seen); if (its) copy.append(its); }
  if (node instanceof HTMLInputElement) {
    copy.removeAttribute('value');
    copy.removeAttribute('checked');
    if (node.type !== 'password' && node.type !== 'file' && node.value !== '') copy.setAttribute('value', writable(node.value));
    if (node.checked) copy.setAttribute('checked', '');
  }
  if (node instanceof HTMLOptionElement) copy.toggleAttribute('selected', node.selected);
  const { scrollLeft: x, scrollTop: y } = node;
  if (x !== 0 || y !== 0) shiftBy(copy, x, y, new Map([...node.childNodes].flatMap((kid) => (kid instanceof Element && made.copies.has(kid) ? [[made.copies.get(kid)!, kid] as const] : []))));
  return copy;
}

/** What is inherited, and so reaches the row from above it. */
const INHERITED = [
  'color', 'font-family', 'font-size', 'font-style', 'font-weight', 'font-stretch', 'font-variant', 'font-kerning', 'font-feature-settings', 'font-variation-settings', 'letter-spacing', 'word-spacing', 'text-transform', 'text-indent',
  'text-align', 'text-shadow', 'text-rendering', '-webkit-font-smoothing', 'direction', 'white-space-collapse', 'text-wrap-mode', 'word-break', 'overflow-wrap', 'hyphens', 'tab-size',
  'color-scheme', 'image-rendering', 'list-style',
];

/**
 * The row's ancestors as shells around `copy`, from `html` down: each has the class and data of the one it stands for (so that a selector that leans on it matches), its inline custom properties and inherited values, and
 * no box (a container keeps one, its own width, or its queries would have nothing to ask). The nearest is given every inherited value and custom property the row gets, since a rule that gave one may not match in the copy.
 */
function shelled(row: HTMLElement, copy: HTMLElement, doc: Document): HTMLElement {
  let inside: HTMLElement = copy;
  for (let up = row.parentElement; up; up = up.parentElement) {
    /* A shell takes the tag of what it stands for, so that a rule naming the tag finds it. */
    const tagged = doc.createElement(up.localName);
    for (const { name, value } of shellOf(up, document.createElement('div'), true).attributes) tagged.setAttribute(name, writable(value));
    for (const name of ['lang', 'dir', 'open']) if (up.hasAttribute(name)) tagged.setAttribute(name, writable(up.getAttribute(name)!));
    const own = (up as HTMLElement).style;
    for (const name of Array.from(own ?? [])) if (name.startsWith('--') || INHERITED.includes(name)) tagged.style.setProperty(name, writable(inPx(wholeUrls(own.getPropertyValue(name), document.baseURI))));
    const read = styleOf(up);
    const contained = read('container-type');
    const box: Record<string, string> = contained && contained !== 'normal'
      ? { display: 'block', width: `${(up as HTMLElement).offsetWidth}px`, margin: '0', padding: '0', border: '0', 'container-type': contained, 'container-name': read('container-name') || 'none' }
      : { display: 'contents' };
    for (const [name, value] of Object.entries({ ...box, zoom: '1' })) tagged.style.setProperty(name, value, 'important');
    if (up === document.documentElement) {
      tagged.setAttribute('data-dw-root', '');
      const size = read('font-size');
      if (size) tagged.style.setProperty('font-size', size, 'important');
    }
    tagged.append(inside);
    inside = tagged;
  }
  /* The nearest shell's values: computed, so written after the cascade has had its say, whatever rule gave them. */
  const place = row.parentElement;
  const near = copy.parentElement;
  if (place && near) {
    const read = styleOf(place);
    const custom = Array.from(getComputedStyle(place)).filter((name) => name.startsWith('--'));
    /* A text's fill and stroke are the color and none unless set: written from the computed value where they are only that, the color of every descendant would be lost to them. */
    const painted = [read('-webkit-text-fill-color') === read('color') ? [] : ['-webkit-text-fill-color'], parseFloat(read('-webkit-text-stroke-width')) > 0 ? ['-webkit-text-stroke'] : []].flat();
    for (const name of [...custom, ...INHERITED, ...painted]) {
      const value = read(name);
      if (value) near.style.setProperty(name, writable(inPx(wholeUrls(value, document.baseURI))), 'important');
    }
    /* A line height the browser gives in px is the factor it was written as, which a smaller line in the row takes by its own size. */
    const height = read('line-height'), size = parseFloat(read('font-size'));
    if (height) near.style.setProperty('line-height', height.endsWith('px') && size > 0 ? `${parseFloat(height) / size}` : height, 'important');
  }
  return inside;
}

/** The row's own size, as laid out: a turn or a zoom of the drawn box is not in it. */
const sizeOf = (row: HTMLElement) => unturned(row, () => laidOut(row, row.getBoundingClientRect()));

async function build(row: HTMLElement, how: How): Promise<{ markup: string; w: number; h: number }> {
  const doc = document.implementation.createHTMLDocument('');
  const made: Made = { doc, copies: new Map(), set: new Map(), codes: new Set(), waiting: [], row, leave: how.leave };
  /* All that is read of the row is read here, at once, before anything is waited for. */
  const { size, rules, html, rootSize, fills } = unturned(row, () => {
    const measured = laidOut(row, row.getBoundingClientRect());
    const sheets = rulesFor(row);
    const moving = movingIn(row);
    const copy = copyOf(row, made) as HTMLElement;
    const fills = filled(row, sheets.holed, made);
    stillIt(moving, made.copies);
    /* The row stands where the picture starts, at its own size: a fold's turn, a margin and a place of its own in the page are not in it. */
    for (const [name, value] of [['transform', 'none'], ['translate', 'none'], ['rotate', 'none'], ['scale', 'none'], ['margin', '0px'], ['position', 'relative'], ['inset', 'auto']] as const) copy.style.setProperty(name, value, 'important');
    if (measured.w > 0 && measured.h > 0) sized(copy, measured);
    return { size: measured, rules: sheets, html: shelled(row, copy, doc), rootSize: styleOf(document.documentElement)('font-size'), fills };
  });

  const named = rules.css.join('\n');
  const frames = [...rules.frames].filter(([name]) => new RegExp(`(?<![\\w-])${name.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`).test(named)).map(([, text]) => text);
  const own = [
    stillRules('[data-dw-still]'),
    /* A thread's row is a grid whose cells stand on a ground of their own. Any other, an ORIGIN box's, stands on its frame's, which is outside the row (cut-to-pieces/still.css). */
    '[data-kb-post-row]:not(.kb-act-grid) { background: var(--kb-post-bg); }',
  ];
  const faces = facesFor(rules.faces, [...made.set.values()], [...made.codes]);
  const everything = [...rules.css, ...fills, ...frames, ...own];
  /* A custom property that holds a url is fetched only where something asks for it: a theme holds many that no post shows. */
  const asked = new Set([...`${everything.join('\n')} ${[...html.querySelectorAll('[style]'), html].map((el) => el.getAttribute('style')).join(' ')}`.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]));
  const unasked = (css: string): string => css.replace(/(--[\w-]+)\s*:[^;{}"']*url\((?:"(?:\\.|[^"\\])*"|[^)]*)\)[^;{}]*;?/gi, (all, name: string) => (asked.has(name) ? all : ''));

  /* The styles are gone through once the pictures are in: a box that takes the place of one that cannot be had is given that one's style. */
  const styled = async () => {
    await Promise.all(made.waiting);
    await Promise.all([html, ...html.querySelectorAll<HTMLElement>('[style]')].map(async (el) => {
      const style = (el as HTMLElement).style;
      for (const name of Array.from(style)) if (name.startsWith('--') && !asked.has(name) && /url\(/i.test(style.getPropertyValue(name))) style.removeProperty(name);
      if (/url\(/i.test(style.cssText)) style.cssText = await inlined(style.cssText);
    }));
  };
  const [css, faceRules] = await Promise.all([inlined(writable(unasked(inPx(everything.join('\n'))))), Promise.all(faces.map(faceRule)), styled()]);

  const { w, h } = size;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', `${w}`);
  svg.setAttribute('height', `${h}`);
  /* `rem` is the SVG root's font size here. */
  if (rootSize) (svg as SVGSVGElement).style.cssText = `font-size: ${rootSize}`;
  const foreign = document.createElementNS(SVG, 'foreignObject');
  foreign.setAttribute('width', `${w}`);
  foreign.setAttribute('height', `${h}`);
  const wrap = doc.createElementNS(XHTML, 'div') as HTMLElement;
  wrap.setAttribute('data-dw-still', '');
  wrap.style.cssText = `display: flow-root; overflow: hidden; width: ${w}px; -webkit-text-size-adjust: 100%;`;
  const sheet = doc.createElement('style');
  sheet.textContent = `${faceRules.join('\n')}\n${css}`;
  wrap.append(sheet, html);
  foreign.append(wrap);
  svg.append(foreign);
  return { markup: writable(new XMLSerializer().serializeToString(svg)), w, h };
}

/** The row as SVG source, with everything it shows inside it. */
export async function markupOf(row: HTMLElement, how: How = {}): Promise<string> {
  return (await build(row, how)).markup;
}

/** The row as a canvas, or null where the browser cannot make one. */
export async function pictureOf(row: HTMLElement, how: How = {}): Promise<Picture | null> {
  try {
    const at = sizeOf(row);
    if (!(at.w > 0 && at.h > 0)) return null;
    const { markup, w, h } = await build(row, how);
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    await within(image.decode());
    const scale = Math.min(2, 2048 / w, 4096 / h);
    const canvas = sheetOf(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    /* WebKit can draw a first pass before the pictures in it are in, so it is drawn until two passes agree. */
    let last = -1;
    for (let tries = 0; tries < TRIES; tries++) {
      if (tries > 0) await new Promise((r) => setTimeout(r, 30));
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1604) sum += data[i]! * 3 + data[i + 1]! * 5 + data[i + 3]!;
      const agreed = sum > 0 && sum === last;
      last = sum;
      if (agreed) break;
    }
    return last > 0 ? { canvas, w, h, scale } : null;
  } catch { return null; }
}
