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

/** Every literal in one stylesheet, with its line. */
function cssFaults(file, text) {
  const out = [];
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const lineAt = (i) => bare.slice(0, i).split('\n').length;
  /* A declaration: a property, a colon, a value up to ; or }. A selector never holds `prop: value` before `{`, so only text inside braces is read. */
  let depth = 0;
  let start = -1;
  for (let i = 0; i < bare.length; i++) {
    const c = bare[i];
    if (c === '{') { depth++; start = i + 1; continue; }
    if (c === '}' || c === ';') {
      if (depth > 0 && start >= 0) read(start, i);
      if (c === '}') depth--;
      start = c === ';' || depth > 0 ? i + 1 : -1;
    }
  }
  function read(from, to) {
    const decl = bare.slice(from, to);
    const m = decl.match(/^\s*([-\w]+)\s*:([\s\S]*)$/);
    if (!m) return;
    const prop = m[1].toLowerCase();
    const at = from + decl.indexOf(m[1]);
    /* A hex or a color function is a color under any property, a custom one included: a screen's own --x: #fff is a literal no theme reaches. Quoted strings (content: "#1") are not values. */
    const unquoted = m[2].replace(/(["'])(?:\\.|(?!\1)[^\\])*\1/g, ' ');
    let literal = anyColor(unquoted);
    if (!literal && !prop.startsWith('--') && COLOR_PROP.test(prop)) literal = colorLiteral(m[2]);
    if (!literal && (prop === 'font' || prop === 'font-family')) literal = fontLiteral(prop, m[2]);
    if (literal) out.push({ file, line: lineAt(at), literal, why: `${prop} holds a literal; use a --kb- token from engine/ui/tokens.css` });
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

/** Every literal in one script, with its line. */
function scriptFaults(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  /** The key a string is given to: a property assignment's name or a JSX attribute's. */
  const keyOf = (node) => {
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
    if (ts.isJsxAttribute(p)) return p.name.getText(source);
    return null;
  };
  const visit = (node) => {
    let s = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) s = node.text;
    else if (ts.isTemplateExpression(node)) s = [node.head.text, ...node.templateSpans.map((t) => t.literal.text)].join(' ');
    else if (ts.isJsxText(node)) s = null;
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
 * Every literal in a set of files, as `{ file, line, literal, why }`; [] is clean.
 * @param {Record<string, string>} files repository path to text
 */
export function tokenFaults(files) {
  const out = [];
  /* The board's names come from engine/ui/tokens.css: from the files given when it is among them, else from the tree. */
  const board = boardNames(files['engine/ui/tokens.css'] ?? fs.readFileSync(path.join(repoRoot, 'engine/ui/tokens.css'), 'utf8'));
  for (const [file, text] of Object.entries(files)) {
    if (!SOURCE.test(file) || EXEMPT.test(file)) continue;
    if (file.endsWith('.css')) out.push(...cssFaults(file, text), ...worldFaults(file, text, board));
    else out.push(...scriptFaults(file, text));
  }
  return out;
}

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
  const faults = tokenFaults(files);
  if (faults.length) {
    console.error(`  ui-tokens: ${faults.length} fault(s) in the engine's screens (a literal a theme cannot reach, or a world label wrong):`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.literal}  ${f.why}`);
    console.error('  A theme is a CSS file of --kb- overrides (docs/plans/2026-10-29-screens-design.md, section 12).');
    process.exit(1);
  }
  console.log(`  ui-tokens: ${Object.keys(files).length} engine/ui file(s), every color and font from a token, every stylesheet in a world`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
