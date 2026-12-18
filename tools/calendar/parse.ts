/**
 * The calendar extraction's parsers: pure functions from Wikipedia's raw wikitext and Wikidata's SPARQL JSON to facts
 * (design sections 4, 5 and 7 of docs/plans/2026-12-18-staff-pitches-design.md).
 *
 * A fact is a month-day, a year, a kind, the names it involves, a cleaned line and where it came from. The line is
 * working material for whoever drafts the calendar's own words; section 7 keeps Wikipedia's sentences out of the
 * committed calendar (CC BY-SA), so nothing here writes a `text` anywhere permanent. `longestSharedRun` is the measure
 * the drafting uses to prove no drafted line shares a run of eight words with its source.
 *
 * The parsing reads sections by their headings at any level and tables by their header words, never by position,
 * because the pages are hand-edited and the column order is not stable from year to year. A line dated only by month,
 * season or year gives nothing (section 5). Nothing here touches the network or the disk: tools/calendar/extract.ts
 * does, by hand.
 */

export interface Fact { day: string; year: number; kind: string; names: string[]; text: string; source: string }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)';
const BUSINESS_RE = /\b(?:acquired|acquires|merged|founded|closed|defunct)\b|\bbankrupt/i;
const DASH = '[\\u2013\\u2014-]';

export function cleanWikitext(text: string): string {
  let t = text.replace(/<!--[\s\S]*?-->/g, '');
  t = t.replace(/<ref\b[^>]*\/>/gi, '').replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '');
  // Links first, innermost first, so a piped link inside a template or a caption link inside a File link resolves
  // before the thing holding it is split on its pipes. File, Image and Category links go whole.
  for (let prev = ''; prev !== t;) {
    prev = t;
    t = t.replace(/\[\[([^[\]]*)\]\]/g, (_m, body: string) => {
      const parts = body.split('|');
      if (/^\s*:?\s*(?:file|image|category|media)\s*:/i.test(parts[0] ?? '')) return '';
      return parts.length > 1 ? parts.slice(1).join('|') : (parts[0] ?? '');
    });
  }
  // Then templates, innermost first.
  for (let prev = ''; prev !== t;) {
    prev = t;
    t = t.replace(/\{\{([^{}]*)\}\}/g, (_m, body: string) => {
      const parts = body.split('|');
      return /^\s*abbr\s*$/i.test(parts[0] ?? '') ? (parts[1] ?? '') : '';
    });
  }
  t = t.replace(/\[https?:\/\/[^\s\]]+\s+([^\]]*)\]/g, '$1').replace(/\[https?:\/\/[^\s\]]+\]/g, '');
  t = t.replace(/'{2,5}/g, '');
  // A block tag separates words; an inline tag inside a word (H<sub>2</sub>O) does not.
  t = t.replace(/<\/?(?:br|p|div|li|ul|ol|dl|dt|dd|tr|td|th|table|hr|h[1-6]|blockquote)\b[^>]*>/gi, ' ');
  t = t.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/** Remove `[[File:…]]`, `[[Image:…]]`, `[[Category:…]]` and `[[Media:…]]` links whole, links inside their captions too. */
function dropNamespaceLinks(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length;) {
    if (/^\[\[\s*:?\s*(?:file|image|category|media)\s*:/i.test(raw.slice(i, i + 20))) {
      let depth = 0;
      let j = i;
      for (; j < raw.length; j++) {
        const two2 = raw.slice(j, j + 2);
        if (two2 === '[[') { depth++; j++; } else if (two2 === ']]') { depth--; j++; if (depth === 0) { j++; break; } }
      }
      i = j;
    } else out += raw[i++];
  }
  return out;
}

/** The person a death line is about: the link at its start, else the words before the first comma; never a later link. */
function deathName(raw: string): string[] {
  const t = dropNamespaceLinks(raw).trim().replace(/^'{2,5}/, '');
  const link = /^\[\[([^\]|]+)/.exec(t);
  if (link) return [(link[1] ?? '').split('#')[0]!.trim()].filter(Boolean);
  const name = cleanWikitext(t.split(',')[0] ?? '');
  return name ? [name] : [];
}

/** Link targets of the raw wikitext, in order, with a section anchor dropped and files and categories left out. */
function linkTargets(rawText: string): string[] {
  const raw = dropNamespaceLinks(rawText);
  const out: string[] = [];
  for (const m of raw.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) {
    const target = (m[1] ?? '').split('#')[0]!.trim();
    if (!target || /^(?:file|image|category|media):/i.test(target) || out.includes(target)) continue;
    out.push(target);
  }
  return out;
}

/** Split on `sep` outside of `[[ ]]` and `{{ }}`. */
function splitOutside(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (two === '[[' || two === '{{') { depth++; cur += two; i++; continue; }
    if ((two === ']]' || two === '}}') && depth > 0) { depth--; cur += two; i++; continue; }
    if (depth === 0 && text.startsWith(sep, i)) { parts.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += text[i];
  }
  parts.push(cur);
  return parts;
}

interface Cell { raw: string; rowspan: number }

/** `rowspan="2" | June` → its value and span; a pipe that is not after an attribute stays in the value. */
function parseCell(text: string): Cell {
  const parts = splitOutside(text, '|');
  let raw = text;
  let rowspan = 1;
  if (parts.length > 1 && /^\s*[\w-]+\s*=/.test(parts[0]!)) {
    raw = parts.slice(1).join('|');
    const m = /rowspan\s*=\s*["']?(\d+)/i.exec(parts[0]!);
    if (m) rowspan = Math.max(1, Number(m[1]));
  }
  return { raw: raw.trim(), rowspan };
}

type Role = 'month' | 'day' | 'date' | 'name' | 'platform' | 'event';

function roleOf(header: string): Role | null {
  const h = cleanWikitext(header).toLowerCase();
  if (/month/.test(h)) return 'month';
  if (/\bday\b/.test(h)) return 'day';
  if (/date/.test(h)) return 'date';
  if (/platform/.test(h)) return 'platform';
  if (/event/.test(h)) return 'event';
  if (/console|hardware|title|game|name/.test(h)) return 'name';
  return null;
}

interface Row { cells: string[]; roles: (Role | null)[] }

/** The data rows of a `{| … |}` table, each cell's raw text with its column's role, rowspans carried. */
function tableRows(lines: string[]): Row[] {
  const rows: Row[] = [];
  let roles: (Role | null)[] = [];
  let headers: string[] = [];
  let current: { header: boolean; cells: Cell[] } | null = null;
  const pending: ({ raw: string; left: number } | undefined)[] = [];
  const flush = () => {
    if (!current) return;
    const row = current;
    current = null;
    if (row.cells.length === 0) return;
    if (row.header) { headers = row.cells.map((c) => c.raw); roles = headers.map(roleOf); return; }
    const cells: string[] = [];
    let next = 0;
    for (let col = 0; next < row.cells.length || pending[col]; col++) {
      const held = pending[col];
      if (held && held.left > 0) { cells.push(held.raw); held.left--; if (held.left === 0) pending[col] = undefined; continue; }
      const cell = row.cells[next++];
      if (!cell) break;
      cells.push(cell.raw);
      if (cell.rowspan > 1) pending[col] = { raw: cell.raw, left: cell.rowspan - 1 };
    }
    rows.push({ cells, roles });
  };
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('{|') || t.startsWith('|}') || t.startsWith('|+')) { if (t.startsWith('|}')) flush(); continue; }
    if (t.startsWith('|-')) { flush(); current = { header: false, cells: [] }; continue; }
    if (t.startsWith('!') || t.startsWith('|')) {
      const header = t.startsWith('!');
      current ??= { header, cells: [] };
      if (header && current.cells.length === 0) current.header = true;
      else if (!header) current.header = false;
      const body = t.slice(1);
      const pieces = splitOutside(header ? body.replace(/!!/g, '||') : body, '||');
      for (const p of pieces) current.cells.push(parseCell(p));
      continue;
    }
    if (current && current.cells.length > 0 && t) {
      const last = current.cells[current.cells.length - 1]!;
      last.raw = `${last.raw} ${t}`.trim();
    }
  }
  flush();
  return rows;
}

function monthNumber(word: string): number {
  const w = word.toLowerCase().replace(/\.$/, '');
  const i = MONTHS.findIndex((m) => m === w || (w.length >= 3 && m.startsWith(w.slice(0, 3)) && w.length <= 4));
  return i + 1;
}

const two = (n: number) => String(n).padStart(2, '0');

/** "March 4", "4 March", or a month cell and a day cell; null when either is missing. */
function dayOfRow(row: Row): string | null {
  const at = (r: Role) => { const i = row.roles.indexOf(r); return i >= 0 ? cleanWikitext(row.cells[i] ?? '') : ''; };
  const monthText = at('month');
  const dayText = at('day');
  if (monthText || dayText) {
    const m = new RegExp(`^${MONTH_RE}`, 'i').exec(monthText);
    const d = /^(\d{1,2})\b/.exec(dayText);
    if (!m || !d) return null;
    return dayString(monthNumber(m[0]), Number(d[1]));
  }
  const date = at('date');
  const a = new RegExp(`^(${MONTH_RE})\\.?\\s+(\\d{1,2})\\b`, 'i').exec(date);
  if (a) return dayString(monthNumber(a[1]!), Number(a[2]));
  const b = new RegExp(`^(\\d{1,2})\\s+(${MONTH_RE})\\b`, 'i').exec(date);
  if (b) return dayString(monthNumber(b[2]!), Number(b[1]));
  return null;
}

function dayString(month: number, day: number): string | null {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? `${two(month)}-${two(day)}` : null;
}

type Section = 'hardware' | 'events-table' | 'events' | 'business' | 'legal' | 'deaths' | 'releases';

function sectionOf(heading: string): Section | null {
  const h = cleanWikitext(heading).toLowerCase();
  if (/hardware/.test(h)) return 'hardware';
  if (/major events/.test(h)) return 'events-table';
  if (/^events$/.test(h)) return 'events';
  if (/^business/.test(h)) return 'business';
  if (/lawsuits|^legal/.test(h)) return 'legal';
  if (/^(?:notable )?deaths?$/.test(h)) return 'deaths';
  if (/releas/.test(h) && !/film|television/.test(h)) return 'releases';
  return null;
}

// "Month D", "Month D–D", either with ", YYYY" after the day, or "D Month" / "D–D Month"; then a dash before the text.
const YEAR = '(?:,?\\s*\\d{4})?';
const BULLET_RE = new RegExp(`^\\*+\\s*(?:\\[{0,2}(${MONTH_RE})\\.?\\s+(\\d{1,2})\\]{0,2}(?:${DASH}\\d{1,2})?${YEAR}|(\\d{1,2})(?:${DASH}\\d{1,2})?\\s+\\[{0,2}(${MONTH_RE})\\]{0,2}${YEAR})\\s*${DASH}\\s*(.*)$`, 'i');

export function yearFacts(wikitext: string, year: number): Fact[] {
  const source = `Wikipedia: ${year} in video games`;
  const facts: Fact[] = [];
  const mk = (kind: string, day: string, names: string[], text: string): void => { facts.push({ day, year, kind, names, text, source }); };
  let section: { kind: Section; level: number } | null = null;
  let table: string[] | null = null;
  const lines = wikitext.split(/\r?\n/);

  const readTable = (tableLines: string[], kind: Section): void => {
    for (const row of tableRows(tableLines)) {
      const day = dayOfRow(row);
      if (!day) continue;
      const cell = (r: Role) => { const i = row.roles.indexOf(r); return i >= 0 ? (row.cells[i] ?? '') : ''; };
      const rest = row.cells.filter((_c, i) => !['month', 'day', 'date'].includes(row.roles[i] ?? ''));
      if (kind === 'hardware' || kind === 'releases') {
        const nameRaw = cell('name');
        const names = linkTargets(nameRaw).slice(0, 1);
        const cleanName = cleanWikitext(nameRaw);
        if (names.length === 0 && cleanName) names.push(cleanName);
        if (names.length === 0) continue;
        const text = kind === 'releases'
          ? [cleanName, cleanWikitext(cell('platform'))].filter(Boolean).join(' – ')
          : cleanWikitext(rest.join(' – '));
        mk(kind === 'hardware' ? 'hardware' : 'release', day, names, text);
      } else {
        const eventRaw = cell('event') || rest.join(' ');
        const text = cleanWikitext(eventRaw);
        if (!text) continue;
        const names = linkTargets(eventRaw);
        if (kind === 'legal') mk('legal', day, names, text);
        else if (kind === 'deaths') mk('memorial', day, deathName(eventRaw), text);
        else if (kind === 'business') mk('business', day, names, text);
        else mk(BUSINESS_RE.test(text) ? 'business' : 'event', day, names, text);
      }
    }
  };

  for (const line of lines) {
    const heading = /^(=+)\s*(.*?)\s*=+\s*$/.exec(line);
    if (table === null && heading) {
      const level = heading[1]!.length;
      const kind = sectionOf(heading[2]!);
      if (kind) section = { kind, level };
      else if (!section || level <= section.level) section = null;
      continue;
    }
    if (!section) continue;
    if (table === null && line.trim().startsWith('{|')) { table = [line]; continue; }
    if (table !== null) {
      table.push(line);
      if (line.trim().startsWith('|}')) { readTable(table, section.kind); table = null; }
      continue;
    }
    const m = BULLET_RE.exec(line.replace(/'{2,}/g, ''));
    if (!m) continue;
    const day = m[1] ? dayString(monthNumber(m[1]), Number(m[2])) : dayString(monthNumber(m[4]!), Number(m[3]));
    if (!day) continue;
    const raw = m[5] ?? '';
    const text = cleanWikitext(raw);
    switch (section.kind) {
      case 'events': mk('event', day, linkTargets(raw), text); break;
      case 'events-table': mk(BUSINESS_RE.test(text) ? 'business' : 'event', day, linkTargets(raw), text); break;
      case 'business': mk('business', day, linkTargets(raw), text); break;
      case 'legal': mk('legal', day, linkTargets(raw), text); break;
      case 'deaths': mk('memorial', day, deathName(raw), text); break;
      default: break;
    }
  }
  if (table !== null && section) readTable(table, section.kind);
  return facts;
}

export function wikidataFacts(json: unknown, kind: 'business' | 'birthday'): Fact[] {
  const bindings = (json as { results?: { bindings?: unknown } } | null)?.results?.bindings;
  if (!Array.isArray(bindings)) return [];
  const facts: Fact[] = [];
  for (const b of bindings as Record<string, { value?: unknown } | undefined>[]) {
    const uri = b['x']?.value;
    const label = b['xLabel']?.value;
    const d = b['d']?.value;
    if (typeof uri !== 'string' || typeof label !== 'string' || typeof d !== 'string') continue;
    const q = /(Q\d+)$/.exec(uri)?.[1];
    const date = /^(-?\d{1,6})-(\d{2})-(\d{2})/.exec(d);
    if (!q || !date || /^Q\d+$/.test(label.trim()) || !label.trim()) continue;
    facts.push({ day: `${date[2]}-${date[3]}`, year: Number(date[1]), kind, names: [label.trim()], text: label.trim(), source: `Wikidata: ${q}` });
  }
  return facts;
}

export function firstReleases(facts: Fact[]): Fact[] {
  const earliest = new Map<string, Fact>();
  const when = (f: Fact) => `${String(f.year).padStart(6, '0')}-${f.day}`;
  for (const f of facts) {
    const name = f.names[0];
    if (f.kind !== 'release' || name === undefined) continue;
    const seen = earliest.get(name);
    if (!seen || when(f) < when(seen)) earliest.set(name, f);
  }
  return facts.filter((f) => f.kind !== 'release' || f.names[0] === undefined || earliest.get(f.names[0]) === f);
}

/** A release stays when a listed platform is a whole word, in any case, in its platform cell; other kinds always stay. */
export function onPlatforms(fact: Fact, platforms: string[]): boolean {
  if (fact.kind !== 'release' || platforms.length === 0) return true;
  const cell = platformOf(fact);
  return platforms.some((p) => new RegExp(`(?<![A-Za-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(cell));
}

/** First releases over every release, then the platform filter: a release is kept only when it is the game's first. */
export function releasesOnPlatforms(facts: Fact[], platforms: string[]): Fact[] {
  return firstReleases(facts).filter((f) => onPlatforms(f, platforms));
}

/** The platform cell a release fact's text ends with (`<game> – <platform>`), or '' when it has none. */
export function platformOf(fact: Fact): string {
  const i = fact.text.lastIndexOf(' – ');
  return i >= 0 ? fact.text.slice(i + 3) : '';
}

function words(s: string): string[] {
  return s.toLowerCase().replace(/['\u2019]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
}

export function longestSharedRun(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  let best = 0;
  let prev: number[] = new Array<number>(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const cur: number[] = new Array<number>(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) {
      if (x[i - 1] === y[j - 1]) { cur[j] = prev[j - 1]! + 1; if (cur[j]! > best) best = cur[j]!; }
    }
    prev = cur;
  }
  return best;
}
