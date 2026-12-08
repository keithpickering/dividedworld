/**
 * Guard: an instance's theme is a stylesheet of `--kb-*` custom properties and nothing else.
 *
 *   node tools/check-theme.mjs
 *
 * A theme is how an instance looks (docs/plans/2026-10-29-screens-design.md, section 12), and the
 * engine's screens read it only through the tokens in engine/ui/tokens.css. A theme file is still a
 * stylesheet, so nothing but this check stops it from also writing `.kb-hud { display: none }`,
 * hiding the HUD or a game effect from every player, or from setting `--kb-size-body: 0`, which
 * makes the text vanish. Both look right in the house colors and change no test, so the file is read
 * on every build rather than trusted.
 *
 * Read: every `instances/<name>/ui/*.css` and `instances/<name>/ui/themes/*.css`. After comments are removed it may hold only
 *
 *   :root { … }                                     light
 *   :root[data-kb-mode="dark"] { … }                dark, as a player who chose it gets it
 *   :root[data-kb-mode="light"] { … }               light, if the theme needs it
 *   @media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { … } }   dark as the device gets it
 *
 * each at most once, and every declaration in them is a `--kb-*` custom property. A second block with the
 * same selector is refused: the browser lays it over the first, so a reader of the file (and a reviewer of a
 * diff that touches only the first) sees colors the page does not show. engine/ui/contrast.ts reads every
 * block in order as the browser does, so contrast holds either way; this keeps the file saying what it does. A size token (`--kb-size-*`, `--kb-line`, and `--kb-board-max`, the board's column)
 * must be a plain positive number with an optional unit: a `calc()` or a `var()` cannot be shown
 * positive, so it is refused, and 0 or less hides the text it sizes. A theme may add a size token the
 * engine does not name; the engine ignores it.
 *
 * No token's value may name `url(`, `image-set(`, `src(`, `image(`, `cross-fade(` or `element(`: an image a theme fetches
 * can watch who reads a page, so a theme draws with gradients, colors and SVG written into the theme itself, and any other
 * art is the instance's own file (the screens design, section 12). Spelling cannot be matched closed, since CSS decodes
 * `\75rl(` and `u\72l(` into `url(`, so a backslash in a value outside a quoted string is refused outright; a quoted
 * string is let through, as it names no function.
 *
 * The one `url(` let through is an SVG written into the value: `url("data:image/svg+xml,<svg ...>")`, quoted, plain
 * (never base64, which this cannot read), with no backslash in it (CSS decodes an escape inside a string too). It fetches
 * nothing, so it watches nobody; its text is percent-decoded and held to what a card's art is held to
 * (tools/check-card-art.mjs, rule 6 and the hostile cases): nothing in it runs, and every reference stays inside it, as a
 * second wall behind the browser, which loads nothing from an SVG drawn as a background. engine/ui/contrast.ts reads its
 * colors, so the text over it is held as it is over a gradient.
 *
 * Also read: each instance's `ui/index.ts`. Every `href` in its `themes` list must be an identifier
 * imported from a `*.css?url` file that sits in that instance's own ui/ folder (or its ui/themes/) and is in the tree, so
 * the file the page loads as a theme is a file this check has read.
 *
 * And the game's own pieces (GAME_PIECE_TOKENS: orbs, sweet, salty, pepperoni, gold, the badge font, the pips) must be the house
 * theme's value in each theme of `ui/themes/`, in the mode that theme shows: only one sheet loads, so a theme that drifts or
 * leaves one out changes the game's pieces for every player who picks it.
 *
 * Read from git, so an untracked scratch file neither fails the build nor makes it pass. The
 * detection is exported and pure so tools/test-theme.mjs drives every branch red.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { safetyFaults } from './art-files.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const THEME_FILE = /^instances\/([^/]+)\/ui\/(?:themes\/)?[^/]+\.css$/;
export const UI_INDEX = /^instances\/([^/]+)\/ui\/index\.ts$/;

const SELECTORS = new Set([':root', ':root[data-kb-mode="dark"]', ':root[data-kb-mode="light"]']);
const DEVICE_QUERY = '@media(prefers-color-scheme:dark)';
const DEVICE_SELECTOR = ':root:not([data-kb-mode="light"])';
/* A fetch: url( in any spelling, image-set()/src() which take a bare string as a url, and image()/cross-fade()/element(),
   which name or copy a picture. Case-blind, space before the paren allowed. A CSS escape in the name (\75rl) is caught by ESCAPE. */
const FETCHES = /(?<![a-z0-9_])(?:url|image-set|-webkit-image-set|src|image|cross-fade|-webkit-cross-fade|element|-moz-element)\s*\(/i;
/* Browsers decode a backslash escape in a function name (`\75rl(` is `url(`), so no pattern on the spelling can be closed:
   a backslash anywhere in a value outside a quoted string is refused instead, and no token a theme needs has one. */
const ESCAPE = /\\/;
/* An SVG written into a value: a quoted, plain data: URI. The quote it opens with closes it, since no backslash may escape one. */
const INLINE_SVG = /url\(\s*(["'])data:image\/svg\+xml,(.*?)\1\s*\)/gis;
/** Faults of each inline SVG in a token's value, and the value with them taken out, for the reading that follows. */
function inlineSvgFaults(name, value) {
  const faults = [];
  for (const m of value.matchAll(INLINE_SVG)) {
    if (m[2].includes('\\')) { faults.push(`${name}: its inline SVG holds a backslash; CSS decodes an escape inside a string, so one can hide what the SVG says`); continue; }
    let svg;
    try { svg = decodeURIComponent(m[2]); } catch { faults.push(`${name}: its inline SVG has a percent-escape that does not decode, so it cannot be read`); continue; }
    faults.push(...safetyFaults(`${name}: its inline SVG`, svg));
  }
  return { faults, rest: value.replace(INLINE_SVG, '""') };
}
const withoutStrings = (v) => v.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
const SIZE_TOKEN = /^--kb-(size-[a-z0-9-]+|line|board-max)$/;

/** A stylesheet with its comments blanked to spaces, so lines keep their numbers; strings are skipped whole. */
function withoutComments(text) {
  let out = '';
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const j = close === -1 ? text.length : close + 2;
      out += text.slice(i, j).replace(/[^\n]/g, ' ');
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** The index of the first of `stops` at depth 0 of parentheses and brackets, outside strings, from `i`; -1 if none. */
function scanTo(text, i, stops) {
  let depth = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
    } else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth <= 0 && stops.includes(c)) return i;
  }
  return -1;
}

/** The index of the `}` closing the `{` at `open`, counting nested braces and skipping strings; -1 if unclosed. */
function closeOf(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

const squash = (s) => s.replace(/\s+/g, ' ').trim().replace(/'/g, '"');

const DISPLAYS = new Set(['none', 'inline-grid', 'inline-block']);
const DISPLAY_TOKENS = ['--kb-button-glyph', '--kb-folder-art', '--kb-folder-own'];
const PX = /^(\d*\.?\d+)px$/;
const SCENE_LAYER = /^url\(\s*(["'])data:image\/svg\+xml,.*\1\s*\)\s*(.*)$/is;
const SKEW_LIMIT = 20;
const FOLDER_DRAWINGS = ['--kb-folder-old', '--kb-folder-new', '--kb-folder-hot', '--kb-folder-new-hot'];
const FOLDER_SLOT = [...FOLDER_DRAWINGS, '--kb-folder-art', '--kb-folder-own'];

/**
 * The period tokens' own limits (the period themes design, section 3), read from one block's declarations in order: a display token
 * holds only a display the engine reads, and the skew is held to a slant a button can still be read in. `lineAt` maps a
 * declaration's offset in the block to its line. The scene is held per mode, by `sceneFaults`.
 */
function periodFaults(decls, lineAt, file, out) {
  for (const [name, value, at] of decls) {
    const say = (why) => out.push({ file, line: lineAt(at), why });
    if (DISPLAY_TOKENS.includes(name) && !DISPLAYS.has(value)) say(`${name}: ${value} is not none, inline-grid or inline-block, the displays its slot is drawn in`);
    if (name === '--kb-button-skew') {
      const m = value.match(/^(-?\d*\.?\d+)deg$/);
      if (!m || Math.abs(parseFloat(m[1])) > SKEW_LIMIT) say(`--kb-button-skew: ${value} is not an angle in degrees between -${SKEW_LIMIT}deg and ${SKEW_LIMIT}deg`);
    }
  }
}

/** A value's tokens split on spaces outside parentheses and quotes. */
function spaceTokens(text) {
  const tokens = [];
  let depth = 0, quote = '', cur = '';
  for (const c of text) {
    if (quote) { cur += c; if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (/\s/.test(c) && depth <= 0) { if (cur) tokens.push(cur); cur = ''; } else cur += c;
  }
  if (cur) tokens.push(cur);
  return tokens;
}

const ZERO = /^0*\.?0+(px|%)?$/;
/** Whether a background position stands at the banner's foot: `bottom` (with a zero offset if one follows it), or `<x> 100%`. */
function atFoot(position) {
  const t = spaceTokens(position.toLowerCase());
  if (t.length === 0 || t.length > 4 || t.includes('top')) return false;
  const i = t.indexOf('bottom');
  if (i === -1) return t.length === 2 && /^\d*\.?\d+%$/.test(t[1]) && parseFloat(t[1]) === 100;
  const next = t[i + 1];
  return next === undefined || !/^[-+.\d]/.test(next) || ZERO.test(next) || /^-\d*\.?\d+(px|%)?$/.test(next);
}
const REPEATS = new Set(['repeat-x', 'no-repeat', 'repeat no-repeat', 'space no-repeat', 'round no-repeat', 'no-repeat no-repeat']);
/* A box keyword sets the layer's origin and clip. Only the border and padding boxes keep 100% at the banner's foot: a content-box origin
 * stands the strip on the content's foot, which the banner's padding (its clear among it) lifts behind the words. */
const BOX = new Set(['border-box', 'padding-box']);

/**
 * The scene of one mode, as it applies there (`scene` and `clear` the mode's effective values, a block's own over the root's). A
 * scene is a strip along the banner's foot: it sets its clear (the tallest the strip stands, a plain pixel length), and every layer
 * is an inline SVG at the foot, repeating no further than across, with a size whose height is a pixel length within the clear, so
 * no part of a scene can stand behind the words, where the contrast check cannot hold it.
 */
function sceneFaults(scene, clearText, say, name = '--kb-banner-scene') {
  if (scene === undefined || scene.trim() === 'none') return;
  const clear = clearText === undefined ? null : clearText.match(PX);
  if (clearText === undefined) say(`${name} is set without --kb-banner-scene-clear in the same block or the root; the clear says how tall the strip stands, and the words are held clear of it`);
  else if (!clear) say(`--kb-banner-scene-clear: ${clearText} is not a plain pixel length`);
  let at = 0;
  for (let n = 1; at <= scene.length; n++) {
    const comma = scanTo(scene, at, [',']);
    const layer = scene.slice(at, comma === -1 ? scene.length : comma).trim();
    at = comma === -1 ? scene.length + 1 : comma + 1;
    const m = layer.match(SCENE_LAYER);
    if (!m) { say(`${name}: layer ${n} is not an inline SVG (url("data:image/svg+xml,...")); a gradient or a color cannot be shown to stay clear of the words`); continue; }
    const parts = m[2].replace(/\s+/g, ' ').trim().split('/');
    const size = parts.length === 2 ? spaceTokens(parts[1]) : [];
    if (parts.length !== 2 || parts[0].trim() === '' || size.length < 2) { say(`${name}: layer ${n} has no position and size ("0 100% / 200px 20px"), so its height is not known to be within the clear`); continue; }
    const [, height, ...tail] = size;
    if (!atFoot(parts[0])) say(`${name}: layer ${n}'s position ${parts[0].trim()} is not the banner's foot (bottom, or "<x> 100%"), so it could stand behind the words`);
    let end = tail.length;
    while (end > 0 && tail.length - end < 2 && BOX.has(tail[end - 1].toLowerCase())) end--;
    const repeatTail = tail.slice(0, end).join(' ').toLowerCase();
    if (!REPEATS.has(repeatTail)) say(`${name}: layer ${n} ends with "${tail.join(' ')}"; after the size it may hold only a repeat keyword along the foot (repeat-x or no-repeat, then border-box or padding-box if wanted), since the default repeat tiles the strip up behind the words`);
    if (!PX.test(height)) say(`${name}: layer ${n}'s size height ${height} is not a plain pixel length (like 20px), so its height is not known to be within the clear`);
    else if (clear && parseFloat(height) > parseFloat(clear[1])) say(`${name}: layer ${n} is ${height} tall, taller than the ${clearText} clear, so it could stand behind the words`);
  }
}

/** Faults of one rule's declarations. */
function declarationFaults(body, at, lineOf, file, out) {
  periodFaults(declarationsOf(body), (i) => lineOf(at + i), file, out);
  let i = 0;
  while (i < body.length) {
    const semi = scanTo(body, i, [';']);
    const end = semi === -1 ? body.length : semi;
    const decl = body.slice(i, end);
    const lead = decl.length - decl.trimStart().length;
    const line = lineOf(at + i + lead);
    i = end + 1;
    if (!decl.trim()) continue;
    const colon = decl.indexOf(':');
    const name = colon === -1 ? decl.trim() : decl.slice(0, colon).trim();
    const value = colon === -1 ? '' : decl.slice(colon + 1).replace(/!\s*important\s*$/i, '').trim();
    const svg = inlineSvgFaults(name, value);
    if (!/^--kb-[a-z0-9-]+$/.test(name)) {
      out.push({ file, line, why: `"${name.slice(0, 40)}" is not a --kb-* custom property; a theme sets tokens and nothing else` });
    } else if (ESCAPE.test(withoutStrings(value))) {
      out.push({ file, line, why: `${name}: has a backslash outside a quoted string; an escape can spell url() and fetch an image, so a theme value has none` });
    } else if (FETCHES.test(svg.rest)) {
      out.push({ file, line, why: `${name}: names url(), and a theme's art must be an SVG written into it (url("data:image/svg+xml,...")) or the instance's own file, never a fetch; an outside image can watch who reads a page` });
    } else if (svg.faults.length) {
      for (const why of svg.faults) out.push({ file, line, why });
    } else if (SIZE_TOKEN.test(name)) {
      const m = value.match(/^(\d*\.?\d+)([a-z%]*)$/i);
      if (!m) out.push({ file, line, why: `${name}: ${value} is not a plain positive number with an optional unit, so it cannot be shown to size text above zero` });
      else if (!(parseFloat(m[1]) > 0)) out.push({ file, line, why: `${name}: ${value} is not above zero, which hides the text it sizes` });
    }
  }
}

/** A rule body's declarations in order, as `[name, value, offset]`; the value keeps its text, minus a trailing `!important`, and the offset is where the declaration starts in the body. */
function declarationsOf(body) {
  const out = [];
  let i = 0;
  while (i < body.length) {
    const semi = scanTo(body, i, [';']);
    const end = semi === -1 ? body.length : semi;
    const decl = body.slice(i, end);
    const lead = decl.length - decl.trimStart().length;
    const start = i + lead;
    i = end + 1;
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    out.push([decl.slice(0, colon).trim(), decl.slice(colon + 1).replace(/!\s*important\s*$/i, '').trim(), start]);
  }
  return out;
}

/**
 * The tokens of a theme's blocks, by the mode the browser shows them in, each a Map of name to value in file order (a later
 * declaration wins, as in the browser): `root` is `:root`; `light` is `:root[data-kb-mode="light"]`; `dark` is the device-dark
 * query's block and `:root[data-kb-mode="dark"]` together. The theme preview (tools/theme-preview.mjs) reads a theme through
 * this, so the picker's miniature and the contract this file holds are one parse. A block outside the contract is not read here;
 * `themeFaults` is what refuses it.
 * @param {string} raw the stylesheet's text
 */
export function themeBlocks(raw) {
  const at = blocksAt(withoutComments(raw));
  const plain = (map) => new Map([...map].map(([name, { value }]) => [name, value]));
  return { root: plain(at.root), light: plain(at.light), dark: plain(at.dark) };
}

/** `themeBlocks` over comment-free text, each token as `{ value, at }`, `at` its declaration's offset in the text. */
function blocksAt(text) {
  const blocks = { root: new Map(), light: new Map(), dark: new Map(), device: new Map(), chosen: new Map() };
  const rules = (from, to, inMedia) => {
    let i = from;
    while (i < to) {
      const stop = scanTo(text, i, ['{', ';', '}']);
      if (stop === -1 || stop >= to || text[stop] !== '{') { i = stop === -1 || stop >= to ? to : stop + 1; continue; }
      const close = closeOf(text, stop);
      if (close === -1 || close >= to) return;
      const sel = squash(text.slice(i, stop)).replace(/\s*([\[\]=])\s*/g, '$1');
      if (!inMedia && sel.startsWith('@')) rules(stop + 1, close, true);
      else {
        const kind = inMedia ? 'device' : sel === ':root' ? 'root' : sel === ':root[data-kb-mode="dark"]' ? 'chosen' : sel === ':root[data-kb-mode="light"]' ? 'light' : null;
        if (kind) for (const [name, value, at] of declarationsOf(text.slice(stop + 1, close))) {
          for (const target of kind === 'device' || kind === 'chosen' ? [blocks[kind], blocks.dark] : [blocks[kind]]) target.set(name, { value, at: stop + 1 + at });
        }
      }
      i = close + 1;
    }
  };
  rules(0, text.length, false);
  return blocks;
}

/**
 * Every departure of theme stylesheets from the contract, as `{ file, line, why }`; [] is clean.
 * @param {Record<string, string>} files repository path to text
 */
export function themeFaults(files) {
  const out = [];
  for (const [file, raw] of Object.entries(files)) {
    if (!THEME_FILE.test(file)) continue;
    const text = withoutComments(raw);
    const lineOf = (i) => text.slice(0, i).split('\n').length;
    /** each selector's first block, by line: a repeat is refused */
    const firstAt = new Map();

    /** Rules of one level: `inMedia` allows only the device-dark selector, else only the three top-level ones. */
    const rules = (from, to, inMedia) => {
      let i = from;
      while (i < to) {
        while (i < to && /\s/.test(text[i])) i++;
        if (i >= to) break;
        const line = lineOf(i);
        if (text[i] === '}') { out.push({ file, line, why: 'a closing brace with no block open' }); i++; continue; }
        const stop = scanTo(text, i, ['{', ';', '}']);
        if (stop === -1 || stop >= to || text[stop] !== '{') {
          out.push({ file, line, why: text[stop] === ';' ? `"${squash(text.slice(i, stop)).slice(0, 40)}" is a statement; a theme holds only rules` : 'a block that is never opened' });
          i = stop === -1 || stop >= to ? to : stop + 1;
          continue;
        }
        const prelude = text.slice(i, stop);
        const close = closeOf(text, stop);
        if (close === -1 || close >= to) {
          out.push({ file, line, why: `the block opened by "${squash(prelude).slice(0, 40)}" is never closed` });
          return;
        }
        const body = [stop + 1, close];
        const sel = squash(prelude);
        if (!inMedia && sel.startsWith('@')) {
          const query = sel.toLowerCase().replace(/\s*:\s*/g, ':').replace(/\s+/g, '');
          if (query !== DEVICE_QUERY) out.push({ file, line, why: `"${sel.slice(0, 50)}" is not allowed; the only at-rule is @media (prefers-color-scheme: dark)` });
          else rules(body[0], body[1], true);
        } else if (inMedia ? sel.replace(/\s+/g, '') !== DEVICE_SELECTOR : !SELECTORS.has(sel.replace(/\s*([\[\]=])\s*/g, '$1'))) {
          out.push({ file, line, why: inMedia
            ? `"${sel.slice(0, 50)}" inside the dark query; the only selector there is ${DEVICE_SELECTOR}`
            : `selector "${sel.slice(0, 50)}" is not :root, :root[data-kb-mode="dark"] or :root[data-kb-mode="light"]; a theme styles nothing but the tokens` });
        } else {
          const key = inMedia ? DEVICE_SELECTOR : sel.replace(/\s*([\[\]=])\s*/g, '$1');
          if (firstAt.has(key)) out.push({ file, line, why: `a second block for ${key} (the first is at line ${firstAt.get(key)}); the browser lays it over the first, so the file would show colors the page does not` });
          else firstAt.set(key, line);
          declarationFaults(text.slice(body[0], body[1]), body[0], lineOf, file, out);
        }
        i = close + 1;
      }
    };
    rules(0, text.length, false);

    /* The scene is judged as each mode shows it: the root's tokens with that mode's block laid over. */
    const blocks = blocksAt(text);
    /* The browser's four cascades: light; device-dark (attribute unset); chosen dark on a light device; chosen dark on a dark device (both, in source order). */
    const modes = [
      { where: '', layers: [] },
      { where: ' (in light mode)', layers: [blocks.light] },
      { where: ' (in dark mode, as the device gets it)', layers: [blocks.device] },
      { where: ' (in dark mode, as a player who chose it on a light device gets it)', layers: [blocks.chosen] },
      { where: ' (in dark mode, as a player who chose it on a dark device gets it)', layers: [blocks.dark] },
    ];
    /* The folder slot: a block that sets any of the six sets all six, showing the drawings in place of the engine's folder, and :root sets them whenever any block does. */
    /** @type {[string, Map<string, { value: string, at: number }>][]} */
    const folderBlocks = [['in :root', blocks.root], ['in the light block', blocks.light], ['in the device-dark block', blocks.device], ['in the chosen-dark block', blocks.chosen]];
    const firstFolder = (map) => Math.min(...FOLDER_SLOT.filter((n) => map.has(n)).map((n) => map.get(n).at));
    const anyFolder = folderBlocks.filter(([, map]) => FOLDER_SLOT.some((n) => map.has(n)));
    for (const [where, map] of anyFolder) {
      const say = (why) => out.push({ file, line: lineOf(firstFolder(map)), why: `${why} ${where}` });
      const missing = FOLDER_SLOT.filter((n) => !map.has(n));
      if (missing.length) say(`a theme that sets any folder token sets all six (the four drawings, --kb-folder-art and --kb-folder-own); missing ${missing.join(', ')}`);
      const art = map.get('--kb-folder-art')?.value, own = map.get('--kb-folder-own')?.value;
      if (art !== undefined && DISPLAYS.has(art) && art !== 'inline-block') say(`--kb-folder-art: ${art} is not inline-block, the display a theme's drawings are shown in`);
      if (own !== undefined && DISPLAYS.has(own) && own !== 'none') say(`--kb-folder-own: ${own} draws the engine's folder beside the theme's; it is none`);
    }
    if (anyFolder.length && !anyFolder.some(([, map]) => map === blocks.root)) {
      out.push({ file, line: lineOf(firstFolder(anyFolder[0][1])), why: 'a block sets the --kb-folder tokens and :root does not, so the other modes show the engine\'s folder' });
    }

    const judged = new Set();
    for (const { where, layers } of modes) {
      const eff = new Map([...blocks.root, ...layers.flatMap((m) => [...m])]);
      /* The scene, and the scene drawn while a theme's toy is on (frame.css, .kb-banner[data-kb-toy]): both stand at the foot within the clear. */
      for (const name of ['--kb-banner-scene', '--kb-banner-scene-under-toy']) {
        const scene = eff.get(name), clear = eff.get('--kb-banner-scene-clear');
        if (!scene) continue;
        const key = `${name}|${scene.at}|${scene.value}|${clear?.value}`;
        if (judged.has(key)) continue;
        judged.add(key);
        const line = lineOf(scene.at);
        sceneFaults(scene.value, clear?.value, (why) => out.push({ file, line, why: why + where }), name);
      }
    }
  }
  return out;
}

/**
 * Every `href` in an instance's `themes` list that is not an identifier imported from a `*.css?url` file in
 * that instance's own ui/ folder which the tree holds.
 * @param {Record<string, string>} files repository path to text
 */
export function themeHrefFaults(files) {
  const out = [];
  for (const [file, text] of Object.entries(files)) {
    const home = file.match(UI_INDEX);
    if (!home) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    /** local name -> repository path of the stylesheet it imports */
    const imported = new Map();
    for (const st of source.statements) {
      if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && st.importClause?.name && /\.css\?url$/.test(st.moduleSpecifier.text)) {
        imported.set(st.importClause.name.text, path.posix.normalize(path.posix.join(path.posix.dirname(file), st.moduleSpecifier.text.replace(/\?url$/, ''))));
      }
    }
    const visit = (node) => {
      if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'themes') {
        /* The list may be wrapped (Object.freeze([...])); find the array literal inside it. */
        let list = node.initializer;
        while (ts.isCallExpression(list) && list.arguments.length) list = list.arguments[0];
        if (!ts.isArrayLiteralExpression(list)) {
          out.push({ file, line: lineOf(node), why: 'the themes list is not an array literal the check can read' });
          return;
        }
        for (const el of list.elements) {
          let obj = el;
          while (ts.isCallExpression(obj) && obj.arguments.length) obj = obj.arguments[0];
          if (!ts.isObjectLiteralExpression(obj)) { out.push({ file, line: lineOf(el), why: 'a theme entry is not an object literal the check can read' }); continue; }
          const prop = obj.properties.find((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && p.name.getText(source) === 'href');
          const assigned = prop !== undefined && ts.isPropertyAssignment(prop) ? prop.initializer : null;
          const ident = prop === undefined ? null : ts.isShorthandPropertyAssignment(prop) ? prop.name : assigned !== null && ts.isIdentifier(assigned) ? assigned : null;
          if (ident === null) { out.push({ file, line: lineOf(obj), why: 'a theme\'s href is not an identifier imported from a *.css?url file' }); continue; }
          const target = imported.get(ident.text);
          const ownUi = `instances/${home[1]}/ui/`;
          if (target === undefined) out.push({ file, line: lineOf(ident), why: `href ${ident.text} is not imported from a *.css?url file` });
          else if (!(target.startsWith(ownUi) && THEME_FILE.test(target))) out.push({ file, line: lineOf(ident), why: `href ${ident.text} is ${target}, which is not a stylesheet in this instance's ui/ folder` });
          else if (!Object.hasOwn(files, target)) out.push({ file, line: lineOf(ident), why: `href ${ident.text} is ${target}, which the tree does not hold` });
        }
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return out;
}

/**
 * The game's own pieces: the tokens that are the same in every theme by design (the board look design, section 9: "The game's
 * own pieces (orbs, cards, reactions, marks) keep theirs"). Only one theme sheet loads (engine/ui/appearance.ts) and the engine's
 * tokens.css defaults these to gray, so each theme repeats them, and this is the one list that says which. A token a theme
 * restyles on purpose (the badge colors, the chips, the buttons) is not on it.
 */
export const GAME_PIECE_TOKENS = [
  '--kb-orb-1', '--kb-orb-2', '--kb-orb-3', '--kb-orb-4', '--kb-orb-5', '--kb-orb-6',
  '--kb-orb-shine', '--kb-orb-rim', '--kb-orb-loss',
  '--kb-sweet', '--kb-salty', '--kb-pepperoni', '--kb-gold',
  '--kb-font-badge', '--kb-pip', '--kb-pip-empty',
];

/**
 * Every theme in an instance's ui/themes/ whose game pieces differ from the house theme's (ui/theme.css) in the mode it shows,
 * or lack one: a theme with a dark block is dark only, read as `:root` under the dark block; one without is light only, read as
 * `:root` under the light block. The house theme's own mode is the one it is compared in.
 * @param {Record<string, string>} files repository path to text
 */
export function gamePieceFaults(files) {
  const out = [];
  const effective = (raw) => {
    const b = themeBlocks(raw);
    const dark = b.dark.size > 0;
    return { dark, tokens: new Map([...b.root, ...(dark ? b.dark : b.light)]) };
  };
  for (const [file, raw] of Object.entries(files)) {
    const m = file.match(/^instances\/([^/]+)\/ui\/themes\/[^/]+\.css$/);
    if (!m) continue;
    const houseRaw = files[`instances/${m[1]}/ui/theme.css`];
    if (houseRaw === undefined) { out.push({ file, line: 1, why: `the instance has no ui/theme.css to hold the game's pieces against` }); continue; }
    const mine = effective(raw);
    const hb = themeBlocks(houseRaw);
    const house = new Map([...hb.root, ...(mine.dark ? hb.dark : hb.light)]);
    for (const name of GAME_PIECE_TOKENS) {
      if (!house.has(name)) out.push({ file: `instances/${m[1]}/ui/theme.css`, line: 1, why: `${name} is a game piece and the house theme does not set it` });
      else if (!mine.tokens.has(name)) out.push({ file, line: 1, why: `${name} is a game piece and this theme does not set it, so the engine's gray default shows` });
      else if (mine.tokens.get(name) !== house.get(name)) out.push({ file, line: 1, why: `${name} is ${mine.tokens.get(name)} here and ${house.get(name)} in the house theme; the game's own pieces keep their colors in every theme` });
    }
  }
  return out;
}

/** The tracked themes and ui indexes, read from disk. */
export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, string>} */
  const files = {};
  for (const p of tree) if ((THEME_FILE.test(p) || UI_INDEX.test(p)) && fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  return files;
}

function main() {
  const files = treeFiles();
  /* A guard reading nothing would pass; an instance always has a theme, so an empty read is a broken read. */
  const themes = Object.keys(files).filter((f) => THEME_FILE.test(f));
  if (themes.length === 0) {
    console.error('  theme: no instance theme was read, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = [...themeFaults(files), ...themeHrefFaults(files), ...gamePieceFaults(files)];
  if (faults.length) {
    console.error(`  theme: ${faults.length} departure(s) from the theme contract:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.why}`);
    console.error('  A theme is a stylesheet of --kb-* custom properties under :root, :root[data-kb-mode], and the device-dark media query\n  (docs/plans/2026-10-29-screens-design.md, section 12).');
    process.exit(1);
  }
  console.log(`  theme: ${themes.length} theme file(s), only --kb-* tokens under the contract's selectors`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
