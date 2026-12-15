/**
 * Guard: every instance's glass keeps its text legible over its smoke, before anything renders.
 *
 *   node tools/check-glass-contrast.mjs            check
 *   node tools/check-glass-contrast.mjs --write    check, then regenerate e2e/glass-ceilings.json
 *
 * The glass draws procedural smoke behind its text (engine/ui/glass/Smoke.tsx), and the smoke's
 * brightest pixels are what the text must stand on. jsdom paints nothing and axe cannot read
 * contrast over an SVG filter, so the numbers are worked out here from `instances/<name>/ui/glass.json`
 * (the engine's guard names no instance; it reads every one) by a model, and e2e/glass-text.spec.ts
 * (Part 2) measures the rendered page against the ceilings this file writes.
 *
 * The model. The glass's smoke is one field of layers (`smoke.field`, the glass polish design, section 6; each a haze drawn by
 * engine/ui/glass/haze.ts, the glass language design, section 4) and a recipe gives each field layer a color and an opacity. A
 * recipe's layers, the field's in the recipe's colors, are composited in order over the opaque ground where every layer is at its
 * most: each layer's alpha is its recipe opacity times the layer's `max`, the cap the shader's last statement clamps to (so the
 * most any pixel of the layer can be), its color is the recipe's, and the blur cannot raise a maximum. The guard still assumes every
 * layer peaks at one point, which is more cautious than true (the top and floor layers peak in different places); that is accepted.
 * A layer at opacity 0 adds nothing, which is how a recipe leaves a field layer out. The field's shape (scale, cut, seed, reach,
 * drift) is not in the model: where a cloud falls is not a question of how bright the brightest is. Only the colors are
 * quantized to 8 bits (the browser rounds a matrix's constant color to a byte); opacities and the calm
 * are not. That is the worst pixel. The calmed worst is the same with each layer's opacity scaled by (1 - calm): a calm is
 * the ground laid over the smoke at the calm's opacity under a region of the page (engine/ui/glass/Calm.tsx,
 * calm.css: a blurred rect in the smoke), so the smoke shows through at what is left. The blur's falloff sits outside the
 * region's box (calm.css draws the rect out past the box by two blurs on every side), so the text is in the
 * full-strength region and the calmed worst applies to every pixel under it. A recipe's own `calm` (the glass plan,
 * section 6: "the calm's opacity for this surface, default the theme's") is read in the theme's
 * place, and the screen draws that same number on each surface that uses the recipe (surfaceCalm,
 * engine/ui/glass/apply.ts; engine/ui/glass/calm.test.tsx holds the two equal), so it is held, as
 * the theme's is, to a number in (0, 1]. A recipe's `narrow` layers (below 600px) are held
 * separately, the same way (the field's `narrow` layers in the recipe's `narrowColors`, or, for a recipe
 * with none, in its first `colors`). The numbers this reproduces are the audit's (the glass plan, section 6:
 * the hud recipe 0.216, page 0.230, characters 0.196, turn 0.116, effect 0.103, react 0.087, cards
 * 0.193, vending 0.230, settlement 0.245), and test-glass-contrast.mjs pins them.
 *
 * Read, for each instance's standard key (a token has tags, `GlassTag` in engine/ui/types.ts): a
 * `large` token at 3:1 against the full worst of every recipe, unless the recipe is `calmAll`
 * (every text node on it stands in a calm, so large text is read calmed); a `body` token at 4.5:1
 * and a `waiting` token at 3:1 against the calmed worst; an `ink` at 4.5:1 against each fill it is
 * set on; every text token opaque (a translucent one has no ratio to check); the ground opaque. Each
 * class color: its ink 4.5:1 on its fill, and its large text per screen (the glass plan, section 6,
 * amended 2026-10-30, the owner's "Per screen + 9% lift"). The engine says, for every surface,
 * whether a class's large text is drawn there on the full smoke, in a calm, or not at all
 * (`classLargeText` in engine/ui/glass/apply.ts, read here from its source as `GlassSurface` is); the
 * guard refuses that list when it leaves out a surface the engine lists, names one it does not, or
 * gives a draw other than those three. A class's large text is read at 3:1 against its surface's
 * recipe's full worst where the list says full (calmed where the recipe is `calmAll`, as a large
 * token is), against the calmed worst where it says calmed, the narrow layers' too in each case,
 * and not at all where it says none. Each type role: its px times its face's ink ratio at 18 or
 * more, its phone size at 16px of computed size. Each font has a family, a file, a weight, a style and an ink ratio. Every `GlassSurface` the engine
 * lists (read from engine/ui/types.ts) names a recipe the theme has, and no other surface is named.
 * The high key names exactly the tokens the standard key does, each text token at 7:1 against its own
 * bare ground and each ink at 7:1 on its fill.
 *
 * Writes (with --write) and checks (always) `e2e/glass-ceilings.json`: for each instance, each
 * surface's worst and calmed worst luminance, and for each text token the brightest background
 * luminance it still meets its ratio on, by tag. A surface that draws a class's large text also
 * carries how it is drawn there (`classLarge`) and each class's ceiling at 3:1 (`classes`); one that
 * draws none carries neither, so the rendered measurement has no ceiling to pass it on. The file
 * is committed; the check fails when it no longer matches glass.json, so a change to the smoke is a
 * change to the file Part 2 measures against.
 *
 * The field is held to its cap (at most 4 layers, 3 narrow: each layer is a raster kept in memory, the
 * design's cost paragraph), to a shape on every layer (a `kind` of soft or sharp, a `lit` of top or floor, a scale, a seed, a cut with its
 * low end under its high end, a reach, a base, and a `max` above 0 and at most 1), to a drift with positive seconds and travel, to
 * `lights` (the top light's `at` and `spread`, each 0 to 1, and a floor light), and each recipe to one color per field layer (and
 * `narrowColors` to one per narrow layer).
 *
 * Panes (the glass look plan, Task 3; the glass language design, section 5). A pane's backdrop is the air and nothing else, so what stands under
 * a pane's text is the surface's recipe's full worst pixel (the wide layers' and the narrow ones', each read) after the kind's `saturate` and
 * then its `dim` as CSS defines `backdrop-filter: blur() saturate() brightness()` on sRGB channels (a blur cannot raise a maximum), the kind's
 * fill laid over it and its highlight over that; and a second pixel for where the browser cannot blur, the solid fill over the same worst pixel
 * with no filter. `glass.panes` names the engine's four kinds (pane, bar, slab, control), each with the names of a fill, a solid fill and a
 * highlight token that both keys have (the high key's fills opaque), a `dim` from 0 to 1 and a blur and a saturate above 0. A body token is
 * held to 4.5:1 and a large one to 3:1 against both pixels on a pane, a bar and a control, and a large one to 3:1 on the slab, which holds
 * only the title; the solid fill is at least as opaque as the recipe's calm. `glassCeilings` writes each surface's `panes`, each kind's
 * `{ worst, solidWorst }`, which e2e/glass-text.ts reads for a line standing in a pane.
 *
 * The glass files are read from git, so an untracked scratch file neither fails the build nor makes
 * it pass; the engine's two lists (`GlassSurface`, `classLargeText`) are read from the working tree,
 * as the type check reads them. The
 * detection is exported and pure so tools/test-glass-contrast.mjs drives every branch red.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const GLASS_FILE = /^instances\/([^/]+)\/ui\/glass\.json$/;
export const CEILINGS_FILE = 'e2e/glass-ceilings.json';
const TYPES_FILE = 'engine/ui/types.ts';
/** Where the engine says how each surface draws a class's large text (`classLargeText`). */
const CLASS_LARGE_FILE = 'engine/ui/glass/apply.ts';
const CLASS_LARGE_NAME = 'classLargeText';
const CLASS_LARGE_DRAWS = ['full', 'calmed', 'none'];

/** The size floor: ink of at least 18px, and 16px of computed size on a phone (the web plan's brief, item 7). */
const INK_FLOOR = 18;
const PHONE_FLOOR = 16;
/** A smoke layer's color: six hex digits, the only form engine/ui/glass/Smoke.tsx reads. */
const LAYER_COLOR = /^#[0-9a-f]{6}$/i;
/** The cap on the field: each layer is a raster kept in memory (the glass polish design, section 6, Cost). */
export const MAX_FIELD = 4;
export const MAX_FIELD_NARROW = 3;
/** What a field layer's `kind` and `lit` may say (FieldLayer, engine/ui/types.ts). */
export const FIELD_KINDS = ['soft', 'sharp'];
export const FIELD_LITS = ['top', 'floor'];
const TEXT_TAGS = ['body', 'large', 'waiting', 'ink'];
/** The ratio each tag asks of the standard key; the high key asks HIGH of every text token and ink, on its bare ground. */
const HIGH = 7;
const NEED = { standard: { body: 4.5, large: 3, waiting: 3, ink: 4.5 }, high: { ink: HIGH } };

/** A repository file's TypeScript source, or null when it does not exist. */
function sourceOf(rel) {
  const file = path.join(repoRoot, rel);
  return fs.existsSync(file) ? ts.createSourceFile(rel, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true) : null;
}

/** The engine's closed list of surfaces, read from the `GlassSurface` union in engine/ui/types.ts. */
function readSurfaces() {
  const source = sourceOf(TYPES_FILE);
  if (!source) return [];
  const out = [];
  for (const st of source.statements) {
    if (ts.isTypeAliasDeclaration(st) && st.name.text === 'GlassSurface' && ts.isUnionTypeNode(st.type)) {
      for (const t of st.type.types) if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) out.push(t.literal.text);
    }
  }
  return out;
}
export const SURFACES = readSurfaces();

/**
 * The engine's list of how each surface draws a class's large text, read from the source text of
 * engine/ui/glass/apply.ts: `{ entries, unreadable }`, where `entries` maps each surface named to its
 * draw and `unreadable` describes each property the guard cannot read as a plain name and a string
 * (a spread, a computed name, a value that is not a literal). Null when the source has no such
 * list. The type check holds the list to every `GlassSurface`; the guard holds it again, because
 * it is what the guard reads.
 */
export function readClassLarge(text) {
  return classLargeOf(ts.createSourceFile(CLASS_LARGE_FILE, text, ts.ScriptTarget.Latest, true));
}
function classLargeOf(source) {
  for (const st of source.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || d.name.text !== CLASS_LARGE_NAME || !d.initializer) continue;
      let init = d.initializer;
      while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
      if (!ts.isObjectLiteralExpression(init)) return { entries: {}, unreadable: [`${CLASS_LARGE_NAME} is not an object literal`] };
      const entries = Object.create(null);
      const unreadable = [];
      for (const p of init.properties) {
        if (!ts.isPropertyAssignment(p) || !(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) || !ts.isStringLiteral(p.initializer)) { unreadable.push(p.getText(source)); continue; }
        const name = p.name.text;
        if (name in entries) unreadable.push(`${name} is named twice`);
        entries[name] = p.initializer.text;
      }
      return { entries, unreadable };
    }
  }
  return null;
}
const classLargeSource = sourceOf(CLASS_LARGE_FILE);
export const CLASS_LARGE = classLargeSource ? classLargeOf(classLargeSource) : null;

/**
 * Every departure of the engine's class large text list from the surfaces, as `{ where, why }`: no
 * list, a property the guard cannot read, a surface left out, one the engine does not list, a draw
 * that is not `full`, `calmed` or `none`.
 */
export function classLargeFaults(list, surfaces = SURFACES) {
  const where = `class large text list (${CLASS_LARGE_NAME}, ${CLASS_LARGE_FILE})`;
  if (!list) return [{ where, why: 'cannot be found; the engine says, for every surface, whether a class\'s large text is drawn there on the full smoke, in a calm, or not at all' }];
  const out = [];
  for (const u of list.unreadable) out.push({ where, why: `cannot read ${JSON.stringify(u)}; each entry is a surface's name and a string` });
  for (const s of surfaces) if (!Object.hasOwn(list.entries, s)) out.push({ where: `${where}: surface ${s}`, why: 'leaves out this surface, which the engine lists (GlassSurface in engine/ui/types.ts)' });
  for (const [s, draw] of Object.entries(list.entries)) {
    if (!surfaces.includes(s)) out.push({ where: `${where}: surface ${s}`, why: 'is not one the engine lists (GlassSurface in engine/ui/types.ts)' });
    else if (!CLASS_LARGE_DRAWS.includes(draw)) out.push({ where: `${where}: surface ${s}`, why: `draws class large text ${JSON.stringify(draw)}, which is not full, calmed or none` });
  }
  return out;
}

/* ---- color ---- */

/** A CSS color as `{ r, g, b, a }` (0 to 255, alpha 0 to 1), or null if it is not a hex or an rgb()/rgba(). */
export function parseColor(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  const hex = s.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
  if (fn) {
    const a = fn[4] === undefined ? 1 : fn[4].endsWith('%') ? parseFloat(fn[4]) / 100 : parseFloat(fn[4]);
    return { r: +fn[1], g: +fn[2], b: +fn[3], a };
  }
  return null;
}

/** An `[r, g, b]` triple from a color string or a triple. */
function rgbOf(c) {
  if (Array.isArray(c)) return c;
  const p = parseColor(c);
  return p ? [p.r, p.g, p.b] : [NaN, NaN, NaN];
}

/** WCAG 2.x relative luminance of a color string or `[r, g, b]` (0 to 255). */
export function luminance(c) {
  const [r, g, b] = rgbOf(c).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio of two colors (strings or triples), lighter over darker. */
export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** A ratio for a message: two places, but three where two would round up to the threshold it fails. */
function fmt(ratio, need) {
  const two = ratio.toFixed(2);
  return `${parseFloat(two) >= need && ratio < need ? ratio.toFixed(3) : two}:1`;
}

const rgbText = (rgb) => `rgb(${rgb.map((v) => Math.round(v)).join(',')})`;

/* ---- the smoke ---- */

/** A plain object: not null, not an array. Every shape the guard reads is checked with this before it is read into. */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The composite of a recipe's layers at full noise over the ground, each layer's opacity scaled by `k`. A layer's alpha is its opacity
 * times its field layer's `max` (`caps`, one per layer, by index): the shader clamps to it as its last statement
 * (engine/ui/glass/haze.ts), so the cap is the most the layer's alpha can be. A cap that is not a number is read as 1, the most the
 * model can say, which only over-states the worst (`glassFaults` fires on it).
 */
function composite(layers, ground, k, caps) {
  let c = [...ground];
  layers.forEach((layer, i) => {
    if (!isObject(layer)) return;
    const col = parseColor(layer.color);
    if (!col) return;
    const cap = Number.isFinite(caps?.[i]) ? Math.min(1, Math.max(0, caps[i])) : 1;
    const a = Math.min(1, Math.max(0, layer.opacity * k * cap));
    c = [a * col.r + (1 - a) * c[0], a * col.g + (1 - a) * c[1], a * col.b + (1 - a) * c[2]];
  });
  return c;
}

const measure = (rgb) => ({ rgb, luminance: luminance(rgb) });

/** The ground of a glass as a triple: its standard key's `--kb-glass-ground`, or black if that is not a color. */
function groundOf(glass) {
  const p = parseColor(glass.keys?.standard?.['--kb-glass-ground']?.value);
  return p ? [p.r, p.g, p.b] : [0, 0, 0];
}

/** The colors a recipe puts on the field's narrow layers: its own `narrowColors`, else its first colors; none where the field has no narrow layers. */
export function narrowColorsOf(glass, recipe) {
  const n = glass.smoke?.field?.narrow;
  if (!Array.isArray(n) || n.length === 0) return null;
  if (Array.isArray(recipe?.narrowColors)) return recipe.narrowColors;
  return Array.isArray(recipe?.colors) ? recipe.colors.slice(0, n.length) : [];
}

/** A recipe's calm opacity: its own, else the theme's. */
export const calmOf = (glass, recipe) => recipe?.calm ?? glass.calm?.opacity ?? 0;

/**
 * The recipes a surface is drawn in: its own, then each tint's (`smoke.tints[surface]`, a recipe's name for each class key) that names a recipe the theme has.
 * A tint that names none is a fault (glassFaults) and draws the surface's own, so it adds nothing here.
 */
export function surfaceRecipes(glass, surface) {
  const recipes = glass.smoke?.recipes ?? {};
  const own = glass.smoke?.surfaces?.[surface];
  const tints = glass.smoke?.tints?.[surface];
  const named = isObject(tints) ? Object.values(tints).filter((n) => typeof n === 'string' && isObject(recipes[n])) : [];
  return [...new Set([own, ...named].filter((n) => typeof n === 'string' && isObject(recipes[n])))];
}

/**
 * The worst pixel of each recipe: `{ full, calmed }` and, for a recipe whose pixel on the field's narrow layers
 * differs from its own on the wide ones, `narrow: { full, calmed }`, each `{ rgb, luminance }`.
 */
export function recipeWorsts(glass) {
  const ground = groundOf(glass);
  const caps = (layers) => (Array.isArray(layers) ? layers.map((l) => (isObject(l) ? l.max : undefined)) : []);
  const wideCaps = caps(glass.smoke?.field?.layers);
  const narrowCaps = caps(glass.smoke?.field?.narrow);
  const out = {};
  for (const [name, recipe] of Object.entries(glass.smoke?.recipes ?? {})) {
    if (!isObject(recipe)) continue;
    const k = 1 - calmOf(glass, recipe);
    const colors = Array.isArray(recipe.colors) ? recipe.colors : [];
    out[name] = { full: measure(composite(colors, ground, 1, wideCaps)), calmed: measure(composite(colors, ground, k, wideCaps)) };
    const narrow = narrowColorsOf(glass, recipe);
    if (narrow) {
      const n = { full: measure(composite(narrow, ground, 1, narrowCaps)), calmed: measure(composite(narrow, ground, k, narrowCaps)) };
      /* The same pixel as the wide set's is no new fact: reported once, so a fault is named once and the ceilings carry a phone worst only where it differs. */
      if (n.full.luminance !== out[name].full.luminance || n.calmed.luminance !== out[name].calmed.luminance) out[name].narrow = n;
    }
  }
  return out;
}

/* ---- panes (the glass look plan, Task 3; the glass language design, section 5) ---- */

/** The four pane kinds, the engine's closed list, read from the `GlassPaneKind` union in engine/ui/types.ts (a kind added there is a kind every instance gives numbers for). */
function readPaneKinds() {
  const source = sourceOf(TYPES_FILE);
  const out = [];
  for (const st of source?.statements ?? []) {
    if (ts.isTypeAliasDeclaration(st) && st.name.text === 'GlassPaneKind' && ts.isUnionTypeNode(st.type)) {
      for (const t of st.type.types) if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) out.push(t.literal.text);
    }
  }
  return out;
}
export const PANE_KINDS = readPaneKinds();
/** The kinds whose body text is held at 4.5:1 (a pane, the menu bar, a resting control); the slab holds large text only, for the title. */
const PANE_BODY_KINDS = ['pane', 'bar', 'control'];
/** The names a kind gives to tokens: its fill, the fill it falls back to where the browser cannot blur, and its highlight. */
const PANE_TOKEN_FIELDS = ['fill', 'solid', 'light'];

const clamp255 = (v) => Math.min(255, Math.max(0, v));

/** CSS's `saturate(s)` on sRGB channels (the Filter Effects feColorMatrix saturate matrix), clamped to a byte. */
export function saturateRgb([r, g, b], s) {
  return [
    clamp255((0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b),
    clamp255((0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b),
    clamp255((0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b),
  ];
}

/** `top` (a parsed color with an alpha) laid over `under` (a triple), unrounded. */
const over = (top, under) => [top.r, top.g, top.b].map((v, i) => top.a * v + (1 - top.a) * under[i]);

/**
 * What stands under a pane's text where the surface's worst pixel is `worst` (a triple): the blurred pane's (the pixel saturated and then
 * dimmed, as `backdrop-filter: blur() saturate() brightness()` does it on sRGB channels, the fill over it and the highlight over that; a
 * blur cannot raise a maximum) and the solid one's (the solid fill over the same pixel, no filter, the highlight over it). Null where a
 * token the kind names is not a color the guard can read.
 */
function paneOver(glass, kind, worst) {
  const p = glass.panes?.[kind];
  if (!isObject(p)) return null;
  const std = glass.keys?.standard ?? {};
  const [fill, solid, light] = PANE_TOKEN_FIELDS.map((f) => parseColor(std[p[f]]?.value));
  if (!fill || !solid || !light) return null;
  const dim = Number.isFinite(p.dim) ? p.dim : 1;
  const sat = Number.isFinite(p.saturate) ? p.saturate : 1;
  const backdrop = saturateRgb(worst, sat).map((v) => clamp255(v * dim));
  return { rgb: over(light, over(fill, backdrop)), solidRgb: over(light, over(solid, worst)) };
}

/** The brighter of two readings, by the blurred pane's luminance (the phone's narrow layers can put a brighter pixel under a pane than the wide ones). */
function brighterPane(a, b) {
  if (!a || !b) return a ?? b;
  return {
    rgb: luminance(b.rgb) > luminance(a.rgb) ? b.rgb : a.rgb,
    solidRgb: luminance(b.solidRgb) > luminance(a.solidRgb) ? b.solidRgb : a.solidRgb,
  };
}

/** Each kind's reading over one recipe's full worst pixel, in each set the recipe has (the wide layers', and the narrow layers' where they differ): `[[suffix, { [kind]: { rgb, solidRgb } }]]`. */
function panesOverRecipe(glass, w) {
  const read = (full) => {
    const out = {};
    for (const kind of PANE_KINDS) {
      const at = paneOver(glass, kind, full.rgb);
      if (at) out[kind] = at;
    }
    return out;
  };
  return [['', read(w.full)], ...(w.narrow ? [[' (narrow)', read(w.narrow.full)]] : [])];
}

/**
 * A pane's worst pixel for each surface and kind: `{ [surface]: { [kind]: { rgb, luminance, solidRgb, solidLuminance } } }`. It is the
 * surface's recipe's full worst (the phone's too, whichever is brighter) after the kind's `saturate` and then `dim`, the fill over it
 * and the kind's highlight over that; and the same with the solid fill and no filter. A pane's backdrop is the air and nothing else.
 */
export function paneWorsts(glass) {
  const worsts = recipeWorsts(glass);
  const out = {};
  for (const s of SURFACES) {
    const ws = surfaceRecipes(glass, s).map((n) => worsts[n]).filter(Boolean);
    if (ws.length === 0) continue;
    /* The phone's narrow layers can put a brighter pixel under a pane than the wide ones, and a tint's recipe a brighter one than the surface's own: whichever is brighter is the surface's. */
    const sets = ws.flatMap((w) => panesOverRecipe(glass, w).map(([, kinds]) => kinds));
    out[s] = Object.fromEntries(PANE_KINDS.filter((k) => sets.some((set) => set[k])).map((kind) => {
      const r = sets.map((set) => set[kind]).reduce(brighterPane);
      return [kind, { rgb: r.rgb, luminance: luminance(r.rgb), solidRgb: r.solidRgb, solidLuminance: luminance(r.solidRgb) }];
    }));
  }
  return out;
}

/* ---- overlay sheets ---- */

/** The engine's closed list of overlay sheets, read from the `GlassOverlay` union in engine/ui/types.ts. */
function readOverlays() {
  const source = sourceOf(TYPES_FILE);
  if (!source) return [];
  const out = [];
  for (const st of source.statements) {
    if (ts.isTypeAliasDeclaration(st) && st.name.text === 'GlassOverlay' && ts.isUnionTypeNode(st.type)) {
      for (const t of st.type.types) if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) out.push(t.literal.text);
    }
    if (ts.isTypeAliasDeclaration(st) && st.name.text === 'GlassOverlay' && ts.isLiteralTypeNode(st.type) && ts.isStringLiteral(st.type.literal)) out.push(st.type.literal.text);
  }
  return out;
}
export const OVERLAYS = readOverlays();

/** The token an overlay's scrim is made of (the glass's opaque ground), the one it is laid over (white: the brightest page any theme draws), and the border's need. */
const GROUND = '--kb-glass-ground';
/**
 * How far the panel's face must stand from the scrim, as a contrast ratio of the face's fill against the scrim over white (#1652, the owner's answer 2026-12-13).
 * It is NOT a WCAG number: the panel's frame is the pane's edge, not a control or a boundary the standard counts, and the cyan ring marks the tip's target. It is a
 * decorative floor that holds the face as it is (1.67:1 in the standard key, 1.72:1 in the high key): it goes red if the face is weakened (a lower alpha, a lighter
 * fill) or the scrim grows dark enough to swallow it. It is judged on the face's own fill: the pane's light fades out by 360px and the lit face reads about 1.4:1.
 */
const FACE_FLOOR = 1.5;

/**
 * One rule for each `GlassOverlay`: the stylesheet it is drawn in, the rule whose `color-mix(... var(--kb-glass-ground) var(--kb-glass-strength-STEP), transparent)`
 * is its scrim (the step's name is read from the sheet and its value from glass.json's `strengths`), the kind of pane its panel is and the text tokens
 * it draws. The spotlight's panel (engine/ui/tips/Spotlight.tsx) is a solid pane (`Pane solid`, the glass screens plan, Task 6): its face is the kind's solid fill
 * at its own alpha with no filter, with the kind's light over it, over a scrim of the ground over the page, which can be white;
 * its frame is the pane's edge, which the guard does not read (#1652): the face is held to stand apart from the scrim instead (FACE_FLOOR). A rule's `pane` is the kind of pane the
 * panel is, named here and not read from engine/ui/tips/Spotlight.tsx (that the panel is a solid pane is held by engine/ui/tips/tour.test.tsx); its face and its
 * light are that kind's own recipe in glass.json (`panes.<kind>.solid` and `.light`), as `paneOver` reads them, and under the high key the face is the ground and
 * there is no light, as engine/ui/glass/contrast.css draws every pane. The scrim's rule is read where it is first declared, after a closing brace: a comment or a grouped selector in front of
 * it makes the reader refuse the stylesheet by name, and a later rule that overrides the property (a phone layout's, say) is not read.
 */
export const OVERLAY_RULES = {
  tips: {
    css: 'engine/ui/tips/tips.css',
    scrim: '.kb-tips-dim',
    pane: 'pane',
    tokens: ['--kb-glass-text', '--kb-glass-text-hi', '--kb-glass-text-2', '--kb-glass-pale'],
  },
};

const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The declaration block of the rule whose whole selector is `selector`, or null. */
function ruleBody(css, selector) {
  const re = new RegExp(`(?:^|\\})\\s*${escapeRe(selector)}\\s*\\{([^}]*)\\}`, 'g');
  for (const m of css.matchAll(re)) return m[1];
  return null;
}

/**
 * The name of the strength step a `.kb-tips-dim`-like rule mixes its scrim at, from `background: color-mix(in srgb, var(--kb-glass-ground) var(--kb-glass-strength-STEP), transparent)`;
 * null where it is not found. A literal percentage is not a step, so it is not found: the look's tiers refuse it too (tools/check-ui-tokens.mjs).
 */
export function readScrimStep(css, selector) {
  const body = ruleBody(css, selector);
  const m = body?.match(/background:\s*color-mix\(\s*in\s+srgb\s*,\s*var\(--kb-glass-ground\)\s+var\(--kb-glass-strength-([a-z]+)\)\s*,\s*transparent\s*\)/);
  return m ? m[1] : null;
}

/** The scrim's share, the percent a glass's `strengths` gives the step the rule names; null where the rule or the step is not found. */
export function readScrim(css, selector, strengths) {
  const step = readScrimStep(css, selector);
  const percent = step === null ? undefined : strengths?.[step];
  return typeof percent === 'number' ? percent : null;
}

/** What the guard reads of one overlay's stylesheet: `{ step }`, null where it is not found. The step's value is each glass's own (`scrimShare`). */
export function readOverlay(css, rule) {
  return { step: css === null ? null : readScrimStep(css, rule.scrim) };
}

/** The scrim's share in one glass: the value its `strengths` gives the step the sheet names; null where the sheet names none or the glass has no such step. */
export function scrimShare(glass, reading) {
  const percent = reading.step === null ? undefined : glass.strengths?.[reading.step];
  return typeof percent === 'number' ? percent : null;
}

const overlayReadings = () => Object.fromEntries(OVERLAYS.filter((o) => o in OVERLAY_RULES).map((o) => {
  const file = path.join(repoRoot, OVERLAY_RULES[o].css);
  return [o, readOverlay(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null, OVERLAY_RULES[o])];
}));
export const OVERLAY_READINGS = overlayReadings();

/** Every overlay the engine lists without a rule here, and every rule for one it does not list. */
export function overlayRuleFaults(overlays = OVERLAYS, rules = OVERLAY_RULES) {
  const out = [];
  for (const o of overlays) if (!(o in rules)) out.push({ where: `overlay ${o}`, why: 'has no rule in the guard (OVERLAY_RULES in tools/check-glass-contrast.mjs); the engine lists it (GlassOverlay in engine/ui/types.ts), so the guard says how its sheet is read' });
  for (const o of Object.keys(rules)) if (!overlays.includes(o)) out.push({ where: `overlay ${o}`, why: 'has a rule in the guard, but the engine does not list it (GlassOverlay in engine/ui/types.ts)' });
  return out;
}

/** Every overlay whose stylesheet the guard cannot read: the scrim's rule not found, or not mixed at a strength step. */
export function overlayReadFaults(readings = OVERLAY_READINGS, rules = OVERLAY_RULES) {
  const out = [];
  for (const [o, r] of Object.entries(readings)) {
    const rule = rules[o];
    if (!rule) continue;
    if (r.step === null) out.push({ where: `overlay ${o}`, why: `cannot find ${rule.scrim}'s background: color-mix(in srgb, var(--kb-glass-ground) var(--kb-glass-strength-STEP), transparent) in ${rule.css}; the scrim's share is a strength step's value, which the sheet's worst pixel is read under, and a literal percentage is not one` });
  }
  return out;
}

const byte = (v) => Math.min(255, Math.max(0, Math.round(v)));
const mix = (top, a, under) => [0, 1, 2].map((i) => byte(a * top[i] + (1 - a) * under[i]));

/**
 * The tokens an overlay's panel face and light are in one key: the kind's solid and light tokens from the glass's recipe (`panes.<kind>`), or, under the high key,
 * the ground and no light (engine/ui/glass/contrast.css paints every pane's face as the ground and turns its light off). `{ face, light }`; `face` null where the
 * recipe names none.
 */
export function overlayTokens(glass, keyName, rule) {
  if (keyName === 'high') return { face: GROUND, light: null };
  const recipe = glass.panes?.[rule.pane];
  return { face: typeof recipe?.solid === 'string' ? recipe.solid : null, light: typeof recipe?.light === 'string' ? recipe.light : null };
}

/**
 * The worst pixel under an overlay's panel text in one key: white (the brightest page any theme draws) under the ground at `percent` (the scrim, `scrim`),
 * the panel's face (`face`, a token: the solid pane's fill) at its alpha over that (`fill`), and the pane's light (`light`, a token, absent for none) at its alpha
 * and full strength over the fill (`rgb`: what the text stands on), each composite rounded to bytes as the browser draws it. `{ rgb, fill, scrim, luminance }`, or
 * null where the key's face is not a color. It rounds each layer to bytes, unlike the smoke's `composite()`, because the scrim and the face are flat layers the
 * browser stores as bytes; merging the two would move the pinned numbers.
 */
export function overlayWorst(glass, keyName, percent, face, light) {
  const key = glass.keys?.[keyName] ?? {};
  const paint = parseColor(key[face]?.value);
  if (!paint) return null;
  const g = parseColor((key[GROUND] ?? glass.keys?.standard?.[GROUND])?.value) ?? { r: 0, g: 0, b: 0 };
  const scrim = mix([g.r, g.g, g.b], percent / 100, [255, 255, 255]);
  const fill = mix([paint.r, paint.g, paint.b], paint.a, scrim);
  const glow = light ? parseColor(key[light]?.value) : null;
  const rgb = glow ? mix([glow.r, glow.g, glow.b], glow.a, fill) : fill;
  return { rgb, fill, scrim, luminance: luminance(rgb) };
}

/* ---- the card's plates ---- */

/**
 * The postcard's two plates (engine/ui/cards/postcard.css) draw a glass token over art, and the art can be white. Each is held to its text
 * over the plate's token composited on pure white, in every key the glass has: the name plate under --kb-glass-text-hi at 3:1 (the name is
 * large display type), the text plate under --kb-glass-text-2 at 4.5:1. A plate's background is a single `var(--token)`, never a gradient,
 * so this can read it. Unlike the overlays these are not in `GlassOverlay`: a card is not a sheet over the page.
 */
/** @type {Record<string, { css: string, selector: string, text: string, need: number }>} */
export const PLATE_RULES = {
  name: { css: 'engine/ui/cards/postcard.css', selector: '.kb-postcard-plate', text: '--kb-glass-text-hi', need: 3 },
  text: { css: 'engine/ui/cards/postcard.css', selector: '.kb-postcard-line', text: '--kb-glass-text-2', need: 4.5 },
};

/**
 * What the guard reads of the card's stylesheet: for each plate, `{ base, rules }`. `rules` is every rule whose selector ends in the plate's
 * class (a size's `.kb-postcard[data-size='slot'] .kb-postcard-plate`, a second bare rule, an attribute or state variant, never a pseudo-element)
 * and sets a `background`, each as `{ selector, base }` with `base` the `var(--token)` or null where it is anything else. `base` is the plate's
 * own bare rule's token, null where that rule is missing. Comments are dropped first, the card's rules carry them.
 */
export function readPlates(css, rules = PLATE_RULES) {
  const bare = css === null ? null : css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [];
  if (bare !== null) {
    for (const m of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const bg = m[2].match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]*)/);
      if (!bg) continue;
      const token = bg[1].trim().match(/^var\((--[\w-]+)\)$/);
      for (const selector of m[1].split(',').map((x) => x.trim())) found.push({ selector, base: token ? token[1] : null });
    }
  }
  return Object.fromEntries(Object.entries(rules).map(([p, rule]) => {
    const ends = new RegExp(`(?<![\\w-])${escapeRe(rule.selector)}(?:\\[[^\\]]*\\]|:(?!:)[\\w-]+(?:\\([^)]*\\))?)*$`);
    return [p, { base: found.find((f) => f.selector === rule.selector)?.base ?? null, rules: found.filter((f) => ends.test(f.selector)) }];
  }));
}

const plateReadings = () => {
  const out = {};
  for (const css of new Set(Object.values(PLATE_RULES).map((r) => r.css))) {
    const file = path.join(repoRoot, css);
    const rules = Object.fromEntries(Object.entries(PLATE_RULES).filter(([, r]) => r.css === css));
    Object.assign(out, readPlates(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null, rules));
  }
  return out;
};
export const PLATE_READINGS = plateReadings();

/** Every plate whose rule the guard cannot read, and every override of its background that is not a single token. */
export function plateReadFaults(readings = PLATE_READINGS, rules = PLATE_RULES) {
  const out = [];
  for (const [p, rule] of Object.entries(rules)) {
    if (readings[p]?.base == null) out.push({ where: `plate ${p}`, why: `cannot find ${rule.selector}'s background: var(--token) in ${rule.css}; the token is what the plate's worst pixel (over white art) is read from` });
    for (const r of readings[p]?.rules ?? []) {
      if (r.base === null) out.push({ where: `plate ${p}`, why: `${r.selector} sets a background that is not a single var(--token) in ${rule.css}; the guard reads each background the plate can be drawn in` });
    }
  }
  return out;
}

/** Every departure of one glass's plates from their contrast, as `{ where, why }`: each background token the stylesheet draws a plate in, in every key. */
export function plateFaults(glass, readings = PLATE_READINGS, rules = PLATE_RULES) {
  const out = [];
  for (const [p, rule] of Object.entries(rules)) {
    const where = `plate ${p}`;
    for (const { selector, base } of readings[p]?.rules ?? []) {
      if (base == null) continue;
      for (const keyName of Object.keys(glass.keys ?? {})) {
        const key = glass.keys[keyName];
        const bg = parseColor(key[base]?.value);
        const fg = parseColor(key[rule.text]?.value);
        if (!bg) { out.push({ where, why: `${keyName} key: ${base} (${selector}) is missing or not a color, and the plate is drawn in it` }); continue; }
        if (!fg) { out.push({ where, why: `${keyName} key: ${rule.text} is missing or not a color, and the plate draws it` }); continue; }
        const under = mix([bg.r, bg.g, bg.b], bg.a, [255, 255, 255]);
        const text = mix([fg.r, fg.g, fg.b], fg.a, under);
        const r = contrastRatio(text, under);
        if (r < rule.need) out.push({ where, why: `${keyName} key: ${rule.text} ${key[rule.text].value} on ${base} ${key[base].value} (${selector}) over white ${rgbText(under)} is ${fmt(r, rule.need)}, needs ${rule.need}:1` });
      }
    }
  }
  return out;
}

/** Every departure of one glass's overlay sheets from the contract, as `{ where, why }`. */
export function overlayFaults(glass, readings = OVERLAY_READINGS, rules = OVERLAY_RULES) {
  const out = [];
  for (const [o, reading] of Object.entries(readings)) {
    const rule = rules[o];
    if (!rule || reading.step === null) continue;
    const where = `overlay ${o}`;
    /* A glass with no strengths is refused once, under `strengths`, by glassFaults; a step it does not define is named here. */
    if (!isObject(glass.strengths)) continue;
    const percent = scrimShare(glass, reading);
    if (percent === null) { out.push({ where, why: `the sheet's scrim is mixed at the step ${reading.step}, which glass.json's strengths does not define (${STRENGTHS.join(', ')})` }); continue; }
    for (const keyName of ['standard', 'high']) {
      const key = glass.keys?.[keyName] ?? {};
      const need = keyName === 'high' ? HIGH : NEED.standard.body;
      if (!parseColor(key[GROUND]?.value)) { out.push({ where, why: `${keyName} key: ${GROUND} ${key[GROUND] ? JSON.stringify(key[GROUND].value) + ' is not a color the guard can read' : 'is missing; the overlay\'s scrim is made of it in every key'}` }); continue; }
      const { face, light } = overlayTokens(glass, keyName, rule);
      const w = face ? overlayWorst(glass, keyName, percent, face, light) : null;
      if (!w) { out.push({ where, why: face ? `${keyName} key: ${face} ${key[face] ? JSON.stringify(key[face].value) + ' is not a color the guard can read' : 'is missing; the overlay\'s panel face is read in every key'}` : `${keyName} key: glass.json's panes.${rule.pane} names no solid token, and the overlay's panel face is that pane's` }); continue; }
      for (const t of rule.tokens) {
        const c = parseColor(key[t]?.value);
        if (!c) { out.push({ where, why: `${keyName} key: ${t} is missing or not a color, and the overlay draws it` }); continue; }
        /* A translucent text token is read as it is drawn, composited over the worst pixel, not as its color whole. */
        const shown = mix([c.r, c.g, c.b], c.a, w.rgb);
        const r = contrastRatio(shown, w.rgb);
        if (r < need) out.push({ where, why: `${keyName} key: ${t} ${key[t].value} on the worst pixel ${rgbText(w.rgb)} (${face}${light ? ' with its light' : ''} over ${o}'s ${percent}% scrim) is ${fmt(r, need)}, needs ${need}:1` });
      }
      /* The panel's frame is the pane's edge, so the face is what must stand apart from the scrim: a decorative floor, not a WCAG number (FACE_FLOOR). */
      const apart = contrastRatio(w.fill, w.scrim);
      if (apart < FACE_FLOOR) out.push({ where, why: `${keyName} key: the panel's face ${face} ${key[face].value} (${rgbText(w.fill)} over the scrim) does not stand apart from the scrim over white ${rgbText(w.scrim)} (${percent}%): ${fmt(apart, FACE_FLOOR)}, needs ${FACE_FLOOR}:1 (a decorative floor, not a WCAG number)` });
    }
  }
  return out;
}

/** For each overlay, the scrim's share, the worst luminance in the standard key and each text token's brightest background at 4.5:1. */
export function overlayCeilings(glass, readings = OVERLAY_READINGS, rules = OVERLAY_RULES) {
  const out = {};
  for (const [o, reading] of Object.entries(readings)) {
    const rule = rules[o];
    const percent = rule ? scrimShare(glass, reading) : null;
    const tokens0 = rule ? overlayTokens(glass, 'standard', rule) : null;
    const w = rule && percent !== null && tokens0?.face ? overlayWorst(glass, 'standard', percent, tokens0.face, tokens0.light) : null;
    if (!rule || !w) continue;
    const tokens = {};
    for (const t of rule.tokens) {
      const c = parseColor(glass.keys?.standard?.[t]?.value);
      if (c) tokens[t] = { body: ceilingFor(luminance([c.r, c.g, c.b]), NEED.standard.body) };
    }
    out[o] = { scrim: percent, worst: round4(w.luminance), tokens };
  }
  return out;
}

/* ---- the faults ---- */

const textTags = (token) => (token?.tags ?? []).filter((t) => TEXT_TAGS.includes(t));
const isText = (token) => textTags(token).length > 0;

/** The fonts of a glass that a role's face names (family, weight, upright). */
const fontFor = (glass, size) => (glass.fonts ?? []).find((f) => f.family === size.family && f.weight === size.weight && f.style === 'normal');

/** The glass's five strengths (percent a color is mixed at) and four line weights (pixels), in rising order (the glass screens plan, "The tokens"). */
const STRENGTHS = ['faint', 'soft', 'mid', 'strong', 'dense'];
const LINES = ['edge', 'frame', 'mark', 'side'];
/** The ten type roles, the engine's closed list (GlassRole, engine/ui/types.ts). */
const TYPE_ROLES = ['display', 'headline', 'heading', 'subhead', 'title', 'lead', 'read', 'body', 'label', 'eyebrow'];
/** The first family a key's `--kb-glass-font-<face>` names, or undefined. */
const faceFamily = (key, face) => /^\s*(?:"([^"]+)"|'([^']+)'|([^,\s][^,]*))/.exec(key?.[`--kb-glass-font-${face}`]?.value ?? '')?.slice(1).find(Boolean)?.trim();

/**
 * Every departure of one glass from the contract, as `{ where, why }`; [] is clean. `classLarge`
 * is the engine's list of how each surface draws a class's large text (its entries; the list itself
 * is held by classLargeFaults).
 * `glass` is the parsed glass.json (a GlassTheme); it is left untyped here because naming the type
 * would pull the rules' sources into the tools' type check.
 */
export function glassFaults(glass, classLarge = CLASS_LARGE?.entries ?? {}, overlays = OVERLAY_READINGS, plates = PLATE_READINGS) {
  const out = [];
  const fault = (where, why) => out.push({ where, why });
  const standard = glass.keys?.standard ?? {};
  const high = glass.keys?.high ?? {};
  const recipes = glass.smoke?.recipes ?? {};
  const surfaces = glass.smoke?.surfaces ?? {};

  /* The surfaces: the engine's closed list, each naming a recipe the theme has. */
  for (const s of SURFACES) {
    if (!(s in surfaces)) fault(`surface ${s}`, 'is not named; the engine lists it, so the theme names a recipe for it');
    else if (!(surfaces[s] in recipes)) fault(`surface ${s}`, `names recipe ${surfaces[s]}, which the theme does not define`);
  }
  for (const s of Object.keys(surfaces)) if (!SURFACES.includes(s)) fault(`surface ${s}`, 'is not one the engine lists (GlassSurface in engine/ui/types.ts)');

  /*
   * The tints (`smoke.tints`): for a surface the engine lists, a recipe's name for each class key. Each names a recipe the theme defines and a class the theme has.
   * What a tint's recipe is held to is held by the recipes' own checks below (every recipe is read against every text token and pane kind), so a tint's air can
   * never put a text token under its ratio where the surface's own recipe passes.
   */
  const tints = glass.smoke?.tints;
  if (tints !== undefined && !isObject(tints)) fault('tints', 'is not an object: a surface\'s name, and for it a recipe\'s name for each class key');
  else for (const [s, byClass] of Object.entries(tints ?? {})) {
    if (!SURFACES.includes(s)) { fault(`tint ${s}`, 'is on a surface the engine does not list (GlassSurface in engine/ui/types.ts)'); continue; }
    if (!isObject(byClass)) { fault(`tint ${s}`, 'is not an object: a class key, and for it a recipe\'s name'); continue; }
    for (const [key, name] of Object.entries(byClass)) {
      if (!Object.hasOwn(glass.classes ?? {}, key)) fault(`tint ${s} ${key}`, `is keyed by ${key}, which is not a key in the theme's classes (${Object.keys(glass.classes ?? {}).join(', ')})`);
      if (typeof name !== 'string' || !isObject(recipes[name])) fault(`tint ${s} ${key}`, `names recipe ${JSON.stringify(name)}, which the theme does not define`);
    }
  }

  /* The calm. */
  const calm = glass.calm;
  if (!calm || !(calm.opacity > 0 && calm.opacity <= 1) || !(calm.feather >= 0)) fault('calm', 'needs an opacity above 0 and at most 1, and a feather of 0 or more');

  /* The dim: what a control that is off, or a drawing that is not yet anything, is drawn at (`--kb-glass-dim-opacity`). It is exempt from contrast, but it must still be seen and still differ from one that works. */
  const dim = glass.dim;
  if (!dim || !(typeof dim.opacity === 'number' && dim.opacity > 0 && dim.opacity < 1)) fault('dim', 'needs an opacity above 0 and under 1: at 0 a dimmed control vanishes, and at 1 it looks like one that works');

  /* The field: the shapes every recipe is a window onto, capped, each layer drifting, lit by two lights. */
  const field = glass.smoke?.field;
  const top = field?.lights?.top;
  if (!isObject(field?.lights) || !isObject(top) || !(typeof top.at === 'number' && top.at >= 0 && top.at <= 1) || !(typeof top.spread === 'number' && top.spread >= 0 && top.spread <= 1) || !isObject(field.lights.floor)) {
    fault('field', 'needs `lights`: a top light with an `at` and a `spread` from 0 to 1 (its place across the width and its half-width as a share of it), and a floor light');
  }
  const fieldLayers = Array.isArray(field?.layers) ? field.layers : [];
  const narrowLayers = Array.isArray(field?.narrow) ? field.narrow : [];
  if (fieldLayers.length === 0) fault('field', 'has no layers; the smoke is one field of layers that every recipe colors');
  else if (fieldLayers.length > MAX_FIELD) fault('field', `has ${fieldLayers.length} layers, at most ${MAX_FIELD}: each is a raster kept in memory`);
  if (field?.narrow !== undefined) {
    if (narrowLayers.length === 0) fault('field', 'has no narrow layers; leave `narrow` out, or give it layers');
    else if (narrowLayers.length > MAX_FIELD_NARROW) fault('field', `has ${narrowLayers.length} narrow layers, at most ${MAX_FIELD_NARROW}: each is a raster kept in memory`);
  }
  for (const [which, layers] of [['layers', fieldLayers], ['narrow layers', narrowLayers]]) {
    layers.forEach((l, i) => {
      if (!isObject(l)) { fault('field', `${which} ${i + 1} is not an object`); return; }
      const pair = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
      const unit = (n) => typeof n === 'number' && n >= 0 && n <= 1;
      const where = `${which} ${i + 1}`;
      if (!FIELD_KINDS.includes(l.kind)) fault('field', `${where} has a kind of ${JSON.stringify(l.kind)}, which is not one of ${FIELD_KINDS.join(', ')}`);
      if (!FIELD_LITS.includes(l.lit)) fault('field', `${where} has a lit of ${JSON.stringify(l.lit)}, which is not one of ${FIELD_LITS.join(', ')}: a layer is lit from the top or the floor`);
      if (!pair(l.scale) || !l.scale.every((n) => n > 0)) fault('field', `${where} needs a scale of two positive numbers (cycles across and down for each 1000px)`);
      if (!Number.isFinite(l.seed)) fault('field', `${where} needs a seed`);
      if (!pair(l.cut) || !l.cut.every(unit) || !(l.cut[0] < l.cut[1])) fault('field', `${where} needs a cut of two numbers from 0 to 1, the low end under the high end`);
      if (!(typeof l.reach === 'number' && l.reach > 0 && l.reach <= 1)) fault('field', `${where} needs a reach above 0 and at most 1 (a share of the height)`);
      if (!unit(l.base)) fault('field', `${where} needs a base from 0 to 1`);
      if (!(typeof l.max === 'number' && l.max > 0 && l.max <= 1)) fault('field', `${where} needs a max above 0 and at most 1: the shader clamps to it, and the model reads each layer's alpha as its opacity times it`);
      if (!(l.drift?.seconds > 0 && l.drift?.travel > 0)) fault('field', `${which} ${i + 1} has a drift that needs positive seconds and travel`);
    });
  }

  /* Each recipe's colors are what the model reads: one per field layer, and one per narrow layer. */
  for (const [name, recipe] of Object.entries(recipes)) {
    if (!isObject(recipe)) { fault(`recipe ${name}`, 'is not an object; a recipe has colors, and may have narrowColors and a calm'); continue; }
    /* A recipe's own calm is drawn on its surface as the calm's opacity (surfaceCalm, engine/ui/glass/apply.ts), so it is held as the theme's is. */
    if (recipe.calm !== undefined && !(typeof recipe.calm === 'number' && recipe.calm > 0 && recipe.calm <= 1)) {
      fault(`recipe ${name}`, `its own calm ${JSON.stringify(recipe.calm)} needs to be a number above 0 and at most 1: the screen draws it as the calm's opacity on the surface`);
    }
    const colorFaults = (which, colors) => colors.forEach((c, i) => {
      if (!isObject(c)) { fault(`recipe ${name}`, `${which} ${i + 1} is not an object`); return; }
      if (!LAYER_COLOR.test(c?.color) || !(typeof c.opacity === 'number' && c.opacity >= 0 && c.opacity <= 1)) {
        fault(`recipe ${name}`, `${which} ${i + 1} is not a six-digit #rrggbb color (the only form Smoke reads) with an opacity from 0 to 1`);
      }
    });
    if (!Array.isArray(recipe.colors) || recipe.colors.length === 0) fault(`recipe ${name}`, `has no colors; it needs one per field layer (${fieldLayers.length})`);
    else {
      if (recipe.colors.length !== fieldLayers.length) fault(`recipe ${name}`, `has ${recipe.colors.length} colors, needs one per field layer (${fieldLayers.length})`);
      colorFaults('colors', recipe.colors);
    }
    if (recipe.narrowColors !== undefined) {
      if (narrowLayers.length === 0) fault(`recipe ${name}`, 'has narrowColors, but the field has no narrow layers');
      else if (!Array.isArray(recipe.narrowColors) || recipe.narrowColors.length !== narrowLayers.length) {
        fault(`recipe ${name}`, `has ${Array.isArray(recipe.narrowColors) ? recipe.narrowColors.length : 0} narrowColors, needs one per narrow field layer (${narrowLayers.length})`);
      }
      if (Array.isArray(recipe.narrowColors)) colorFaults('narrowColors', recipe.narrowColors);
    }
  }

  /* Tokens: the ground is opaque; a text token is a color and opaque; an ink names fills the key has. */
  const ground = parseColor(standard['--kb-glass-ground']?.value);
  if (!ground || ground.a !== 1) fault('--kb-glass-ground', 'is not an opaque color: the smoke is composited over it');
  for (const [keyName, key] of [['standard', standard], ['high', high]]) {
    for (const [name, token] of Object.entries(key)) {
      if (!isText(token)) continue;
      const c = parseColor(token.value);
      if (!c) fault(name, `${keyName} key: ${JSON.stringify(token.value)} is not a color the guard can read`);
      else if (c.a !== 1) fault(name, `${keyName} key: ${token.value} is not opaque; a translucent text color has no ratio to check`);
    }
  }

  /* The ink on its fills (standard 4.5:1, high 7:1). */
  for (const [keyName, key] of [['standard', standard], ['high', high]]) {
    for (const [name, token] of Object.entries(key)) {
      if (!textTags(token).includes('ink')) continue;
      const ink = parseColor(token.value);
      for (const on of token.on ?? []) {
        const fill = parseColor(key[on]?.value);
        if (!key[on]) fault(name, `${keyName} key: ink is set on ${on}, which is not in the key`);
        else if (!ink || !fill) continue;
        else {
          const r = contrastRatio([ink.r, ink.g, ink.b], [fill.r, fill.g, fill.b]);
          const need = NEED[keyName].ink;
          if (r < need) fault(`ink ${name}`, `${keyName} key: ${token.value} on ${on} ${key[on].value} is ${fmt(r, need)}, needs ${need}:1`);
        }
      }
      if (!(token.on?.length)) fault(name, `${keyName} key: an ink names the fills it is set on`);
    }
  }

  /* Each recipe against every text token of the standard key. */
  const worsts = recipeWorsts(glass);
  for (const [name, recipe] of Object.entries(recipes)) {
    const w = worsts[name];
    if (!w) continue;
    const sets = [['', w.full, w.calmed]];
    if (w.narrow) sets.push([' (narrow)', w.narrow.full, w.narrow.calmed]);
    for (const [suffix, full, calmed] of sets) {
      for (const [token, def] of Object.entries(standard)) {
        const c = parseColor(def.value);
        if (!c || c.a !== 1) continue;
        const fg = [c.r, c.g, c.b];
        for (const tag of textTags(def)) {
          if (tag === 'ink') continue;
          const calmedRead = tag !== 'large' || recipe.calmAll === true;
          const bg = calmedRead ? calmed : full;
          const need = NEED.standard[tag];
          const r = contrastRatio(fg, bg.rgb);
          if (r < need) fault(`recipe ${name}${suffix}`, `${token} (${tag}) ${def.value} on the ${calmedRead ? 'calmed' : 'full'} worst ${rgbText(bg.rgb)} is ${fmt(r, need)}, needs ${need}:1`);
        }
      }
    }
  }

  /*
   * Class colors: the ink on the fill, and the large text on each surface that draws it, against
   * the full worst where the engine's list says it stands on the full smoke and the calmed worst
   * where it says it stands in a calm (and a recipe that is calmAll reads it calmed, as it does a
   * large token), the narrow layers' too. A surface that draws none is not read.
   */
  for (const [key, look] of Object.entries(glass.classes ?? {})) {
    const fill = parseColor(look.fill);
    const ink = parseColor(look.ink);
    const large = parseColor(look.large);
    if (!fill || !ink || !large) { fault(`class ${key}`, 'needs a fill, an ink and a large text color, each a color the guard can read'); continue; }
    const r = contrastRatio([ink.r, ink.g, ink.b], [fill.r, fill.g, fill.b]);
    if (r < 4.5) fault(`class ${key}`, `ink ${look.ink} on its fill ${look.fill} is ${fmt(r, 4.5)}, needs 4.5:1`);
    for (const s of SURFACES) {
      const draw = classLarge[s];
      const name = surfaces[s];
      /* The worst over the surface's recipe and its tints: a class's large text stands on whichever air is drawn. */
      const w = worstOver(surfaceRecipes(glass, s).map((n) => worsts[n]));
      if ((draw !== 'full' && draw !== 'calmed') || !w || !isObject(recipes[name])) continue;
      const calmedRead = draw === 'calmed' || recipes[name].calmAll === true;
      const which = calmedRead ? 'calmed' : 'full';
      for (const [label, bg] of [[which, w[which]], ...(w.narrow ? [[`narrow ${which}`, w.narrow[which]]] : [])]) {
        const lr = contrastRatio([large.r, large.g, large.b], bg.rgb);
        if (lr < 3) fault(`class ${key}`, `large ${look.large} on surface ${s} (recipe ${name}), its ${label} worst ${rgbText(bg.rgb)}, is ${fmt(lr, 3)}, needs 3:1`);
      }
    }
  }

  /*
   * Panes: the engine's four kinds, each naming a fill, a solid fill and a highlight token that both keys have, with a dim from 0 to 1 and a
   * blur and a saturate above 0; the solid fill at least as opaque as the calm; and every text token held against what stands under a pane
   * (blurred, and solid where the browser cannot blur): body at 4.5:1 and large at 3:1 on a pane, the bar and a control, large at 3:1 on the slab.
   */
  const panes = glass.panes;
  if (!isObject(panes)) {
    for (const kind of PANE_KINDS) fault(`panes.${kind}`, 'is missing: the glass has no `panes`, and the engine names four kinds (pane, bar, slab, control)');
  } else {
    for (const kind of Object.keys(panes)) if (!PANE_KINDS.includes(kind)) fault(`panes.${kind}`, `is not one of the engine's pane kinds (${PANE_KINDS.join(', ')})`);
    for (const kind of PANE_KINDS) {
      const p = panes[kind];
      const where = `panes.${kind}`;
      if (!isObject(p)) { fault(where, 'is missing: the engine names four kinds (pane, bar, slab, control) and each needs a fill, a solid, a light, a dim, a blur and a saturate'); continue; }
      for (const f of PANE_TOKEN_FIELDS) {
        if (typeof p[f] !== 'string') { fault(where, `needs a \`${f}\`: the name of a token`); continue; }
        for (const [keyName, key] of [['standard', standard], ['high', high]]) {
          const c = parseColor(key[p[f]]?.value);
          if (!key[p[f]]) fault(where, `${keyName} key: the ${f} token ${p[f]} is missing, and the kind draws it`);
          else if (!c) fault(where, `${keyName} key: the ${f} token ${p[f]} ${JSON.stringify(key[p[f]].value)} is not a color the guard can read`);
          else if (keyName === 'high' && f !== 'light' && c.a !== 1) fault(where, `high key: the ${f} token ${p[f]} ${key[p[f]].value} is not opaque; under high contrast every fill is the opaque ground`);
        }
      }
      if (!(typeof p.dim === 'number' && p.dim >= 0 && p.dim <= 1)) fault(where, `needs a dim from 0 to 1 (how much of its backdrop's brightness it keeps), not ${JSON.stringify(p.dim)}`);
      if (!(typeof p.blur === 'number' && p.blur > 0)) fault(where, `needs a blur above 0 (px), not ${JSON.stringify(p.blur)}`);
      if (!(typeof p.saturate === 'number' && p.saturate > 0)) fault(where, `needs a saturate above 0, not ${JSON.stringify(p.saturate)}`);
    }
    for (const [name, recipe] of Object.entries(recipes)) {
      const w = worsts[name];
      if (!w || !isObject(recipe)) continue;
      const calm = calmOf(glass, recipe);
      const seen = new Set();
      for (const kind of PANE_KINDS) {
        const solid = panes[kind]?.solid;
        const sc = parseColor(standard[solid]?.value);
        if (typeof solid === 'string' && sc && !seen.has(solid)) {
          seen.add(solid);
          if (sc.a < calm) fault(`recipe ${name} panes.${kind}`, `solid fill ${solid} ${standard[solid].value} has an alpha of ${sc.a}, under the recipe's calm ${calm}: where the browser cannot blur a pane must be at least as opaque as the calm`);
        }
      }
      for (const [suffix, kinds] of panesOverRecipe(glass, w)) for (const [kind, reading] of Object.entries(kinds)) {
        for (const [token, def] of Object.entries(standard)) {
          const c = parseColor(def.value);
          if (!c || c.a !== 1) continue;
          const fg = [c.r, c.g, c.b];
          for (const tag of textTags(def)) {
            if (tag !== 'body' && tag !== 'large') continue;
            if (tag === 'body' && !PANE_BODY_KINDS.includes(kind)) continue;
            const need = NEED.standard[tag];
            for (const [how, bg] of [['blurred', reading.rgb], ['solid', reading.solidRgb]]) {
              const r = contrastRatio(fg, bg);
              if (r < need) fault(`recipe ${name}${suffix} panes.${kind}`, `${token} (${tag}) ${def.value} on the ${how} worst ${rgbText(bg)} under the ${kind} pane is ${fmt(r, need)}, needs ${need}:1`);
            }
          }
        }
      }
    }
  }

  /* Fonts, and each role in its face. */
  for (const f of glass.fonts ?? []) {
    const where = `font ${f.file ?? '(no file)'}`;
    if (!f.family || !f.file || !Number.isFinite(f.weight) || (f.style !== 'normal' && f.style !== 'italic')) fault(where, 'needs a family, a file, a weight and a style (normal or italic)');
    if (!(typeof f.ink === 'number' && f.ink > 0 && f.ink <= 1)) fault(where, 'has no ink ratio (the share of its em the face inks, above 0 and at most 1)');
  }
  /* The ten type roles: a closed list, each in the face its standard key names, at ink and at phone size. */
  const type = glass.type ?? {};
  /* A list the scales read by key is a plain object, or a fault names it and the rest reads it as empty. */
  const plain = (name) => {
    const v = glass[name];
    if (v === undefined) return {};
    if (v === null || typeof v !== 'object' || Array.isArray(v)) { fault(name, 'is not an object'); return {}; }
    return v;
  };
  const leadings = plain('leadings');
  const weights = plain('weights');
  const trackings = plain('trackings');
  const space = plain('space');
  for (const role of TYPE_ROLES) if (!(role in type)) fault(`type ${role}`, 'is missing: the ten type roles are required');
  for (const role of Object.keys(type)) if (!TYPE_ROLES.includes(role)) fault(`type ${role}`, `is not one of the ten roles (${TYPE_ROLES.join(', ')})`);
  for (const [role, t] of Object.entries(type)) {
    const where = `type ${role}`;
    if (!TYPE_ROLES.includes(role)) continue;
    if (!t || typeof t !== 'object') { fault(where, 'is not an object'); continue; }
    if (!(t.px > 0)) { fault(where, `${t.px}px is not a size`); continue; }
    if (!(t.phone > 0)) fault(where, `${t.phone}px is not a size on the phone`);
    else if (t.phone < PHONE_FLOOR) fault(where, `${t.phone}px is under ${PHONE_FLOOR}px, the floor for a phone's computed size`);
    if (!Object.hasOwn(leadings, t.leading)) fault(where, `leading ${JSON.stringify(t.leading)} is not a key of leadings (${Object.keys(leadings).join(', ')})`);
    const family = faceFamily(standard, t.face);
    if (family === undefined) { fault(where, `face ${JSON.stringify(t.face)} has no --kb-glass-font-${t.face} family in the standard key`); continue; }
    const font = fontFor(glass, { family, weight: t.weight });
    if (!font || typeof font.ink !== 'number') { fault(where, `${family} ${t.weight} is not in the instance's fonts with an ink ratio, so its ink cannot be worked out`); continue; }
    const ink = t.px * font.ink;
    if (ink < INK_FLOOR) fault(where, `${t.px}px in ${family} ${t.weight} inks ${ink.toFixed(1)}px (${font.ink} of its em), needs ${INK_FLOOR}px`);
  }
  /* Each named weight is one the body face has a normal face for. */
  const bodyFamily = faceFamily(standard, 'body');
  for (const [name, w] of Object.entries(weights)) {
    if (!(glass.fonts ?? []).some((f) => f.family === bodyFamily && f.weight === w && f.style === 'normal')) fault(`weights ${name}`, `${w} is a weight ${bodyFamily} has no normal face for in fonts`);
  }
  /* Each spacing step is whole pixels, larger than the one before. */
  let before;
  for (const [name, px] of Object.entries(space)) {
    if (!Number.isInteger(px) || px <= 0) fault(`space ${name}`, `${px} is not a whole number of pixels`);
    else if (before !== undefined && px <= before.px) fault(`space ${name}`, `${px}px is not larger than ${before.name}'s ${before.px}px: the steps rise`);
    if (Number.isInteger(px)) before = { name, px };
  }
  /* The five strengths and the four lines: each required, none extra, rising; a strength above 0 and under 100 percent, a line whole pixels. */
  for (const [what, names, list, unit] of [['strengths', STRENGTHS, glass.strengths, '%'], ['lines', LINES, glass.lines, 'px']]) {
    if (list === undefined) { fault(what, `is required: the ${names.length} ${what} are ${names.join(', ')}`); continue; }
    if (list === null || typeof list !== 'object' || Array.isArray(list)) { fault(what, 'is not an object'); continue; }
    for (const name of Object.keys(list)) if (!names.includes(name)) fault(`${what} ${name}`, `is not one of the ${names.length} ${what} (${names.join(', ')})`);
    let last;
    for (const name of names) {
      const v = list[name];
      if (v === undefined) { fault(`${what} ${name}`, 'is missing'); continue; }
      if (typeof v !== 'number' || !Number.isFinite(v)) { fault(`${what} ${name}`, `${JSON.stringify(v)} is not a number`); continue; }
      if (what === 'strengths' && !(v > 0)) fault(`${what} ${name}`, `${v}${unit} is not above 0`);
      else if (what === 'strengths' && !(v < 100)) fault(`${what} ${name}`, `${v}${unit} is not under 100`);
      else if (what === 'lines' && !(Number.isInteger(v) && v > 0)) fault(`${what} ${name}`, `${v}${unit} is not a whole number of pixels above 0`);
      else if (last !== undefined && v <= last.v) fault(`${what} ${name}`, `${v}${unit} is not larger than ${last.name}'s ${last.v}${unit}: the steps rise`);
      last = { name, v };
    }
  }
  /* A feel's pace scales an entrance's clock (the glass entrances plan, Task 3): a finite number above 0, or the entrance has no length. */
  for (const feel of Object.keys(glass.motion ?? {})) {
    const pace = glass.motion?.[feel]?.pace;
    if (pace !== undefined && !(typeof pace === 'number' && Number.isFinite(pace) && pace > 0)) fault(`motion ${feel} pace`, `${JSON.stringify(pace) ?? String(pace)} is not a finite number above 0`);
  }
  /* The skewed controls name steps of those lists: a pad and a gap in space, the spacing in trackings, the size in type. */
  const controls = glass.controls;
  if (controls && typeof controls === 'object') {
    const named = (field, value, list, listName) => {
      if (!Object.hasOwn(list, value)) fault(`controls ${field}`, `${JSON.stringify(value)} is not a key of ${listName} (${Object.keys(list).join(', ')})`);
    };
    for (const k of ['m', 's']) {
      if (controls[k]?.pad !== undefined) named(`${k} pad`, controls[k].pad, space, 'space');
      if (controls[k]?.size !== undefined) named(`${k} size`, controls[k].size, type, 'type');
      if (controls.phone?.[k]?.pad !== undefined) named(`phone ${k} pad`, controls.phone[k].pad, space, 'space');
    }
    if (controls.gap !== undefined) named('gap', controls.gap, space, 'space');
    if (controls.spacing !== undefined) named('spacing', controls.spacing, trackings, 'trackings');
  }

  /* The high key: the standard key's tokens and tags, and 7:1 on its own bare ground. */
  const highGround = parseColor(high['--kb-glass-ground']?.value);
  for (const name of Object.keys(standard)) if (!(name in high)) fault(name, 'high key lacks this token, which the standard key has');
  for (const name of Object.keys(high)) if (!(name in standard)) fault(name, 'high key names this token, which the standard key lacks');
  for (const [name, def] of Object.entries(standard)) {
    const h = high[name];
    if (!h) continue;
    if (textTags(def).join() !== textTags(h).join()) fault(name, `high key tags ${textTags(h).join('/') || 'none'} where the standard key tags ${textTags(def).join('/') || 'none'}`);
  }
  if (!highGround || highGround.a !== 1) fault('--kb-glass-ground', 'high key: not an opaque color; high contrast stands on bare ground');
  else {
    for (const [name, def] of Object.entries(high)) {
      const tags = textTags(def).filter((t) => t !== 'ink');
      const c = parseColor(def.value);
      if (!tags.length || !c || c.a !== 1) continue;
      const r = contrastRatio([c.r, c.g, c.b], [highGround.r, highGround.g, highGround.b]);
      if (r < HIGH) fault(name, `high key: ${def.value} on the bare ground ${high['--kb-glass-ground'].value} is ${fmt(r, HIGH)}, needs ${HIGH}:1 under high contrast`);
    }
  }
  out.push(...overlayFaults(glass, overlays));
  out.push(...plateFaults(glass, plates));
  return out;
}

/* ---- the ceilings ---- */

const round4 = (v) => Math.round(v * 10000) / 10000;
/** The brightest background luminance a color of luminance `lum` still meets `need`:1 on. */
const ceilingFor = (lum, need) => round4((lum + 0.05) / need - 0.05);

/** The worst of several recipes' worsts: the brightest pixel of each kind (full, calmed, and the phone's where any recipe has one; a recipe with none reads its wide set on the phone), or undefined for none. */
function worstOver(list) {
  const ws = list.filter(Boolean);
  if (ws.length === 0) return undefined;
  const brighter = (a, b) => (b.luminance > a.luminance ? b : a);
  const pick = (get) => ws.map(get).reduce(brighter);
  const out = { full: pick((w) => w.full), calmed: pick((w) => w.calmed) };
  if (ws.some((w) => w.narrow)) out.narrow = { full: pick((w) => (w.narrow ?? w).full), calmed: pick((w) => (w.narrow ?? w).calmed) };
  return out;
}

/**
 * The numbers the rendered measurement holds the page to: for each surface its recipe's worst and
 * calmed worst luminance (the phone's too, where the recipe has narrow layers) and, for each text
 * token of the standard key, the brightest background luminance it still meets its ratio on, by tag.
 * Where the engine's list says the surface draws a class's large text, how it is drawn there
 * (`classLarge`, full or calmed) and each class's ceiling at 3:1 (`classes`); a surface's worsts and pane worsts are the worst over its recipe and its tints
 * (`smoke.tints`), so no class's air can stand brighter than the ceilings read; a surface that draws
 * none carries neither, so the rendered measurement has no ceiling to pass class large text on.
 */
export function glassCeilings(glass, classLarge = CLASS_LARGE?.entries ?? {}, overlays = OVERLAY_READINGS) {
  const worsts = recipeWorsts(glass);
  const paneByRecipe = paneWorsts(glass);
  const surfaces = {};
  for (const s of SURFACES) {
    const recipeName = glass.smoke?.surfaces?.[s];
    const recipe = glass.smoke?.recipes?.[recipeName];
    const w = worstOver(surfaceRecipes(glass, s).map((n) => worsts[n]));
    if (!recipe || !w) continue;
    const tokens = {};
    for (const [token, def] of Object.entries(glass.keys?.standard ?? {})) {
      const c = parseColor(def.value);
      const tags = textTags(def).filter((t) => t !== 'ink');
      if (!c || !tags.length) continue;
      const lum = luminance([c.r, c.g, c.b]);
      tokens[token] = Object.fromEntries(tags.map((t) => [t, ceilingFor(lum, NEED.standard[t])]));
    }
    const draw = classLarge[s];
    const drawn = draw === 'full' || draw === 'calmed';
    const classes = {};
    if (drawn) {
      for (const [key, look] of Object.entries(glass.classes ?? {})) {
        const c = parseColor(look.large);
        if (c) classes[key] = { large: ceilingFor(luminance([c.r, c.g, c.b]), NEED.standard.large) };
      }
    }
    const panes = Object.fromEntries(Object.entries(paneByRecipe[s] ?? {}).map(([kind, r]) => [kind, { worst: round4(r.luminance), solidWorst: round4(r.solidLuminance) }]));
    surfaces[s] = {
      recipe: recipeName,
      calmAll: recipe.calmAll === true,
      worst: round4(w.full.luminance),
      calmedWorst: round4(w.calmed.luminance),
      ...(w.narrow ? { narrowWorst: round4(w.narrow.full.luminance), narrowCalmedWorst: round4(w.narrow.calmed.luminance) } : {}),
      panes,
      tokens,
      ...(drawn ? { classLarge: draw, classes } : {}),
    };
  }
  return { surfaces, overlays: overlayCeilings(glass, overlays) };
}

/** The ceilings file's text, for each instance by name. */
export function ceilingsFile(byInstance) {
  return `${JSON.stringify(byInstance, null, 2)}\n`;
}

/** Whether the file on disk (null if there is none) differs from the text the glass computes. */
export function ceilingsStale(expected, actual) {
  return actual === null || actual === undefined || actual !== expected;
}

/* ---- the tree ---- */

/** The tracked glass.json of each instance, parsed, by repository path. */
export function treeGlass() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, any>} */
  const out = {};
  for (const p of tree) if (GLASS_FILE.test(p) && fs.existsSync(path.join(repoRoot, p))) out[p] = JSON.parse(fs.readFileSync(path.join(repoRoot, p), 'utf8'));
  return out;
}

function main() {
  const all = treeGlass();
  const files = Object.keys(all);
  /* A guard reading nothing would pass; the engine's own instance always has a glass, so an empty read is a broken read. */
  if (files.length === 0 || SURFACES.length === 0) {
    console.error(`  glass-contrast: read ${files.length} glass.json file(s) and ${SURFACES.length} engine surface(s), which cannot be right; refusing to report a pass on nothing`);
    process.exitCode = 1;
    return;
  }
  let faults = 0;
  /* The engine's list is the engine's, read once whatever the instances. */
  for (const f of [...overlayRuleFaults(), ...overlayReadFaults(), ...plateReadFaults()]) {
    if (faults++ === 0) console.error('  glass-contrast: the glass fails its contrast:');
    console.error(`    engine: ${f.where}: ${f.why}`);
  }
  for (const f of classLargeFaults(CLASS_LARGE)) {
    if (faults++ === 0) console.error('  glass-contrast: the glass fails its contrast:');
    console.error(`    engine: ${f.where}: ${f.why}`);
  }
  const byInstance = {};
  for (const file of files) {
    const instance = file.match(GLASS_FILE)[1];
    for (const f of glassFaults(all[file])) {
      if (faults++ === 0) console.error('  glass-contrast: the glass fails its contrast:');
      console.error(`    ${instance}: ${f.where}: ${f.why}`);
    }
    byInstance[instance] = glassCeilings(all[file]);
  }
  /* Not process.exit: stderr is a pipe in CI and in the self-test, Node writes to a full pipe asynchronously, and exiting drops what is still queued (the list's tail, the plates' faults). */
  if (faults) { process.exitCode = 1; return; }
  const expected = ceilingsFile(byInstance);
  const target = path.join(repoRoot, CEILINGS_FILE);
  if (process.argv.includes('--write')) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, expected);
    console.log(`  glass-contrast: wrote ${CEILINGS_FILE}`);
    return;
  }
  const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  if (ceilingsStale(expected, actual)) {
    console.error(`  glass-contrast: ${CEILINGS_FILE} ${actual === null ? 'does not exist' : 'no longer matches the glass'}; run  node tools/check-glass-contrast.mjs --write  and commit it`);
    process.exitCode = 1;
    return;
  }
  console.log(`  glass-contrast: ${files.length} glass(es), ${Object.values(byInstance).reduce((n, c) => n + Object.keys(c.surfaces).length, 0)} surface(s), every token over its smoke at its ratio; ${CEILINGS_FILE} is current`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
