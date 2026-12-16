/**
 * Tests for the guard in tools/check-glass-contrast.mjs.
 *
 *   node tools/test-glass-contrast.mjs
 *
 * The guard holds every instance's glass (instances/<name>/ui/glass.json) to its contrast before
 * anything renders: it composites each smoke recipe's layers at full noise over the ground for the
 * worst pixel, thins them by the calm for the calmed worst, and reads every text token, class color,
 * ink and size against them. A smoke that grows brighter, a calm that thins, a token that drifts
 * toward the smoke's color all look right in the house colors and change no other test, so each is
 * planted here and must fire, and the real glass runs first and last so a guard that has gone quiet
 * over nothing fails here.
 *
 * The first block pins the math to the numbers the plans give (the worst pixel of each recipe, and
 * the poisons' ratios), so a model that drifts from the audit's fails before any poison does.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASS_LARGE, OVERLAYS, OVERLAY_READINGS, OVERLAY_RULES, SURFACES, calmOf, ceilingsFile, ceilingsStale, classLargeFaults, contrastRatio, glassCeilings, glassFaults, luminance, overlayCeilings, overlayReadFaults, overlayRuleFaults, overlayWorst, readOverlay, PLATE_READINGS, plateFaults, plateReadFaults, readClassLarge, readPlates, readScrim, recipeWorsts, treeGlass, paneWorsts, PANE_KINDS } from './check-glass-contrast.mjs';

let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

const HOME = 'instances/divided-world/ui/glass.json';
const real = treeGlass()[HOME];
/**
 * Divided World's nine recipes as they stood before the haze (2026-12-03), when a layer's alpha was its opacity. With every layer's `max`
 * at 1 the model reads them as it did, so `legacy()` reproduces the audit's numbers (the plans', and the worsts pinned below) on the
 * haze's field, and the real glass's worsts are held to be no brighter than these.
 */
const OLD_RECIPES = {
  page: { colors: [{ color: '#8c24fa', opacity: 0.95 }, { color: '#14d9ff', opacity: 0.5 }, { color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }] },
  characters: { colors: [{ color: '#8c24fa', opacity: 0.85 }, { color: '#14d9ff', opacity: 0.45 }, { color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }] },
  turn: { colors: [{ color: '#8c24fa', opacity: 0.6 }, { color: '#1fb3ff', opacity: 0.4 }, { color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }] },
  effect: { colors: [{ color: '#1ad9ff', opacity: 0.5 }, { color: '#8c24fa', opacity: 0.55 }, { color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }] },
  react: { colors: [{ color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }, { color: '#8c24fa', opacity: 0.8 }, { color: '#000000', opacity: 0 }] },
  cards: { colors: [{ color: '#801ff2', opacity: 0.85 }, { color: '#ff2e8c', opacity: 0.5 }, { color: '#1ad9ff', opacity: 0.4 }, { color: '#000000', opacity: 0 }], narrowColors: [{ color: '#9929ff', opacity: 1.0 }, { color: '#ff2bd6', opacity: 0.55 }, { color: '#000000', opacity: 0 }] },
  vending: { colors: [{ color: '#8c24fa', opacity: 0.85 }, { color: '#ff2bd6', opacity: 0.45 }, { color: '#ffd93d', opacity: 0.3 }, { color: '#000000', opacity: 0 }] },
  settlement: { colors: [{ color: '#8c24fa', opacity: 0.85 }, { color: '#ffd93d', opacity: 0.35 }, { color: '#14d9ff', opacity: 0.3 }, { color: '#000000', opacity: 0 }] },
  hud: { colors: [{ color: '#9929ff', opacity: 1.0 }, { color: '#14d9ff', opacity: 0.55 }, { color: '#ff2bd6', opacity: 0.5 }, { color: '#000000', opacity: 0 }], narrowColors: [{ color: '#9929ff', opacity: 1.0 }, { color: '#14d9ff', opacity: 0.5 }, { color: '#000000', opacity: 0 }] },
  /* The event band's air (the event band plan, Task 3): the page's two colors at the bench's dimness, and a tint for each class, the floor layers in the class's fill. These are not the audit's; they are what the poisons below start clean from. */
  event: { colors: [{ color: '#8c24fa', opacity: 0.4 }, { color: '#14d9ff', opacity: 0.2 }, { color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }] },
  /* The desktop behind the board's window (the board-window plan, Task 5): nothing is written on it, so it is clean at the event air's dimness. */
  desktop: { colors: [{ color: '#8c24fa', opacity: 0.4 }, { color: '#14d9ff', opacity: 0.2 }, { color: '#000000', opacity: 0 }, { color: '#000000', opacity: 0 }] },
  ...Object.fromEntries(Object.entries({ face: '#3db8ff', heel: '#ff3d57', jabroni: '#ffd93d', technician: '#2ef0a0', tweener: '#ff4fd8', lurker: '#b97aff' }).map(([k, fill]) => [`event-${k}`, { colors: [{ color: '#8c24fa', opacity: 0.4 }, { color: '#14d9ff', opacity: 0.2 }, { color: fill, opacity: 0.12 }, { color: fill, opacity: 0.1 }] }]))
};
/**
 * A fresh copy of Divided World's glass, for a poison to change: with the recipes as they stood before the haze, every layer at max 1,
 * so each poison's numbers (a ratio, a worst, a luminance) are the audit's. The real glass is held on its own, where `real` is used.
 */
const fresh = () => {
  const g = structuredClone(real);
  for (const l of [...g.smoke.field.layers, ...g.smoke.field.narrow]) l.max = 1;
  g.smoke.recipes = structuredClone(OLD_RECIPES);
  /* The event surface and its tints are named here as the instance names them, over the legacy recipes above. */
  g.smoke.surfaces.event = 'event';
  g.smoke.tints = { event: Object.fromEntries(Object.keys(g.classes).map((k) => [k, `event-${k}`])) };
  /* The legacy recipes are the audit's, brighter than the real ones: the panes over them are dimmed hard, so a poison of a recipe is about the recipe and the pane checks (below) start clean. */
  for (const k of Object.keys(g.panes)) g.panes[k].dim = 0.3;
  return g;
};
const legacy = fresh;
const parseColorOf = (v) => { const m = /^rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(v ?? ''); if (m) return { a: m[1] === undefined ? 1 : +m[1] }; return /^#[0-9a-f]{6}$/i.test(v ?? '') ? { a: 1 } : null; };
const near = (a, b, eps) => typeof a === 'number' && Math.abs(a - b) <= eps;
const text = (faults) => faults.map((f) => `${f.where}: ${f.why}`).join('\n');
/** Every fault whose line holds all the given words. */
const named = (faults, ...words) => faults.filter((f) => words.every((w) => `${f.where}: ${f.why}`.includes(w)));

check('the real glass is read', real !== undefined && Object.keys(real.smoke?.recipes ?? {}).length === 17, JSON.stringify(Object.keys(real?.smoke?.recipes ?? {})));
check('the real glass is clean', glassFaults(real).length === 0, text(glassFaults(real)));

/* ---- the math, against the numbers the plans give ---- */
{
  const worsts = recipeWorsts(legacy());
  /* The plans' worst pixels (the glass plan's section 6 table, the web plan's rgb(77,126,247)), to the third place. */
  const plan = { hud: 0.216, page: 0.230, characters: 0.196, turn: 0.116, effect: 0.103, react: 0.087, cards: 0.193, vending: 0.230, settlement: 0.245 };
  for (const [recipe, lum] of Object.entries(plan)) {
    check(`the ${recipe} recipe's worst pixel is ${lum}`, near(worsts[recipe]?.full.luminance, lum, 0.0021), String(worsts[recipe]?.full.luminance));
  }
  check('the page recipe\'s worst pixel is rgb(77,126,247), as the web plan says', JSON.stringify(worsts.page?.full.rgb.map(Math.round)) === '[77,126,247]', JSON.stringify(worsts.page?.full.rgb));
  check('the phone HUD\'s two layers are 0.249 at worst, as the glass plan says', near(worsts.hud?.narrow?.full.luminance, 0.249, 0.001), String(worsts.hud?.narrow?.full.luminance));
  check('a calm thins the smoke: the calmed worst is far below the full one', (worsts.page?.calmed.luminance ?? 1) < 0.05, String(worsts.page?.calmed.luminance));

  /* The web plan's poison numbers, which fix the calm's model (each layer thinned to 1 - calm) and the 8-bit color of a layer. */
  const ratio = (fg, bg) => contrastRatio(fg, bg);
  const thin = legacy();
  thin.calm.opacity = 0.3;
  const thinned = recipeWorsts(thin).page.calmed.rgb;
  check('with the calm at 0.3, #e4def7 is 4.42:1 on the page recipe', near(ratio('#e4def7', thinned), 4.42, 0.006), String(ratio('#e4def7', thinned)));
  check('#9ef4ff on the page recipe\'s full worst is under 3:1 (the plan: 2.99)', ratio('#9ef4ff', worsts.page.full.rgb) < 3 && near(ratio('#9ef4ff', worsts.page.full.rgb), 2.99, 0.01), String(ratio('#9ef4ff', worsts.page.full.rgb)));
  const loud = legacy();
  loud.smoke.recipes.page.colors[1].opacity = 1.0;
  check('with the cyan at 1.0, white is 1.69:1 on the page recipe', near(ratio('#ffffff', recipeWorsts(loud).page.full.rgb), 1.69, 0.006), String(ratio('#ffffff', recipeWorsts(loud).page.full.rgb)));
  /* The recipe's cyan layer is 0.30 (the glass polish): the settlement's title stands on the bare smoke, so #f1ecff holds 3:1 on it. The board's 0.40 read 2.81. */
  check('#f1ecff on the settlement recipe\'s full worst holds 3:1 (3.08; the board\'s 0.40 cyan read 2.81)', ratio('#f1ecff', worsts.settlement.full.rgb) >= 3 && near(ratio('#f1ecff', worsts.settlement.full.rgb), 3.08, 0.01), String(ratio('#f1ecff', worsts.settlement.full.rgb)));
  check('white is 3.55:1 on the settlement recipe\'s full worst', near(ratio('#ffffff', worsts.settlement.full.rgb), 3.55, 0.006), String(ratio('#ffffff', worsts.settlement.full.rgb)));
  check('luminance and ratio are WCAG\'s: white on black is 21:1', near(ratio('#ffffff', '#000000'), 21, 0.0001) && near(luminance('#ffffff'), 1, 0.0001));
}

/*
 * The field's worst pixels, pinned (the glass polish design, section 6). The field's layers are
 * composited in each recipe's colors and opacities by the model the recipes' own layers had, with
 * opacity 0 for a layer a recipe did not draw, so every recipe's worst is the one the recipe had before
 * the field: these are the numbers from before it. A recipe with no narrowColors reads the first
 * colors on the field's narrow layers; where that is the same pixel as its wide layers it reports no phone worst.
 */
{
  const worsts = recipeWorsts(legacy());
  const pinned = {
    page: [0.2310, 0.0126, null, null], characters: [0.1960, 0.0110, null, null], turn: [0.1167, 0.0079, null, null],
    effect: [0.1032, 0.0094, null, null], react: [0.0875, 0.0053, null, null], cards: [0.1933, 0.0141, 0.2108, 0.0127],
    vending: [0.2297, 0.0145, null, null], settlement: [0.2454, 0.0149, null, null], hud: [0.2161, 0.0196, 0.2492, 0.0136],
  };
  for (const [recipe, [full, calmed, nFull, nCalmed]] of Object.entries(pinned)) {
    const w = worsts[recipe];
    check(`the ${recipe} recipe's worst, calmed worst and phone worsts are ${full}, ${calmed}, ${nFull}, ${nCalmed}`,
      near(w?.full.luminance, full, 0.00006) && near(w?.calmed.luminance, calmed, 0.00006)
        && (nFull === null ? w?.narrow === undefined : near(w?.narrow?.full.luminance, nFull, 0.00006) && near(w?.narrow?.calmed.luminance, nCalmed, 0.00006)),
      JSON.stringify(w && [w.full.luminance, w.calmed.luminance, w.narrow?.full.luminance, w.narrow?.calmed.luminance]));
  }
  check('a layer a recipe leaves at opacity 0 adds nothing: the page recipe\'s worst is the same with its unused colors changed', (() => {
    const g = legacy();
    g.smoke.recipes.page.colors[2].color = '#ffffff';
    g.smoke.recipes.page.colors[3].color = '#ffffff';
    return near(recipeWorsts(g).page.full.luminance, worsts.page.full.luminance, 1e-9);
  })());
  check('a layer brought in raises the worst: the page recipe with its third layer at 0.5 white is brighter', (() => {
    const g = legacy();
    g.smoke.recipes.page.colors[2] = { color: '#ffffff', opacity: 0.5 };
    return recipeWorsts(g).page.full.luminance > worsts.page.full.luminance + 0.05;
  })());
  check('the field is four layers and three narrow, each drifting at its own rate', real.smoke.field?.layers.length === 4 && real.smoke.field?.narrow?.length === 3 && new Set(real.smoke.field.layers.map((l) => l.drift.seconds)).size === 4, JSON.stringify(real.smoke.field?.layers.map((l) => l.drift)));
}

/*
 * The cap (the glass look plan, Task 1). A layer is haze whose alpha the shader clamps to the layer's `max` as its last statement
 * (engine/ui/glass/haze.ts), so a recipe's layer is its opacity times that cap, and nothing a recipe says can be brighter. The guard reads
 * the cap: the worst pixel of a recipe is its layers composited at opacity times `max`.
 */
{
  const withMax = (g, max) => { for (const l of [...g.smoke.field.layers, ...g.smoke.field.narrow]) l.max = max; return g; };
  const half = recipeWorsts(withMax(legacy(), 0.5)).page.full.luminance;
  const whole = recipeWorsts(withMax(legacy(), 1)).page.full.luminance;
  check('a field at max 0.5 is darker than the same recipes at max 1: the worst reads the cap', half < whole - 0.02, `${half} vs ${whole}`);
  check('a layer with no max is read at 1, the most the model can say', (() => {
    const g = legacy();
    for (const l of g.smoke.field.layers) delete l.max;
    return near(recipeWorsts(g).page.full.luminance, whole, 1e-9);
  })());

  /* A recipe opacity that passes only because the layers are capped at 0.5: white on every layer, the lowest opacity that fires at 1. */
  const bright = (o, max) => {
    const g = withMax(fresh(), max);
    g.smoke.recipes.page.colors = g.smoke.field.layers.map(() => ({ color: '#ffffff', opacity: o }));
    g.smoke.recipes.page.narrowColors = g.smoke.field.narrow.map(() => ({ color: '#ffffff', opacity: o }));
    return g;
  };
  let hot = null;
  for (let o = 0.02; o <= 1 && hot === null; o += 0.02) if (glassFaults(bright(o, 0.5)).length === 0 && glassFaults(bright(o, 1)).length > 0) hot = o;
  check('there is a recipe opacity that passes at max 0.5 and fires at max 1', hot !== null);
  check('that recipe passes with the layers capped at 0.5', hot !== null && glassFaults(bright(hot, 0.5)).length === 0, hot === null ? '' : text(glassFaults(bright(hot, 0.5))).slice(0, 400));
  check('and fires with the cap at 1, naming the page recipe\'s surface', hot !== null && glassFaults(bright(hot, 1)).length > 0, hot === null ? '' : String(hot));

  /* The real glass is no brighter than the glass it replaced, on any surface, full or calmed, wide or narrow. */
  const was = recipeWorsts(legacy());
  const now = recipeWorsts(real);
  /* The event band's recipes and the desktop's are new (the event band plan, Task 3; the board-window plan, Task 5): there is no glass before the haze to hold them to; the event ones are read by the tints' own checks; the desktop's carries no text (apply.ts gives it no large-text class), so no
     check reads it and its darkness is the owner's to judge by eye. */
  for (const name of Object.keys(was).filter((n) => !/^(event|desktop)/.test(n))) {
    const w = was[name], n = now[name], wn = w.narrow ?? w, nn = n.narrow ?? n;
    check(`the ${name} recipe is no brighter than before the haze (worst, calmed, and on a phone)`,
      n.full.luminance <= w.full.luminance + 1e-9 && n.calmed.luminance <= w.calmed.luminance + 1e-9 && nn.full.luminance <= wn.full.luminance + 1e-9 && nn.calmed.luminance <= wn.calmed.luminance + 1e-9,
      JSON.stringify([n.full.luminance, w.full.luminance, n.calmed.luminance, w.calmed.luminance, nn.full.luminance, wn.full.luminance, nn.calmed.luminance, wn.calmed.luminance]));
  }
}

/*
 * Panes (the glass look plan, Task 3; the glass language design, section 5). A pane's backdrop is the air and nothing else, so the worst pixel
 * under a pane's text is the surface's full worst, saturated and then dimmed as CSS `backdrop-filter: blur() saturate() brightness()` does it on
 * sRGB channels (a blur cannot raise a maximum), the fill laid over it and the light's highlight over that; and, for where the browser cannot
 * blur, the solid fill over the same worst pixel with no filter. Every body token is held to 4.5:1 and every large token to 3:1 against both
 * on a pane, a bar and a control; the slab holds large tokens only.
 */
{
  const KIND = (fill, dim, saturate = 1) => ({ fill, solid: '--kb-glass-pane-solid', light: '--kb-glass-light', dim, blur: 20, saturate });
  /* A glass whose every layer is clear: the surface's worst pixel is the ground, so each number below is worked by hand. */
  const tiny = ({ ground = '#c8c8c8', fill = 'rgba(0, 0, 0, 0.5)', solid = 'rgba(0, 0, 0, 0.9)', light = 'rgba(255, 255, 255, 0)', dim = 0.5, saturate = 1 } = {}) => ({
    keys: {
      standard: { '--kb-glass-ground': { value: ground }, '--kb-glass-pane': { value: fill }, '--kb-glass-pane-solid': { value: solid }, '--kb-glass-light': { value: light } },
      high: {},
    },
    calm: { opacity: 0.85, feather: 60 },
    dim: { opacity: 0.5 },
    smoke: { field: { layers: [] }, recipes: { r: { colors: [] } }, surfaces: Object.fromEntries(SURFACES.map((s) => [s, 'r'])) },
    panes: Object.fromEntries(PANE_KINDS.map((k) => [k, KIND('--kb-glass-pane', dim, saturate)])),
  });
  const grey = (v) => [v, v, v];
  const closeRgb = (got, want) => Array.isArray(got) && got.length === 3 && got.every((v, i) => near(v, want[i], 0.01));
  const at = (g, kind = 'pane') => paneWorsts(g)[SURFACES[0]]?.[kind];
  const flat = (o) => ({ ground: '#c86464', fill: 'rgba(0, 0, 0, 0)', ...o });

  check('there are four pane kinds, the engine\'s closed list', JSON.stringify(PANE_KINDS) === JSON.stringify(['pane', 'bar', 'slab', 'control']));
  check('a pane\'s worst pixel is the fill laid over the dimmed ground: 200 dimmed to 100, half black over it is 50', closeRgb(at(tiny())?.rgb, grey(50)), JSON.stringify(at(tiny())?.rgb));
  check('and its luminance is that pixel\'s', near(at(tiny())?.luminance, luminance(grey(50)), 1e-9), String(at(tiny())?.luminance));
  check('the solid fill has no filter: 0.9 black over the ground is 20', closeRgb(at(tiny())?.solidRgb, grey(20)) && near(at(tiny())?.solidLuminance, luminance(grey(20)), 1e-9), JSON.stringify(at(tiny())?.solidRgb));
  check('the light\'s highlight is laid over the fill (0.1 white over 50 is 70.5) and over the solid fill (over 20 is 43.5)', (() => {
    const g = at(tiny({ light: 'rgba(255, 255, 255, 0.1)' }));
    return closeRgb(g?.rgb, grey(70.5)) && closeRgb(g?.solidRgb, grey(43.5));
  })(), JSON.stringify(at(tiny({ light: 'rgba(255, 255, 255, 0.1)' }))));
  check('saturate is CSS\'s matrix on sRGB channels: (200, 100, 100) at 1.5 is (239.35, 89.35, 89.35), and at 0 is grey 121.3', closeRgb(at(tiny(flat({ saturate: 1.5, dim: 1 })))?.rgb, [239.35, 89.35, 89.35]) && closeRgb(at(tiny(flat({ saturate: 0, dim: 1 })))?.rgb, grey(121.3)), JSON.stringify(at(tiny(flat({ saturate: 1.5, dim: 1 })))?.rgb));
  check('brightness is taken after saturate: (200, 100, 100) at 1.5 and 0.5 is (119.675, 44.675, 44.675)', closeRgb(at(tiny(flat({ saturate: 1.5, dim: 0.5 })))?.rgb, [119.675, 44.675, 44.675]), JSON.stringify(at(tiny(flat({ saturate: 1.5, dim: 0.5 })))?.rgb));
  check('a channel saturate pushes past 255 is clamped before the brightness: (200, 100, 100) at 3 and 0.5 has r 127.5', near(at(tiny(flat({ saturate: 3, dim: 0.5 })))?.rgb?.[0], 127.5, 0.01), JSON.stringify(at(tiny(flat({ saturate: 3, dim: 0.5 })))?.rgb));
  check('every surface and every kind has a worst, and a kind\'s own numbers are read (the bar at dim 1 is brighter than the pane at 0.5)', (() => {
    const g = tiny();
    g.panes.bar.dim = 1;
    const w = paneWorsts(g);
    return SURFACES.every((s) => PANE_KINDS.every((k) => w[s]?.[k]?.luminance > 0)) && w[SURFACES[0]].bar.luminance > w[SURFACES[0]].pane.luminance;
  })());
  check('the surface\'s phone worst is read where it is brighter than the wide one (the narrow layers)', (() => {
    const w = paneWorsts(legacy())['hud'];
    const rw = recipeWorsts(legacy()).hud;
    const wide = paneWorsts({ ...legacy(), smoke: { ...legacy().smoke, field: { ...legacy().smoke.field, narrow: undefined } } })['hud'];
    return w?.pane !== undefined && rw.narrow !== undefined && rw.narrow.full.luminance > rw.full.luminance && w.pane.luminance > wide?.pane?.luminance;
  })());

  /* The real glass carries every kind, and a worst for each surface and kind in the ceilings. */
  check('the real glass has every pane kind, each naming tokens it has in both keys', PANE_KINDS.every((k) => {
    const p = real.panes?.[k];
    return p && ['fill', 'solid', 'light'].every((f) => real.keys.standard[p[f]] && real.keys.high[p[f]]) && typeof p.dim === 'number' && p.blur > 0 && p.saturate > 0;
  }), JSON.stringify(real.panes));
  check('the ceilings carry each surface\'s pane worsts, blurred and solid', (() => {
    const c = glassCeilings(real).surfaces;
    return SURFACES.every((s) => PANE_KINDS.every((k) => c[s]?.panes?.[k]?.worst > 0 && c[s].panes[k].solidWorst > 0));
  })(), JSON.stringify(glassCeilings(real).surfaces.hud?.panes));
  check('a pane, a bar and a control are dimmer than the smoke under them on every surface (the slab is not: its saturate lifts it, and it holds large text only)', SURFACES.every((s) => ['pane', 'bar', 'control'].every((k) => glassCeilings(real).surfaces[s]?.panes?.[k]?.worst <= Math.max(glassCeilings(real).surfaces[s].worst, glassCeilings(real).surfaces[s].narrowWorst ?? 0) + 1e-9)));

  /* The poisons. Each starts from a glass that is clean and breaks one thing. */
  const lenient = fresh;
  check('the poison\'s base is clean', glassFaults(lenient()).length === 0, text(glassFaults(lenient())).slice(0, 600));
  {
    const g = lenient();
    g.keys.standard['--kb-glass-pane'].value = 'rgba(9, 9, 22, 0.02)';
    g.panes.pane.dim = 1;
    const r = named(glassFaults(g), 'panes.pane', 'body');
    check('a pane fill so thin a body token falls under 4.5:1 fires, naming the kind, the token and the ratio', r.length > 0 && r.some((f) => /--kb-glass-text-2/.test(f.why) && /needs 4\.5/.test(f.why)), text(glassFaults(g)).slice(0, 500));
    check('and it fires for a large token at 3:1 too, on the bar kind with its fill thinned', (() => {
      const h = lenient();
      h.keys.standard['--kb-glass-bar'].value = 'rgba(6, 8, 18, 0.02)';
      h.panes.bar.dim = 1;
      return named(glassFaults(h), 'panes.bar', '(large)').some((f) => /needs 3:1/.test(f.why));
    })());
  }
  {
    /* The slab holds large tokens at 3:1 and no body token: a pane that is bright under a thin slab fires for large only. */
    const g = lenient();
    g.keys.standard['--kb-glass-slab-top'].value = 'rgba(40, 84, 206, 0.02)';
    g.panes.slab.dim = 1;
    g.panes.slab.saturate = 3;
    g.keys.standard['--kb-glass-text'].value = '#8a86a6';
    const r = named(glassFaults(g), 'panes.slab');
    check('a thin slab over bright air fires a large token at 3:1, and no body token is asked of the slab', r.length > 0 && r.every((f) => /\(large\)/.test(f.why) && /needs 3:1/.test(f.why)), text(r).slice(0, 500));
  }
  {
    /* The same pane passing blurred and failing solid: a dim that darkens the smoke, a solid fill that is opaque enough and bright. */
    const g = lenient();
    g.keys.standard['--kb-glass-pane-solid'].value = 'rgba(190, 190, 255, 0.9)';
    const r = glassFaults(g);
    check('a pane that passes blurred and fails solid fires, and the fault says solid', named(r, 'panes.pane', 'solid').length > 0 && named(r, 'panes.pane', 'blurred').length === 0, text(r).slice(0, 600));
  }
  {
    const g = lenient();
    delete g.panes.slab;
    const r = named(glassFaults(g), 'panes.slab');
    check('a panes with a kind missing fires, naming the kind', r.length > 0 && r.some((f) => /missing|needs/.test(f.why)), text(glassFaults(g)).slice(0, 400));
    const none = lenient();
    delete none.panes;
    check('a glass with no panes at all fires for every kind', PANE_KINDS.every((k) => named(glassFaults(none), `panes.${k}`).length > 0));
  }
  {
    const g = lenient();
    delete g.keys.high['--kb-glass-control'];
    const r = named(glassFaults(g), 'panes.control', 'high');
    check('a kind\'s fill token absent from the high key fires, naming the kind and the key', r.length > 0, text(glassFaults(g)).slice(0, 500));
    const s = lenient();
    delete s.keys.standard['--kb-glass-light'];
    check('and a highlight token absent from the standard key fires for each kind that names it', PANE_KINDS.every((k) => named(glassFaults(s), `panes.${k}`, '--kb-glass-light', 'standard').length > 0));
  }
  {
    const g = lenient();
    g.panes.pane.dim = 1.4;
    const r = named(glassFaults(g), 'panes.pane', 'dim');
    check('a dim of 1.4 fires: it is a share from 0 to 1', r.length > 0, text(glassFaults(g)).slice(0, 400));
    const z = lenient();
    z.panes.pane.dim = -0.1;
    check('and a dim under 0 fires', named(glassFaults(z), 'panes.pane', 'dim').length > 0);
    const b = lenient();
    b.panes.pane.blur = 0;
    b.panes.control.saturate = 0;
    check('a blur of 0 and a saturate of 0 fire', named(glassFaults(b), 'panes.pane', 'blur').length > 0 && named(glassFaults(b), 'panes.control', 'saturate').length > 0);
  }
  {
    const g = lenient();
    g.keys.standard['--kb-glass-pane-solid'].value = 'rgba(10, 6, 20, 0.5)';
    const r = named(glassFaults(g), 'panes', 'solid', 'calm');
    check('a solid fill thinner than the calm (0.5 under 0.85) fires, naming the calm', r.length > 0, text(glassFaults(g)).slice(0, 500));
    const own = lenient();
    own.smoke.recipes.hud.calm = 0.95;
    own.keys.standard['--kb-glass-pane-solid'].value = 'rgba(10, 6, 20, 0.9)';
    check('and a recipe\'s own calm is the one it is read against (0.9 under the hud\'s 0.95 fires)', named(glassFaults(own), 'recipe hud', 'solid', 'calm').length > 0 && named(glassFaults(own), 'recipe page', 'solid', 'calm').length === 0, text(glassFaults(own)).slice(0, 400));
  }
  check('in the real high key every pane kind\'s fill is opaque', PANE_KINDS.every((k) => {
    const c = parseColorOf(real.keys.high[real.panes[k].fill]?.value);
    return c && c.a === 1;
  }));
}

/* ---- the hurt color: what hurts a class, set under how it earns on the class card (the backfill plan, Task 8) ---- */
{
  check('the real glass has --kb-glass-hurt as a body token in both keys, held at 4.5:1 like the other text colors', ['standard', 'high'].every((k) => real.keys[k]['--kb-glass-hurt']?.tags?.includes('body')), JSON.stringify(real.keys.standard['--kb-glass-hurt']));
  const g = fresh();
  g.keys.standard['--kb-glass-hurt'].value = '#7a2f46';
  const r = named(glassFaults(g), '--kb-glass-hurt', 'body');
  check('a hurt color too dark for the card fires, naming the token and the 4.5 it needs', r.length > 0 && r.every((f) => /needs 4\.5/.test(f.why)), text(glassFaults(g)).slice(0, 600));
  check('the real hurt color does not fire', named(glassFaults(fresh()), '--kb-glass-hurt').length === 0);
}

/* ---- the web plan's seven poisons ---- */
{
  const g = fresh();
  g.calm.opacity = 0.3;
  const r = named(glassFaults(g), '--kb-glass-text-2', 'body');
  check('the calm lowered to 0.3: #e4def7 falls to 4.42:1', r.length > 0 && r.some((f) => f.why.includes('4.42')), text(glassFaults(g)).slice(0, 600));
  check('and the fault names the recipe, the token, the pair and the ratio', r.some((f) => /recipe page/.test(f.where) && f.why.includes('#e4def7') && /needs 4\.5/.test(f.why)), JSON.stringify(r[0]));
}
{
  const g = fresh();
  g.keys.standard['--kb-glass-neon-text'].tags = ['body', 'waiting', 'large'];
  const r = named(glassFaults(g), '--kb-glass-neon-text', 'large');
  check('a large heading token in #9ef4ff on the full smoke fires, 2.99:1', r.length > 0 && r.some((f) => /recipe page/.test(f.where) && f.why.includes('2.99')), text(glassFaults(g)).slice(0, 600));
}
{
  const g = fresh();
  g.smoke.recipes.page.colors[1].opacity = 1.0;
  const r = named(glassFaults(g), '--kb-glass-text-hi', 'large');
  check('the cyan layer\'s opacity raised to 1.0: white large text falls to 1.69:1', r.some((f) => /recipe page/.test(f.where) && f.why.includes('1.69')), text(glassFaults(g)).slice(0, 600));
}
{
  const g = fresh();
  g.type.body.px = 19;
  const r = named(glassFaults(g), 'type body');
  check('a body size of 19px fires: 17.1px of ink', r.length > 0 && r.some((f) => f.why.includes('17.1')), text(glassFaults(g)).slice(0, 600));
}
{
  const g = fresh();
  g.keys.standard['--kb-glass-text'].value = 'rgba(241, 236, 255, 0.8)';
  const r = named(glassFaults(g), '--kb-glass-text', 'opaque');
  check('a text color with an alpha of 0.8 fires', r.length > 0, text(glassFaults(g)).slice(0, 600));
  const h = fresh();
  h.keys.standard['--kb-glass-text-2'].value = '#e4def7cc';
  check('an 8-digit hex with an alpha fires too', named(glassFaults(h), '--kb-glass-text-2', 'opaque').length > 0);
}
{
  const g = fresh();
  delete g.keys.high['--kb-glass-text-2'];
  const r = named(glassFaults(g), '--kb-glass-text-2', 'high');
  check('a high key missing one token the standard key has fires, naming it', r.length > 0 && r.some((f) => /standard/.test(f.why)), text(glassFaults(g)).slice(0, 600));
  const e = fresh();
  e.keys.high['--kb-glass-extra'] = { value: '#ffffff' };
  check('a high key with a token the standard key lacks fires', named(glassFaults(e), '--kb-glass-extra', 'high').length > 0);
  const d = fresh();
  d.keys.high['--kb-glass-text'].value = '#5a5a5a';
  check('a high key text token under 7:1 on the bare ground fires', named(glassFaults(d), '--kb-glass-text', 'high', '7').length > 0, text(glassFaults(d)).slice(0, 400));
}
{
  const g = fresh();
  delete g.fonts[1].ink;
  const r = named(glassFaults(g), 'font', 'ink');
  check('a font with no ink ratio fires', r.length > 0 && r.some((f) => f.where.includes('BarlowCondensed-Medium')), text(glassFaults(g)).slice(0, 600));
}

/* ---- the glass plan's section 6 poisons ---- */
{
  const g = fresh();
  g.smoke.surfaces.log = 'nonesuch';
  const r = named(glassFaults(g), 'surface log', 'nonesuch');
  check('a surface naming a recipe that does not exist fires', r.length > 0, text(glassFaults(g)).slice(0, 400));
}
{
  const g = fresh();
  /* The settlement's title is bare on the smoke, so the recipe must stay dim enough: the board's brighter cyan layer fails it. */
  g.smoke.recipes.settlement.colors.find((l) => l.color === '#14d9ff').opacity = 0.4;
  const r = named(glassFaults(g), 'recipe settlement', '#f1ecff', 'large');
  check('the settlement recipe with the board\'s 0.40 cyan layer: #f1ecff large falls under 3:1', r.length > 0 && r.some((f) => /2\.8/.test(f.why)), text(glassFaults(g)).slice(0, 600));
}
{
  const g = fresh();
  g.smoke.recipes.hud.narrowColors[1].opacity = 1.0;
  const r = named(glassFaults(g), 'recipe hud', 'narrow', 'large');
  check('the hud recipe\'s narrow cyan raised to 1.0 fires, naming the narrow layers', r.length > 0, text(glassFaults(g)).slice(0, 600));
  check('and only the narrow layers\' check fires: the wide layers are untouched', named(glassFaults(g), 'recipe hud').every((f) => f.where.includes('narrow')));
}
{
  const g = fresh();
  g.keys.standard['--kb-glass-ink-neon'].value = '#5a5a5a';
  const r = named(glassFaults(g), '--kb-glass-ink-neon', 'ink');
  check('an ink token of #5a5a5a on cyan fires', r.length > 0 && r.some((f) => /--kb-glass-neon/.test(f.why) || /--kb-glass-neon/.test(f.where)), text(glassFaults(g)).slice(0, 600));
}
{
  const g = fresh();
  g.classes.face.large = '#2a4a66';
  const r = named(glassFaults(g), 'class face', 'large', 'surface turn', 'recipe turn', '#2a4a66', 'needs 3:1');
  check('a class color whose large text is under 3:1 on a surface that draws it fires, naming the class, the surface, the recipe, the color and the ratio', r.length > 0, text(glassFaults(g)).slice(0, 600));
  const k = fresh();
  k.classes.heel.ink = '#5a5a5a';
  check('a class ink under 4.5:1 on its fill fires', named(glassFaults(k), 'class heel', 'ink').length > 0);
}

/* ---- the rest of the contract ---- */
{
  const g = fresh();
  delete g.smoke.surfaces.hud;
  const f = named(glassFaults(g), 'surface hud');
  check('a surface the engine lists and the theme leaves out fires, as not named', f.length === 1 && f[0].why.includes('is not named'), text(glassFaults(g)));
  const e = fresh();
  e.smoke.surfaces.lobby = 'page';
  check('a surface the engine does not list fires', named(glassFaults(e), 'surface lobby').length > 0);
  check('the engine\'s closed list is read from engine/ui/types.ts: sixteen surfaces', SURFACES.length === 16 && SURFACES.includes('event') && SURFACES.includes('trading') && SURFACES.includes('settlement') && SURFACES.includes('hud') && SURFACES.includes('desktop'), JSON.stringify(SURFACES));
}
{
  const g = fresh();
  g.keys.standard['--kb-glass-ground'].value = 'rgba(7, 5, 13, 0.9)';
  check('a translucent ground fires: the smoke is composited over it', named(glassFaults(g), '--kb-glass-ground', 'opaque').length > 0);
}
{
  const g = fresh();
  g.type.label.phone = 15;
  check('a phone size under 16px fires', named(glassFaults(g), 'type label', '16').length > 0);
  const h = fresh();
  h.keys.standard['--kb-glass-font-body'].value = '"Papyrus", sans-serif';
  check('a role in a face the instance does not ship fires', named(glassFaults(h), 'type body', 'Papyrus').length > 0);
}
{
  const g = fresh();
  g.keys.standard['--kb-glass-ink-ready'].on = ['--kb-glass-nonesuch'];
  check('an ink set on a token that is not in the key fires', named(glassFaults(g), '--kb-glass-ink-ready', '--kb-glass-nonesuch').length > 0);
}

/* ---- every fault class the guard has, planted once ---- */
/** The faults of a poisoned copy of the real glass whose line holds all the words, or []. */
const poisoned = (poison, ...words) => {
  const g = fresh();
  poison(g);
  return named(glassFaults(g), ...words);
};
/** The smallest ratio a gray makes against every recipe's calmed worst pixel (and the narrow ones'). */
const grayAt = (v) => [v, v, v];
const calmedBackgrounds = () => Object.values(recipeWorsts(fresh())).flatMap((w) => [w.calmed.rgb, ...(w.narrow ? [w.narrow.calmed.rgb] : [])]);
const minRatio = (rgb, bgs) => Math.min(...bgs.map((bg) => contrastRatio(rgb, bg)));
const hexOf = (v) => `#${v.toString(16).padStart(2, '0').repeat(3)}`;
/** The gray whose smallest ratio against `bgs` is nearest `target`. */
const grayFor = (bgs, target) => {
  let best = 0;
  for (let v = 0; v < 256; v++) if (Math.abs(minRatio(grayAt(v), bgs) - target) < Math.abs(minRatio(grayAt(best), bgs) - target)) best = v;
  return best;
};

check('an ink that names no fills fires', poisoned((g) => { g.keys.standard['--kb-glass-ink-ready'].on = []; }, '--kb-glass-ink-ready', 'names the fills').length === 1);
check('an ink that names no fills fires in the high key too', poisoned((g) => { g.keys.high['--kb-glass-ink-ready'].on = []; }, 'high key', 'names the fills').length === 1);
check('a translucent high-key ground fires', poisoned((g) => { g.keys.high['--kb-glass-ground'].value = 'rgba(0,0,0,0.9)'; }, '--kb-glass-ground', 'high').length > 0);
check('a high key whose tags differ from the standard key\'s fires', poisoned((g) => { g.keys.high['--kb-glass-text'].tags = ['body']; }, '--kb-glass-text', 'high key tags').length === 1);
check('a calm with no opacity fires', poisoned((g) => { g.calm.opacity = 0; }, 'calm', 'opacity').length === 1);
check('a calm opacity above 1 fires', poisoned((g) => { g.calm.opacity = 1.2; }, 'calm', 'opacity').length === 1);
check('a negative feather fires', poisoned((g) => { g.calm.feather = -1; }, 'calm', 'feather').length === 1);
check('a glass with no calm fires', poisoned((g) => { delete g.calm; }, 'calm', 'opacity').length === 1);
check('a dim opacity of 0 fires: a dimmed control would vanish', poisoned((g) => { g.dim.opacity = 0; }, 'dim', 'opacity').length === 1);
check('a dim opacity of 1 fires: a dimmed control would look like one that works', poisoned((g) => { g.dim.opacity = 1; }, 'dim', 'opacity').length === 1);
check('a dim opacity written as a string fires: a theme value is a number', poisoned((g) => { g.dim.opacity = '0.5'; }, 'dim', 'opacity').length === 1);
check('a glass with no dim fires', poisoned((g) => { delete g.dim; }, 'dim', 'opacity').length === 1);
check('the instance\'s dim, 0.5, does not fire', poisoned(() => {}, 'dim').length === 0);
check('a recipe with no colors fires', poisoned((g) => { g.smoke.recipes.react.colors = []; }, 'recipe react', 'colors').length === 1);
check('a recipe with one color too few fires, naming the field\'s count', poisoned((g) => { g.smoke.recipes.page.colors.pop(); }, 'recipe page', 'has 3 colors', 'one per field layer (4)').length === 1);
check('a recipe with one color too many fires', poisoned((g) => { g.smoke.recipes.page.colors.push({ color: '#000000', opacity: 0 }); }, 'recipe page', 'has 5 colors').length === 1);
check('narrow colors that are empty fire', poisoned((g) => { g.smoke.recipes.hud.narrowColors = []; }, 'recipe hud', 'narrowColors').length === 1);
check('narrow colors one too few fire, naming the narrow field\'s count', poisoned((g) => { g.smoke.recipes.hud.narrowColors.pop(); }, 'recipe hud', 'has 2 narrowColors', 'one per narrow field layer (3)').length === 1);
check('narrow colors on a field with no narrow layers fire', poisoned((g) => { delete g.smoke.field.narrow; }, 'recipe cards', 'narrowColors', 'no narrow layers').length === 1);
check('a field of five layers fires: the cap is 4', poisoned((g) => { g.smoke.field.layers.push(structuredClone(g.smoke.field.layers[0])); for (const r of Object.values(g.smoke.recipes)) r.colors.push({ color: '#000000', opacity: 0 }); }, 'field', 'at most 4').length === 1);
check('a narrow field of four layers fires: the cap is 3', poisoned((g) => { g.smoke.field.narrow.push(structuredClone(g.smoke.field.narrow[0])); for (const r of Object.values(g.smoke.recipes)) r.narrowColors?.push({ color: '#000000', opacity: 0 }); }, 'field', 'at most 3').length === 1);
check('a drift of 0 seconds fires, naming the layer', poisoned((g) => { g.smoke.field.layers[1].drift.seconds = 0; }, 'field', 'layers 2', 'drift', 'seconds and travel').length === 1);
check('a drift of 0 travel fires', poisoned((g) => { g.smoke.field.layers[0].drift.travel = 0; }, 'field', 'layers 1', 'drift').length === 1);
check('a negative drift fires', poisoned((g) => { g.smoke.field.layers[0].drift.seconds = -4; }, 'field', 'layers 1', 'drift').length === 1);
check('a layer with no drift fires', poisoned((g) => { delete g.smoke.field.layers[2].drift; }, 'field', 'layers 3', 'drift').length === 1);
check('a narrow layer with a bad drift is named as narrow', poisoned((g) => { g.smoke.field.narrow[0].drift.seconds = 0; }, 'field', 'narrow layers 1', 'drift').length === 1);
check('a glass with no field fires', poisoned((g) => { delete g.smoke.field; }, 'field', 'no layers').length >= 1);
check('a field with no layers fires', poisoned((g) => { g.smoke.field.layers = []; for (const r of Object.values(g.smoke.recipes)) r.colors = []; }, 'field', 'no layers').length === 1);
check('a narrow field that is empty fires', poisoned((g) => { g.smoke.field.narrow = []; for (const r of Object.values(g.smoke.recipes)) delete r.narrowColors; }, 'field', 'no narrow layers').length === 1);
check('a field layer with no scale fires', poisoned((g) => { delete g.smoke.field.layers[0].scale; }, 'field', 'layers 1', 'scale').length === 1);
check('a field layer with one scale value fires', poisoned((g) => { g.smoke.field.layers[0].scale = [1]; }, 'field', 'layers 1', 'scale').length === 1);
check('a field layer with no seed fires', poisoned((g) => { delete g.smoke.field.layers[0].seed; }, 'field', 'layers 1', 'seed').length === 1);
check('a field layer with no max fires, naming the cap', poisoned((g) => { delete g.smoke.field.layers[0].max; }, 'field', 'layers 1', 'max').length === 1);
check('a field layer with a max of 1.2 fires', poisoned((g) => { g.smoke.field.layers[0].max = 1.2; }, 'field', 'layers 1', 'max').length === 1);
check('a field layer with a max of 0 fires', poisoned((g) => { g.smoke.field.layers[0].max = 0; }, 'field', 'layers 1', 'max').length === 1);
check('a field layer with a kind of cloud fires', poisoned((g) => { g.smoke.field.layers[0].kind = 'cloud'; }, 'field', 'layers 1', 'kind', 'cloud').length === 1);
check('a field layer lit from the side fires', poisoned((g) => { g.smoke.field.layers[0].lit = 'side'; }, 'field', 'layers 1', 'lit', 'side').length === 1);
check('a field layer whose cut has its low end above its high end fires', poisoned((g) => { g.smoke.field.layers[0].cut = [0.8, 0.3]; }, 'field', 'layers 1', 'cut').length === 1);
check('a field layer with a reach of 0 fires', poisoned((g) => { g.smoke.field.layers[0].reach = 0; }, 'field', 'layers 1', 'reach').length === 1);
check('a field layer with a base above 1 fires', poisoned((g) => { g.smoke.field.layers[0].base = 1.5; }, 'field', 'layers 1', 'base').length === 1);
check('a field with no lights fires', poisoned((g) => { delete g.smoke.field.lights; }, 'field', 'lights').length === 1);
check('a top light placed off the width fires', poisoned((g) => { g.smoke.field.lights.top.at = 1.4; }, 'field', 'lights').length === 1);
check('a top light with no spread fires', poisoned((g) => { delete g.smoke.field.lights.top.spread; }, 'field', 'lights').length === 1);
check('a field with no floor light fires', poisoned((g) => { delete g.smoke.field.lights.floor; }, 'field', 'lights').length === 1);
check('a narrow field layer with no max is named as narrow', poisoned((g) => { delete g.smoke.field.narrow[0].max; }, 'field', 'narrow layers 1', 'max').length === 1);
check('a narrow field layer with a bad shape is named as narrow', poisoned((g) => { delete g.smoke.field.narrow[0].seed; }, 'field', 'narrow layers 1').length === 1);
check('a layer color of opacity 0 is fine: it leaves the layer out on that surface', poisoned((g) => { g.smoke.recipes.react.colors[0].opacity = 0; }, 'recipe react').length === 0);
check('a layer color with an opacity above 1 fires', poisoned((g) => { g.smoke.recipes.react.colors[0].opacity = 1.2; }, 'recipe react', 'colors 1').length === 1);
check('a layer color with a negative opacity fires', poisoned((g) => { g.smoke.recipes.react.colors[0].opacity = -0.1; }, 'recipe react', 'colors 1').length === 1);
check('a three-digit layer color fires: Smoke reads six digits only', poisoned((g) => { g.smoke.recipes.react.colors[0].color = '#80f'; }, 'recipe react', 'colors 1', '#rrggbb').length === 1);
check('an rgb() layer color fires', poisoned((g) => { g.smoke.recipes.react.colors[0].color = 'rgb(128,64,255)'; }, 'recipe react', 'colors 1', '#rrggbb').length === 1);
check('an eight-digit layer color fires', poisoned((g) => { g.smoke.recipes.react.colors[0].color = '#8040ff80'; }, 'recipe react', 'colors 1').length === 1);
check('a narrow layer color with a bad shape is named as narrow', poisoned((g) => { g.smoke.recipes.hud.narrowColors[0].color = 'red'; }, 'recipe hud', 'narrowColors 1').length === 1);
/* A null where an object belongs is a named fault, never a crash further down. */
const crashes = (poison) => { try { poison(); return false; } catch { return true; } };
check('a null field layer fires, naming the layer, and does not crash', !crashes(() => poisoned((g) => { g.smoke.field.layers[1] = null; })) && poisoned((g) => { g.smoke.field.layers[1] = null; }, 'field', 'layers 2', 'not an object').length === 1);
check('a null narrow field layer fires, naming the layer', !crashes(() => poisoned((g) => { g.smoke.field.narrow[0] = null; })) && poisoned((g) => { g.smoke.field.narrow[0] = null; }, 'field', 'narrow layers 1', 'not an object').length === 1);
check('a null recipe color fires, naming the recipe and the color', !crashes(() => poisoned((g) => { g.smoke.recipes.react.colors[1] = null; })) && poisoned((g) => { g.smoke.recipes.react.colors[1] = null; }, 'recipe react', 'colors 2', 'not an object').length === 1);
check('a null narrow color fires, naming the recipe and the color', !crashes(() => poisoned((g) => { g.smoke.recipes.hud.narrowColors[2] = null; })) && poisoned((g) => { g.smoke.recipes.hud.narrowColors[2] = null; }, 'recipe hud', 'narrowColors 3', 'not an object').length === 1);
check('a null recipe fires, naming the recipe', !crashes(() => poisoned((g) => { g.smoke.recipes.cards = null; })) && poisoned((g) => { g.smoke.recipes.cards = null; }, 'recipe cards', 'not an object').length === 1);
check('a null recipe does not crash the ceilings or the worsts', !crashes(() => { const g = fresh(); g.smoke.recipes.cards = null; glassCeilings(g); recipeWorsts(g); }));
check('field layers that are not an array fire, and do not crash', !crashes(() => poisoned((g) => { g.smoke.field.layers = { 0: {} }; })) && poisoned((g) => { g.smoke.field.layers = { 0: {} }; }, 'field', 'no layers').length === 1);
check('a font with no family fires', poisoned((g) => { delete g.fonts[0].family; }, 'font fonts/Anton-Regular.woff2', 'needs a family').length === 1);
check('a font with no file fires', poisoned((g) => { delete g.fonts[0].file; }, 'font (no file)', 'needs a family').length === 1);
check('a font with no weight fires', poisoned((g) => { delete g.fonts[0].weight; }, 'font fonts/Anton-Regular.woff2', 'needs a family').length === 1);
check('a font with a style that is neither normal nor italic fires', poisoned((g) => { g.fonts[0].style = 'oblique'; }, 'font fonts/Anton-Regular.woff2', 'needs a family').length === 1);
check('a font with an ink ratio above 1 fires', poisoned((g) => { g.fonts[0].ink = 1.2; }, 'font fonts/Anton-Regular.woff2', 'ink ratio').length === 1);
check('a size of 0px fires', poisoned((g) => { g.type.body.px = 0; }, 'type body', 'not a size').length === 1);

/* The type roles, the weights, the leadings and the spacing (the glass scales plan, Task 2). */
{
  const roleless = poisoned((g) => { delete g.type.read; }, 'type', 'read');
  check('a type with a role missing fires, naming the role', roleless.length === 1 && roleless[0].why.includes('missing'), text(roleless));
  const eleven = poisoned((g) => { g.type.extra = { ...g.type.body }; }, 'type', 'extra');
  check('a type with an eleventh role fires, naming it', eleven.length === 1 && eleven[0].why.includes('not one of the ten'), text(eleven));
  const low = poisoned((g) => { g.type.body.px = 17; }, 'type body', '17px');
  check('a body-face role at 17px fires: under the ink floor', low.length === 1 && low[0].why.includes('15.3') && low[0].why.includes('18'), text(low));
  const phone = poisoned((g) => { g.type.body.phone = 15; }, 'type body', '15px');
  check('a phone size of 15 fires: under the phone floor', phone.length === 1 && phone[0].why.includes('16'), text(phone));
  const leading = poisoned((g) => { g.type.lead.leading = 'airy'; }, 'type lead', 'airy');
  check('a leading no list has fires, naming it', leading.length === 1 && leading[0].why.includes('leadings'), text(leading));
  const notList = poisoned((g) => { g.leadings = 'abc'; }, 'leadings');
  check('a leadings that is not an object faults by name, and does not crash', !crashes(() => poisoned((g) => { g.leadings = 'abc'; })) && notList.length >= 1 && notList[0].why.includes('not an object'), text(notList));
  const padless = poisoned((g) => { g.controls.m.pad = 'xl2'; }, 'controls', 'xl2');
  check('a control pad that is no key of space fires, naming it', padless.length === 1 && padless[0].why.includes('space'), text(padless));
  const phonePad = poisoned((g) => { g.controls.phone.s.pad = 'xl2'; }, 'controls', 'xl2');
  check('a phone control pad that is no key of space fires', phonePad.length === 1, text(phonePad));
  const gapless = poisoned((g) => { g.controls.gap = 'xl2'; }, 'controls', 'xl2');
  check('a control gap that is no key of space fires', gapless.length === 1, text(gapless));
  const spaced = poisoned((g) => { g.controls.spacing = 'nope'; }, 'controls', 'nope');
  check('a control spacing that is no key of trackings fires', spaced.length === 1 && spaced[0].why.includes('trackings'), text(spaced));
  const sized = poisoned((g) => { g.controls.m.size = 'nonesuch'; }, 'controls', 'nonesuch');
  check('a control size that is no type role fires', sized.length === 1 && sized[0].why.includes('type'), text(sized));
  const weight = poisoned((g) => { g.weights.heavy = 900; }, 'weights', 'heavy');
  check('a weight no face has fires, naming it', weight.length === 1 && weight[0].why.includes('900'), text(weight));
  const order = poisoned((g) => { g.space.m = 10; }, 'space', 'm');
  check('a space list out of order fires, naming the step', order.length === 1 && order[0].why.includes('larger'), text(order));
  const whole = poisoned((g) => { g.space.s = 12.5; }, 'space', 's');
  check('a space step that is not a whole number of pixels fires', whole.length === 1 && whole[0].why.includes('whole'), text(whole));
}
/* The strengths and the lines (the glass screens plan, Task 1): the five strengths a color is mixed at and the four line weights, each rising. */
{
  const none = poisoned((g) => { delete g.strengths; }, 'strengths');
  check('a glass with no strengths fires, naming them', none.length >= 1 && none[0].why.includes('required'), text(none));
  const zero = poisoned((g) => { g.strengths.faint = 0; }, 'strengths faint');
  check('a strength of 0 fires: above 0 and under 100', zero.length === 1 && zero[0].why.includes('above 0'), text(zero));
  const over = poisoned((g) => { g.strengths.dense = 120; }, 'strengths dense');
  check('a strength of 120 fires: above 0 and under 100', over.length >= 1 && over[0].why.includes('under 100'), text(over));
  const unordered = poisoned((g) => { g.strengths.mid = 10; }, 'strengths mid');
  check('strengths out of order fire, naming the step', unordered.length === 1 && unordered[0].why.includes('rise'), text(unordered));
  const missing = poisoned((g) => { delete g.strengths.soft; }, 'strengths soft');
  check('a strength missing fires, naming it', missing.length === 1 && missing[0].why.includes('missing'), text(missing));
  const nolines = poisoned((g) => { delete g.lines; }, 'lines');
  check('a glass with no lines fires, naming them', nolines.length >= 1 && nolines[0].why.includes('required'), text(nolines));
  const gone = poisoned((g) => { delete g.lines.mark; }, 'lines mark');
  check('a line step missing fires, naming it', gone.length === 1 && gone[0].why.includes('missing'), text(gone));
  const wide = poisoned((g) => { g.lines.frame = 0.5; }, 'lines frame');
  check('a line that is not whole pixels fires', wide.length >= 1 && wide[0].why.includes('whole'), text(wide));
  const flat = poisoned((g) => { g.lines.side = 3; }, 'lines side');
  check('lines out of order fire, naming the step', flat.length === 1 && flat[0].why.includes('rise'), text(flat));
  const extra = poisoned((g) => { g.strengths.thin = 90; }, 'strengths thin');
  check('a sixth strength fires: the five are the list', extra.length === 1 && extra[0].why.includes('not one of'), text(extra));
}

/* The motion's pace (the glass entrances plan, Task 3): a finite number above 0, or the theme is refused. */
{
  for (const [label, bad] of [['0', 0], ['a negative', -1], ['NaN', Number.NaN], ['Infinity', Infinity], ['a string', '2']]) {
    const f = poisoned((g) => { g.motion = { snappy: { pace: bad } }; }, 'motion snappy pace');
    check(`a pace of ${label} fires, naming it`, f.length === 1 && f[0].why.includes('finite number above 0'), text(f));
  }
  const ok = poisoned((g) => { g.motion = { smooth: { pace: 1.5 }, snappy: { pace: 0.25 } }; }, 'motion');
  check('a finite pace above 0 passes', ok.length === 0, text(ok));
}

/* A lit Salty fill the Salty ink falls under 4.5:1 on fires, as the neon's does; the high key asks 7:1. */
{
  const dark = poisoned((g) => { g.keys.standard['--kb-glass-lit-salty-hi'].value = '#6b1a3a'; }, 'ink --kb-glass-ink-salty', '--kb-glass-lit-salty-hi');
  check('a lit Salty fill under 4.5:1 for its ink fires, naming the ink, the fill and the ratio', dark.length === 1 && /needs 4\.5/.test(dark[0].why), text(dark));
  const gold = poisoned((g) => { g.keys.standard['--kb-glass-lit-ready-hi'].value = '#4a3a05'; }, 'ink --kb-glass-ink-ready', '--kb-glass-lit-ready-hi');
  check('a lit gold fill under 4.5:1 for its ink fires', gold.length === 1, text(gold));
  const names = ['salty', 'ready'].every((n) => ['standard', 'high'].every((k) => { const on = real.keys[k][`--kb-glass-ink-${n}`].on; return on.includes(`--kb-glass-${n}`) && on.includes(`--kb-glass-lit-${n}-hi`) && on.length === 2; })) && ['standard', 'high'].every((k) => { const on = real.keys[k]['--kb-glass-ink-neon'].on; return on.includes('--kb-glass-lit-hi') && !on.some((o) => o.endsWith('-lo')); });
  check('the real glass holds each ink on its tone\'s rest color and its lit-high color, in both keys, and on no lit-low (the flat controls plan, Task 5)', names);
  /* A token that left (the lit-low fills) still named by an ink fires: the list is closed. */
  const left = poisoned((g) => { g.keys.standard['--kb-glass-ink-neon'].on.push('--kb-glass-lit-lo'); }, '--kb-glass-ink-neon', 'not in the key');
  check('an ink set on a lit-low fill, a token that left, fires: not in the key', left.length === 1, text(left));
}
check('a token whose value is not a color fires', poisoned((g) => { g.keys.standard['--kb-glass-text'].value = 'white'; }, '--kb-glass-text', 'not a color').length > 0);
check('a class with no fill fires', poisoned((g) => { delete g.classes.face.fill; }, 'class face', 'needs a fill').length === 1);

/* The per-recipe calm: its own, else the theme's. */
{
  const thinner = fresh();
  thinner.smoke.recipes.page.calm = 0.3;
  const f = named(glassFaults(thinner), 'recipe page');
  check('a recipe\'s own thinner calm is the one it is read at', f.length > 0 && f.every((x) => x.why.includes('calmed')), text(f));
  const thicker = fresh();
  thicker.smoke.recipes.page.calm = 0.99;
  check('a recipe\'s own thicker calm lowers its calmed worst below the theme\'s', recipeWorsts(thicker).page.calmed.luminance < recipeWorsts(fresh()).page.calmed.luminance);
  check('and leaves the other recipes at the theme\'s calm', recipeWorsts(thicker).hud.calmed.luminance === recipeWorsts(fresh()).hud.calmed.luminance);
  check('the calm a recipe is read at is the one the screen draws on its surface (calmOf, engine/ui/glass/calm.test.tsx)', calmOf(thicker, thicker.smoke.recipes.page) === 0.99 && calmOf(real, real.smoke.recipes.page) === real.calm.opacity);
}
/*
 * A recipe's own calm is drawn on its surface as the calm's opacity, so it is held to what the
 * theme's is: one above 1 would read its calmed worst as the bare ground (every body token passes
 * over any smoke) while the screen draws a backing no thicker than a full one; 0 or less, or a
 * calm that is not a number, has no backing the screen can draw.
 */
check('a recipe calm above 1 fires, though it would read every calmed pixel as the ground', poisoned((g) => { g.smoke.recipes.react.calm = 1.5; }, 'recipe react', 'own calm').length === 1);
check('a recipe calm of 0 fires', poisoned((g) => { g.smoke.recipes.react.calm = 0; }, 'recipe react', 'own calm').length === 1);
check('a negative recipe calm fires', poisoned((g) => { g.smoke.recipes.react.calm = -0.2; }, 'recipe react', 'own calm').length === 1);
check('a recipe calm that is not a number fires', poisoned((g) => { g.smoke.recipes.react.calm = '0.9'; }, 'recipe react', 'own calm').length === 1);

/** A class large text list that draws it on `surface` alone, as `draw`. */
const only = (surface, draw) => Object.fromEntries(SURFACES.map((s) => [s, s === surface ? draw : 'none']));

/* The narrow layers' calmed worst, in the ceilings and in the class check. */
{
  const hud = glassCeilings(real).surfaces.hud;
  const w = recipeWorsts(real).hud.narrow;
  check('the ceilings carry the narrow layers\' worst and calmed worst', near(hud.narrowWorst, w.full.luminance, 0.0001) && near(hud.narrowCalmedWorst, w.calmed.luminance, 0.0001) && hud.narrowCalmedWorst < hud.narrowWorst, JSON.stringify(hud));
  check('a surface whose recipe has no narrow layers carries none', glassCeilings(real).surfaces.react.narrowWorst === undefined && glassCeilings(real).surfaces.react.narrowCalmedWorst === undefined);
  /* The hud draws no class large text in the engine's list, so each of these reads it under a list that says it does. */
  const g = fresh();
  g.smoke.recipes.hud.calm = 0.001;
  for (const l of g.smoke.recipes.hud.colors) l.color = '#000000';
  g.smoke.recipes.hud.narrowColors[0].color = '#ffffff';
  g.smoke.recipes.hud.narrowColors[0].opacity = 1;
  const f = named(glassFaults(g, only('hud', 'calmed')), 'class ', 'surface hud');
  check('a class\'s large text on only the narrow layers\' calmed worst fires on a calmed surface, naming them', f.length === Object.keys(g.classes).length && f.every((x) => x.why.includes('narrow calmed worst') && x.why.includes('recipe hud')), text(f).slice(0, 500));
  const n = fresh();
  for (const l of n.smoke.recipes.hud.colors) l.color = '#000000';
  const nf = named(glassFaults(n, only('hud', 'full')), 'class ', 'surface hud');
  check('a class\'s large text on only the narrow layers\' full worst fires on a full surface, naming them', nf.length === Object.keys(n.classes).length && nf.every((x) => x.why.includes('narrow full worst')), text(nf).slice(0, 500));
}

/*
 * Class large text, per screen (the glass plan, section 6, amended 2026-10-30: the owner's answer
 * "Per screen + 9% lift"). The engine says, for every surface, whether a class's large text is
 * drawn there on the full smoke, in a calm, or not at all (classLargeText, engine/ui/glass/apply.ts);
 * the guard reads each class against that and writes a class ceiling only where it is drawn.
 */
{
  const list = CLASS_LARGE?.entries ?? {};
  /* A list's names are its own, never an object's inherited ones. */
  const inherited = readClassLarge("export const classLargeText = { toString: 'none' };");
  check('a name an object inherits is read as the list\'s own name once, not as named twice', inherited?.unreadable.length === 0, JSON.stringify(inherited));
  check('a surface an object inherits a name for is still left out when the list does not name it',
    classLargeFaults({ entries: {}, unreadable: [] }, ['constructor']).some((x) => x.why.startsWith('leaves out')));
  check('the engine\'s class large list is read from engine/ui/glass/apply.ts: every surface, each full, calmed or none',
    CLASS_LARGE !== null && SURFACES.every((s) => ['full', 'calmed', 'none'].includes(list[s])) && Object.keys(list).length === SURFACES.length && CLASS_LARGE.unreadable.length === 0,
    JSON.stringify(CLASS_LARGE));
  check('the engine\'s own list is clean', classLargeFaults(CLASS_LARGE).length === 0, text(classLargeFaults(CLASS_LARGE)));
  /* The boards' reading, the amendment's: turn and react on the full smoke, settlement in a calm, and none drawn anywhere else. */
  const boards = { turn: 'full', react: 'full', settlement: 'calmed' };
  check('the engine\'s list is the boards\': turn and react on the full smoke, the settlement in a calm, none elsewhere',
    SURFACES.every((s) => CLASS_LARGE?.entries[s] === (boards[s] ?? 'none')), JSON.stringify(CLASS_LARGE?.entries));

  /* Heel's large text back at #ff8a96: 2.80:1 on the turn recipe's full worst. */
  const heel = fresh();
  heel.classes.heel.large = '#ff8a96';
  const hf = named(glassFaults(heel), 'class heel', 'surface turn', 'recipe turn', '#ff8a96', 'full worst', '2.80', 'needs 3:1');
  check('Heel\'s large text back at #ff8a96 fires on turn, read against the full smoke, at 2.80:1', hf.length === 1, text(glassFaults(heel)).slice(0, 600));
  check('and only on the surfaces that draw it on the full smoke', named(glassFaults(heel), 'class heel').every((f) => list[f.why.match(/surface (\w+)/)?.[1]] === 'full'), text(glassFaults(heel)));
  check('Heel\'s large text at #ff959f meets 3:1 on the turn recipe\'s full worst', contrastRatio('#ff959f', recipeWorsts(fresh()).turn.full.rgb) >= 3 && contrastRatio('#ff8a96', recipeWorsts(fresh()).turn.full.rgb) < 3);

  /* The list: every surface, no other, each a draw the guard knows. */
  const { turn: _turn, ...withoutTurn } = /** @type {Record<string, string>} */ (list);
  const missing = { entries: withoutTurn, unreadable: [] };
  check('a list that leaves out a surface is refused, naming it', classLargeFaults(missing).some((f) => f.where.includes('turn') && /leaves out/.test(f.why)), text(classLargeFaults(missing)));
  const unknown = { entries: { ...list, lobby: 'full' }, unreadable: [] };
  check('a list that names a surface the engine does not list is refused', classLargeFaults(unknown).some((f) => f.where.includes('lobby') && /not one the engine lists/.test(f.why)), text(classLargeFaults(unknown)));
  const odd = { entries: { ...list, turn: 'sometimes' }, unreadable: [] };
  check('a list that gives a surface a draw other than full, calmed or none is refused', classLargeFaults(odd).some((f) => f.where.includes('turn') && f.why.includes('sometimes')), text(classLargeFaults(odd)));
  check('no list at all is refused', classLargeFaults(null).length === 1, text(classLargeFaults(null)));

  /* The reader: the const from the source, through `as const` and `satisfies`, and nothing it cannot read. */
  const src = (body) => `import type { GlassSurface } from '../types.ts';\nexport const classLargeText = ${body};\n`;
  const read = readClassLarge(src(`{ turn: 'full', 'react': 'full', settlement: 'calmed' } as const satisfies Partial<Record<GlassSurface, string>>`));
  check('the reader reads a list through as const and satisfies, and quoted names', JSON.stringify(read?.entries) === '{"turn":"full","react":"full","settlement":"calmed"}', JSON.stringify(read));
  check('a source without the list reads as none', readClassLarge('export const somethingElse = {};\n') === null);
  const spread = readClassLarge(src(`{ ...other, turn: 'full' }`));
  check('a spread in the list is unreadable, and refused', spread?.unreadable.length === 1 && classLargeFaults(spread).some((f) => /cannot read/.test(f.why)), JSON.stringify(spread));
  const computed = readClassLarge(src(`{ turn: draw }`));
  check('a value that is not a string literal is unreadable, and refused', computed?.unreadable.length === 1 && classLargeFaults(computed).some((f) => /cannot read/.test(f.why)), JSON.stringify(computed));

  /* A calmed surface is read against the calmed worst, a full one against the full worst. #ff959f on the page recipe: 1.79:1 full, 8.03:1 calmed. */
  const g = fresh();
  check('a color that passes calmed but fails full: #ff959f on the page recipe', contrastRatio('#ff959f', recipeWorsts(fresh()).page.full.rgb) < 3 && contrastRatio('#ff959f', recipeWorsts(fresh()).page.calmed.rgb) >= 3);
  check('it passes on a calmed surface that uses the recipe', named(glassFaults(g, only('log', 'calmed')), 'class heel').length === 0, text(named(glassFaults(g, only('log', 'calmed')), 'class heel')));
  const onFull = named(glassFaults(g, only('log', 'full')), 'class heel', 'surface log', 'recipe page', 'full worst');
  check('and fails on a full surface that uses it', onFull.length === 1 && onFull[0].why.includes('1.79'), text(glassFaults(g, only('log', 'full'))));
  check('a none surface reads nothing, on a recipe whose full worst its class colors fail', glassFaults(g, only('log', 'none')).length === 0);
  const all = fresh();
  all.smoke.recipes.settlement.calmAll = true;
  check('a full surface on a calmAll recipe is read calmed, as a large token is', named(glassFaults(all, only('settlement', 'full')), 'class ').length === 0, text(glassFaults(all, only('settlement', 'full'))));
  check('and without calmAll the same full surface fails its class colors', named(glassFaults(g, only('settlement', 'full')), 'class ').length > 0);

  /* The ceilings: a class ceiling per class where the list draws it, none where it does not. */
  const c = glassCeilings(real);
  const ceilingOf = (hex) => (luminance(hex) + 0.05) / 3 - 0.05;
  check('a surface that draws class large text carries each class\'s ceiling, at 3:1', near(c.surfaces.turn?.classes?.heel?.large, ceilingOf('#ff959f'), 0.0001) && Object.keys(c.surfaces.turn?.classes ?? {}).join() === Object.keys(real.classes).join(), JSON.stringify(c.surfaces.turn?.classes));
  check('and says how it is drawn there', c.surfaces.turn?.classLarge === 'full' && c.surfaces.settlement?.classLarge === 'calmed', JSON.stringify([c.surfaces.turn?.classLarge, c.surfaces.settlement?.classLarge]));
  const none = SURFACES.filter((s) => list[s] === 'none');
  check('a none surface carries no class ceiling, so Part 2\'s measurement has none to pass class large text on', none.length > 0 && none.every((s) => c.surfaces[s].classes === undefined && c.surfaces[s].classLarge === undefined), JSON.stringify(none.map((s) => [s, c.surfaces[s].classes])));
  const off = glassCeilings(real, only('log', 'none'));
  check('a surface the list turns to none loses its class ceiling', off.surfaces.turn.classes === undefined && off.surfaces.turn.tokens !== undefined, JSON.stringify(off.surfaces.turn));
}

/* The thresholds, each pinned from both sides. */
{
  const bgs = calmedBackgrounds();
  const passing = grayFor(bgs, 3.4);
  const failing = grayFor(bgs, 2.7);
  const token = (value) => ({ value, tags: ['waiting'] });
  const add = (g, v) => { g.keys.standard['--kb-glass-wait'] = token(hexOf(v)); g.keys.high['--kb-glass-wait'] = token('#ffffff'); };
  const gpass = fresh();
  add(gpass, passing);
  check(`a waiting token at ${minRatio(grayAt(passing), bgs).toFixed(2)}:1 passes: waiting asks 3:1, not 4.5`, named(glassFaults(gpass), '--kb-glass-wait').length === 0, text(named(glassFaults(gpass), '--kb-glass-wait')));
  const gfail = fresh();
  add(gfail, failing);
  check(`a waiting token at ${minRatio(grayAt(failing), bgs).toFixed(2)}:1 fires: it is under 3:1`, named(glassFaults(gfail), '--kb-glass-wait', 'waiting', 'needs 3:1').length > 0);

  /* A high-key ink between 4.5 and 7 on its fill fires: the high key asks 7:1 of an ink. */
  const fill = [0x19, 0xe3, 0xff];
  let ink = 0;
  for (let v = 0; v < 256; v++) if (Math.abs(contrastRatio(grayAt(v), fill) - 5.5) < Math.abs(contrastRatio(grayAt(ink), fill) - 5.5)) ink = v;
  const g = fresh();
  g.keys.high['--kb-glass-ink-neon'].value = hexOf(ink);
  const f = named(glassFaults(g), '--kb-glass-ink-neon', 'high key', 'needs 7:1');
  check(`a high-key ink at ${contrastRatio(grayAt(ink), fill).toFixed(2)}:1 on cyan fires: the high key asks 7:1`, f.length > 0 && contrastRatio(grayAt(ink), fill) >= 4.5, text(glassFaults(g)).slice(0, 300));
  const s = fresh();
  s.keys.standard['--kb-glass-ink-neon'].value = hexOf(ink);
  /* The ink is held on the lit fills too (the glass look plan, Task 3), the darker of which this middling ink does not clear; the cyan it was chosen on is the one read. */
  check('the same ink in the standard key passes on the cyan: it asks 4.5:1', named(glassFaults(s), '--kb-glass-ink-neon', 'on --kb-glass-neon ').length === 0 && named(glassFaults(s), '--kb-glass-ink-neon', 'on --kb-glass-sweet ').length === 0);
  check('and the ink is held on the lit-high fill: an ink that is too pale for it fires, naming it', (() => {
    const lit = fresh();
    lit.keys.standard['--kb-glass-ink-neon'].value = '#1a8aa0';
    const r = glassFaults(lit);
    return named(r, '--kb-glass-ink-neon', 'on --kb-glass-lit-hi').length > 0;
  })(), text(glassFaults(s)).slice(0, 300));
}


/*
 * Overlay sheets (the onboarding follow-ups design, section 3; the glass screens plan, Task 6): the spotlight's panel is a solid pane
 * (`--kb-glass-pane-solid`, no filter) and, outside the panel, a scrim of the ground at a strength step over whatever page is behind, which can
 * be white. The scrim's share is the step's value in glass.json's `strengths`, read by name from the sheet. The worst pixel under the panel's text
 * is the pane's face at its alpha over the scrim over white, with the pane's light at full strength over it; the panel's frame is the pane's edge
 * (#1652), so the face is held to stand apart from the scrim at a decorative floor instead. Colors are rounded to bytes at each composite, as the browser draws them.
 */
{
  const tipsCss = fs.readFileSync(new URL('../engine/ui/tips/tips.css', import.meta.url), 'utf8');
  const reading = OVERLAY_READINGS.tips;
  const at = (step) => ({ tips: { step } });
  const faultsOf = (glass, scrims = at(reading?.step)) => glassFaults(glass, undefined, scrims);

  check('the engine lists the tips overlay, and the guard has a rule for it', JSON.stringify(OVERLAYS) === '["tips"]' && OVERLAY_RULES.tips !== undefined, JSON.stringify(OVERLAYS));
  check('the scrim is read from tips.css as the step dense, 80% in glass.json\'s strengths', reading?.step === 'dense' && real.strengths.dense === 80, JSON.stringify(reading));
  check('the panel is a pane of the glass\'s own recipe, and nothing reads a border: the frame is the pane\'s edge (#1652)', OVERLAY_RULES.tips.pane === 'pane' && !('face' in OVERLAY_RULES.tips) && !('light' in OVERLAY_RULES.tips) && !('border' in OVERLAY_RULES.tips), JSON.stringify(OVERLAY_RULES.tips));
  check('readScrim reads the .kb-tips-dim rule\'s strength step and takes its value from the strengths', readScrim(tipsCss, '.kb-tips-dim', real.strengths) === 80);
  check('readScrim finds no rule when the class is renamed', readScrim(tipsCss.replace('.kb-tips-dim {', '.kb-tips-veil {'), '.kb-tips-dim', real.strengths) === null);
  check('readScrim finds none when the rule no longer mixes the ground', readScrim(tipsCss.replace('var(--kb-glass-ground) var(--kb-glass-strength-dense)', 'black var(--kb-glass-strength-dense)'), '.kb-tips-dim', real.strengths) === null);
  /* The poison the plan names: a scrim at a literal 72% is refused, not read as 72. */
  const literal = tipsCss.replace('var(--kb-glass-ground) var(--kb-glass-strength-dense)', 'var(--kb-glass-ground) 72%');
  check('a scrim at a literal 72% is not read', readScrim(literal, '.kb-tips-dim', real.strengths) === null, String(readScrim(literal, '.kb-tips-dim', real.strengths)));
  check('a scrim at a literal 72% fails the guard, naming the sheet', overlayReadFaults({ tips: readOverlay(literal, OVERLAY_RULES.tips) }).some((f) => /overlay tips/.test(f.where) && /strength/.test(f.why)), text(overlayReadFaults({ tips: readOverlay(literal, OVERLAY_RULES.tips) })));
  check('a scrim written in a var() that is no strength step is not read', readScrim(tipsCss.replace('var(--kb-glass-strength-dense)', 'var(--kb-scrim)'), '.kb-tips-dim', real.strengths) === null);
  const thick = tipsCss.replace('var(--kb-glass-strength-dense)', 'var(--kb-glass-strength-thick)');
  check('a step the glass does not define is not read', readScrim(thick, '.kb-tips-dim', real.strengths) === null && readOverlay(thick, OVERLAY_RULES.tips).step === 'thick');
  check('a scrim in the sheet and a real reading pass the read check', overlayReadFaults(OVERLAY_READINGS).length === 0, text(overlayReadFaults(OVERLAY_READINGS)));
  check('a step the glass does not define fails the guard, naming it', named(faultsOf(real, at('thick')), 'overlay tips', 'thick').length >= 1, text(faultsOf(real, at('thick'))));

  /* Divided World's numbers, with their arithmetic. Standard key: ground #07050d = (7, 5, 13); the pane's face is the same at alpha 0.9, its light rgba(150, 205, 255, 0.11). */
  const w = overlayWorst(real, 'standard', 80, '--kb-glass-pane-solid', '--kb-glass-light');
  /* The scrim over white: 255 * 0.2 + ground * 0.8 = (56.6, 55, 61.4) -> (57, 55, 61). */
  check('the scrim over white is rgb(57,55,61)', JSON.stringify(w?.scrim) === '[57,55,61]', JSON.stringify(w?.scrim));
  /* The face over it: 0.9 * (7, 5, 13) + 0.1 * (57, 55, 61) = (12.0, 10.0, 17.8) -> (12, 10, 18), the fill the floor is judged on. */
  check('the face\'s fill over the scrim is rgb(12,10,18)', JSON.stringify(w?.fill) === '[12,10,18]', JSON.stringify(w?.fill));
  /* The light at full strength over the fill: 0.11 * (150, 205, 255) + 0.89 * (12, 10, 18) = (27.2, 31.5, 44.1) -> (27, 31, 44): the text's worst pixel. */
  check('the worst pixel under the text is the fill with the light at full strength, rgb(27,31,44)', JSON.stringify(w?.rgb) === '[27,31,44]', JSON.stringify(w?.rgb));
  check('the worst luminance is 0.0139', near(w?.luminance, 0.0139, 0.00005), String(w?.luminance));
  const high = overlayWorst(real, 'high', 80, '--kb-glass-pane-solid', '--kb-glass-light');
  check('under the high key the face is the opaque #07050d and its light is clear, so the worst is rgb(7,5,13)', JSON.stringify(high?.rgb) === '[7,5,13]', JSON.stringify(high?.rgb));
  const ratios = Object.fromEntries(['--kb-glass-text', '--kb-glass-text-hi', '--kb-glass-text-2', '--kb-glass-pale'].map((t) => [t, [contrastRatio(real.keys.standard[t].value, w.rgb), contrastRatio(real.keys.high[t].value, high.rgb)]]));
  /*
   * PINNED: contrast on the worst, standard / high, to two places, as (L_fg + 0.05) / (L_bg + 0.05) with the luminances to four places.
   * Standard, L_bg 0.0139 (rgb(27,31,44)): text #f1ecff 0.9091 / 0.0639 = 14.22; text-hi #ffffff 1.05 / 0.0639 = 16.42;
   * text-2 #e4def7 0.8045 / 0.0639 = 12.58; pale #c9f8ff 0.9177 / 0.0639 = 14.35.
   * High, L_bg 0.0018 (rgb(7,5,13), opaque): text #ffffff 20.26; text-hi 20.26; text-2 #f1ecff 17.54; pale 17.71.
   */
  const pin = { '--kb-glass-text': [14.22, 20.26], '--kb-glass-text-hi': [16.42, 20.26], '--kb-glass-text-2': [12.58, 17.54], '--kb-glass-pale': [14.35, 17.71] };
  for (const [t, [s2, h2]] of Object.entries(pin)) check(`${t} on the worst is ${s2}:1 standard and ${h2}:1 high`, near(ratios[t][0], s2, 0.006) && near(ratios[t][1], h2, 0.006), JSON.stringify(ratios[t]));
  /*
   * The face stands apart from the scrim (#1652, the owner's answer: the frame is the pane's edge, so the guard holds the face). It is a decorative floor of 1.5:1 on the face's own
   * fill, not a WCAG number: the light fades out by 360px and the lit face reads about 1.4:1, so the floor is about the fill. Standard: (12,10,18) 0.0034 against the scrim
   * (57,55,61) 0.0394: 0.0894 / 0.0534 = 1.67. High: the opaque (7,5,13) 0.0018: 0.0894 / 0.0518 = 1.72.
   */
  check('the face\'s fill stands 1.67:1 apart from the scrim in the standard key, over the 1.5 floor', near(contrastRatio(w.fill, w.scrim), 1.67, 0.006), String(contrastRatio(w.fill, w.scrim)));
  check('and 1.72:1 in the high key', near(contrastRatio(high.fill, high.scrim), 1.72, 0.006), String(contrastRatio(high.fill, high.scrim)));
  check('the lit face reads about 1.4:1 against the scrim, which is why the floor is judged on the fill', near(contrastRatio(w.rgb, w.scrim), 1.4, 0.006), String(contrastRatio(w.rgb, w.scrim)));
  check('the real glass passes the overlay rules', named(faultsOf(real), 'overlay').length === 0, text(named(faultsOf(real), 'overlay')));

  /* The poisons, each red before the guard read the pane. */
  /* The floor: a face weakened to alpha 0.5 reads (32,30,37) against the scrim (57,55,61), 1.40:1, under 1.5. The old guard, which read no floor, passed it. */
  const weakFace = fresh();
  weakFace.keys.standard['--kb-glass-pane-solid'].value = 'rgba(7, 5, 13, 0.5)';
  const weakFaults = named(faultsOf(weakFace), 'overlay tips', 'standard key', 'stand');
  check('a face weakened to alpha 0.5 falls under the 1.5:1 floor against the scrim, and says it is not a WCAG number', weakFaults.length === 1 && /1\.5:1/.test(weakFaults[0].why) && /not a WCAG/.test(weakFaults[0].why), text(weakFaults));
  /* A scrim at the step dense made 99%: it is the ground itself over white, (9,8,15), and the face (7,5,13) disappears into it. */
  const darkScrim = fresh();
  darkScrim.strengths = { faint: 1, soft: 2, mid: 3, strong: 4, dense: 99 };
  check('a scrim as dark as the face fails the floor', named(faultsOf(darkScrim), 'overlay tips', 'stand').length >= 1, text(faultsOf(darkScrim)));
  /* A thin scrim lightens the page behind the panel, and the dark face stands further apart from it: no fault. */
  check('a scrim at the step faint is no fault of the floor', named(faultsOf(real, at('faint')), 'overlay tips', 'stand').length === 0, text(faultsOf(real, at('faint'))));
  /* A translucent text token reads well as its opaque color and fails composited over the worst pixel: #e4def7 at alpha 0.3 over (27,31,44) is (87,88,105), 2.35:1. The old guard read the color whole and passed it. */
  const ghost = fresh();
  ghost.keys.standard['--kb-glass-text-2'].value = 'rgba(228, 222, 247, 0.3)';
  const ghostFaults = named(faultsOf(ghost), 'overlay tips', '--kb-glass-text-2', 'standard key');
  check('a translucent text token is read composited, and fails at 2.35:1', ghostFaults.length === 1 && /needs 4\.5:1/.test(ghostFaults[0].why), text(ghostFaults));
  /* The pane's light at full strength is part of the worst pixel: a light of white at alpha 0.5 puts (135,143,150) under the text, which text-2 cannot stand on at 4.5:1; the face alone (12,10,18) would pass. */
  const bright = fresh();
  bright.keys.standard['--kb-glass-light'].value = 'rgba(255, 255, 255, 0.5)';
  check('a bright light fails the text it would sit under, which the face alone would pass', named(faultsOf(bright), 'overlay tips', '--kb-glass-text-2', 'standard key').length === 1 && overlayWorst(bright, 'standard', 80, '--kb-glass-pane-solid').luminance < 0.01, text(faultsOf(bright)));
  /* A face with alpha 0.2 over a scrim at soft (14%): the worst is nearly the scrim, and text-2 falls under 4.5:1 on it. */
  const half = fresh();
  half.keys.standard['--kb-glass-pane-solid'].value = 'rgba(7, 5, 13, 0.2)';
  const halfFaults = named(faultsOf(half, at('soft')), 'overlay tips', '--kb-glass-text-2');
  check('a face at alpha 0.2 over a thin scrim fails --kb-glass-text-2 on the worst', halfFaults.length >= 1 && /standard key/.test(halfFaults[0].why) && /needs 4\.5:1/.test(halfFaults[0].why), text(halfFaults));
  check('the 0.2 face would pass over the real scrim: it is the thin scrim under it that makes the worst bright', overlayWorst(half, 'standard', 80, '--kb-glass-pane-solid').luminance < 0.05 && overlayWorst(half, 'standard', 14, '--kb-glass-pane-solid').luminance > 0.12, '');
  /* Under the high key the face is the ground, as contrast.css draws it (a pane is the opaque ground, no light), so the key's own pane-solid token and light are not read there. */
  const high7 = fresh();
  high7.keys.high['--kb-glass-ground'].value = 'rgba(9, 5, 18, 0.3)';
  check('under the high key a ground that is not opaque, over a thin scrim, fails text-2 at 7:1', named(faultsOf(high7, at('soft')), 'overlay tips', 'high key', '--kb-glass-text-2', 'needs 7:1').length >= 1, text(faultsOf(high7, at('soft'))));
  const highFace = fresh();
  highFace.keys.high['--kb-glass-pane-solid'].value = 'rgba(9, 5, 18, 0.3)';
  check('a weak pane-solid in the high key is not what is drawn there, and is no fault of the overlay', named(faultsOf(highFace, at('soft')), 'overlay tips', 'high key').length === 0, text(named(faultsOf(highFace, at('soft')), 'overlay tips')));
  const highLight = fresh();
  highLight.keys.high['--kb-glass-light'].value = 'rgba(255, 255, 255, 0.5)';
  check('a light in the high key is not drawn (contrast.css: no highlight), so it is no fault of the overlay', named(faultsOf(highLight), 'overlay tips', 'high key').length === 0, text(named(faultsOf(highLight), 'overlay tips')));
  /* The face and the light are the glass's solid pane recipe's, as paneOver reads them, not tokens the guard names. */
  const recipe = fresh();
  recipe.keys.standard['--kb-glass-test-solid'] = { value: 'rgba(7, 5, 13, 0.5)' };
  recipe.panes.pane.solid = '--kb-glass-test-solid';
  const recipeFaults = named(faultsOf(recipe), 'overlay tips', 'standard key', 'stand');
  check('a glass whose pane recipe names another solid token is read through it: its weak face falls under the floor', recipeFaults.length === 1 && /--kb-glass-test-solid/.test(recipeFaults[0].why), text(recipeFaults));
  const recipeLight = fresh();
  recipeLight.keys.standard['--kb-glass-test-light'] = { value: 'rgba(255, 255, 255, 0.5)' };
  recipeLight.panes.pane.light = '--kb-glass-test-light';
  check('and the light is the recipe\'s too: its bright light fails text-2', named(faultsOf(recipeLight), 'overlay tips', '--kb-glass-text-2', 'standard key').length === 1, text(faultsOf(recipeLight)));
  const noFace = fresh();
  delete noFace.keys.standard['--kb-glass-pane-solid'];
  check('a face token missing from the standard key is an error', named(faultsOf(noFace), 'overlay tips', '--kb-glass-pane-solid', 'standard key').length >= 1, text(faultsOf(noFace)));
  const noFace2 = fresh();
  noFace2.keys.standard['--kb-glass-pane-solid'].value = 'face';
  check('a face token that is not a color is an error', named(faultsOf(noFace2), 'overlay tips', '--kb-glass-pane-solid', 'standard key').length >= 1, text(faultsOf(noFace2)));
  const noGround = fresh();
  delete noGround.keys.high['--kb-glass-ground'];
  check('a ground token (the scrim\'s color) missing from a key is an error', named(faultsOf(noGround), 'overlay tips', '--kb-glass-ground', 'high key').length >= 1, text(faultsOf(noGround)));
  const noStrengths = fresh();
  delete noStrengths.strengths;
  check('a glass with no strengths cannot read the scrim, and says so once, under strengths', named(faultsOf(noStrengths), 'strengths').length >= 1 && named(faultsOf(noStrengths), 'overlay tips').length === 0, text(faultsOf(noStrengths)));

  check('a GlassOverlay with no rule in the guard is refused', overlayRuleFaults(['tips', 'toast'], OVERLAY_RULES).some((f) => /toast/.test(f.where) && /no rule/.test(f.why)), text(overlayRuleFaults(['tips', 'toast'], OVERLAY_RULES)));
  check('a rule for an overlay the engine does not list is refused', overlayRuleFaults([], OVERLAY_RULES).some((f) => /tips/.test(f.where) && /does not list/.test(f.why)), text(overlayRuleFaults([], OVERLAY_RULES)));
  check('the real overlays and rules agree', overlayRuleFaults(OVERLAYS, OVERLAY_RULES).length === 0);

  const c = overlayCeilings(real, OVERLAY_READINGS).tips;
  check('the ceilings carry the scrim, the worst luminance and each token\'s ceiling', c?.scrim === 80 && near(c.worst, w.luminance, 0.0001)
    && ['--kb-glass-text', '--kb-glass-text-hi', '--kb-glass-text-2', '--kb-glass-pale'].every((t) => near(c.tokens[t]?.body, (luminance(real.keys.standard[t].value) + 0.05) / 4.5 - 0.05, 0.0001)), JSON.stringify(c));
  check('the ceilings file for an instance has overlays.tips', glassCeilings(real).overlays?.tips?.scrim === 80);
}

/* ---- the card's two plates (engine/ui/cards/postcard.css) ---- */
{
  const cardCss = fs.readFileSync(new URL('../engine/ui/cards/postcard.css', import.meta.url), 'utf8');
  const plates = readPlates(cardCss);
  const faultsOfPlates = (g, readings = plates) => plateFaults(g, readings);
  const readFaults = (readings) => plateReadFaults(readings);

  check('the guard reads both plates from the real stylesheet', plates.name?.base === '--kb-glass-pane-solid' && plates.text?.base === '--kb-glass-pane-solid' && plates.name?.rules?.length === 1 && plates.text?.rules?.length === 1, JSON.stringify(plates));
  check('the real stylesheet\'s plates are readable', readFaults(plates).length === 0, text(readFaults(plates)));
  check('the real glass passes the plates, in every key', faultsOfPlates(real).length === 0, text(faultsOfPlates(real)));
  check('the real guard\'s own readings of the real stylesheet agree', JSON.stringify(PLATE_READINGS) === JSON.stringify(plates), JSON.stringify(PLATE_READINGS));

  /* The poison: a plate drawn in rgb(0 0 0 / 0.3) lets white art through to the text. Over white it is rgb(179,179,179). */
  const thinName = fresh();
  thinName.keys.standard['--kb-glass-pane-solid'].value = 'rgb(0 0 0 / 0.3)';
  const nameFaults = faultsOfPlates(thinName);
  check('a name plate drawn in rgb(0 0 0 / 0.3) fails 3:1, naming the plate, the token and the ratio', named(nameFaults, 'plate name', '--kb-glass-pane-solid', 'standard key', 'rgb(0 0 0 / 0.3)', '2.10:1', 'needs 3:1').length === 1, text(nameFaults));
  const thinText = fresh();
  thinText.keys.high['--kb-glass-pane-solid'].value = 'rgb(0 0 0 / 0.3)';
  const textFaults = faultsOfPlates(thinText);
  check('a text plate drawn in rgb(0 0 0 / 0.3) fails 4.5:1, naming the plate, the token and the ratio', named(textFaults, 'plate text', '--kb-glass-pane-solid', 'high key', 'rgb(0 0 0 / 0.3)', 'needs 4.5:1').length === 1, text(textFaults));
  check('both plates are drawn in the one solid pane fill, so a thin fill fails both of them, in the key it is thin in', named(nameFaults, 'plate text').length === 1 && named(textFaults, 'plate name').length === 1 && named(nameFaults, 'plate name', 'high key').length === 0, text(nameFaults) + text(textFaults));
  check('glassFaults carries the plate faults', named(glassFaults(thinName), 'plate name').length === 1, text(glassFaults(thinName)));
  /* The name is large type: a plate that holds 3:1 but not 4.5:1 passes as the name plate and fails as the text plate. */
  const middling = fresh();
  middling.keys.standard['--kb-glass-pane-solid'].value = 'rgb(110 110 110)';
  const mid = faultsOfPlates(middling);
  check('the name plate holds 3:1 where the text plate needs 4.5:1', named(mid, 'plate name').length === 0 && named(mid, 'plate text', 'needs 4.5:1').length === 1, text(mid));
  const noToken = fresh();
  delete noToken.keys.standard['--kb-glass-pane-solid'];
  check('a plate\'s token missing from a key is an error', named(faultsOfPlates(noToken), 'plate name', '--kb-glass-pane-solid', 'standard key').length === 1, text(faultsOfPlates(noToken)));

  /* A translucent text token passes as opaque and fails once it is composited over the plate: #ffffff at 0.4 on rgb(54,52,60)... */
  const ghost = fresh();
  ghost.keys.standard['--kb-glass-text-2'].value = 'rgba(255, 255, 255, 0.4)';
  const ghostFaults = faultsOfPlates(ghost);
  check('a translucent text token is composited over the plate before it is read', named(ghostFaults, 'plate text', '--kb-glass-text-2', 'standard key', 'needs 4.5:1').length === 1, text(ghostFaults));

  /* A later rule that overrides the plate's background is the plate's too. */
  const overridden = readPlates(cardCss + "\n.kb-postcard[data-size='slot'] .kb-postcard-plate { background: var(--kb-glass-thin); }\n.kb-postcard-plate[data-armed] { background: var(--kb-glass-field); }\n.kb-postcard-plate::before { background: red; }\n");
  check('an override of the plate\'s background, size-specific or a variant, is read; a pseudo-element\'s is not', overridden.name?.rules?.length === 3 && overridden.name.rules.every((r) => r.base !== null) && overridden.name?.base === '--kb-glass-pane-solid', JSON.stringify(overridden.name));
  const thinGlass = fresh();
  for (const k of ['standard', 'high']) thinGlass.keys[k]['--kb-glass-thin'] = { value: 'rgb(0 0 0 / 0.3)', tags: [] };
  const overFaults = faultsOfPlates(thinGlass, overridden);
  check('a size-specific override with a thin token fails the plate, naming the token and the rule', named(overFaults, 'plate name', '--kb-glass-thin', "[data-size='slot']", 'needs 3:1').length === 2, text(overFaults));
  const murky = readPlates(cardCss + "\n.kb-postcard[data-size='phone'] .kb-postcard-line { background: linear-gradient(red, blue); }\n");
  check('an override whose background is no single token is unreadable', named(readFaults(murky), 'plate text', 'single').length === 1 && named(readFaults(murky), 'plate name').length === 0, text(readFaults(murky)));

  /* Unreadable: the guard fails by name rather than passing over a rule it cannot find. */
  const lost = readPlates(cardCss.replace('.kb-postcard-plate {', '.kb-postcard-badge {'));
  check('a name plate rule missing from the stylesheet is unreadable', named(readFaults(lost), 'plate name', '.kb-postcard-plate', 'cannot find').length === 1 && named(readFaults(lost), 'plate text').length === 0, text(readFaults(lost)));
  const lineAt = cardCss.indexOf('.kb-postcard-line {');
  check('the real stylesheet\'s text plate rule is found to be edited', lineAt > 0);
  const gradient = readPlates(cardCss.slice(0, lineAt) + cardCss.slice(lineAt).replace('background: var(--kb-glass-pane-solid);', 'background: linear-gradient(var(--kb-glass-pane-solid), transparent);'));
  check('a text plate whose background is no longer a single token is unreadable', named(readFaults(gradient), 'plate text', 'cannot find').length === 1, text(readFaults(gradient)));
  check('no stylesheet at all is unreadable for both plates', readFaults(readPlates(null)).length === 2, text(readFaults(readPlates(null))));
}

/* ---- main(): the script itself, run against a scratch tree ---- */
{
  const here = path.dirname(fileURLToPath(import.meta.url));
  const repo = path.resolve(here, '..');
  // core.autocrlf off: a scratch repository has no .gitattributes, and Git for Windows would warn of CRLF on every add.
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8' });
  // Stage the scratch tree but never node_modules. Git on Linux stages the link as one entry; Git for Windows walks
  // into a junction as a directory, stages every file of node_modules, and its CRLF warnings overrun execFileSync's
  // output buffer.
  const stage = (dir) => git(dir, 'add', '-A', '-f', '--', '.', ':(exclude)node_modules');
  /** A scratch repository with the guard, the engine's types, and the given glass (null for none), staged. */
  const scratch = ({ glass, types = true, ceilings = null, apply = null, typesText = null, tipsCss = null, cardCss = null }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glass-contrast-'));
    git(dir, 'init', '-q');
    fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
    fs.copyFileSync(path.join(here, 'check-glass-contrast.mjs'), path.join(dir, 'tools', 'check-glass-contrast.mjs'));
    // A junction, not a directory symlink: Windows refuses a directory symlink (EPERM) without admin rights or
    // Developer Mode, and creates a junction for anyone. Node ignores the type everywhere else.
    fs.symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
    fs.mkdirSync(path.join(dir, 'engine', 'ui'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'engine', 'ui', 'types.ts'), types ? (typesText ?? fs.readFileSync(path.join(repo, 'engine', 'ui', 'types.ts'), 'utf8')) : 'export type Nothing = never;\n');
    fs.mkdirSync(path.join(dir, 'engine', 'ui', 'tips'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'engine', 'ui', 'tips', 'tips.css'), tipsCss ?? fs.readFileSync(path.join(repo, 'engine', 'ui', 'tips', 'tips.css'), 'utf8'));
    fs.mkdirSync(path.join(dir, 'engine', 'ui', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'engine', 'ui', 'cards', 'postcard.css'), cardCss ?? fs.readFileSync(path.join(repo, 'engine', 'ui', 'cards', 'postcard.css'), 'utf8'));
    fs.mkdirSync(path.join(dir, 'engine', 'ui', 'glass'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'engine', 'ui', 'glass', 'apply.ts'), apply ?? fs.readFileSync(path.join(repo, 'engine', 'ui', 'glass', 'apply.ts'), 'utf8'));
    if (glass) {
      fs.mkdirSync(path.join(dir, 'instances', 'x', 'ui'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'instances', 'x', 'ui', 'glass.json'), JSON.stringify(glass));
    }
    if (ceilings !== null) {
      fs.mkdirSync(path.join(dir, 'e2e'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'e2e', 'glass-ceilings.json'), ceilings);
    }
    stage(dir);
    return dir;
  };
  const run = (dir, ...args) => spawnSync('node', [path.join(dir, 'tools', 'check-glass-contrast.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  const dirs = [];
  const make = (o) => { const d = scratch(o); dirs.push(d); return d; };

  const none = run(make({ glass: null }));
  check('reading no glass.json refuses rather than passing', none.status === 1 && /refusing to report a pass on nothing/.test(none.stderr), none.stderr);
  const blind = run(make({ glass: real, types: false }));
  check('reading no engine surfaces refuses too', blind.status === 1 && /refusing to report a pass on nothing/.test(blind.stderr), blind.stderr);

  const realApply = fs.readFileSync(path.join(repo, 'engine', 'ui', 'glass', 'apply.ts'), 'utf8');
  const gap = realApply.replace(/^\s*turn: '(full|calmed|none)',.*\r?\n/m, ''); // \r?: `.` stops at the \r of a CRLF checkout
  check('the scratch list without turn differs from the real one', gap !== realApply);
  const short = run(make({ glass: real, apply: gap }));
  check('the script refuses an engine list that leaves out a surface', short.status === 1 && /class large text list/.test(short.stderr) && /turn/.test(short.stderr), short.stderr.slice(0, 400));
  const extra = run(make({ glass: real, apply: realApply.replace(/^(\s*)turn: /m, "$1lobby: 'full',\n$1turn: ") }));
  check('the script refuses an engine list that names an unknown surface', extra.status === 1 && /lobby/.test(extra.stderr), extra.stderr.slice(0, 400));
  const unread = run(make({ glass: real, apply: 'export const nothing = 1;\n' }));
  check('the script refuses when it cannot find the engine\'s list', unread.status === 1 && /class large text list/.test(unread.stderr), unread.stderr.slice(0, 400));


  const realTips = fs.readFileSync(path.join(repo, 'engine', 'ui', 'tips', 'tips.css'), 'utf8');
  const realTypes = fs.readFileSync(path.join(repo, 'engine', 'ui', 'types.ts'), 'utf8');
  const renamed = realTips.replace('.kb-tips-dim {', '.kb-tips-veil {');
  check('the scratch stylesheet with the scrim renamed differs from the real one', renamed !== realTips);
  const veiled = run(make({ glass: real, tipsCss: renamed }));
  check('the script refuses a tips.css whose scrim rule is renamed', veiled.status === 1 && /overlay tips/.test(veiled.stderr) && /\.kb-tips-dim/.test(veiled.stderr), veiled.stderr.slice(0, 400));
  const darker = fresh();
  darker.strengths = { faint: 1, soft: 2, mid: 3, strong: 4, dense: 99 };
  const lighter = run(make({ glass: darker }));
  check('the script refuses a glass whose scrim is as dark as the panel\'s face, naming the floor', lighter.status === 1 && /overlay tips/.test(lighter.stderr) && /stand/.test(lighter.stderr), lighter.stderr.slice(0, 400));
  const literal72 = run(make({ glass: real, tipsCss: realTips.replace('var(--kb-glass-ground) var(--kb-glass-strength-dense)', 'var(--kb-glass-ground) 72%') }));
  check('the script refuses a scrim written at a literal 72%, naming the scrim and the strength step', literal72.status === 1 && /overlay tips/.test(literal72.stderr) && /\.kb-tips-dim/.test(literal72.stderr) && /strength/.test(literal72.stderr), literal72.stderr.slice(0, 400));
  const typed = realTypes.replace("export type GlassOverlay = 'tips';", "export type GlassOverlay = 'tips' | 'toast';");
  check('the scratch types with a second overlay differ from the real ones', typed !== realTypes);
  const ruleless = run(make({ glass: real, typesText: typed }));
  check('the script refuses a GlassOverlay it has no rule for', ruleless.status === 1 && /toast/.test(ruleless.stderr) && /no rule/.test(ruleless.stderr), ruleless.stderr.slice(0, 400));

  const realCard = fs.readFileSync(path.join(repo, 'engine', 'ui', 'cards', 'postcard.css'), 'utf8');
  const noPlate = realCard.replace('.kb-postcard-plate {', '.kb-postcard-badge {');
  check('the scratch card stylesheet with the name plate renamed differs from the real one', noPlate !== realCard);
  const unplated = run(make({ glass: real, cardCss: noPlate }));
  check('the script refuses a postcard.css whose name plate rule is missing, naming the plate', unplated.status === 1 && /plate name/.test(unplated.stderr) && /cannot find/.test(unplated.stderr), unplated.stderr.slice(0, 400));
  const thinPlate = fresh();
  thinPlate.keys.standard['--kb-glass-pane-solid'].value = 'rgb(0 0 0 / 0.3)';
  const thin = run(make({ glass: thinPlate }));
  check('the script refuses a text plate drawn in rgb(0 0 0 / 0.3), naming the instance, the plate and the token', thin.status === 1 && /x: plate text/.test(thin.stderr) && /--kb-glass-pane-solid/.test(thin.stderr), thin.stderr.slice(0, 400));

  /*
   * A flake found in the build, and its cause (the glass screens plan, Task 11): the script wrote its faults with console.error and then called process.exit(1). Node writes to a pipe
   * asynchronously once the pipe's buffer (64 KB on Linux) is full, and process.exit drops what is still queued, so a reader that is slow to drain (a loaded machine) saw the list cut
   * short, and a long list (the solid pane fill thinned, which every pane's face and both plates read) lost its last faults, the plates'. The reader here is slow on purpose: it takes
   * nothing for a second and a half. The script now sets process.exitCode and returns, so the whole list arrives however slowly it is read.
   */
  const thinSolid = fresh();
  for (const t of ['--kb-glass-pane-solid', '--kb-glass-pane', '--kb-glass-control', '--kb-glass-bar']) thinSolid.keys.standard[t].value = 'rgb(0 0 0 / 0.3)';
  for (const t of ['--kb-glass-text', '--kb-glass-text-2', '--kb-glass-neon-text', '--kb-glass-pale', '--kb-glass-ready-text', '--kb-glass-salty-text']) thinSolid.keys.standard[t].value = '#303030';
  const slowDir = make({ glass: thinSolid });
  const slow = await new Promise((done) => {
    const c = spawn('node', [path.join(slowDir, 'tools', 'check-glass-contrast.mjs')], { cwd: slowDir, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '', code = null;
    c.stderr.setEncoding('utf8');
    c.stderr.on('data', (d) => { err += d; });
    c.stderr.pause();
    c.on('exit', (cd) => { code = cd; });
    c.on('close', () => done({ err, code }));
    setTimeout(() => c.stderr.resume(), 1500);
  });
  /* The same run with its stderr in a file, which Node writes synchronously: the whole list, whatever the reader does. */
  const logFile = path.join(slowDir, 'stderr.log');
  const fd = fs.openSync(logFile, 'w');
  const whole = spawnSync('node', [path.join(slowDir, 'tools', 'check-glass-contrast.mjs')], { cwd: slowDir, stdio: ['ignore', 'ignore', fd] });
  fs.closeSync(fd);
  const full = fs.readFileSync(logFile, 'utf8');
  check('the run with many thinned tokens has a fault list far longer than a pipe takes at once', whole.status === 1 && full.length > 100000 && full.endsWith('\n'), `${whole.status}, ${full.length} bytes`);
  check('every fault reaches a reader that is slow to drain the pipe, and the script exits 1', slow.code === 1 && slow.err === full, `${slow.code}, ${slow.err.length} of ${full.length} bytes`);

  const missing = run(make({ glass: real }));
  check('a missing ceilings file exits 1, naming --write', missing.status === 1 && /does not exist/.test(missing.stderr) && /--write/.test(missing.stderr), missing.stderr);

  const dir = make({ glass: real });
  const wrote = run(dir, '--write');
  check('--write writes the ceilings file and exits 0', wrote.status === 0 && fs.existsSync(path.join(dir, 'e2e', 'glass-ceilings.json')), wrote.stderr + wrote.stdout);
  const written = fs.readFileSync(path.join(dir, 'e2e', 'glass-ceilings.json'), 'utf8');
  check('the scratch tree writes what the real tree\'s guard computes for the same glass', written === ceilingsFile({ x: glassCeilings(real) }));
  const current = run(dir);
  check('a current ceilings file passes', current.status === 0 && /is current/.test(current.stdout), current.stderr + current.stdout);

  const moved = fresh();
  moved.smoke.recipes.hud.colors[0].opacity = 0.9;
  fs.writeFileSync(path.join(dir, 'instances', 'x', 'ui', 'glass.json'), JSON.stringify(moved));
  stage(dir);
  const stale = run(dir);
  check('a glass changed after the ceilings were written exits 1 as stale', stale.status === 1 && /no longer matches the glass/.test(stale.stderr), stale.stderr + stale.stdout);

  const bad = fresh();
  bad.calm.opacity = 0.3;
  const faulty = run(make({ glass: bad }));
  check('a glass that fails its contrast exits 1 and names the instance and the token', faulty.status === 1 && /x: recipe page: --kb-glass-text-2/.test(faulty.stderr), faulty.stderr.slice(0, 400));
  const nowrite = run(make({ glass: bad }), '--write');
  check('--write does not write over a glass that fails', nowrite.status === 1, nowrite.stderr.slice(0, 200));

  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
}

/* ---- the ceilings Part 2's rendered measurement reads ---- */
{
  const ceilings = glassCeilings(real);
  const hud = ceilings.surfaces.hud;
  check('each surface carries its recipe, worst pixel and calmed worst', hud?.recipe === 'hud' && hud.worst > 0 && hud.worst <= 0.2162 && hud.calmedWorst < 0.05, JSON.stringify(hud && { recipe: hud.recipe, worst: hud.worst }));
  check('a body token\'s ceiling is the brightest background it still holds 4.5:1 on', near(hud?.tokens['--kb-glass-text-2']?.body, (luminance('#e4def7') + 0.05) / 4.5 - 0.05, 0.0001), JSON.stringify(hud?.tokens['--kb-glass-text-2']));
  check('a large token\'s ceiling is 3:1', near(hud?.tokens['--kb-glass-text']?.large, (luminance('#f1ecff') + 0.05) / 3 - 0.05, 0.0001), JSON.stringify(hud?.tokens['--kb-glass-text']));
  check('every surface has its ceilings', SURFACES.every((s) => ceilings.surfaces[s] !== undefined), JSON.stringify(Object.keys(ceilings.surfaces)));
  check('the settlement surface is not calmAll (its title stands bare), and a recipe set calmAll says so', ceilings.surfaces.settlement?.calmAll === false && ceilings.surfaces.page === undefined && (() => { const g = structuredClone(real); g.smoke.recipes.settlement.calmAll = true; return glassCeilings(g).surfaces.settlement?.calmAll === true; })());
  const file = ceilingsFile({ 'divided-world': ceilings });
  check('the ceilings file is the ceilings as JSON, for each instance', JSON.parse(file)['divided-world'].surfaces.hud.recipe === 'hud');
  check('a file equal to the computed ceilings is not stale', ceilingsStale(file, file) === false);
  const brighter = fresh();
  brighter.smoke.recipes.hud.colors[0].opacity = 0.9;
  const stale = ceilingsFile({ 'divided-world': glassCeilings(brighter) });
  check('a ceilings file that no longer matches glass.json is stale', ceilingsStale(file, stale) === true);
  check('a missing ceilings file is stale', ceilingsStale(file, null) === true);
}

/*
 * The tints (the event band plan, Task 3): for a surface, a recipe's name for each class key. Each names a recipe the theme defines and a key in
 * its `classes`, on a surface the engine lists; every recipe is held against every text token and pane kind, so a tint's recipe is held as the
 * surface's own; and the surface's ceilings are the worst over its recipe and its tints. The real glass names six for `event`.
 */
{
  const tintFaults = (poison, ...words) => poisoned(poison, ...words);
  check('the legacy glass names a tint for each class on the event surface, and is clean', poisoned(() => {}).length === 0 && Object.keys(fresh().smoke.tints?.event ?? {}).length === 6, text(named(glassFaults(fresh()), '')));
  check('POISON 1: a tint that names a recipe the theme does not define fires', tintFaults((g) => { g.smoke.tints.event.heel = 'event-nope'; }, 'tint', 'event', 'heel', 'event-nope', 'does not define').length === 1);
  check('POISON 2: a tint keyed by a class the theme does not have fires', tintFaults((g) => { g.smoke.tints.event.wrestler = 'event-heel'; }, 'tint', 'event', 'wrestler', 'classes').length === 1);
  check('POISON 3: a tint on a surface the engine does not list fires', tintFaults((g) => { g.smoke.tints.bogus = { heel: 'event-heel' }; }, 'tint', 'bogus', 'engine does not list').length === 1);
  check('POISON 4: a tint whose recipe puts body text on a pane under 4.5:1, while the surface\'s own recipe passes, fires', (() => {
    /* On the real glass: the legacy copy dims its panes hard (see `fresh`), which would hide a pane's reading. */
    const g = structuredClone(real);
    g.smoke.recipes['event-heel'].colors[2] = { color: '#ffffff', opacity: 1 };
    g.smoke.recipes['event-heel'].colors[3] = { color: '#ffffff', opacity: 1 };
    const own = named(glassFaults(g), 'recipe event ');
    const faults = named(glassFaults(g), 'event-heel', 'panes.pane', '(body)');
    /*
     * The per-recipe loop alone would name the fault, so the fault proves only that a tint's recipe is held as any recipe is. What proves the tint is READ is that
     * `event-heel` is reached only through `tints.event`, and the pane the surface is held to (its ceiling) is the brightest over the recipe and its tints: it is under
     * the pane's own recipe's reading with the tints removed, and rises to the tint's. With the tint reading gone (surfaceRecipes), this fails on that comparison.
     */
    const viaTint = paneWorsts(g).event.pane.luminance;
    const noTints = structuredClone(g);
    delete noTints.smoke.tints;
    const ownOnly = paneWorsts(noTints).event.pane.luminance;
    const referenced = Object.entries(g.smoke.tints).flatMap(([, by]) => Object.values(by)).concat(Object.values(g.smoke.surfaces)).filter((n) => n === 'event-heel').length;
    return own.length === 0 && faults.length > 0 && referenced === 1 && viaTint > ownOnly + 0.01 && near(glassCeilings(g).surfaces.event.panes.pane.worst, Math.round(viaTint * 10000) / 10000, 0.0001);
  })());
  check('POISON 5: a theme with no recipe for event fires', tintFaults((g) => { delete g.smoke.surfaces.event; }, 'surface event', 'is not named').length === 1);
  check('a tint that is not an object of recipe names fires, and does not crash', !crashes(() => poisoned((g) => { g.smoke.tints.event = 'event-heel'; })) && poisoned((g) => { g.smoke.tints.event = 'event-heel'; }, 'tint', 'event', 'not an object').length === 1);
  check('a theme with no tints is clean: tints are the instance\'s to name', poisoned((g) => { delete g.smoke.tints; }).length === 0);
  check('the surface\'s ceilings are the worst over its recipe and its tints: a brighter tint raises them', (() => {
    const g = fresh();
    const base = glassCeilings(g).surfaces.event;
    g.smoke.recipes['event-heel'].colors[2] = { color: '#ffffff', opacity: 0.5 };
    const raised = glassCeilings(g).surfaces.event;
    const w = recipeWorsts(g);
    const before = recipeWorsts(fresh());
    return near(base.worst, Math.max(...['event', ...Object.values(g.smoke.tints.event)].map((n) => before[n].full.luminance)), 0.0001)
      && raised.worst > base.worst && near(raised.worst, w['event-heel'].full.luminance, 0.0001) && raised.calmedWorst >= base.calmedWorst;
  })());
  check('the ceilings\' pane worsts are the worst over the surface\'s recipe and its tints', (() => {
    const g = fresh();
    g.smoke.recipes['event-heel'].colors[2] = { color: '#ffffff', opacity: 0.5 };
    const panes = paneWorsts(g).event;
    const own = glassCeilings(structuredClone({ ...g, smoke: { ...g.smoke, tints: {} } })).surfaces.event.panes;
    const raised = glassCeilings(g).surfaces.event.panes;
    return Object.keys(raised).length > 0 && Object.keys(raised).every((k) => near(raised[k].worst, Math.round(panes[k].luminance * 10000) / 10000, 0.0001) && raised[k].worst > own[k].worst);
  })());
  check('the real glass\'s event ceilings are the worst over its recipe and its six tints', (() => {
    const w = recipeWorsts(real);
    const names = ['event', ...Object.values(real.smoke.tints.event)];
    const top = Math.max(...names.map((n) => w[n].full.luminance));
    return names.length === 7 && near(glassCeilings(real).surfaces.event.worst, top, 0.0001);
  })());
  check('the real glass names a tint for each of the six classes on event only', JSON.stringify(Object.keys(real.smoke.tints)) === '["event"]' && JSON.stringify(Object.keys(real.smoke.tints.event).sort()) === JSON.stringify(Object.keys(real.classes).sort()));
}

/* ---- the real tree ---- */
{
  const all = treeGlass();
  check('the real tree holds Divided World\'s glass', Object.keys(all).includes(HOME), JSON.stringify(Object.keys(all)));
  for (const [file, glass] of Object.entries(all)) check(`${file} is clean`, glassFaults(glass).length === 0, text(glassFaults(glass)));
}

console.log(`\n  glass-contrast: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-glass-contrast: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
