/**
 * The Strategy Guide's Markdown (docs/plans/2026-11-02-onboarding-design.md, section 8; the plan's Task 8): a small reader for the prose an
 * instance writes, trusted in who writes it (it is committed and reviewed, never typed by a player) and still never given the power of
 * markup. It reads headings, paragraphs, bold, italic, code, lists, tables, links and block quotes, and returns a tree; the screen draws
 * the tree as React elements (engine/ui/guide/render.tsx), so nothing here ever becomes HTML. A `<tag>`, a `<script>` or an entity is
 * text and is shown as the characters it is. A link goes to http, https, a path of this site or a fragment, and any other address
 * (`javascript:`, `data:`, a protocol-relative `//`) leaves only the link's words.
 *
 * Two things in the prose are not Markdown, and both are how the guide stays true to the instance it describes:
 *
 * - A marker, `<!-- kayfabb:<name> -->` alone on a line, is a block the screen fills from the live instance: the welcome letter, the
 *   reaction grid, each class with its own marks, the cards with their prices (MARKERS). The tree names it and the screen fills it.
 * - `{{setting:<path>}}`, inline, is one number from the live settings, and `{{Setting:<path>}}` the same number opening a sentence. A path is a setting's name (`walletCap`), or a name in one of
 *   the settings' maps (`cardEconomy.whoops.price`: the map's name, then the key it holds, dots and all). It is said as the HUD says
 *   it: the wallet and a card's price are Aura (hundredths of an orb as two decimals, `figure`), a count is said as prose says one
 *   ("six", "20"; opening a sentence, "Six", "Twenty": engine/ui/number-words.ts), and a span is its count so said and its unit ("one day"). `settingText` is the one reading, used by the page and by tools/check-guide.mjs,
 *   so a path the check accepts is a path the page can say.
 * - `{{icon:<name>}}`, inline, is one of the instance's prose icons (`InstanceUi.proseIcons`), a name in lowercase words and hyphens. It
 *   is decoration and has no words: the page draws the instance's picture hidden from a screen reader, and a list item that opens with
 *   one wears it in place of its bullet. `iconNames` lists the names a tree uses, so the instance's checks can refuse one it lacks.
 *
 * - An aside, `<!-- kayfabb:aside <name> -->` alone on a line, is a picture the instance draws (`GuideUi.asides`) and the page places: floated
 *   beside the prose on a wide layout, standing on its own lines on a phone. It is a block of its own, not a marker, and its name is
 *   lowercase words and hyphens, as an icon's. An aside line with no name or a name that is not one is read as a marker the engine does not
 *   know (`aside`, `aside Bad_Name`), so the check refuses it. `asideNames` lists the names a tree uses, so the instance's checks can refuse one it lacks.
 *
 * A conditional passage, `<!-- kayfabb:if system-on -->` (or `system-off`) alone on a line, then lines of Markdown, then `<!-- kayfabb:end -->`
 * alone on a line, is a `when` block holding the blocks between them: the page draws it only while The System is switched on (or off), and a
 * letter draws none of it (CONDITIONS). The reader is lenient and never throws, so the check can name each fault: an `if` with a condition
 * it does not know is a marker named `if <condition>`, an `if` inside an `if` a marker named `if-nested`, an `if` never closed one named
 * `if-unclosed`, and an `end` with no `if` one named `end`. The page draws nothing for those, as for any marker it does not know.
 *
 * A hard break is the one CommonMark has: a backslash at the very end of a line, with another line of the same paragraph after it, ends
 * the line there (`Have fun,\` then `Gabe` is two short lines, no paragraph gap) and is a `br` node. Nothing else breaks a line: an
 * ordinary newline in a paragraph is still a space. A backslash anywhere else stays text, as does one ending a paragraph's last line (a
 * break with nothing after it), and a pair of them (`\\`) is an escaped backslash, so the line ends in one literal backslash and no break.
 * Only a paragraph's own lines take it; a list item's continuation lines are still joined by a space.
 *
 * Any other `<!-- comment -->`, on one line or many, is the author's note and is dropped; one that never closes is text, so a stray
 * `<!--` cannot swallow the rest of the guide.
 */
import { figure, spanWords } from '../characters/format.ts';
import { countWords, numberWords } from '../number-words.ts';
import type { ScreenSettings } from '../data/api.ts';

export type Inline =
  | { readonly t: 'text'; readonly text: string }
  | { readonly t: 'strong' | 'em'; readonly children: readonly Inline[] }
  | { readonly t: 'code'; readonly text: string }
  | { readonly t: 'link'; readonly href: string; readonly children: readonly Inline[] }
  | { readonly t: 'setting'; readonly path: string; readonly opens?: true }
  | { readonly t: 'icon'; readonly name: string }
  | { readonly t: 'br' };

export type Block =
  | { readonly t: 'heading'; readonly level: 1 | 2 | 3 | 4; readonly children: readonly Inline[] }
  | { readonly t: 'p'; readonly children: readonly Inline[] }
  | { readonly t: 'ul' | 'ol'; readonly items: readonly (readonly Inline[])[] }
  | { readonly t: 'quote'; readonly blocks: readonly Block[] }
  | { readonly t: 'table'; readonly head: readonly (readonly Inline[])[]; readonly rows: readonly (readonly (readonly Inline[])[])[] }
  | { readonly t: 'hr' }
  | { readonly t: 'marker'; readonly name: string }
  | { readonly t: 'aside'; readonly name: string }
  | { readonly t: 'when'; readonly system: 'on' | 'off'; readonly blocks: readonly Block[] };

/** The markers the engine fills (tools/check-guide.mjs refuses any other name). */
export const MARKERS = ['letter', 'reactions', 'classes', 'cards'] as const;
/** The conditions a passage may be shown under (`<!-- kayfabb:if <condition> -->`). */
export const CONDITIONS = ['system-on', 'system-off'] as const;
export type MarkerName = (typeof MARKERS)[number];

/* ------------------------------------------------------------------------ links ---- */

/** http, https, a path of this site (one slash, not two, and no backslash, which a browser reads as a slash) or a fragment: no scheme that runs code, no `//host`. */
const SAFE_HREF = /^(?:https?:\/\/[^\s]+|\/(?![\/\\])[^\s]*|#[^\s]*)$/iu;
export const safeHref = (href: string): boolean => SAFE_HREF.test(href);

/* ----------------------------------------------------------------------- inline ---- */

const ESCAPABLE = '\\`*_{}[]()#+-.!|<>';
const SETTING = /^[A-Za-z][\w.-]*$/u;
const ICON = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const alnum = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** The index of the single `*` that closes an emphasis opened before `from`, or -1. */
function closingStar(src: string, from: number): number {
  for (let j = from; j < src.length; j++) {
    if (src[j] === '\\') { j++; continue; }
    if (src[j] === '*' && src[j + 1] !== '*' && src[j - 1] !== '*') return j;
  }
  return -1;
}

/** The index of the `_` that closes an underscore emphasis (followed by no letter or digit), or -1. */
function closingUnderscore(src: string, from: number): number {
  for (let j = from; j < src.length; j++) {
    if (src[j] === '\\') { j++; continue; }
    if (src[j] === '_' && !alnum(src[j + 1])) return j;
  }
  return -1;
}

/** The index of the `)` that closes a link's address opened before `from`, counting the address's own pairs; -1 if it never closes. */
function closingParen(src: string, from: number): number {
  let depth = 1;
  for (let j = from; j < src.length; j++) {
    if (src[j] === '(') depth++;
    else if (src[j] === ')' && --depth === 0) return j;
  }
  return -1;
}

function inline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => { if (buf !== '') { out.push({ t: 'text', text: buf }); buf = ''; } };
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    /* A newline reaches here only from `joinLines`, which puts one where a paragraph's line ended in a hard break. */
    if (c === '\n') { flush(); out.push({ t: 'br' }); i++; continue; }
    if (c === '\\' && i + 1 < src.length && ESCAPABLE.includes(src[i + 1]!)) { buf += src[i + 1]; i += 2; continue; }
    if (c === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) { flush(); out.push({ t: 'code', text: src.slice(i + 1, end) }); i = end + 1; continue; }
    }
    if (c === '{' && (src.startsWith('{{setting:', i) || src.startsWith('{{Setting:', i))) {
      const opens = src[i + 2] === 'S';
      const end = src.indexOf('}}', i);
      const path = end < 0 ? '' : src.slice(i + '{{setting:'.length, end).trim();
      if (SETTING.test(path)) { flush(); out.push(opens ? { t: 'setting', path, opens } : { t: 'setting', path }); i = end + 2; continue; }
    }
    if (c === '{' && src.startsWith('{{icon:', i)) {
      const end = src.indexOf('}}', i);
      const name = src.slice(i + '{{icon:'.length, end);
      if (end >= 0 && ICON.test(name)) { flush(); out.push({ t: 'icon', name }); i = end + 2; continue; }
    }
    if (c === '*' && src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) { flush(); out.push({ t: 'strong', children: inline(src.slice(i + 2, end)) }); i = end + 2; continue; }
    }
    if (c === '*' && src[i + 1] !== '*' && src[i + 1] !== ' ') {
      const end = closingStar(src, i + 1);
      if (end > i + 1) { flush(); out.push({ t: 'em', children: inline(src.slice(i + 1, end)) }); i = end + 1; continue; }
    }
    if (c === '_' && !alnum(src[i - 1]) && src[i + 1] !== '_' && src[i + 1] !== ' ') {
      const end = closingUnderscore(src, i + 1);
      if (end > i + 1) { flush(); out.push({ t: 'em', children: inline(src.slice(i + 1, end)) }); i = end + 1; continue; }
    }
    if (c === '[') {
      const close = src.indexOf('](', i + 1);
      const end = close < 0 ? -1 : closingParen(src, close + 2);
      if (close > i + 1 && end > close + 2) {
        const href = src.slice(close + 2, end).trim();
        const words = inline(src.slice(i + 1, close));
        flush();
        if (safeHref(href)) out.push({ t: 'link', href, children: words });
        else out.push(...words);
        i = end + 1;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

/** The words of some inline nodes, a setting said by `say`: for a heading's title and an anchor. */
export function inlineText(nodes: readonly Inline[], say: (path: string, opens: boolean) => string = (path, opens) => `{{${opens ? 'S' : 's'}etting:${path}}}`): string {
  return nodes.map((n) => {
    if (n.t === 'text' || n.t === 'code') return n.text;
    if (n.t === 'setting') return say(n.path, n.opens === true);
    if (n.t === 'br') return ' ';
    if (n.t === 'icon') return '';
    return inlineText(n.children, say);
  }).join('');
}

/** Every prose icon a tree names, wherever it sits: for the instance's checks, which refuse a name its `proseIcons` lack. */
export function iconNames(blocks: readonly Block[]): Set<string> {
  const names = new Set<string>();
  const inlines = (nodes: readonly Inline[]): void => {
    for (const n of nodes) {
      if (n.t === 'icon') names.add(n.name);
      else if (n.t === 'strong' || n.t === 'em' || n.t === 'link') inlines(n.children);
    }
  };
  const walk = (bs: readonly Block[]): void => {
    for (const b of bs) {
      if (b.t === 'heading' || b.t === 'p') inlines(b.children);
      else if (b.t === 'ul' || b.t === 'ol') b.items.forEach(inlines);
      else if (b.t === 'table') { b.head.forEach(inlines); b.rows.forEach((r) => r.forEach(inlines)); }
      else if (b.t === 'quote' || b.t === 'when') walk(b.blocks);
    }
  };
  walk(blocks);
  return names;
}

/** Every aside a tree names, inside passages and quotes too, once each: for the instance's checks, which refuse a name its `guide.asides` lack. */
export function asideNames(blocks: readonly Block[]): Set<string> {
  const names = new Set<string>();
  const walk = (bs: readonly Block[]): void => {
    for (const b of bs) {
      if (b.t === 'aside') names.add(b.name);
      else if (b.t === 'quote' || b.t === 'when') walk(b.blocks);
    }
  };
  walk(blocks);
  return names;
}

/** An anchor for a heading: lowercase words joined by hyphens. */
export function slug(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/gu, '').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
}

export interface Section {
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly Block[];
}

/**
 * The guide's sections: each second-level heading and what follows it, with an anchor made from its words, kept unique. The one reading,
 * used by the page (its sections and their ids) and by tools/check-guide.mjs (a `#fragment` link must name one of these).
 */
export function sectionsOf(blocks: readonly Block[], say: (path: string) => string): Section[] {
  const out: { id: string; title: string; blocks: Block[] }[] = [];
  const used = new Set<string>();
  for (const b of blocks) {
    if (b.t === 'heading' && b.level === 2) {
      const title = inlineText(b.children, say);
      const base = slug(title) || 'section';
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      out.push({ id, title, blocks: [] });
    } else if (out.length > 0) out.at(-1)!.blocks.push(b);
  }
  return out;
}

/* ----------------------------------------------------------------------- blocks ---- */

const MARKER_LINE = /^<!--\s*kayfabb:([A-Za-z][\w-]*)\s*-->$/u;
/** An aside line with something after `aside`: the name is held to the icon's pattern by the block reader, and a line that fails it is a marker. */
const ASIDE_LINE = /^<!--\s*kayfabb:aside\s+(.+?)\s*-->$/u;
const IF_LINE = /^<!--\s*kayfabb:if(?:\s+([^\s>]+(?:\s+[^\s>]+)*?))?\s*-->$/u;
const END_LINE = /^<!--\s*kayfabb:end\s*-->$/u;
const HEADING = /^(#{1,4})\s+(.+?)(?:\s+#+)?\s*$/u;
const RULE = /^(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/u;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/u;
const SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/u;

const cells = (line: string): string[] => {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/u).map((c) => c.trim().replace(/\\\|/gu, '|'));
};

const startsTable = (lines: readonly string[], i: number): boolean => lines[i]!.includes('|') && i + 1 < lines.length && lines[i + 1]!.includes('-') && SEPARATOR.test(lines[i + 1]!);

/** Whether a line begins a block of its own, which ends the paragraph above it. */
function startsBlock(lines: readonly string[], i: number): boolean {
  const t = lines[i]!.trim();
  return t.startsWith('<!--') || HEADING.test(t) || RULE.test(t) || ITEM.test(lines[i]!) || t.startsWith('>') || startsTable(lines, i);
}

/** Whether a line ends in an odd run of backslashes, whose last one is a hard break (an even run is escaped backslashes). */
const hardBreaks = (line: string): boolean => (/\\+$/u.exec(line)?.[0].length ?? 0) % 2 === 1;

/** A paragraph's lines as one string for `inline`: a space between lines, a newline (and no backslash) where a line but the last ends in a hard break. */
function joinLines(para: readonly string[]): string {
  return para.map((l, k) => (k === para.length - 1 ? l : hardBreaks(l) ? `${l.slice(0, -1)}\n` : `${l} `)).join('');
}

function blocks(lines: readonly string[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const t = line.trim();
    if (t === '') { i++; continue; }

    if (t.startsWith('<!--')) {
      const cond = IF_LINE.exec(t);
      if (cond) {
        const name = cond[1] ?? '';
        const known = (CONDITIONS as readonly string[]).includes(name);
        let j = i + 1;
        for (let depth = 0; j < lines.length; j++) {
          const l = lines[j]!.trim();
          if (IF_LINE.test(l)) depth++;
          else if (END_LINE.test(l) && depth-- === 0) break;
        }
        if (!known) { out.push({ t: 'marker', name: `if ${name}`.trim() }); i++; continue; }
        if (j >= lines.length) { out.push({ t: 'marker', name: 'if-unclosed' }); i++; continue; }
        /* An `if` inside the passage is nested: its own line becomes a marker the check refuses, and its `end` is dropped with it. */
        let depth = 0;
        const inner = lines.slice(i + 1, j).map((l) => {
          if (IF_LINE.test(l.trim())) { depth++; return '<!-- kayfabb:if-nested -->'; }
          if (END_LINE.test(l.trim()) && depth > 0) { depth--; return ''; }
          return l;
        });
        out.push({ t: 'when', system: name === 'system-on' ? 'on' : 'off', blocks: blocks(inner) });
        i = j + 1;
        continue;
      }
      if (END_LINE.test(t)) { out.push({ t: 'marker', name: 'end' }); i++; continue; }
      const aside = ASIDE_LINE.exec(t);
      if (aside) { out.push(ICON.test(aside[1]!) ? { t: 'aside', name: aside[1]! } : { t: 'marker', name: `aside ${aside[1]!}` }); i++; continue; }
      const marker = MARKER_LINE.exec(t);
      if (marker) { out.push({ t: 'marker', name: marker[1]! }); i++; continue; }
      let j = i;
      while (j < lines.length && !lines[j]!.includes('-->')) j++;
      if (j < lines.length) { i = j + 1; continue; }
      /* Never closed: it is text, and the guide below it is still there. */
    } else {
      const heading = HEADING.exec(t);
      if (heading) { out.push({ t: 'heading', level: heading[1]!.length as 1 | 2 | 3 | 4, children: inline(heading[2]!) }); i++; continue; }
      if (RULE.test(t)) { out.push({ t: 'hr' }); i++; continue; }
      if (t.startsWith('>')) {
        const quoted: string[] = [];
        while (i < lines.length && lines[i]!.trim().startsWith('>')) { quoted.push(lines[i]!.trim().replace(/^>\s?/u, '')); i++; }
        out.push({ t: 'quote', blocks: blocks(quoted) });
        continue;
      }
      if (startsTable(lines, i)) {
        const head = cells(line).map(inline);
        i += 2;
        const rows: Inline[][][] = [];
        /* Every row is as wide as the header: a short one is padded with empty cells, a long one cut, so the screen draws a table. */
        while (i < lines.length && lines[i]!.trim() !== '' && lines[i]!.includes('|')) {
          const row = cells(lines[i]!).slice(0, head.length);
          while (row.length < head.length) row.push('');
          rows.push(row.map(inline));
          i++;
        }
        out.push({ t: 'table', head, rows });
        continue;
      }
      const item = ITEM.exec(line);
      if (item) {
        const ordered = /\d/u.test(item[2]!);
        const items: string[] = [];
        while (i < lines.length) {
          const m = ITEM.exec(lines[i]!);
          if (m && /\d/u.test(m[2]!) === ordered) { items.push(m[3]!.trim()); i++; continue; }
          if (lines[i]!.trim() === '') {
            let k = i;
            while (k < lines.length && lines[k]!.trim() === '') k++;
            const next = k < lines.length ? ITEM.exec(lines[k]!) : null;
            if (next && /\d/u.test(next[2]!) === ordered) { i = k; continue; }
            break;
          }
          if (/^\s{2,}\S/u.test(lines[i]!) && !m) { items[items.length - 1] += ` ${lines[i]!.trim()}`; i++; continue; }
          break;
        }
        out.push({ t: ordered ? 'ol' : 'ul', items: items.map(inline) });
        continue;
      }
    }

    const para: string[] = [t];
    i++;
    while (i < lines.length && lines[i]!.trim() !== '' && !startsBlock(lines, i)) { para.push(lines[i]!.trim()); i++; }
    out.push({ t: 'p', children: inline(joinLines(para)) });
  }
  return out;
}

/** The tree of a guide's Markdown. */
export function parse(md: string): Block[] {
  return blocks(md.replace(/\r\n?/gu, '\n').split('\n'));
}

/* --------------------------------------------------------------------- settings ---- */

/* 'spans': a map of spans, each said by its own path. */
type Kind = 'aura' | 'count' | 'span' | 'spans' | 'map';

/**
 * How each screen setting may be said. The record is typed by `ScreenSettings`' own keys, so a setting added there is a line to
 * decide here (null: not a number or a span, not for prose), and a path the guide names can never be one the page cannot say.
 */
const KINDS: { readonly [K in keyof ScreenSettings]-?: Kind | null } = {
  postsPerPage: 'count', searchLanguage: null, searchRankPool: 'count', hotReplies: 'count', editGrace: 'span', reactionCap: 'count', crowdPayEach: 'aura', crowdFloor: 'aura', crowdPayMost: 'count', charactersPerPlayer: 'count', invitesPerPlayer: 'count',
  inviteLifetime: 'span', turnCooldown: 'span', walletCap: 'aura', postMaxLength: 'count', titleMaxLength: 'count', pollOptionsMax: 'count', pollQuestionMax: 'count', pollOptionMax: 'count', pollLastsMin: 'span', pollLastsMax: 'span', registrationMode: null, pronouns: null,
  settlementLength: 'span', systemEnabled: null, seasonLength: 'span', setLasts: 'span', oldVoiceWindow: 'count', oldVoicePromptFloor: 'count', presencePollSeconds: 'count', presenceWindow: 'span', cardSettings: 'map', cardEconomy: 'map', economy: 'map', toastDefaults: null, groups: null, toastMs: 'count', poundWaits: 'spans',
};

const isSpan = (v: unknown): v is { readonly unit: string; readonly count: number } =>
  typeof v === 'object' && v !== null && typeof (v as { unit?: unknown }).unit === 'string' && Number.isFinite((v as { count?: unknown }).count);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A count said in prose: in a sentence, zero through nine in words (`countWords`); opening one, all of it in words with a capital. */
const sayCount = (n: number, opens: boolean): string => {
  if (!opens) return countWords(n);
  const said = numberWords(n);
  return said.charAt(0).toUpperCase() + said.slice(1);
};

/**
 * One setting said for a player, or undefined when the path names nothing sayable. Aura (the wallet's cap, and any card economy number
 * named `….price`) is two decimals of an orb, as the HUD says it, and stays in digits; a count is said as prose says one (engine/ui/number-words.ts):
 * "six", "20", and opening a sentence (`opens`, written `{{Setting:path}}`) "Six", "Twenty"; a span is its count so said and its unit,
 * "one day", "30 days". A number in a map other than a price is a card's own figure, possibly a percentage or a step, and is itself.
 */
export function settingText(path: string, settings: ScreenSettings, opens = false): string | undefined {
  const dot = path.indexOf('.');
  const head = dot < 0 ? path : path.slice(0, dot);
  const rest = dot < 0 ? '' : path.slice(dot + 1);
  if (!Object.hasOwn(KINDS, head)) return undefined;
  const kind = KINDS[head as keyof ScreenSettings];
  const value = (settings as unknown as Record<string, unknown>)[head];
  if (kind === 'map') {
    if (rest === '' || typeof value !== 'object' || value === null || !Object.hasOwn(value, rest)) return undefined;
    const n = (value as Record<string, unknown>)[rest];
    if (!finite(n)) return undefined;
    return head === 'cardEconomy' && rest.endsWith('.price') ? figure(n) : String(n);
  }
  const saySpan = (span: unknown): string | undefined => (isSpan(span) ? `${sayCount(span.count, opens)}${spanWords(span as Parameters<typeof spanWords>[0]).slice(String(span.count).length)}` : undefined);
  if (kind === 'spans') return typeof value === 'object' && value !== null && Object.hasOwn(value, rest) ? saySpan((value as Record<string, unknown>)[rest]) : undefined;
  if (rest !== '' || kind === null) return undefined;
  if (kind === 'span') return saySpan(value);
  if (!finite(value)) return undefined;
  return kind === 'aura' ? figure(value) : sayCount(value, opens);
}
