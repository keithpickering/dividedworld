/**
 * Guard: the engine's screens take every color, font family and border color from a token.
 *
 *   node tools/check-ui-tokens.mjs
 *
 * A theme is a CSS file of overrides (docs/plans/2026-10-29-screens-design.md, section 12): it
 * sets the `--kb-` tokens engine/ui/tokens.css names, and every screen reads them. A literal
 * written anywhere else in engine/ui/ (a `#fff` in a style object, a `font-family: Arial` in
 * base.css, an SVG's `fill="black"`) is one instance's look baked into the engine, and no theme
 * can reach it. It changes no test and looks right in the house theme, which is why it is read
 * on every build rather than trusted.
 *
 * Read: every `.css`, `.ts` and `.tsx` under engine/ui/ (the glass's folder, engine/ui/glass/, too)
 * but the two names files, engine/ui/tokens.css and engine/ui/glass/tokens.css, which hold the
 * names and their plain defaults, and but tests, which may assert a computed color. In a stylesheet each
 * declaration is read with comments and `url()` stripped; a color property's value may not hold a
 * hex, a color function (rgb, hsl, hwb, lab, lch, oklab, oklch, color) or a named color, and a font
 * family may only come from `var()`. A fallback inside `var()` is a literal too. In a script every
 * string, template and JSX attribute is read from the TypeScript AST, so a comment is never read:
 * any string that is a hex color or holds a color function fires, as does a hex anywhere in a
 * compound style value (`textDecoration: 'underline #000'`), and a named color or a family given
 * to a color or font key (`color`, `fill`, `fontFamily`, …), through a ternary or `&&` too.
 * Selectors are not values, so a class named `.kb-red` or an id `#fade` is clean. A screen's own
 * custom property (`--kb-local: #fff`) holding a literal fires too: only tokens.css sets values.
 *
 * The guard cannot tell a style object from a data object, and does not try: an engine object
 * that gives a color word to a `color` key fires, on purpose, because the engine names no color;
 * a color is an instance's (`InstanceUi.classLooks`), handed to the screens as a value.
 *
 * Every stylesheet says which world it is drawn in (docs/plans/2026-12-03-glass-language-design.md,
 * section 10): a line of its own that is exactly the comment "world: glass" or "world: board"
 * (slash-star, the words, star-slash), under the header comment and before the first rule. A
 * section runs to the next such comment or the end of the file, so a stylesheet that draws both is
 * cut where it stands. A world comment stands between rules: never inside a declaration block
 * (an @media block's too, so a section is never cut inside one), never inside a selector list,
 * and a comment that starts like one but shares its line with anything else is a fault of its own,
 * never a label and never ignored. Braces inside strings and url() are not blocks. A board section
 * reads the board's tokens (the names engine/ui/tokens.css declares, read from that file and
 * listed nowhere here) and never a `--kb-glass-*` name; a glass section reads no board name,
 * `var(` and its name on separate lines included. `worldSections` and `worldFaults` are exported
 * and pure.
 *
 * The glass's tiers (docs/plans/2026-12-03-glass-language-design.md, section 10; the plan is
 * docs/plans/2026-12-03-glass-scales-plan.md): in a glass section a declaration of a tier takes a step of
 * the tier's closed list and never a literal. `font` takes `var(--kb-glass-type-<role>)`; `font-size` a
 * role's `-size` var, a `min()`, `max()`, `clamp()` or `calc()` whose lengths are such a var or a viewport
 * or container length, or a length in `em` or percent; `font-weight` a `--kb-glass-weight-*`; `line-height`
 * a `--kb-glass-leading-*` or `normal`; `letter-spacing` a `--kb-glass-tracking-*`, a role's `-tracking`, a
 * control's spacing, `normal` or `0`; `padding`, `margin`, `gap` and every longhand a `var()` of a
 * `--kb-glass-space-*`, `--kb-glass-measure-*` or `--kb-glass-control-*`, `0`, `auto`, `normal`, a
 * percentage, a length in `em`, one pixel, or a `calc()` of those; `--kb-cut` a `--kb-glass-chamfer-*`; a
 * `skewX()` in any value its angle `--kb-glass-skew`, `--kb-glass-skew-tag` or a `calc()` negating one.
 * `inherit` is allowed where a tier has it and no other global keyword is (`initial`, `unset` and `revert`
 * fire: the plan lists none). A `var()` fallback is a literal, so `var(--kb-glass-space-m, 12px)` fires on
 * its 12px; a `--kb-glass-*` name that is not a step of the property's tier fires; a screen's own custom
 * property (`--kb-control-pad`) is followed one file deep, the check reading its declarations in the same
 * file and holding them to the same list, a fault landing on the property's own line; one set nowhere in the
 * file is set elsewhere (an inline style, the HUD's measure) and is left. Each fault names the file, the line,
 * the literal and the step nearest to it (the larger on a tie, the mapping in SIZE_PLAN where one names it; the plan is its source), a
 * tracking in px read against the font-size of its own rule where that is a role or a length.
 * `tierFaults` is exported and pure. A stylesheet in `OBJECTS` (a drawn object sized against its own box, or
 * a board's specimen at the board's own pixels, section 11) is not read for the tiers; a path in it that is no
 * tracked file fails, so the list cannot hold a path that is gone (the check is on unless a caller passes
 * `whole: false` for a partial set of files).
 * In a script, a number, a string, or a template with a literal part given to `fontSize`, `fontWeight`,
 * `lineHeight`, `letterSpacing`, `padding*`, `margin*`, `gap`, `rowGap` or `columnGap` of an object
 * literal (a kebab-case key, `'font-size'`, too; a JSX attribute is no object and is not read) is held to the
 * same lists, in either world. A string is read when it holds a digit or a `(`, so a step's name given as data
 * (`gap: 's'`) is not; a template's substitutions are unknown, so a template fires when a literal part holds
 * a digit or starts with a unit; a `skewX(` in any string is read.
 *
 * The display face carries its own weight (docs/plans/2026-12-03-glass-scales-plan.md, Weights): text is set in the
 * display face only by the `.kb-glass-display` or `.kb-glass-display-face` class (engine/ui/glass/base.css) or by a role whose
 * face is the display face, and those alone set its weight. A block that sets a display role (one whose shorthand in
 * engine/ui/glass/tokens.css is in the display face, read by `displayRoles`) with `font:` sets no `font-weight` or `font-family` beside it. A declaration of any property (a custom property and the `font` shorthand
 * included, so a custom property that feeds either is caught where it names it) outside engine/ui/glass/base.css and
 * the names file that reads `--kb-glass-font-display` or `--kb-glass-weight-display` is a fault (`faceFaults`); so is a
 * string in a script that names either (engine/ui/glass/apply.ts, which writes the weight from glass.json, is the one
 * script not read). A stylesheet in `OBJECTS` is not read for it either: the plan's section 11 exempts a drawn object
 * from the scales' tiers and says nothing of its face, so the exemption stands as it is.
 *
 * The look's tiers (docs/plans/2026-12-03-glass-screens-plan.md, Task 2; `lookFaults`, exported and pure): in a glass section of every
 * stylesheet not in `OBJECTS`, five tiers. **The bloom:** a `box-shadow` or `text-shadow` layer with a blur above 0, a `drop-shadow()` or a
 * `blur()` in `filter`, and a `backdrop-filter` of anything but `none` are the light, drawn only in the files of `LIGHT` (each with its
 * reason, as OBJECTS has; a path in it that is no tracked file fails); a ring (`0 0 0 <width> <color>`) is an edge, not a bloom. **The edge's
 * color:** `border*`, `outline*`, `column-rule` and a ring take a `var(--kb-glass-*)` whole, `currentColor`, `transparent`, or a system color
 * under `forced-colors`, never a `color-mix()`. **The edge's weight:** those properties' widths (a ring's too) take `var(--kb-glass-line-*)`,
 * 0 or a `calc()` of them, and `outline` may be `var(--kb-glass-focus)`. **A strength:** every `color-mix()` takes
 * `var(--kb-glass-strength-*)` on its first color (or a custom property's alpha times 100%, which no step can name), never a literal. **The
 * fills:** `--kb-glass-panel-soft`, `-panel`, `-panel-strong` and `-sheet`, and a selector naming `.kb-glass-cut-panel` or `-dialog`, fail
 * (the retiring classes' own rules in base.css, which Task 11 removes, are the one place they are named). A screen's own custom property that
 * feeds a tier is followed one step. In a script a string given to `boxShadow`, `textShadow`, `filter` or `backdropFilter`, in an object or as `<expr>.style.<key> = '…'`, fails unless it is `none`; a template is judged only where its literal parts show a blur.
 * `LOOK_PENDING` lists the files not yet converted (for this plan's life only): the look is not read in them, and a path in it with no fault
 * left fails, so it cannot hold a converted file. Each fault names the file, the line, the value and what to use.
 *
 * Read from git, so an untracked scratch file neither fails the build nor makes it pass.
 * The detection is exported and pure so tools/test-ui-tokens.mjs drives every branch red.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads. */
export const SOURCE = /^engine\/ui\/.*\.(css|ts|tsx)$/;
const EXEMPT = /^engine\/ui\/tokens\.css$|^engine\/ui\/glass\/tokens\.css$|\.test\.tsx?$/;

/** CSS's named colors (CSS Color 4), lowercased. */
const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood '
  + 'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen '
  + 'darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray '
  + 'darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia '
  + 'gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender '
  + 'lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink '
  + 'lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon '
  + 'mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise '
  + 'mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid '
  + 'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red '
  + 'rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow '
  + 'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));

const HEX = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/i;
const COLOR_FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

/** A CSS property whose value is (or holds) a color. */
const COLOR_PROP = /^(?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-start|-end)?)?(?:-color)?|outline(?:-color)?|fill|stroke|stop-color|flood-color|lighting-color|caret-color|accent-color|column-rule(?:-color)?|text-decoration(?:-color)?|text-emphasis(?:-color)?|box-shadow|text-shadow|filter|backdrop-filter|scrollbar-color|border-image(?:-source)?|mask(?:-image)?|-webkit-mask(?:-image)?|-webkit-text-fill-color|-webkit-text-stroke(?:-color)?)$/i;

/** A JS style key or JSX attribute that takes a color. */
const COLOR_KEY = /^(?:color|background(?:Color|Image)?|border(?:Top|Right|Bottom|Left|Block|Inline)?(?:Start|End)?(?:Color)?|outline(?:Color)?|fill|stroke|stopColor|floodColor|lightingColor|caretColor|accentColor|boxShadow|textShadow|textDecorationColor|scrollbarColor)$/;
const FONT_KEY = /^(?:fontFamily|font)$/;
/** A JS style key whose value is a compound that may carry a color among other words: a hex anywhere in it is a color. */
const STYLE_VALUE_KEY = /^(?:color|background\w*|border\w*|outline\w*|fill|stroke|stopColor|floodColor|lightingColor|caretColor|accentColor|boxShadow|textShadow|textDecoration\w*|textEmphasis\w*|filter|backdropFilter|transition|animation|mask\w*|WebkitMask\w*|WebkitTextFillColor|WebkitTextStroke\w*|columnRule\w*|scrollbarColor)$/;

/** What the font shorthand may hold besides its family: sizes, weights, styles, keywords. */
const FONT_WORD = /^(?:normal|bold|bolder|lighter|italic|oblique|small-caps|inherit|initial|unset|revert|[\d.]+(?:px|em|rem|%|pt|ex|ch|vw|vh)?|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/i;

/** A value with its `var(...)` calls removed (their fallbacks kept, since a fallback is a literal), and `url(...)` dropped. */
function bareValue(value) {
  let v = value.replace(/url\([^)]*\)/gi, ' ');
  /* var(--name) goes; var(--name, fallback) leaves its fallback, innermost first. */
  for (let i = 0; i < 8 && /var\(/i.test(v); i++) v = v.replace(/var\(\s*--[\w-]+\s*(?:,([^()]*(?:\([^()]*\))*[^()]*))?\)/gi, (_, fb) => ` ${fb ?? ''} `);
  return v;
}

/** A hex or a color function anywhere in a value, or null: a color under any property. */
function anyColor(value) {
  const v = bareValue(value);
  return v.match(HEX)?.[0] ?? v.match(COLOR_FN)?.[0] ?? null;
}

/** The literal a color value holds, or null. */
function colorLiteral(value) {
  const v = bareValue(value);
  const hex = v.match(HEX);
  if (hex) return hex[0];
  const fn = v.match(COLOR_FN);
  if (fn) return fn[0];
  for (const w of v.toLowerCase().match(/[a-z]+/g) ?? []) if (NAMED.has(w)) return w;
  return null;
}

/** The literal family a font-family or font value holds, or null. */
function fontLiteral(prop, value) {
  const v = bareValue(value).trim();
  if (!v) return null;
  if (prop === 'font-family' || prop === 'fontFamily') return /^(?:inherit|initial|unset|revert)$/i.test(v) ? null : v;
  const left = v.split(/[\s/,]+/).filter((w) => w && !FONT_WORD.test(w));
  return left.length ? left.join(' ') : null;
}

/**
 * Every declaration in a stylesheet whose comments are blanked: `{ prop, value, at, block }`, the property as
 * written, its value, the index of the property's name and the index of the `{` of the block that holds it.
 * A selector never holds `prop: value` before `{`, so only text inside braces is read.
 */
function declarations(bare) {
  const out = [];
  const open = [];
  let start = -1;
  const read = (from, to) => {
    const decl = bare.slice(from, to);
    const m = decl.match(/^\s*([-\w]+)\s*:([\s\S]*)$/);
    if (m) out.push({ prop: m[1], value: m[2], at: from + decl.indexOf(m[1]), block: open[open.length - 1] });
  };
  for (let i = 0; i < bare.length; i++) {
    const c = bare[i];
    if (c === '{') { open.push(i); start = i + 1; continue; }
    if (c === '}' || c === ';') {
      if (open.length > 0 && start >= 0) read(start, i);
      if (c === '}') open.pop();
      start = c === ';' || open.length > 0 ? i + 1 : -1;
    }
  }
  return out;
}

/** The selectors of the rule whose block opens at `open` (an index of `{` in comment-blanked text): its selector list split on top-level commas, whitespace collapsed. */
function selectorsOf(bare, open) {
  let i = open - 1;
  while (i >= 0 && !'{};'.includes(bare[i])) i--;
  const list = bare.slice(i + 1, open);
  const out = [];
  let depth = 0;
  let cur = '';
  for (const c of list) {
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.replace(/\s+/g, ' ').trim());
}

/** Every literal in one stylesheet, with its line. */
function cssFaults(file, text) {
  const out = [];
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const lineAt = (i) => bare.slice(0, i).split('\n').length;
  for (const d of declarations(bare)) {
    const prop = d.prop.toLowerCase();
    /* A hex or a color function is a color under any property, a custom one included: a screen's own --x: #fff is a literal no theme reaches. Quoted strings (content: "#1") are not values. */
    const unquoted = d.value.replace(/(["'])(?:\\.|(?!\1)[^\\])*\1/g, ' ');
    let literal = anyColor(unquoted);
    if (!literal && !prop.startsWith('--') && COLOR_PROP.test(prop)) literal = colorLiteral(d.value);
    if (!literal && (prop === 'font' || prop === 'font-family')) literal = fontLiteral(prop, d.value);
    if (literal) out.push({ file, line: lineAt(d.at), literal, why: `${prop} holds a literal; use a --kb- token from engine/ui/tokens.css` });
  }
  return out;
}

/** The comments of a stylesheet blanked to spaces, newlines kept, so a line number still counts. */
function blankComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
}

/** The one spelling of a world comment, and what looks like one but is not spelled so. */
const WORLD_COMMENT = /^\/\*\s*world\s*:/;
const WORLD_WORDS = new Set(['glass', 'board']);

/**
 * The names a stylesheet declares as custom properties, minus the glass's own: the board's tokens.
 * @param {string} tokensCss the text of engine/ui/tokens.css
 */
export function boardNames(tokensCss) {
  const names = new Set();
  for (const m of blankComments(tokensCss).matchAll(/(?:^|[;{\s])(--[\w-]+)\s*:/g)) if (!m[1].startsWith('--kb-glass-')) names.add(m[1]);
  return names;
}

/**
 * The names the glass declares as custom properties: its names files, engine/ui/glass/tokens.css (the type, spacing, measure,
 * control, weight, leading and tracking steps) and engine/ui/glass/base.css (the chamfers and the skews). A tier's var() takes
 * a name of its family that is declared there; the check lists none of them.
 * @param {...string} texts the text of the names files
 */
export function glassNames(...texts) {
  const names = new Set();
  for (const t of texts) for (const m of blankComments(t).matchAll(/(?:^|[;{\s])(--kb-glass-[\w-]+)\s*:/g)) names.add(m[1]);
  return names;
}

/**
 * The sections a stylesheet's world comments open: `{ world, line, end }`, the line of the comment and
 * the last line of the section (the line before the next world comment, or the file's last). A world
 * comment is exactly the comment "world: glass" or "world: board" on a line of its own; a line of its own that
 * starts a world comment with any other word opens a section whose `world` is null.
 * @param {string} text
 */
export function worldSections(text) {
  const lines = text.split('\n');
  const opens = [];
  let inComment = false;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const was = inComment;
    /* A line that begins inside a block comment is that comment's prose, never a world comment. */
    if (!was && WORLD_COMMENT.test(line) && line.endsWith('*/') && line.indexOf('*/') === line.length - 2) {
      const word = line.replace(/^\/\*\s*world\s*:\s*/, '').replace(/\s*\*\/$/, '');
      opens.push({ world: line === `/* world: ${word} */` && WORLD_WORDS.has(word) ? word : null, line: i + 1, word });
      return;
    }
    for (let j = 0; j < raw.length - 1; j++) {
      if (!inComment && raw[j] === '/' && raw[j + 1] === '*') { inComment = true; j++; }
      else if (inComment && raw[j] === '*' && raw[j + 1] === '/') { inComment = false; j++; }
    }
  });
  return opens.map((o, k) => ({ world: o.world, word: o.word, line: o.line, end: k + 1 < opens.length ? opens[k + 1].line - 1 : lines.length }));
}

/**
 * Every fault in one stylesheet's world labels, `{ file, line, literal, why, world: true }`.
 * @param {string} file
 * @param {string} text
 * @param {Set<string>} board the board's token names (boardNames of engine/ui/tokens.css)
 */
export function worldFaults(file, text, board) {
  const out = [];
  const bare = blankComments(text);
  const lines = bare.split('\n');
  const sections = worldSections(text);
  const fault = (line, literal, why) => out.push({ file, line, literal, why, world: true });
  const firstRule = lines.findIndex((l) => l.trim() !== '') + 1;
  if (!sections.length) fault(firstRule || 1, 'no world comment', 'a stylesheet opens with /* world: glass */ or /* world: board */ on a line of its own, under its header comment');
  else if (firstRule && firstRule < sections[0].line) fault(firstRule, 'a rule above the first world comment', 'every rule sits under a world comment: /* world: glass */ or /* world: board */');
  /* A world comment stands between rules: not inside a block (an @media's too), and not in the middle of a selector list. Braces in strings and url() are not blocks. */
  const plain = bare.replace(/url\(\s*(?:"[^"\n]*"|'[^'\n]*'|[^)]*)\s*\)/gi, 'url()').replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
  const plainLines = plain.split('\n');
  for (const s of sections) {
    const before = plainLines.slice(0, s.line - 1).join('\n');
    let depth = 0;
    for (const ch of before) { if (ch === '{') depth++; else if (ch === '}') depth--; }
    const last = before.trimEnd().slice(-1);
    if (depth > 0) fault(s.line, `/* world: ${s.word} */`, 'a world comment stands between rules, never inside a block');
    else if (last && last !== '}' && last !== ';') fault(s.line, `/* world: ${s.word} */`, 'a world comment stands between rules, never inside a selector list');
  }
  /* A comment that starts like a world comment but is not on a line of its own is a near miss, never a label and never silent. */
  const opened = new Set(sections.map((s) => s.line));
  for (const m of text.matchAll(/\/\*[\s\S]*?\*\//g)) {
    if (!WORLD_COMMENT.test(m[0])) continue;
    const line = text.slice(0, m.index).split('\n').length;
    if (!opened.has(line)) fault(line, m[0].replace(/\s+/g, ' '), 'a world comment stands on a line of its own, with nothing else on the line');
  }
  for (const s of sections) {
    if (!s.world) { fault(s.line, `/* world: ${s.word} */`, 'a world comment is exactly /* world: glass */ or /* world: board */; the glass and the board are the only two worlds'); continue; }
    /* The section is read as a whole, so a var( whose name wraps to the next line is read too; a fault is reported on the name's line. */
    const body = lines.slice(s.line - 1, s.end).join('\n');
    for (const m of body.matchAll(/var\(\s*(--[\w-]+)/g)) {
      const name = m[1];
      const n = s.line + body.slice(0, m.index + m[0].length - name.length).split('\n').length - 1;
      if (s.world === 'board' && name.startsWith('--kb-glass-')) fault(n, name, `a board section reads a glass token (the section opened on line ${s.line}); the board reads the names engine/ui/tokens.css declares`);
      else if (s.world === 'glass' && board.has(name)) fault(n, name, `a glass section reads a board token (the section opened on line ${s.line}); the glass reads --kb-glass-* names`);
    }
  }
  return out;
}

/* ---- the display face ---- */

/** The two names only `.kb-glass-display` (and glassVars, which writes the weight) may carry. */
const FACE_NAMES = /--kb-glass-(?:font|weight)-display(?![\w-])/g;
/** The one stylesheet that holds the class, and the one script that writes the weight from glass.json. */
const FACE_HOME = /^engine\/ui\/glass\/(?:base\.css|apply\.ts)$/;
const FACE_WHY = 'the display face is set only by the .kb-glass-display or .kb-glass-display-face class (engine/ui/glass/base.css) or by a role whose face is the display face (font: var(--kb-glass-type-<role>)), which carry its weight; no other rule names the face or its weight';

/**
 * The roles whose font shorthand in engine/ui/glass/tokens.css is set in the display face, read from the file so a role
 * moved to or from the face is held without a second list.
 * @param {string} tokens the text of engine/ui/glass/tokens.css
 * @returns {string[]}
 */
export function displayRoles(tokens) {
  return [...blankComments(tokens).matchAll(/--kb-glass-type-([a-z]+)\s*:([^;]*);/g)].filter((m) => /var\(\s*--kb-glass-font-display\s*\)/.test(m[2])).map((m) => m[1]);
}

/**
 * Every declaration of a stylesheet that names the display face or its weight, `{ file, line, literal, why, prop, tier: true, face: true }`.
 * @param {string} file
 * @param {string} text
 */
export function faceFaults(file, text, roles = displayRoles(readTree('engine/ui/glass/tokens.css'))) {
  if (FACE_HOME.test(file)) return [];
  const bare = blankComments(text);
  const out = [];
  for (const d of declarations(bare)) {
    for (const m of new Set(d.value.match(FACE_NAMES) ?? [])) {
      out.push({ file, line: bare.slice(0, d.at).split('\n').length, literal: m, why: `${d.prop} names ${m}; ${FACE_WHY}`, prop: d.prop.toLowerCase(), tier: true, face: true });
    }
  }
  /* A display role carries its face and its weight: a family or a weight beside it in the same block is a second place that sets them. */
  const decls = declarations(bare);
  for (const d of decls) {
    const role = d.prop.toLowerCase() === 'font' && roles.length > 0 && new RegExp(`var\\(\\s*--kb-glass-type-(?:${roles.join('|')})\\s*\\)`).exec(d.value);
    if (!role) continue;
    for (const o of decls) {
      const prop = o.prop.toLowerCase();
      if (o.block === d.block && (prop === 'font-weight' || prop === 'font-family')) out.push({ file, line: bare.slice(0, o.at).split('\n').length, literal: `${prop}: ${o.value.trim()}`, why: `${prop} sits beside the display role ${role[0]} in one block; a role carries its face and its weight, so remove the ${prop}`, prop, tier: true, face: true });
    }
  }
  return out;
}

/* ---- the tiers ---- */

/**
 * The stylesheets not read for the tiers, each a drawn object or a board's specimen (design, section 11). A path here
 * that is no tracked file fails, and nothing joins the list without the owner's word.
 * @type {Readonly<Record<string, string>>}
 */
export const OBJECTS = {
  'engine/ui/cards/postcard.css': 'a postcard is a designed object with proportions of its own, sized against its own box and never against the screen\'s scales',
  'engine/ui/vending/pack.css': 'a card pack is a designed object with proportions of its own, sized against its own box',
  'engine/ui/vending/PackOpening.tsx': 'the pack\'s opening stage is a drawn object: the pack blurs in as it rises from its slot, a light the opening draws against its own box, as opening.css draws the rest of the stage',
  'engine/ui/vending/opening.css': 'the pack\'s opening stage draws the pack and what comes out of it against its own box, as the pack is drawn',
  'engine/ui/orbs/orbs.css': 'an orb is a drawn object, sized against its own box, so its type and spacing are the object\'s and no tier\'s',
  'engine/ui/cards/marks.css': 'a mark on a card is a drawn object, sized against the card it stands on',
  'engine/ui/glass/ban-stamp.css': 'the ban stamp is a drawn object, sized against its own box',
  'engine/ui/cards/hand-board.css': 'a board\'s specimen: the hand drawn at the board\'s own pixels for its story, where a step would move the picture',
  'engine/ui/orbs/orbs-board.css': 'a board\'s specimen: the orbs drawn at the board\'s own pixels for their story',
  'engine/ui/reactions/reactions-board.css': 'a board\'s specimen: the reactions drawn at the board\'s own pixels for their story',
};

/**
 * The declarations the tiers do not read, each a file, a selector and a property with its reason: a length worked out
 * from what no step can say (the instance's reach times a drawn stage's width, a size fitted to its card's width, a
 * padding worked out from text sizes). Like OBJECTS, nothing joins the list without the owner's word; an entry that
 * matches no declaration fails, so the list cannot hold one the stylesheet no longer has (the owner, 2026-12-04:
 * these three, for Task 9).
 * @type {ReadonlyArray<{ file: string, selector: string, property: string, why: string }>}
 */
export const COMPUTED = [
  { file: 'engine/ui/wardrobe/wardrobe.css', selector: '.kb-wardrobe-room', property: 'padding', why: 'the room around the stage is the instance\'s reach times the stage\'s width, a share of a drawn stage that no step names (the owner, 2026-12-04)' },
  { file: 'engine/ui/characters/characters.css', selector: '.kb-class-name', property: 'font-size', why: 'a class\'s name is fitted to its card\'s width and steps down from the heading role, a size no role names (the owner, 2026-12-04)' },
  { file: 'engine/ui/characters/characters.css', selector: '.kb-class-name', property: 'line-height', why: 'the name\'s line is the heading role\'s size whatever size the name steps down to, which no leading names (the owner, 2026-12-04)' },
  { file: 'engine/ui/characters/characters.css', selector: ":where(:root[data-kb-text-size]:not([data-kb-text-size='100'])) .kb-class-cards[data-kb-overflow] > legend", property: 'padding-block', why: 'the legend is padded to the arrows\' height, worked out from the arrow\'s and the legend\'s text sizes, which no step names (the owner, 2026-12-04)' },
];

/* The steps' own values, to name the nearest to a literal. They follow the plan's tokens (glass.json) and only help a reader: a literal fails whatever they say. */
const SPACE = [['3xs', 2], ['2xs', 4], ['xs', 8], ['s', 12], ['m', 16], ['l', 24], ['xl', 32], ['2xl', 48], ['3xl', 64], ['4xl', 96]];
/** The ten roles by size; label before eyebrow, so the tie at 20 names label. */
const ROLES = [['display', 112], ['headline', 52], ['heading', 40], ['subhead', 26], ['title', 34], ['lead', 24], ['read', 22], ['body', 21], ['label', 20], ['eyebrow', 20]];
const ROLE_NAMES = new Set(ROLES.map(([n]) => n));
/** Sizes the plan maps by name where the nearest role would not (a tie it settles the other way). */
const SIZE_PLAN = { 28: 'subhead', 30: 'subhead', 46: 'heading', 64: 'headline', 68: 'headline' };
/** The old size tokens, and the role each goes to. */
const OLD_SIZE = { 'display-xl': 'display', 'display-l': 'headline', 'display-m': 'heading', 'display-s': 'subhead', 'display-xs': 'label', title: 'title', lead: 'lead', body: 'body', label: 'label' };
const WEIGHTS = [['quiet', 500], ['regular', 600], ['strong', 800]];
/** The leadings; `display` is not used in step 1, so it is never the nearest. */
const LEADINGS = [['solid', 1], ['snug', 1.2], ['open', 1.5]];
const TRACKINGS = [['none', 0], ['hair', 0.01], ['tight', 0.025], ['open', 0.05], ['label', 0.09], ['wide', 0.15]];
const CHAMFERS = [[0, 12], [1, 16], [2, 20], [3, 24], [4, 34], [5, 40]];

/** The entry of a [name, value] list nearest to x: the larger on a tie, the first of equals. */
function nearest(list, x) {
  let best = list[0];
  for (const e of list) {
    const d = Math.abs(e[1] - x);
    const bd = Math.abs(best[1] - x);
    if (d < bd - 1e-9 || (Math.abs(d - bd) < 1e-9 && e[1] > best[1])) best = e;
  }
  return best;
}

const VIEWPORT_UNIT = /^(?:[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max))$/i;
const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i;
const TOKEN = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)?|-?[a-zA-Z_][\w-]*|--[\w-]+/g;
const CALLS = /([a-zA-Z][\w-]*)\(/g;

/**
 * The leaves of a CSS value: `{ text, fn }` for a number or a word and `{ name, fallback, fn }` for a `var()`, `fn` being
 * the function around it (`calc`, `clamp`, `env`) or null. A var's fallback is read as leaves too, since it is a literal.
 */
function leaves(value, fn = null, out = []) {
  let pos = 0;
  while (pos < value.length) {
    CALLS.lastIndex = pos;
    const m = CALLS.exec(value);
    for (const t of value.slice(pos, m ? m.index : value.length).matchAll(TOKEN)) out.push({ text: t[0], fn });
    if (!m) break;
    const from = m.index + m[0].length;
    let depth = 1;
    let j = from;
    for (; j < value.length && depth; j++) { if (value[j] === '(') depth++; else if (value[j] === ')') depth--; }
    const inner = value.slice(from, j - 1);
    const name = m[1].toLowerCase();
    if (name === 'var') {
      let d = 0;
      let comma = -1;
      for (let k = 0; k < inner.length && comma < 0; k++) { if (inner[k] === '(') d++; else if (inner[k] === ')') d--; else if (inner[k] === ',' && !d) comma = k; }
      const fallback = comma < 0 ? null : inner.slice(comma + 1).trim();
      out.push({ name: (comma < 0 ? inner : inner.slice(0, comma)).trim(), fallback, fn });
      if (fallback) leaves(fallback, fn, out);
    } else leaves(inner, name, out);
    pos = j;
  }
  return out;
}

const SPACE_PROP = /^(?:(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|(?:grid-)?(?:row-|column-)?gap)$/;
const KIND_OF_PROP = { font: 'font', 'font-size': 'font-size', 'font-weight': 'font-weight', 'line-height': 'line-height', 'letter-spacing': 'letter-spacing', '--kb-cut': 'cut' };
const KIND_OF_KEY = { fontSize: 'font-size', fontWeight: 'font-weight', lineHeight: 'line-height', letterSpacing: 'letter-spacing' };
const SPACE_KEY = /^(?:(?:padding|margin)(?:Top|Right|Bottom|Left|Inline|Block)?(?:Start|End)?|gap|rowGap|columnGap)$/;
const kindOfProp = (prop) => KIND_OF_PROP[prop] ?? (SPACE_PROP.test(prop) ? 'space' : null);

/** What each tier lists, said once for the fault's why. */
const LIST = {
  font: 'var(--kb-glass-type-<role>) or inherit',
  'font-size': 'var(--kb-glass-type-<role>-size), a min()/max()/clamp()/calc() of it and viewport lengths, a length in em or percent, or inherit',
  'font-weight': 'var(--kb-glass-weight-*) or inherit',
  'line-height': 'var(--kb-glass-leading-*), normal or inherit',
  'letter-spacing': 'var(--kb-glass-tracking-*), a role\'s -tracking, normal or 0',
  space: 'var(--kb-glass-space-*), var(--kb-glass-measure-*), var(--kb-glass-control-*), 0, auto, a percentage, a length in em or lh, 1px, a frame\'s --kb-cut, --kb-cut-in or --kb-border, or a calc() of those',
  cut: 'var(--kb-glass-chamfer-*)',
  skew: 'var(--kb-glass-skew), var(--kb-glass-skew-tag) or a calc() negating one',
};
/** A tier's step names, for a literal that has no nearest. */
const STEP_NAME = {
  'font-size': '--kb-glass-type-<role>-size', 'font-weight': '--kb-glass-weight-*', 'line-height': '--kb-glass-leading-*', 'letter-spacing': '--kb-glass-tracking-*',
  space: '--kb-glass-space-*, --kb-glass-measure-* or --kb-glass-control-*', cut: '--kb-glass-chamfer-*', skew: '--kb-glass-skew or --kb-glass-skew-tag',
};
const OWN_NAME = {
  'font-size': (n) => /^--kb-glass-control-[a-z]+-size$/.test(n) || (/^--kb-glass-type-([a-z]+)-size$/.exec(n) && ROLE_NAMES.has(/^--kb-glass-type-([a-z]+)-size$/.exec(n)[1])),
  'font-weight': (n) => n.startsWith('--kb-glass-weight-'),
  'line-height': (n) => n.startsWith('--kb-glass-leading-'),
  'letter-spacing': (n) => n.startsWith('--kb-glass-tracking-') || n === '--kb-glass-control-spacing' || n === '--kb-glass-type-eyebrow-tracking' || n === '--kb-glass-type-label-tracking',
  space: (n) => /^--kb-glass-(?:space|measure|control)-/.test(n),
  cut: (n) => n.startsWith('--kb-glass-chamfer-'),
  skew: (n) => n === '--kb-glass-skew' || n === '--kb-glass-skew-tag',
};
/** The frame's own measures, which a space may be made of (a padding that clears a cut). Each is held where it is set, to its own rule (frameMeasure). */
const FRAME_MEASURE = /^--kb-(?:cut|cut-in|border)$/;
/** The one definition of --kb-cut-in: the cut less what a border takes off a 45-degree corner (1 - 1/sqrt(2) = 0.2929, doubled for the stroke's two edges). */
const CUT_IN = 'calc(var(--kb-cut) - var(--kb-border) * 0.5858)';
/** The widths a frame's border is drawn at in the tree: the hairline, the glass's 1.5px and the moment's 2px. A new width is a decision, so it is added here. */
const BORDER_WIDTHS = ['1px', '1.5px', '2px'];
const WORDS = {
  'font-size': ['inherit'], 'font-weight': ['inherit'], 'line-height': ['inherit', 'normal'], 'letter-spacing': ['inherit', 'normal'], space: ['inherit', 'auto', 'normal'], cut: [], skew: [],
};

/** The pixels of a length token, or null when it is not a px or rem length. */
function pxOf(text) {
  const m = NUMBER.exec(text);
  if (!m) return null;
  if (m[2].toLowerCase() === 'px') return parseFloat(m[1]);
  if (m[2].toLowerCase() === 'rem') return parseFloat(m[1]) * 16;
  return null;
}

/** The pixel size a rule gives its text, read from its own font-size or font declarations, or null. */
function sizeOf(siblings) {
  for (const d of siblings) {
    if (d.prop === 'font-size') {
      const ls = leaves(d.value);
      if (ls.length === 1 && ls[0].name === undefined && pxOf(ls[0].text) !== null) return pxOf(ls[0].text);
      const r = ls.length === 1 ? /^--kb-glass-type-([a-z]+)-size$/.exec(ls[0].name ?? '') : null;
      if (r && ROLE_NAMES.has(r[1])) return ROLES.find(([n]) => n === r[1])[1];
    } else if (d.prop === 'font') {
      const r = /var\(\s*--kb-glass-type-([a-z]+)\s*\)/.exec(d.value);
      if (r && ROLE_NAMES.has(r[1])) return ROLES.find(([n]) => n === r[1])[1];
    }
  }
  return null;
}

/** The step nearest to a literal token of a kind, as the fault's "nearest: ..." text. */
function nearestStep(kind, text, ctx) {
  const m = NUMBER.exec(text);
  const word = text.toLowerCase();
  if (kind === 'space') {
    const px = m ? pxOf(text) : null;
    if (px === null) return 'a --kb-glass-space-* step or a --kb-glass-measure-*';
    const [n, v] = nearest(SPACE, Math.abs(px));
    return `${px < 0 ? 'calc(-1 * var(--kb-glass-space-' + n + '))' : '--kb-glass-space-' + n} (${v}px)`;
  }
  if (kind === 'font-size') {
    const px = m ? pxOf(text) : null;
    if (px === null) return 'a role\'s size, --kb-glass-type-<role>-size';
    if (px === 0) return 'no step: a size of zero is not a role (hide the text another way)';
    const [n, v] = SIZE_PLAN[px] ? ROLES.find(([r]) => r === SIZE_PLAN[px]) : nearest(ROLES, px);
    return `--kb-glass-type-${n}-size (${v}px)`;
  }
  if (kind === 'font-weight') {
    const w = m && !m[2] ? parseFloat(m[1]) : { normal: 400, bold: 700 }[word];
    if (w === undefined) return '--kb-glass-weight-quiet, -regular or -strong';
    return `--kb-glass-weight-${nearest(WEIGHTS, w)[0]}`;
  }
  if (kind === 'line-height') {
    let v = null;
    if (m && !m[2]) v = parseFloat(m[1]);
    else if (m && m[2] === 'em') v = parseFloat(m[1]);
    else if (m && m[2] === '%') v = parseFloat(m[1]) / 100;
    else if (m && ctx.size && pxOf(text) !== null) v = pxOf(text) / ctx.size;
    if (v === null) return 'a --kb-glass-leading-* step (solid, snug or open)';
    return `--kb-glass-leading-${nearest(LEADINGS, v)[0]}`;
  }
  if (kind === 'letter-spacing') {
    let v = null;
    if (m && m[2] === 'em') v = parseFloat(m[1]);
    else if (m && ctx.size && pxOf(text) !== null) v = pxOf(text) / ctx.size;
    if (v === null) return 'a --kb-glass-tracking-* step (none, hair, tight, open, label or wide)';
    return `--kb-glass-tracking-${nearest(TRACKINGS, v)[0]}`;
  }
  if (kind === 'cut') {
    const px = m ? pxOf(text) : null;
    if (px === null) return 'a --kb-glass-chamfer-* step';
    return `--kb-glass-chamfer-${px === 14 ? 0 : nearest(CHAMFERS, px)[0]}`;
  }
  if (kind === 'skew') {
    const deg = m && m[2].toLowerCase() === 'deg' ? parseFloat(m[1]) : null;
    if (deg === null) return '--kb-glass-skew or --kb-glass-skew-tag';
    return Math.abs(deg) >= 11 ? '--kb-glass-skew-tag' : '--kb-glass-skew';
  }
  return 'a step of the tier';
}

/**
 * The faults one value holds for a kind: `{ literal, why, line? }`, a `line` set where a custom property's own
 * declaration is at fault. `ctx`: `prop` (what is reported), `size` (the rule's font size), `follow(name, kind)` (a
 * custom property's declarations in the file, or none) and `seen` (the names followed on the way here).
 */
function valueFaults(kind, value, ctx) {
  const v = value.replace(/!\s*important/gi, '').trim();
  const out = [];
  const fault = (literal, nearestText, more = '') => out.push({ literal, why: `${ctx.prop}: ${literal} is a literal${more}; ${ctx.prop} takes ${LIST[kind]}; nearest: ${nearestText}` });
  if (kind === 'font') {
    if (/^inherit$/i.test(v)) return out;
    const ls = leaves(v);
    const one = ls.length === 1 && ls[0].name !== undefined && !ls[0].fallback ? ls[0].name : null;
    const role = one && /^--kb-glass-type-([a-z]+)$/.exec(one);
    if (role && ROLE_NAMES.has(role[1]) && ctx.names.has(one)) return out;
    if (one && !one.startsWith('--kb-glass-')) return followed(kind, one, ctx);
    const px = ls.map((l) => (l.name === undefined ? pxOf(l.text) : null)).find((x) => x !== null && x !== undefined);
    fault(v, px == null ? 'a role, --kb-glass-type-<role>' : `--kb-glass-type-${SIZE_PLAN[px] ?? nearest(ROLES, px)[0]}`);
    return out;
  }
  for (const l of leaves(v)) {
    if (l.name !== undefined) {
      if (OWN_NAME[kind](l.name) && ctx.names.has(l.name)) continue;
      /* A frame's own cut, its inner cut and its border are the frame's measures: a room that clears a cut or a border takes them, and each is held where it is set (see frameMeasure). */
      if (kind === 'space' && FRAME_MEASURE.test(l.name)) { out.push(...frameMeasure(l.name, v, ctx)); continue; }
      if (l.name.startsWith('--kb-glass-')) {
        const old = kind === 'font-size' && /^--kb-glass-size-(.+)$/.exec(l.name);
        fault(`var(${l.name})`, old && OLD_SIZE[old[1]] ? `--kb-glass-type-${OLD_SIZE[old[1]]}-size${old[1] === 'display-xl' ? ' (112px; the board\'s 96px is --kb-glass-type-display-size-main * 6 / 7)' : ''}` : STEP_NAME[kind], ', a name that is not a step of the property\'s tier');
        continue;
      }
      out.push(...followed(kind, l.name, ctx));
      continue;
    }
    const t = l.text;
    const m = NUMBER.exec(t);
    if (!m) {
      /* A word: a global keyword or a function's own name (env's `safe-area-inset-bottom`). */
      if (l.fn !== null || WORDS[kind].includes(t.toLowerCase())) continue;
      if (kind === 'cut' || kind === 'skew') continue;
      fault(t, nearestStep(kind, t, ctx), ' (a keyword the tier does not list)');
      continue;
    }
    const num = parseFloat(m[1]);
    const unit = m[2].toLowerCase();
    if (kind === 'space') {
      if (!unit || num === 0 || unit === '%' || unit === 'em' || unit === 'lh' || (unit === 'px' && Math.abs(num) === 1)) continue;
    } else if (kind === 'font-size') {
      if (!unit && l.fn !== null) continue;
      if (unit === 'em' || unit === '%') continue;
      if (l.fn !== null && VIEWPORT_UNIT.test(unit)) continue;
    } else if (kind === 'letter-spacing') {
      if (num === 0 && (!unit || unit === 'px' || unit === 'em')) continue;
      /* A number inside a function is the -1 that negates a step, and nothing else: a weight and a leading take none, and a tracking multiplied is a new tracking. */
      if (!unit && l.fn !== null && num === -1) continue;
    } else if (kind === 'cut') {
      /* A number inside a function is left for the check below, which names a derived cut for what it is: a --kb-cut is one step and takes no number of its own. */
      if (!unit && l.fn !== null) continue;
    } else if (kind === 'skew') {
      if (!unit && l.fn !== null) continue;
    }
    fault(t, nearestStep(kind, t, ctx));
  }
  if (kind === 'cut' && !out.length && !/^var\(\s*--[\w-]+\s*\)$/i.test(v)) fault(v, STEP_NAME.cut, ' (a --kb-cut is one chamfer step, never derived from one)');
  if (kind === 'skew' && /calc\(/i.test(v) && /--kb-glass-skew/.test(v) && !/\*\s*-1(?![\d.])|(?<![\d.])-1\s*\*/.test(v)) fault(v, '--kb-glass-skew or --kb-glass-skew-tag', ' (a calc() that does not negate one)');
  return out;
}

/**
 * The faults of a frame's measure read by a space: each name is followed to every declaration of it in the file, glass or
 * board, and held to its own rule. --kb-cut is one chamfer step; --kb-cut-in is exactly CUT_IN; --kb-border is one of
 * BORDER_WIDTHS, and a space takes it whole (or negated), never a multiple of it: the tree's multiples (`* 2`, `* 0.5858`)
 * size backgrounds and the cut-in, never a room.
 */
function frameMeasure(name, value, ctx) {
  const out = [];
  const set = (d, literal, rule) => out.push({ literal, line: d.line, why: `${ctx.prop}: ${name} is set to ${literal}, and ${ctx.prop} reads it; ${rule}` });
  if (name === '--kb-border') {
    /* A negation is no multiple (`* -1`, `-1 *`): it is taken out before a `*` or `/` beside the name is looked for. */
    const bare = value.replace(/[*]\s*-1(?![\d.])|(?<![\d.])-1\s*[*]/g, '');
    if (/var\(\s*--kb-border\s*\)\s*[*/]|[*/]\s*var\(\s*--kb-border\s*\)/.test(bare)) out.push({ literal: value, why: `${ctx.prop}: ${value} is a multiple of ${name}; ${ctx.prop} takes ${name} whole, or a --kb-glass-space-* step for any other room` });
  }
  if (!ctx.follow || ctx.seen.has(name)) return out;
  const seen = new Set(ctx.seen).add(name);
  for (const d of ctx.follow(name)) {
    if (name === '--kb-cut') {
      for (const f of valueFaults('cut', d.value, { ...ctx, prop: name, seen })) out.push({ ...f, line: f.line ?? d.line, literal: f.literal, why: `${ctx.prop}: ${f.why.replace(/^--kb-cut: /, '')} (set by ${name}, which feeds ${ctx.prop})` });
    } else if (name === '--kb-cut-in') {
      if (d.value.replace(/\s+/g, ' ').trim().toLowerCase() !== CUT_IN) set(d, d.value.trim(), `${name} is exactly ${CUT_IN}`);
    } else if (!BORDER_WIDTHS.includes(d.value.replace(/!\s*important/i, '').trim().toLowerCase())) {
      set(d, d.value.trim(), `${name} is one of ${BORDER_WIDTHS.slice(0, -1).join(', ')} or ${BORDER_WIDTHS.at(-1)}`);
    }
  }
  return out;
}

/** The faults of a screen's own custom property that feeds a tier: its declarations in the file, held to the same list. */
function followed(kind, name, ctx) {
  const out = [];
  if (!ctx.follow || ctx.seen.has(name)) return out;
  const seen = new Set(ctx.seen).add(name);
  for (const d of ctx.follow(name)) {
    for (const f of valueFaults(kind, d.value, { ...ctx, seen, prop: ctx.prop })) {
      out.push({ ...f, line: f.line ?? d.line, why: `${f.why} (set by ${name}, which feeds ${ctx.prop})` });
    }
  }
  return out;
}

/** The angles of every `skewX(` in a value, as the text between its parentheses. */
function skewArgs(value) {
  const out = [];
  for (const m of value.matchAll(/skewX\(/gi)) {
    let depth = 1;
    let j = m.index + m[0].length;
    const from = j;
    for (; j < value.length && depth; j++) { if (value[j] === '(') depth++; else if (value[j] === ')') depth--; }
    out.push(value.slice(from, j - 1));
  }
  return out;
}

/**
 * Every fault in the glass sections of one stylesheet's tiers: `{ file, line, literal, why, prop, tier: true }`.
 * @param {string} file
 * @param {string} text
 * @param {Set<string>} [names] the glass's declared names (glassNames of its names files); the tree's by default
 * @param {ReadonlyArray<{ selector: string, property: string }>} [computed] this file's COMPUTED entries: a declaration of the selector's rule with the property is not read, and an entry matching none fails
 */
export function tierFaults(file, text, names = treeGlassNames(), computed = []) {
  const bare = blankComments(text);
  const lineAt = (i) => bare.slice(0, i).split('\n').length;
  const decls = declarations(bare).map((d) => ({ ...d, prop: d.prop.toLowerCase(), line: lineAt(d.at) }));
  const glass = worldSections(text).filter((s) => s.world === 'glass');
  const out = [];
  const seen = new Set();
  /** @type {Map<string, typeof decls>} */
  const named = new Map();
  for (const d of decls) if (d.prop.startsWith('--')) named.set(d.prop, [...(named.get(d.prop) ?? []), d]);
  const follow = (name) => named.get(name) ?? [];
  /* A COMPUTED entry exempts the declarations of its property in the one rule whose selector list holds its selector exactly as written (a :where() included), in a glass section. */
  const inGlass = (d) => glass.some((s) => d.line >= s.line && d.line <= s.end);
  /** @type {Map<(typeof computed)[number], number[]>} the blocks each entry matches */
  const matched = new Map();
  for (const e of computed) {
    const blocks = new Set();
    for (const d of decls) if (d.prop === e.property && inGlass(d) && selectorsOf(bare, d.block).includes(e.selector)) blocks.add(d.block);
    matched.set(e, [...blocks]);
  }
  const used = new Set();
  for (const d of decls) {
    const exempt = computed.filter((e) => matched.get(e).length === 1 && matched.get(e)[0] === d.block && e.property === d.prop);
    if (exempt.length) { for (const e of exempt) used.add(e); continue; }
    if (!glass.some((s) => d.line >= s.line && d.line <= s.end)) continue;
    const size = sizeOf(decls.filter((o) => o.block === d.block));
    const add = (kind, value, prop) => {
      for (const f of valueFaults(kind, value, { prop, size, follow, names, seen: new Set() })) {
        const line = f.line ?? d.line;
        const key = `${line}\0${f.literal}\0${f.why}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ file, line, literal: f.literal, why: f.why, prop, tier: true });
      }
    };
    const kind = kindOfProp(d.prop);
    if (kind) add(kind, d.value, d.prop);
    for (const arg of skewArgs(d.value)) add('skew', arg, d.prop);
  }
  for (const e of computed) {
    if (matched.get(e).length > 1) out.push({ file, line: 1, literal: `${e.selector} { ${e.property} }`, why: `COMPUTED names ${e.property} of ${e.selector}, which is more than one rule in ${file}; an entry names one declaration, so keep one rule or make the selectors differ`, prop: e.property, tier: true });
    else if (!used.has(e)) out.push({ file, line: 1, literal: `${e.selector} { ${e.property} }`, why: `COMPUTED names ${e.property} of ${e.selector}, which ${file} does not declare; a declaration in COMPUTED is one the check does not read, so remove the entry or correct it`, prop: e.property, tier: true });
  }
  return out;
}

/* ---- the look's tiers: the bloom, the edge, a strength and the fills ---- */

/**
 * The stylesheets where a tier is drawn, as `tokens.css` is where a color is written: the bloom tier (a blurred shadow, a
 * `filter`'s blur or drop-shadow, a `backdrop-filter`) is not read in them, and every other tier is. Like OBJECTS, nothing joins the
 * list without the owner's word; a path in it that is no tracked file fails, so the list cannot hold a stylesheet that is gone
 * (docs/plans/2026-12-03-glass-screens-plan.md, Task 2).
 * @type {Readonly<Record<string, string>>}
 */
export const LIGHT = {
  'engine/ui/glass/base.css': 'where the light is drawn: the pane\'s backdrop blur, the lit control\'s bloom and the earned bloom, the seam\'s, the keyline and the scrim',
  'engine/ui/glass/calm.css': 'the calm\'s feather: the blur of a calm region\'s edge, which is the one place the ground is softened',
};

/**
 * The scripts `scriptFaults` does not read, by exact path, each with its reason: it reads the glass's own scripts, and a post's rendered
 * BBCode is the board's world, where `[glow]` and `[shadow]` are the player's own formatting (the owner's answer to issue #1545). A path in
 * it that is no tracked file fails, as LIGHT does; nothing joins the list without the owner's word
 * (docs/plans/2026-12-03-glass-screens-plan.md, Task 2).
 * @type {Readonly<Record<string, string>>}
 */
export const SCRIPT_SKIP = {
  'engine/ui/bbcode/render.tsx': 'a post\'s rendered BBCode is the board\'s world, not a glass screen: [glow] and [shadow] are the player\'s own formatting, drawn as the text-shadow of a style object',
};

/**
 * The stylesheets not yet moved onto the look's tiers, by path, for the plan's life only
 * (docs/plans/2026-12-03-glass-screens-plan.md): `lookFaults` skips them. Each of Tasks 3 to 10 removes its files and Task 11 removes
 * this list and the code that reads it. A path in it with no fault left fails, so the list cannot hold a converted file.
 * @type {ReadonlyArray<string>}
 */
export const LOOK_PENDING = [
  'engine/ui/account/account.css',
  'engine/ui/admin/admin-contact.css',
  'engine/ui/admin/jobs.css',
  'engine/ui/admin/machine.css',
  'engine/ui/admin/queue.css',
  'engine/ui/admin/reports.css',
  'engine/ui/admin/trophies.css',
  'engine/ui/admin/write-update.css',
  'engine/ui/alerts/alerts.css',
  'engine/ui/alerts/toasts.css',
  'engine/ui/board/move.css',
  'engine/ui/cards/config/config.css',
  'engine/ui/cards/forms.css',
  'engine/ui/cards/kit.css',
  'engine/ui/cards/lens.css',
  'engine/ui/cards/moment.css',
  'engine/ui/cards/play.css',
  'engine/ui/conduct/conduct.css',
  'engine/ui/conduct/report.css',
  'engine/ui/contact/contact.css',
  'engine/ui/front-door/front-door.css',
  'engine/ui/glass/gem.css',
  'engine/ui/glass/glass-search.css',
  'engine/ui/glass/meta-tile.css',
  /* Converted but for `.kb-float`'s drop-shadow in --kb-float-glow, which is Task 7's (the floats). */
  'engine/ui/glass/shell.css',
  'engine/ui/glass/tooltip.css',
  'engine/ui/guide/guide.css',
  'engine/ui/license/license.css',
  'engine/ui/log/log.css',
  'engine/ui/log/settlement.css',
  'engine/ui/reactions/reactions.css',
  'engine/ui/tips/tips.css',
  'engine/ui/updates/persona.css',
  'engine/ui/updates/updates.css',
  'engine/ui/welcome/welcome.css',
];

/** The five strengths a color is mixed at, and the four line weights an edge is drawn at (engine/ui/glass/tokens.css; glass.json's `strengths` and `lines`). */
const STRENGTHS = [['faint', 8], ['soft', 14], ['mid', 35], ['strong', 55], ['dense', 80]];
const LINES = [['edge', 1], ['frame', 2], ['mark', 3], ['side', 4]];
const STRENGTH_NAMES = new Set(STRENGTHS.map(([n]) => n));
const STRENGTH_LIST = 'var(--kb-glass-strength-*) (faint 8%, soft 14%, mid 35%, strong 55%, dense 80%)';
const LINE_LIST = 'var(--kb-glass-line-*) (edge 1px, frame 2px, mark 3px, side 4px), 0 or a calc() of them';
/** The properties that draw an edge, and the part a longhand names. */
const EDGE_PROP = /^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|outline|column-rule)(?:-(color|width))?$/;
const BORDER_STYLE = new Set(['none', 'hidden', 'dotted', 'dashed', 'solid', 'double', 'groove', 'ridge', 'inset', 'outset']);
const SYSTEM_COLORS = new Set(['canvas', 'canvastext', 'linktext', 'visitedtext', 'activetext', 'buttonface', 'buttontext', 'buttonborder', 'field', 'fieldtext', 'highlight', 'highlighttext', 'selecteditem', 'selecteditemtext', 'mark', 'marktext', 'graytext', 'accentcolor', 'accentcolortext']);
const BLOOM_USE = 'the glass draws one bloom, on the lit control, a seam\'s hot spot and what was just earned (.kb-glass-earned); delete a glow that is atmosphere or marks a state, use .kb-glass-keyline for a dark outline that keeps an icon legible, or a ring at var(--kb-glass-line-*) in a token\'s color for an edge';
const FILL_WHY = {
  '--kb-glass-panel-soft': 'use --kb-glass-control on a control\'s face, or a Pane where it is a container',
  '--kb-glass-panel': 'use --kb-glass-control on a control\'s face, or a Pane where it is a container',
  '--kb-glass-panel-strong': 'use --kb-glass-pane-solid',
  '--kb-glass-sheet': 'use --kb-glass-pane-solid',
};
/** The one stylesheet that defines the retiring classes: their own rules may name them and the fill they carry, until the plan's Task 11 removes both. */
const FILL_HOME = 'engine/ui/glass/base.css';
const RETIRING = /\.kb-glass-cut-(?:panel|dialog)(?![\w-])/;

/** Whitespace- or comma-separated parts of a value, split outside parentheses and brackets; empty parts dropped. */
function splitTop(value, sep) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const c of value) {
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    if (depth === 0 && (sep === ',' ? c === ',' : /\s/.test(c))) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter((x) => x !== '');
}

/** The text between the parentheses of the call whose name ends at `from` (the index after its `(`), or null when it is never closed. */
function callInner(value, from) {
  let depth = 1;
  let j = from;
  for (; j < value.length && depth; j++) { if (value[j] === '(') depth++; else if (value[j] === ')') depth--; }
  return depth ? null : value.slice(from, j - 1);
}

/** Every call of a function in a value (nested ones too), as `{ text, inner }`. */
function callsOf(value, name) {
  const out = [];
  for (const m of value.matchAll(new RegExp(`(?<![\\w-])${name}\\(`, 'gi'))) {
    const inner = callInner(value, m.index + m[0].length);
    if (inner !== null) out.push({ text: `${name}(${inner})`, inner });
  }
  return out;
}

const isZero = (t) => /^[+-]?0*\.?0+(?:[a-z%]+)?$/i.test(t) && /\d/.test(t) && parseFloat(t) === 0;
const LINE_VAR = /^var\(\s*--kb-glass-line-(?:edge|frame|mark|side)\s*\)$/;
/** A length in a shadow or an edge: a number with its unit, a calc(), or a glass length var. */
const isLength = (t) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[a-z%]+)?$/i.test(t) || /^(?:calc|min|max|clamp)\(/i.test(t) || /^var\(\s*--kb-glass-(?:line|space|measure|control|chamfer)-/.test(t) || /^(?:thin|medium|thick)$/i.test(t);
const widthOk = (t) => isZero(t) || LINE_VAR.test(t) || (/^calc\(/i.test(t) && /^[\d\s.+\-*/()]+$/.test(t.replace(/^calc/i, '').replace(/var\(\s*--kb-glass-line-(?:edge|frame|mark|side)\s*\)/g, '1')));

/**
 * Every fault in the glass sections of one stylesheet's look, `{ file, line, literal, why, prop, tier: true, look }`, `look` being
 * the tier: `bloom`, `edge-color`, `edge-weight`, `strength` or `fills`. A strength is a `var(--kb-glass-strength-*)` or, where a script hands
 * over a fraction, a custom property's alpha times 100% (`calc(var(--x) * 100%)`). A screen's own custom property that feeds a tier is
 * followed one step, a fault landing on the property's own line. The bloom tier is not read in a file of `light` (LIGHT).
 * @param {string} file
 * @param {string} text
 * @param {Readonly<Record<string, string>>} [light] the stylesheets where the light is drawn (LIGHT by default)
 */
export function lookFaults(file, text, light = LIGHT) {
  const bare = blankComments(text);
  const lineAt = (i) => bare.slice(0, i).split('\n').length;
  const decls = declarations(bare).map((d) => ({ ...d, prop: d.prop.toLowerCase(), line: lineAt(d.at) }));
  const glass = worldSections(text).filter((s) => s.world === 'glass');
  const inGlass = (line) => glass.some((s) => line >= s.line && line <= s.end);
  /** The spans of the `@media (forced-colors …)` blocks: the one place a system color is an edge's color. */
  const forced = [];
  for (const m of bare.matchAll(/@media[^{]*forced-colors[^{]*\{/g)) {
    let depth = 1;
    let j = m.index + m[0].length;
    for (; j < bare.length && depth; j++) { if (bare[j] === '{') depth++; else if (bare[j] === '}') depth--; }
    forced.push([m.index, j]);
  }
  /** @type {Map<string, typeof decls>} */
  const named = new Map();
  for (const d of decls) if (d.prop.startsWith('--')) named.set(d.prop, [...(named.get(d.prop) ?? []), d]);
  const follow = (name) => named.get(name) ?? [];
  const localOf = (tok) => {
    const m = /^var\(\s*(--[\w-]+)\s*\)$/.exec(tok);
    return m && !m[1].startsWith('--kb-glass-') ? { name: m[1], decls: follow(m[1]) } : null;
  };
  const isLight = Object.hasOwn(light, file);
  const out = [];
  const seen = new Set();
  const fault = (look, line, literal, why, prop) => {
    const key = `${look}\0${line}\0${literal}\0${why}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ file, line, literal, why, prop, tier: true, look });
  };

  /* A strength: every color-mix() in a value is `color-mix(in srgb, <token> var(--kb-glass-strength-*), <token or transparent>)`. */
  const strengthFaults = (value, line, prop, via = null) => {
    const tail = via ? ` (set by ${via}, which feeds ${prop})` : '';
    for (const mix of callsOf(value, 'color-mix')) {
      const args = splitTop(mix.inner, ',');
      if (args.length < 3) continue;
      const pctOf = (arg) => {
        const toks = splitTop(arg, ' ');
        const isPct = (t) => /^[\d.]+%$/.test(t) || /^(?:var|calc)\(/.test(t);
        return toks.length >= 2 && isPct(toks.at(-1)) ? toks.at(-1) : toks.length >= 2 && /^[\d.]+%$/.test(toks[0]) ? toks[0] : null;
      };
      /* The strength may sit on either color (the other takes the rest); a mix with none on either is 50%. */
      const anyPct = pctOf(args[1]) !== null || pctOf(args[2]) !== null;
      args.slice(1, 3).forEach((arg) => {
        const pct = pctOf(arg);
        if (pct === null) {
          if (!anyPct) fault('strength', line, mix.text, `${prop}: ${mix.text} has no strength, so it is 50%; a color-mix takes ${STRENGTH_LIST}; nearest: --kb-glass-strength-${nearest(STRENGTHS, 50)[0]} (${nearest(STRENGTHS, 50)[1]}%)${tail}`, prop);
          return;
        }
        if (/^[\d.]+%$/.test(pct)) {
          const [n, v] = nearest(STRENGTHS, parseFloat(pct));
          fault('strength', line, mix.text, `${prop}: ${mix.text} mixes at the literal ${pct}; a color-mix takes ${STRENGTH_LIST}; nearest: --kb-glass-strength-${n} (${v}%)${tail}`, prop);
        } else {
          /* A strength a script hands over as a fraction (a custom property's alpha, times 100%) is worked out from what no step can say. */
          if (/^calc\(\s*var\(\s*--[\w-]+\s*(?:,\s*[\d.]+\s*)?\)\s*\*\s*100%\s*\)$/.test(pct)) return;
          const step = /^var\(\s*--kb-glass-strength-([\w-]+)\s*\)$/.exec(pct);
          if (step) {
            if (!STRENGTH_NAMES.has(step[1])) fault('strength', line, mix.text, `${prop}: ${mix.text} names --kb-glass-strength-${step[1]}, which is not a strength; a color-mix takes ${STRENGTH_LIST}${tail}`, prop);
            return;
          }
          const local = localOf(pct);
          if (!local || via) {
            if (!local) fault('strength', line, mix.text, `${prop}: ${mix.text} mixes at ${pct}, which is no strength; a color-mix takes ${STRENGTH_LIST}${tail}`, prop);
            return;
          }
          for (const d2 of local.decls) {
            const v = d2.value.replace(/!\s*important/i, '').trim();
            const ok = /^var\(\s*--kb-glass-strength-([\w-]+)\s*\)$/.exec(v);
            if (!ok || !STRENGTH_NAMES.has(ok[1])) fault('strength', d2.line, v, `${prop}: ${local.name} is set to ${v} and feeds a color-mix; a color-mix takes ${STRENGTH_LIST}`, prop);
          }
        }
      });
    }
  };

  /* The edge: a width token against the line weights. */
  const widthFault = (tok, line, prop, via = null) => {
    const local = localOf(tok);
    if (local) {
      if (!via) for (const d2 of local.decls) for (const t2 of splitTop(d2.value.replace(/!\s*important/i, ''), ' ')) if (isLength(t2)) widthFault(t2, d2.line, prop, local.name);
      return;
    }
    if (!isLength(tok) || widthOk(tok)) return;
    const m = NUMBER.exec(tok);
    const px = m ? pxOf(tok) : null;
    const near = px === null ? `a ${LINE_LIST.split(',')[0]} step` : `--kb-glass-line-${nearest(LINES, px)[0]} (${nearest(LINES, px)[1]}px)`;
    const focus = prop.startsWith('outline') ? '; a focus ring is var(--kb-glass-focus)' : '';
    fault('edge-weight', line, tok, `${prop}: ${tok} is a literal width; an edge's weight takes ${LINE_LIST}${focus}; nearest: ${near}${via ? ` (set by ${via}, which feeds ${prop})` : ''}`, prop);
  };
  /* The edge: a color token, whole. A non-glass var(--foo) that nothing in the file sets passes: it is set inline (a style attribute or a script) and this check cannot see it, so it is left. */
  const colorFault = (tok, line, prop, inForced, via = null) => {
    const local = localOf(tok);
    if (local) {
      if (!via) for (const d2 of local.decls) for (const t2 of splitTop(d2.value.replace(/!\s*important/i, ''), ' ')) if (!isLength(t2) && !BORDER_STYLE.has(t2.toLowerCase())) colorFault(t2, d2.line, prop, inForced, local.name);
      return;
    }
    const tail = via ? ` (set by ${via}, which feeds ${prop})` : '';
    if (/color-mix\(/i.test(tok)) {
      fault('edge-color', line, tok, `${prop}: ${tok} is a mixed color on an edge; an edge takes a --kb-glass-* color whole: --kb-glass-edge-lo where the mix was under 25%, --kb-glass-edge-hi where it was more, --kb-glass-edge-warm at a pane's foot, or the color it meant whole (the neon, Salty, gold, a class's) where it marks a state${tail}`, prop);
    } else if (SYSTEM_COLORS.has(tok.toLowerCase()) && !inForced) {
      fault('edge-color', line, tok, `${prop}: ${tok} is a system color outside forced-colors; an edge takes a --kb-glass-* color whole${tail}`, prop);
    }
  };

  /* A box-shadow's or text-shadow's layers, a layer that is a screen's own property followed one step. */
  const layersOf = (value, line, depth = 0) => splitTop(value.replace(/!\s*important/i, ''), ',').flatMap((layer) => {
    const local = depth === 0 ? localOf(layer) : null;
    return local && local.decls.length ? local.decls.flatMap((d2) => layersOf(d2.value, d2.line, 1)) : [{ layer, line }];
  });
  const shadowFaults = (d, inForced) => {
    for (const { layer, line } of layersOf(d.value, d.line)) {
      const toks = splitTop(layer, ' ').filter((t) => t.toLowerCase() !== 'inset');
      const lengths = toks.filter(isLength);
      const colors = toks.filter((t) => !isLength(t));
      /* The blur is the third slot, read by position: a var() or calc() there is a possible blur unless it is a literal zero. A lone var() after two offsets is the color (`2px 2px var(--c)`), so a var() blurs only where something follows it. A color written first is stepped over. */
      const colorFirst = toks.length > 0 && !isLength(toks[0]) && !/^var\(/i.test(toks[0]);
      const lead = colorFirst ? toks.slice(1) : toks;
      const slot = lead[2];
      const blurred = slot !== undefined && !isZero(slot) && (isLength(slot) || (/^var\(/i.test(slot) && (colorFirst || lead.length >= 4)));
      if (blurred) {
        if (!isLight) fault('bloom', line, layer, `${d.prop}: ${layer} is a blurred shadow, a glow; ${BLOOM_USE}`, d.prop);
        continue;
      }
      /* A ring (0 0 0 <width> <color>, inset or not) is an edge: its weight and its color are held. */
      if (d.prop === 'box-shadow' && lengths.length >= 3 && lengths.slice(0, 3).every(isZero)) {
        if (lengths[3] !== undefined) widthFault(lengths[3], line, d.prop);
        for (const c of colors) colorFault(c, line, d.prop, inForced);
      }
    }
  };
  const filterFaults = (d) => {
    /* A filter or a backdrop-filter that is a screen's own property is read through it, one step. */
    const values = [{ value: d.value, line: d.line }];
    const local = localOf(d.value.replace(/!\s*important/i, '').trim());
    if (local) for (const d2 of local.decls) values.push({ value: d2.value, line: d2.line });
    for (const { value, line } of values) {
      const v = value.replace(/!\s*important/i, '').trim();
      if (d.prop === 'filter') {
        for (const name of ['drop-shadow', 'blur']) for (const c of callsOf(v, name)) fault('bloom', line, c.text, `filter: ${c.text} is a ${name === 'blur' ? 'blur' : 'glow'}; ${BLOOM_USE}`, d.prop);
      } else if (v.toLowerCase() !== 'none' && !localOf(v)) {
        fault('bloom', line, v, `${d.prop}: ${v} blurs what is behind it; the air's blur is a pane's face (a Pane), a scrim's is .kb-glass-scrim, and nothing else draws one: use a Pane, .kb-glass-scrim or none`, d.prop);
      }
    }
  };

  for (const d of decls) {
    if (!inGlass(d.line)) continue;
    const prop = d.prop;
    const inForced = forced.some(([a, b]) => d.at >= a && d.at < b);
    /* A strength: anywhere in a value, a custom property's included. */
    strengthFaults(d.value, d.line, prop);
    /* The fills. */
    if (!(file === FILL_HOME && selectorsOf(bare, d.block).some((sel) => RETIRING.test(sel)))) {
      for (const m of d.value.matchAll(/var\(\s*(--kb-glass-(?:panel-soft|panel-strong|panel|sheet))\s*[,)]/g)) fault('fills', d.line, `var(${m[1]})`, `${prop}: var(${m[1]}) is a fill the glass retires; ${FILL_WHY[m[1]]}`, prop);
    }
    if (prop.startsWith('--')) continue;
    if (!isLight) {
      if (prop === 'filter' || prop === 'backdrop-filter' || prop === '-webkit-backdrop-filter') filterFaults(d);
    }
    if (prop === 'box-shadow' || prop === 'text-shadow') shadowFaults(d, inForced);
    const edge = EDGE_PROP.exec(prop);
    if (edge) {
      const tokens = splitTop(d.value.replace(/!\s*important/i, ''), ' ');
      if (prop.startsWith('outline') && !edge[1] && tokens.some((t) => /^var\(\s*--kb-glass-focus\s*\)$/.test(t))) continue;
      for (const t of tokens) {
        /* A screen's own property in a shorthand is a width when what it is set to is one. */
        const local = localOf(t);
        const isWidth = isLength(t) || (local !== null && local.decls.length > 0 && local.decls.every((d2) => splitTop(d2.value, ' ').every(isLength)));
        const kind = edge[1] ?? (isWidth ? 'width' : BORDER_STYLE.has(t.toLowerCase()) ? 'style' : 'color');
        if (kind === 'width') widthFault(t, d.line, prop);
        else if (kind === 'color') colorFault(t, d.line, prop, inForced);
      }
    }
  }
  /* A selector naming a class the glass retires, in a glass section. */
  for (const m of bare.matchAll(new RegExp(RETIRING.source, 'g'))) {
    const line = lineAt(m.index);
    if (!inGlass(line) || file === FILL_HOME) continue;
    const rest = bare.slice(m.index);
    const stop = rest.search(/[{};]/);
    if (stop < 0 || rest[stop] !== '{') continue;
    fault('fills', line, m[0], `a selector names ${m[0]}, a class the glass retires; use a Pane (kind="pane" on the air, solid over anything else) with the same cut`, 'selector');
  }
  return out;
}

/** The style keys whose string is a shadow or a filter: a script's blur is as much a glow as a stylesheet's. */
const SHADOW_KEY = /^(?:boxShadow|textShadow|filter|backdropFilter)$/;

/**
 * The faults of the lists themselves (see OBJECTS and COMPUTED), given the files read.
 * @param {typeof COMPUTED} [computed]
 * @param {{ light: Readonly<Record<string, string>>, pending: ReadonlyArray<string>, faultCount: (path: string) => number }} [look] LIGHT and LOOK_PENDING as given, and how many faults of the look a path holds
 */
function listFaults(files, objects, whole, names, computed = [], look = { light: {}, pending: [], faultCount: () => 1 }, scriptSkip = {}) {
  const out = [];
  const fault = (file, why) => out.push({ file, line: 1, literal: file, why, tier: true });
  if (whole) {
    for (const p of Object.keys(look.light)) if (!(p in files)) fault(p, `LIGHT names ${p}, which is no tracked file under engine/ui/; a path in LIGHT is a stylesheet where the light is drawn, so remove it or correct it`);
    for (const p of look.pending) {
      if (!(p in files)) fault(p, `LOOK_PENDING names ${p}, which is no tracked file under engine/ui/; remove it or correct it`);
      else if (!look.faultCount(p)) fault(p, `LOOK_PENDING names ${p}, which has no fault left in the look's tiers; a converted file is read like the rest, so remove it from the list`);
    }
  }
  if (whole) for (const p of Object.keys(scriptSkip)) if (!(p in files)) fault(p, `SCRIPT_SKIP names ${p}, which is no tracked file under engine/ui/; a path in SCRIPT_SKIP is a script scriptFaults does not read, so remove it or correct it`);
  for (const p of Object.keys(objects)) {
    if (!(p in files) && whole) fault(p, `OBJECTS names ${p}, which is no tracked file under engine/ui/; a path in OBJECTS is a stylesheet the check reads, so remove it or correct it`);
  }
  for (const e of computed) {
    if (!e.file.endsWith('.css') || EXEMPT.test(e.file)) fault(e.file, `COMPUTED names ${e.file}, which is not a stylesheet the check reads for the tiers (a script or a names file); COMPUTED is for stylesheets, so remove the entry`);
    else if (whole && e.file in objects) fault(e.file, `COMPUTED names ${e.file}, which is in OBJECTS; a file the tiers do not read has no declaration to exempt, so remove the entry`);
    else if (whole && !(e.file in files)) fault(e.file, `COMPUTED names ${e.file}, which is no tracked file under engine/ui/; remove the entry or correct it`);
  }
  return out;
}

/** Every literal in one script, with its line. */
function scriptFaults(file, text, names = treeGlassNames()) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  /** The key a string is given to: a property assignment's name or a JSX attribute's. */
  const keyOf = (node, objectOnly = false) => {
    /* Up through what passes a value along unchanged: parentheses, a ternary's branch, && || ??, a cast. */
    let n = node;
    for (;;) {
      const p = n.parent;
      if (!p) return null;
      if (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isSatisfiesExpression(p) || ts.isNonNullExpression(p)) { n = p; continue; }
      if (ts.isConditionalExpression(p) && p.condition !== n) { n = p; continue; }
      if (ts.isBinaryExpression(p) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind)) { n = p; continue; }
      if (ts.isJsxExpression(p)) { n = p; continue; }
      break;
    }
    const p = n.parent;
    if (ts.isPropertyAssignment(p) && p.initializer === n) {
      if (ts.isComputedPropertyName(p.name)) return ts.isStringLiteralLike(p.name.expression) ? p.name.expression.text : null;
      return p.name.getText(source).replace(/^['"]|['"]$/g, '');
    }
    if (ts.isJsxAttribute(p)) return objectOnly ? null : p.name.getText(source);
    return null;
  };
  /** The key of `<expr>.style.<key> = <node>` (a dot or a quoted bracket), looking through parentheses and a cast, or null. */
  const styleKeyOf = (node) => {
    let n = node;
    while (n.parent && (ts.isParenthesizedExpression(n.parent) || ts.isAsExpression(n.parent) || ts.isSatisfiesExpression(n.parent))) n = n.parent;
    const p = n.parent;
    if (!p || !ts.isBinaryExpression(p) || p.operatorToken.kind !== ts.SyntaxKind.EqualsToken || p.right !== n) return null;
    const l = p.left;
    const isStyle = (e) => (ts.isPropertyAccessExpression(e) && e.name.text === 'style') || (ts.isElementAccessExpression(e) && ts.isStringLiteralLike(e.argumentExpression) && e.argumentExpression.text === 'style');
    if (ts.isPropertyAccessExpression(l)) return isStyle(l.expression) ? l.name.text : null;
    if (ts.isElementAccessExpression(l) && ts.isStringLiteralLike(l.argumentExpression)) return isStyle(l.expression) ? l.argumentExpression.text : null;
    return null;
  };
  const visit = (node) => {
    let s = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) s = node.text;
    else if (ts.isTemplateExpression(node)) s = [node.head.text, ...node.templateSpans.map((t) => t.literal.text)].join(' ');
    else if (ts.isJsxText(node)) s = null;
    /* The tiers: a number, a string or a template given to a type or spacing key of an object literal (a JSX attribute is no object, and its props are a component's own) is held to the same lists as a stylesheet's value, kebab-case keys read as camel; a skewX( in any string too. */
    const tierText = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : ts.isNumericLiteral(node) ? node.text : null;
    const tierTemplate = ts.isTemplateExpression(node);
    if (tierText !== null || tierTemplate) {
      const negative = ts.isNumericLiteral(node) && node.parent && ts.isPrefixUnaryExpression(node.parent) && node.parent.operator === ts.SyntaxKind.MinusToken;
      const key = keyOf(negative ? node.parent : node, true);
      const camel = key ? key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()) : null;
      const kind = camel ? (KIND_OF_KEY[camel] ?? (SPACE_KEY.test(camel) ? 'space' : null)) : null;
      const prop = key ?? 'a string';
      const report = (kindOf, value) => {
        for (const f of valueFaults(kindOf, value, { prop, size: null, follow: null, names, seen: new Set() })) {
          /* A number is shown as written: the px a style object means is added to read it, and taken off again. */
          const literal = ts.isNumericLiteral(node) ? f.literal.replace(/px$/, '') : f.literal;
          out.push({ file, line: lineOf(node), literal, why: f.why, prop, tier: true });
        }
      };
      /* A bare word in a script is data until it is a CSS word of a tier: a step's name given to a controls object (`gap: 's'`) is no length, while a number, a function or a font-weight keyword is read. */
      if (tierTemplate) {
        /* A template's substitutions are unknown, so its literal parts are read: one holding a digit, or the unit of a substituted number, is a literal. A whole word `0`, which every tier allows, is not. */
        if (kind) for (const part of [node.head.text, ...node.templateSpans.map((t) => t.literal.text)]) {
          if (/\d/.test(part.replace(/(?<![\w.-])0(?![\w.%])/g, '')) || /^\s*(?:px|r?em|v[wh]|%)/i.test(part)) out.push({ file, line: lineOf(node), literal: part.trim(), why: `${prop}: a template holding the literal ${JSON.stringify(part.trim())}; ${prop} takes ${LIST[kind]}`, prop, tier: true });
        }
      } else {
        const readable = ts.isNumericLiteral(node) || /[\d(]/.test(node.text) || (kind === 'font-weight' && /^(?:normal|bold|bolder|lighter)$/i.test(node.text.trim()));
        if (kind && readable) report(kind, ts.isNumericLiteral(node) ? `${negative ? '-' : ''}${node.text}${kind === 'space' || kind === 'font-size' ? 'px' : ''}` : node.text);
        if (!ts.isNumericLiteral(node)) for (const arg of skewArgs(node.text)) report('skew', arg);
      }
    }
    /* The look's bloom, in a script: a string given to a shadow or a filter key of an object literal, or assigned to `<expr>.style.<key>`, is a glow unless it is `none`. */
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const shadowKey = (keyOf(node, true) ?? styleKeyOf(node))?.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (shadowKey && SHADOW_KEY.test(shadowKey)) {
        let shown = s !== null && !ts.isTemplateExpression(node) && s.trim().toLowerCase() !== 'none' ? s.trim() : null;
        if (ts.isTemplateExpression(node)) {
          /* A template's substitutions are unknown: it is judged only where its literal parts alone show a blur, and a template of blanks is skipped. */
          const marked = [node.head.text, ...node.templateSpans.flatMap((t) => ['\u0001', t.literal.text])].join('');
          if (marked.replace(/\u0001/g, '').trim() !== '') {
            const showsBlur = /\b(?:blur|drop-shadow)\(/i.test(marked) || (/Shadow$/.test(shadowKey) && splitTop(marked, ',').some((layer) => {
              const t = splitTop(layer, ' ').filter((w) => w.toLowerCase() !== 'inset')[2];
              return t !== undefined && (t.includes('\u0001') || (isLength(t) && !isZero(t)));
            }));
            if (showsBlur) shown = marked.replace(/\u0001/g, '${…}').trim();
          }
        }
        if (shown !== null) out.push({ file, line: lineOf(node), literal: shown, why: `${shadowKey} is given ${JSON.stringify(shown)}, a shadow or a filter; ${BLOOM_USE}; a style object's value is none`, prop: shadowKey, tier: true, look: 'bloom' });
      }
    }
    if (s !== null) {
      const key = keyOf(node);
      let literal = null;
      const whole = s.trim();
      if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(whole)) literal = whole;
      else if (key && STYLE_VALUE_KEY.test(key) && HEX.test(bareValue(s))) literal = bareValue(s).match(HEX)?.[0] ?? null;
      else if (COLOR_FN.test(bareValue(s))) literal = bareValue(s).match(COLOR_FN)?.[0] ?? null;
      else if (key && COLOR_KEY.test(key)) literal = colorLiteral(s);
      else if (key && FONT_KEY.test(key)) literal = fontLiteral(key === 'font' ? 'font' : 'fontFamily', s);
      /* A CSS string inside a script (a template of declarations) is read as a stylesheet's body. */
      if (!literal && /[-\w]+\s*:/.test(s) && /;|^\s*[-\w]+\s*:/.test(s)) literal = cssFaults(file, `x{${s}}`)[0]?.literal ?? null;
      if (literal) out.push({ file, line: lineOf(node), literal, why: `${key ? `${key} is given` : 'a string holds'} a literal; use a --kb- token from engine/ui/tokens.css` });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/**
 * The pointer's lit state is drawn only where the device hovers: a touch screen keeps `:hover` on what was last tapped, and a rule that reaches a lit control
 * (`.kb-glass-lit`), a glass button (`.kb-glass-button`) or a tab (`.kb-glass-tab`, which the light lights too) by `:hover` outside `@media (hover: hover)` stays applied after the tap, with the lit fill (drawn only
 * inside that media) not there to stand under it (the Task 8 final review: the Turn tag's class fill was cleared by a stuck hover and its word was left on the plate).
 * Read in every stylesheet but a drawn object; each fault names the file, the line and the selector.
 *
 * @param {string} file
 * @param {string} text
 */
export function hoverFaults(file, text) {
  const bare = blankComments(text);
  const out = [];
  /** @type {{ media: boolean }[]} */
  const stack = [];
  let start = 0;
  for (let i = 0; i < bare.length; i++) {
    const c = bare[i];
    if (c === ';') { start = i + 1; continue; }
    if (c === '{') {
      const prelude = bare.slice(start, i).trim();
      const media = (/^@media[^{]*\(\s*hover\s*:\s*hover\s*\)/.test(prelude) && !/^@media\s+not\b/.test(prelude)) || (stack.at(-1)?.media ?? false);
      if (!prelude.startsWith('@')) {
        for (const sel of splitTop(prelude, ',')) {
          if (/:hover/.test(sel) && /\.kb-glass-(?:lit|button|tab)(?![\w-])/.test(sel) && !media) {
            out.push({ file, line: bare.slice(0, start + bare.slice(start).search(/\S/)).split('\n').length, literal: sel.trim(), why: `${sel.trim()} reaches a lit control or a glass button by :hover outside @media (hover: hover), so a touch screen keeps it after a tap; wrap it in @media (hover: hover)`, prop: ':hover', tier: true, hover: true });
          }
        }
      }
      stack.push({ media });
      start = i + 1;
    } else if (c === '}') { stack.pop(); start = i + 1; }
  }
  return out;
}

/**
 * Every literal in a set of files, as `{ file, line, literal, why }`; [] is clean.
 * @param {Record<string, string>} files repository path to text
 * @param {{ objects?: Record<string, string>, computed?: typeof COMPUTED, light?: typeof LIGHT, lookPending?: typeof LOOK_PENDING, scriptSkip?: typeof SCRIPT_SKIP, whole?: boolean }} [lists] the OBJECTS, COMPUTED, LIGHT and LOOK_PENDING lists (the real ones
 *   by default; a caller that names `objects` and not the other two has none of them); `whole` (true unless a caller says false, for a partial set of files) means the files are the whole tree, so a listed path that is not among them fails
 */
export function tokenFaults(files, lists = {}) {
  const objects = lists.objects ?? OBJECTS;
  const computed = lists.computed ?? COMPUTED;
  /* A caller that names its own OBJECTS is a self-test over a made-up tree: it gets no LIGHT or LOOK_PENDING it did not name. */
  const real = lists.objects === undefined;
  const light = lists.light ?? (real ? LIGHT : {});
  const pending = lists.lookPending ?? (real ? LOOK_PENDING : []);
  /* A skip is by exact name, so it holds in a made-up tree too. */
  const scriptSkip = lists.scriptSkip ?? SCRIPT_SKIP;
  /* but its list is checked for a gone path only where the tree is the real one or the caller names the list. */
  const skipChecked = lists.scriptSkip ?? (real ? SCRIPT_SKIP : {});
  const out = [];
  /* The board's names come from engine/ui/tokens.css: from the files given when it is among them, else from the tree. */
  const board = boardNames(files['engine/ui/tokens.css'] ?? fs.readFileSync(path.join(repoRoot, 'engine/ui/tokens.css'), 'utf8'));
  const names = glassNames(files['engine/ui/glass/tokens.css'] ?? readTree('engine/ui/glass/tokens.css'), files['engine/ui/glass/base.css'] ?? readTree('engine/ui/glass/base.css'));
  const roles = displayRoles(files['engine/ui/glass/tokens.css'] ?? readTree('engine/ui/glass/tokens.css'));
  for (const [file, text] of Object.entries(files)) {
    if (!SOURCE.test(file) || EXEMPT.test(file)) continue;
    if (file.endsWith('.css')) {
      out.push(...cssFaults(file, text), ...worldFaults(file, text, board));
      if (!(file in objects)) out.push(...hoverFaults(file, text));
      if (!(file in objects)) out.push(...tierFaults(file, text, names, computed.filter((e) => e.file === file)), ...faceFaults(file, text, roles));
      /* The look's tiers: every stylesheet but a drawn object and one still pending, which is read only to say it still has something to convert. */
      if (!(file in objects) && !pending.includes(file)) out.push(...lookFaults(file, text, light));
    } else {
      if (!(file in scriptSkip)) out.push(...scriptFaults(file, text, names).filter((f) => (!f.tier || !(file in objects)) && !(f.look && pending.includes(file))));
      if (!(file in objects) && !FACE_HOME.test(file)) {
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        /* Strings and templates only, so a comment that mentions a token is never read (nor is JSX text, which no style reads). A template's fault is on the line it starts. */
        const visit = (node) => {
          const s = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) ? node.text : null;
          if (s !== null) for (const m of new Set(s.match(FACE_NAMES) ?? [])) out.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, literal: m, why: `a script names ${m}; ${FACE_WHY}`, prop: 'a string', tier: true, face: true });
          ts.forEachChild(node, visit);
        };
        visit(source);
      }
    }
  }
  out.push(...listFaults(files, objects, lists.whole ?? true, names, computed, { light, pending, faultCount: (p) => (p in objects ? 0 : p.endsWith('.css') ? lookFaults(p, files[p], light).length : scriptFaults(p, files[p], names).filter((f) => f.look).length) }, skipChecked));
  return out;
}

const readTree = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');
/** The glass's declared names, read from the tree. */
const treeGlassNames = () => glassNames(readTree('engine/ui/glass/tokens.css'), readTree('engine/ui/glass/base.css'));

/** The tracked engine/ui sources, read from disk. */
export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, string>} */
  const files = {};
  for (const p of tree) if (SOURCE.test(p) && fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  return files;
}

function main() {
  const files = treeFiles();
  /* A guard reading nothing would pass; the screens' tokens file is always there, so an empty read is a broken read. */
  for (const names of ['engine/ui/tokens.css', 'engine/ui/glass/tokens.css']) {
    if (!(names in files)) {
      console.error(`  ui-tokens: ${names} was not read, which cannot be right; refusing to report a pass on nothing`);
      process.exit(1);
    }
  }
  const faults = tokenFaults(files, { whole: true });
  if (faults.length) {
    console.error(`  ui-tokens: ${faults.length} fault(s) in the engine's screens (a literal a theme cannot reach, a world label wrong, or a literal where a tier takes a step):`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.literal}  ${f.why}`);
    console.error('  A theme is a CSS file of --kb- overrides (docs/plans/2026-10-29-screens-design.md, section 12).');
    process.exit(1);
  }
  console.log(`  ui-tokens: ${Object.keys(files).length} engine/ui file(s), every color and font from a token, every stylesheet in a world`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
