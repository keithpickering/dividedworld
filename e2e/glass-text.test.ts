// @vitest-environment node
/**
 * The rendered glass measurement's self-test: the judgment e2e/glass-text.spec.ts makes of every
 * text node on a glass page (e2e/glass-text.ts), driven red on plain data by each defect it exists
 * to catch. A Vitest file, not a Playwright spec (vitest.config.ts includes `e2e/**\/*.test.ts`),
 * because the judgment needs no browser: the spec gathers each node's facts in the page and hands
 * them to these same functions. Each poison starts from a node that passes and breaks one thing, so
 * a check that has gone quiet cannot pass the case that breaks it, and the first case asserts the
 * clean node passes.
 *
 * The poisons are the web plan's five (the glass amendment to Task 12: a calm moved off its text, a
 * feather that reaches into the text, a 19px label, a translucent text color, under high contrast a
 * line left on the smoke) and the glass plan's section 6 two (on a `calmAll` surface the heading
 * moved out of its calm; a class's large text on a surface the engine's list says does not draw
 * it). The ceilings are the committed ones (e2e/glass-ceilings.json), the palette Divided World's.
 */
import { readFileSync } from 'node:fs';
// @ts-expect-error jsdom ships no declarations in this repository; only the document it builds is used.
import { JSDOM } from 'jsdom';
import { describe, expect, test } from 'vitest';
import {
  clipInset, contrastOn, gradientFillOpacity, isSkipped, judge, paletteOf, pixelStats, within, type Backing, type CeilingsFile, type GlassColors, type TextFact,
} from './glass-text.ts';

const glass = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')) as GlassColors;
/**
 * Divided World's recipes as they stood before the haze (2026-12-03), the worst pixels the cases below were written against (the audit's, which
 * tools/test-glass-contrast.mjs pins): the haze's recipes are dimmer, so a case about a line that needs a calm on a bright recipe would
 * otherwise pass bare. Only each surface's `worst` and `narrowWorst` are the audit's; the panes' worsts and every token's ceiling are the
 * committed file's.
 */
const AUDIT: Readonly<Record<string, readonly [number, number?]>> = {
  hud: [0.2161, 0.2492], hand: [0.1933, 0.2108], play: [0.1933, 0.2108], react: [0.0875], turn: [0.1167], effect: [0.1032], vending: [0.2297], trading: [0.231],
  characters: [0.196], rankings: [0.231], log: [0.231], settings: [0.231], account: [0.231], settlement: [0.2454],
  event: [0.1106, 0.0861], // new with the event band: no earlier audit, so the committed file's own worsts
  desktop: [0.0622, 0.0492], // new with the board window's desktop: no earlier audit, so the committed file's own worsts
};
const committed = (JSON.parse(readFileSync(new URL('./glass-ceilings.json', import.meta.url), 'utf8')) as CeilingsFile)['divided-world']!.surfaces;
const ceilings: CeilingsFile[string]['surfaces'] = Object.fromEntries(Object.entries(committed).map(([name, c]) => {
  const { narrowWorst: _narrow, ...rest } = c;
  const [worst, narrow] = AUDIT[name]!;
  return [name, { ...rest, worst, ...(narrow === undefined ? {} : { narrowWorst: narrow }) }];
}));
const standard = paletteOf(glass, 'standard');
const high = paletteOf(glass, 'high');

const TEXT: TextFact['color'] = [241, 236, 255, 1]; // --kb-glass-text
const TEXT_2: TextFact['color'] = [228, 222, 247, 1]; // --kb-glass-text-2
const LINE = { x: 100, y: 200, width: 400, height: 25 };
/** A calm around LINE: its backing is its element's own box, the feather in from its edge, so its interior is the words' own block. */
const calmAround = (box = LINE, feather = 32): TextFact['calm'] => {
  const backing = { x: box.x - feather, y: box.y - feather, width: box.width + 2 * feather, height: box.height + 2 * feather };
  return { backing, element: backing, feather, box, opacity: 0.85 };
};

/** A 21px body line of --kb-glass-text-2 in a calm on the rankings page, over a quiet pixel: it passes. */
const body: TextFact = {
  name: '"Every character this season" in p.kb-rankings-lead',
  surface: 'rankings',
  box: LINE,
  color: TEXT_2,
  family: 'Barlow Condensed',
  size: 21,
  weight: 600,
  ink: 18.9,
  calm: calmAround(),
  wells: [],
  brightest: 0.02,
  smoke: 40,
};
/** A 52px Anton heading of --kb-glass-text on the full smoke of the rankings page: large, so no calm, under the large ceiling. */
const heading: TextFact = {
  ...body, name: '"Rankings" in h1.kb-rankings-title', color: TEXT, family: 'Anton', size: 52, ink: 51.5, weight: 400, calm: null, brightest: 0.23,
};
const judged = (fact: TextFact, surface = fact.surface, opts: { phone?: boolean; palette?: typeof standard; high?: boolean; ceilings?: typeof ceilings[string]; paneSolid?: boolean } = {}) =>
  judge(fact, { ceilings: opts.ceilings ?? ceilings[surface], palette: opts.palette ?? standard, phone: opts.phone ?? false, high: opts.high ?? false, paneSolid: opts.paneSolid ?? false });
/*
 * No recipe of Divided World is calmAll now (the settlement's title stands bare: its cyan layer is dim enough), but the mechanism is the check's
 * and stays held: the settlement's ceilings with calmAll set, as a recipe that is bright again would carry them.
 */
const calmAllSettlement = { ...ceilings.settlement!, calmAll: true };

describe('the clean nodes pass', () => {
  test('a body line in its calm, and a large heading on the full smoke under its large ceiling', () => {
    expect(judged(body)).toEqual([]);
    expect(judged(heading)).toEqual([]);
  });

  test('a body line on an opaque well (an input\'s face) needs no calm of its own', () => {
    const well: Backing = { box: { x: 0, y: 0, width: 1440, height: 85 }, opacity: 1 };
    expect(judged({ ...body, calm: null, box: { x: 40, y: 30, width: 90, height: 25 }, wells: [well] })).toEqual([]);
  });

  test('a well drawn at 0.9999995, which the gatherer reports as opaque, is one to the judgment too, for a body line and for ink', () => {
    const well: Backing = { box: { x: 0, y: 0, width: 1440, height: 85 }, opacity: 1 - 5e-7 };
    expect(judged({ ...body, calm: null, box: { x: 40, y: 30, width: 90, height: 25 }, wells: [well] })).toEqual([]);
    const ink: TextFact = { ...body, color: [3, 20, 26, 1], calm: null, brightest: 0.7, box: { x: 40, y: 30, width: 90, height: 25 }, wells: [well] };
    expect(judged(ink)).toEqual([]);
  });

  test('a body line on a translucent box that is no pane fails, however solid the box is: the panel as solid as the calm is gone (the glass screens plan, Task 11)', () => {
    for (const opacity of [0.88, 0.9, 0.999]) {
      const box: Backing = { box: { x: 0, y: 0, width: 1440, height: 85 }, opacity };
      expect(judged({ ...body, calm: null, box: { x: 40, y: 30, width: 90, height: 25 }, wells: [box] })[0], `a box at ${opacity}`).toMatch(/stands in no calm, in no pane and on no opaque well/);
    }
  });

  test('a class\'s large text on a surface whose list draws it on the full smoke, under that class\'s ceiling', () => {
    const face: TextFact = { ...heading, name: '"Face" in span.kb-turn-class', surface: 'turn', color: [143, 214, 255, 1], family: 'Anton', size: 40, ink: 39.6, brightest: 0.11 };
    expect(judged(face)).toEqual([]);
  });

  test('a class\'s large color at WCAG\'s large size stands on its surface\'s smoke, as the React picker\'s labels do (#54)', () => {
    /* The quadrant labels: a class's large colors at 24px of Anton, bare on the react smoke. */
    const heat: TextFact = { ...heading, name: '"Heat" in div.kb-picker-label', surface: 'react', color: [255, 149, 159, 1], size: 24, ink: 23.8, weight: 400, brightest: 0.08 };
    expect(judged(heat)).toEqual([]);
  });

  test('under that size a class\'s large color takes the body path, and Heel\'s fails bare on the react smoke', () => {
    /* #ff959f's 4.5:1 ceiling, worked out from its color, is 0.0617; the react recipe's full worst is 0.0875. */
    const heat: TextFact = { ...heading, name: '"Heat" in div.kb-picker-label', surface: 'react', color: [255, 149, 159, 1], size: 22, ink: 21.8, weight: 400, brightest: 0.04 };
    expect(judged(heat)).toEqual([
      '"Heat" in div.kb-picker-label (surface react): stands in no calm, in no pane and on no opaque well, and its recipe\'s full worst, 0.0875, is not under the ceiling 0.0617 for class heel\'s large color as body text on surface react (recipe react); a class\'s large color under WCAG\'s large size (this is 22px at weight 400) stands in a calm on surface react (recipe react)',
    ]);
    expect(judged({ ...heat, calm: calmAround() })).toEqual([]);
  });

  test('a token tagged large stands on the full smoke from WCAG\'s large size: 18.66px at weight 700 or more', () => {
    const label: TextFact = { ...body, name: '"Season 1" in p.kb-rankings-season', color: TEXT, size: 20, ink: 18.4, weight: 800, calm: null, brightest: 0.2 };
    expect(judged(label)).toEqual([]);
    expect(judged({ ...label, weight: 600 })[0]).toMatch(/stands in no calm/);
  });

  test('a color a token and a class share reads as whichever the surface allows', () => {
    /* #ffe27a is --kb-glass-ready-text (body only) and Jabroni's large text: large on react, it is Jabroni's. */
    const gold: TextFact = { ...heading, surface: 'react', color: [255, 226, 122, 1], brightest: 0.08 };
    expect(judged(gold)).toEqual([]);
  });
});

describe('the web plan\'s five poisons', () => {
  test('a calm moved off its text', () => {
    const moved = calmAround({ ...LINE, x: LINE.x + 600 });
    const found = judged({ ...body, calm: moved });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^"Every character this season" in p\.kb-rankings-lead \(surface rankings\): lies outside its calm's interior/);
  });

  test('a feather that reaches into the text', () => {
    /* The backing drawn on the words' own box: its 32px feather ramps over the words' edges. */
    const tight = { backing: LINE, element: LINE, feather: 32, box: { x: LINE.x + 32, y: LINE.y + 32, width: LINE.width - 64, height: 0 }, opacity: 0.85 };
    const found = judged({ ...body, calm: tight });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/lies outside its calm's interior \(its backing inset by its 32px feather\)/);
  });

  test('a 19px label', () => {
    const found = judged({ ...body, name: '"Rankings" in a.kb-glass-menu-tab', size: 19, ink: 17.29 });
    expect(found).toEqual(['"Rankings" in a.kb-glass-menu-tab (surface rankings): inks 17.3px at 19px of Barlow Condensed, under the floor of 18px of ink']);
  });

  test('on the phone the floor is 16px of computed size', () => {
    expect(judged({ ...body, size: 16, ink: 14.4 }, 'rankings', { phone: true })).toEqual([]);
    expect(judged({ ...body, size: 15, ink: 13.5 }, 'rankings', { phone: true })).toEqual([
      '"Every character this season" in p.kb-rankings-lead (surface rankings): is 15px of Barlow Condensed, under the phone\'s floor of 16px',
    ]);
  });

  test('a translucent text color', () => {
    const found = judged({ ...body, color: [241, 236, 255, 0.8] });
    expect(found).toEqual(['"Every character this season" in p.kb-rankings-lead (surface rankings): its color rgba(241, 236, 255, 0.8) is translucent; glass type is opaque']);
  });

  test('under high contrast, one line left on the smoke', () => {
    const solid: TextFact = { ...body, color: [241, 236, 255, 1], smoke: 0 };
    expect(judged(solid, 'rankings', { palette: high, high: true })).toEqual([]);
    const found = judged({ ...solid, smoke: 37 }, 'rankings', { palette: high, high: true });
    expect(found).toEqual(['"Every character this season" in p.kb-rankings-lead (surface rankings): under high contrast the smoke shows through under it (it changes a channel by 37 levels), not solid ground']);
  });

  test('under high contrast, a line on solid ground that is too bright for its color', () => {
    /* #ffffff at 7:1 needs ground under 0.1 of luminance: a solid ground of 0.2 is no smoke and still too bright. */
    const white: TextFact = { ...body, color: [255, 255, 255, 1], smoke: 0, brightest: 0.2 };
    expect(judged({ ...white, brightest: 0.02 }, 'rankings', { palette: high, high: true })).toEqual([]);
    expect(judged(white, 'rankings', { palette: high, high: true })).toEqual([
      '"Every character this season" in p.kb-rankings-lead (surface rankings): under high contrast its brightest pixel, luminance 0.2000, is not under the 7:1 ceiling 0.1 for its color, rgb(255, 255, 255)',
    ]);
  });

  test('under high contrast, white body text on a bright opaque panel is not excused as the caption\'s ink', () => {
    /* #ffffff is both the caption bar's ink and the key's body text; where it has a text role it is held to the text ceiling, and a bright opaque panel does not excuse it. */
    const white: TextFact = { ...body, color: [255, 255, 255, 1], smoke: 0, brightest: 0.6, calm: null, wells: [{ box: { x: 90, y: 190, width: 420, height: 45 }, opacity: 1 }] };
    expect(judged(white, 'rankings', { palette: high, high: true })).toEqual([
      '"Every character this season" in p.kb-rankings-lead (surface rankings): under high contrast its brightest pixel, luminance 0.6000, is not under the 7:1 ceiling 0.1 for its color, rgb(255, 255, 255)',
    ]);
    expect(judged({ ...white, brightest: 0.02 }, 'rankings', { palette: high, high: true })).toEqual([]);
  });

  test('under high contrast an ink is read on its fill, not against a ceiling over a ground', () => {
    const ink: TextFact = { ...body, color: [0, 0, 0, 1], smoke: 0, brightest: 0.62, calm: null };
    expect(judged({ ...ink, wells: [{ box: { x: 90, y: 190, width: 420, height: 45 }, opacity: 1 }] }, 'rankings', { palette: high, high: true })).toEqual([]);
    expect(judged(ink, 'rankings', { palette: high, high: true })[0]).toMatch(/is ink, and stands on no opaque fill/);
  });

  test('under high contrast, a line in a color the high key does not name', () => {
    /* #e4def7 is the standard key's --kb-glass-text-2; the high key lifts it to #f1ecff. */
    const found = judged({ ...body, color: [228, 222, 247, 1], smoke: 0 }, 'rankings', { palette: high, high: true });
    expect(found).toEqual(['"Every character this season" in p.kb-rankings-lead (surface rankings): its color rgb(228, 222, 247) is not one of the glass\'s text colors in the high key']);
  });
});

describe('a recipe dim enough (the owner\'s answer on #53)', () => {
  /* A body line of --kb-glass-text-2 with no calm and no panel, on the bare smoke. */
  const bare: TextFact = { ...body, calm: null, wells: [], brightest: 0.05 };

  test('on a recipe whose full worst is under its color\'s ceiling, a line needs no calm', () => {
    /* The turn recipe's full worst, 0.116, is under --kb-glass-text-2's body ceiling, 0.1288. */
    expect(judged({ ...bare, surface: 'turn' })).toEqual([]);
  });

  test('the same line on a brighter recipe still needs one, and says the worst and the ceiling', () => {
    expect(judged({ ...bare, surface: 'characters' })).toEqual([
      '"Every character this season" in p.kb-rankings-lead (surface characters): stands in no calm, in no pane and on no opaque well, and its recipe\'s full worst, 0.196, is not under the ceiling 0.1288 for --kb-glass-text-2 as body text on surface characters (recipe characters); text under the large size (this inks 18.9px at 21px) stands in a calm on surface characters (recipe characters)',
    ]);
  });

  test('a color whose ceiling is under the dim recipe\'s worst still needs a calm there', () => {
    /* --kb-glass-salty-text's body ceiling is 0.0697, under the turn recipe's 0.116. */
    expect(judged({ ...bare, surface: 'turn', color: [255, 156, 192, 1] })[0]).toMatch(/its recipe's full worst, 0\.1167, is not under the ceiling 0\.0697 for --kb-glass-salty-text/);
  });

  test('on the phone the worst is the larger of the recipe\'s layers and its narrow ones', () => {
    /* The hud recipe: 0.2161 wide, 0.2492 narrow; neither is under any body ceiling. */
    expect(judged({ ...bare, surface: 'hud' }, 'hud', { phone: true })[0]).toMatch(/its recipe's full worst, 0\.2492, is not under/);
  });

  test('a calmAll surface still needs a calm, whatever its worst', () => {
    expect(judged({ ...bare, surface: 'settlement' }, 'settlement', { ceilings: calmAllSettlement })[0]).toMatch(/is calmAll: every text node on it stands in a calm/);
  });
});

describe('the ceilings', () => {
  test('a pixel at a body ceiling fails, naming the token, the tag, the surface and the ceiling', () => {
    const found = judged({ ...body, brightest: 0.1288 });
    expect(found).toEqual(['"Every character this season" in p.kb-rankings-lead (surface rankings): its brightest pixel, luminance 0.1288, is not under the ceiling 0.1288 for --kb-glass-text-2 as body text on surface rankings (recipe page)']);
  });

  test('a large heading over its large ceiling fails', () => {
    expect(judged({ ...heading, brightest: 0.26 })[0]).toMatch(/luminance 0\.2600, is not under the ceiling 0\.253 for --kb-glass-text as large text on surface rankings/);
  });

  test('large text in a token not tagged large needs a calm like body text', () => {
    /* #9ef4ff is body and waiting, never large: a large heading in it takes a calm (the design, section 4). */
    expect(judged({ ...heading, color: [158, 244, 255, 1] })[0]).toMatch(/stands in no calm, in no pane and on no opaque well/);
  });

  test('a color that is no text token fails by name', () => {
    expect(judged({ ...body, color: [255, 43, 214, 1] })).toEqual([
      '"Every character this season" in p.kb-rankings-lead (surface rankings): its color rgb(255, 43, 214) is not one of the glass\'s text colors in the standard key',
    ]);
  });

  test('ink on a fill stands on that fill, opaque, and has no ceiling over the smoke', () => {
    const ink: TextFact = { ...body, color: [3, 20, 26, 1], calm: null, brightest: 0.7 };
    expect(judged({ ...ink, wells: [{ box: { x: 90, y: 190, width: 420, height: 45 }, opacity: 1 }] })).toEqual([]);
    expect(judged(ink)[0]).toMatch(/is ink, and stands on no opaque fill/);
  });

  test('a panel thinner than opaque is not a well', () => {
    const thin: Backing = { box: { x: 0, y: 0, width: 1440, height: 400 }, opacity: 0.72 };
    expect(judged({ ...body, calm: null, wells: [thin] })[0]).toMatch(/stands in no calm, in no pane and on no opaque well/);
  });
});

describe('the glass plan\'s section 6', () => {
  test('on a calmAll surface the heading moved out of its calm fails, large as it is', () => {
    const settled: TextFact = { ...heading, name: '"Settled" in h1.kb-settlement-head', surface: 'settlement', brightest: 0.02 };
    expect(judged({ ...settled, calm: calmAround() }, 'settlement', { ceilings: calmAllSettlement })).toEqual([]);
    expect(judged(settled, 'settlement', { ceilings: calmAllSettlement })).toEqual([
      '"Settled" in h1.kb-settlement-head (surface settlement): stands in no calm, in no pane and on no opaque well; surface settlement (recipe settlement) is calmAll: every text node on it stands in a calm, large or not',
    ]);
  });

  test('a class\'s large text on a surface the list says does not draw it fails: there is no ceiling for it', () => {
    const face: TextFact = { ...heading, name: '"Face" in span.x', surface: 'characters', color: [143, 214, 255, 1], calm: calmAround(), brightest: 0.02 };
    expect(judged(face)).toEqual([
      '"Face" in span.x (surface characters): is class face\'s large text, and surface characters draws no class\'s large text (classLargeText says none), so it has no ceiling there',
    ]);
  });

  test('where the list says a class\'s large text is drawn in a calm, it needs one', () => {
    const face: TextFact = { ...heading, name: '"Face" in span.x', surface: 'settlement', color: [143, 214, 255, 1], brightest: 0.02 };
    expect(judged({ ...face, calm: calmAround() })).toEqual([]);
    expect(judged(face)[0]).toMatch(/stands in no calm/);
  });
});

/*
 * A pane (the glass look plan, Task 3; engine/ui/glass/Pane.tsx). A pane's backdrop is the air and nothing else, so a line standing in one is
 * read as a line in a calm is: against the kind's own worst pixel, in the ceilings file's `panes` (the guard's model: the pane's fill over the
 * saturated, dimmed worst of the surface), in place of the calmed worst; `solidWorst` where the page is marked `data-kb-pane-solid`. The
 * line's brightest real pixel is still held to its color's ceiling. A line that is not wholly inside the pane's box is not in it.
 */
describe('a line in a pane', () => {
  const PANE = { x: LINE.x - 40, y: LINE.y - 30, width: LINE.width + 80, height: LINE.height + 60 };
  /* A body line on the characters surface, whose full worst (0.196) is over --kb-glass-text-2's body ceiling: bare it fails; in a calm or a pane it stands. */
  const bare: TextFact = { ...body, surface: 'characters', calm: null, wells: [], brightest: 0.02 };
  const inPane = (kind = 'pane', box = PANE): TextFact => ({ ...bare, pane: { kind, box } });
  const worstOf = (kind: string) => ceilings.characters!.panes![kind]!;

  test('the ceilings file carries each kind\'s worst, blurred and solid, for every surface', () => {
    for (const s of Object.values(ceilings)) for (const k of ['pane', 'bar', 'slab', 'control']) expect(s.panes?.[k]?.worst).toBeGreaterThan(0);
    expect(worstOf('pane').solidWorst).toBeGreaterThan(0);
  });

  test('a line bare on a bright recipe fails, and in a pane whose worst is under the ceiling it passes', () => {
    expect(judged(bare)[0]).toMatch(/stands in no calm, in no pane and on no opaque well/);
    expect(judged(inPane())).toEqual([]);
    expect(judged({ ...inPane('control') })).toEqual([]);
  });

  test('outside any pane it is judged as before', () => {
    expect(judged({ ...bare, pane: null })).toEqual(judged(bare));
  });

  test('over the pane\'s ceiling it fails, naming the kind, the worst and the ceiling', () => {
    const hot = { ...ceilings.characters!, panes: { ...ceilings.characters!.panes!, pane: { worst: 0.2, solidWorst: 0.2 } } };
    const found = judged(inPane(), 'characters', { ceilings: hot });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/lies in a pane of kind pane, whose worst pixel is 0\.2, not under the ceiling 0\.1288 for --kb-glass-text-2 as body text/);
  });

  test('where the page is marked pane-solid the solid worst is read, and only then', () => {
    const only = { ...ceilings.characters!, panes: { ...ceilings.characters!.panes!, pane: { worst: 0.03, solidWorst: 0.2 } } };
    expect(judged(inPane(), 'characters', { ceilings: only })).toEqual([]);
    const found = judged(inPane(), 'characters', { ceilings: only, paneSolid: true });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/lies in a pane of kind pane, whose solid worst pixel is 0\.2/);
  });

  test('a line in a pane that is itself solid is read at the solid worst, on a page that is not marked pane-solid', () => {
    const only = { ...ceilings.characters!, panes: { ...ceilings.characters!.panes!, pane: { worst: 0.03, solidWorst: 0.2 } } };
    const solid: TextFact = { ...bare, pane: { kind: 'pane', box: PANE, solid: true } };
    const found = judged(solid, 'characters', { ceilings: only });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/lies in a pane of kind pane, whose solid worst pixel is 0\.2/);
    expect(judged({ ...bare, pane: { kind: 'pane', box: PANE, solid: false } }, 'characters', { ceilings: only })).toEqual([]);
  });

  test('the brightest pixel under the line is still held to its ceiling', () => {
    expect(judged({ ...inPane(), brightest: 0.13 })).toEqual([
      '"Every character this season" in p.kb-rankings-lead (surface characters): its brightest pixel, luminance 0.1300, is not under the ceiling 0.1288 for --kb-glass-text-2 as body text on surface characters (recipe characters)',
    ]);
  });

  test('a line half out of its pane is judged as bare', () => {
    const half = { ...PANE, x: LINE.x + LINE.width / 2 - PANE.width };
    expect(within(LINE, half)).toBe(false);
    expect(judged(inPane('pane', half))).toEqual(judged(bare));
    expect(judged(inPane('pane', half))[0]).toMatch(/stands in no calm, in no pane and on no opaque well/);
  });

  test('the slab holds a large title, and a body line in it is read against the slab\'s worst', () => {
    const slab = { x: 0, y: 150, width: 800, height: 150 };
    const title: TextFact = { ...heading, surface: 'characters', pane: { kind: 'slab', box: slab }, box: { x: 20, y: 160, width: 300, height: 52 }, brightest: 0.1 };
    expect(judged(title)).toEqual([]);
    /* The slab's worst on the characters surface is the committed ceiling's, which moves with the recipe's inks (the owner's ink review of 2026-12-10 moved it): read, not restated. */
    const slabWorst = ceilings.characters!.panes!.slab!.worst;
    expect(judged({ ...bare, color: [255, 156, 192, 1], pane: { kind: 'slab', box: { ...PANE } } })[0]).toContain(`lies in a pane of kind slab, whose worst pixel is ${slabWorst},`);
  });

  test('a line a pane\'s kind has no worst for is judged as bare', () => {
    const none = { ...ceilings.characters!, panes: undefined };
    expect(judged(inPane(), 'characters', { ceilings: none })[0]).toMatch(/stands in no calm, in no pane and on no opaque well/);
  });
});

describe('a color\'s contrast on its ground', () => {
  const FIELD = '#161022';
  test('an opaque color is measured as it is, whichever of the two is brighter', () => {
    expect(contrastOn('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastOn('rgb(0, 0, 0)', 'rgb(255, 255, 255)')).toBeCloseTo(21, 5);
  });
  test('a see-through color is measured as it is seen, not as its opaque self (the poison)', () => {
    expect(contrastOn('#ffffff', FIELD)).toBeGreaterThan(15);
    expect(contrastOn('rgb(255 255 255 / 0.3)', FIELD)).toBeLessThan(3);
    expect(contrastOn('rgba(255, 255, 255, 0)', FIELD)).toBeCloseTo(1, 5);
  });
  test('a see-through ground, or no color at all, is refused by name', () => {
    expect(() => contrastOn('#ffffff', 'rgba(0, 0, 0, 0.5)')).toThrow('a see-through ground: rgba(0, 0, 0, 0.5)');
    expect(() => contrastOn('none', FIELD)).toThrow('no color: none');
    expect(() => contrastOn('#ffffff', 'none')).toThrow('no color: none');
  });
});

describe('the geometry and the pixels', () => {
  test('within allows half a pixel and no more', () => {
    const outer = { x: 0, y: 0, width: 100, height: 20 };
    expect(within({ x: -0.5, y: 0, width: 100.5, height: 20 }, outer)).toBe(true);
    expect(within({ x: -0.6, y: 0, width: 100, height: 20 }, outer)).toBe(false);
  });

  test('the brightest pixel, and what the smoke changes, are read inside the box only', () => {
    const w = 4;
    const h = 3;
    const shot = () => new Uint8ClampedArray(w * h * 4);
    const put = (data: Uint8ClampedArray, x: number, y: number, rgb: [number, number, number]) => data.set([...rgb, 255], (y * w + x) * 4);
    const data = shot();
    const bare = shot();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { put(data, x, y, [10, 10, 10]); put(bare, x, y, [10, 10, 10]); }
    put(data, 3, 0, [255, 255, 255]); // outside the box
    put(data, 1, 1, [77, 126, 247]); // the smoke's worst, inside
    put(data, 2, 2, [40, 40, 40]); // a glow, there with or without the smoke
    put(bare, 2, 2, [40, 40, 40]);
    const got = pixelStats(data, w, h, { x: 0, y: 1, width: 3, height: 2 }, bare);
    expect(got.brightest).toBeCloseTo(0.2321, 3);
    /* The smoke moved the blue channel from 10 to 247; the glow is the same in both and is no smoke. */
    expect(got.smoke).toBe(237);
    expect(pixelStats(bare, w, h, { x: 0, y: 1, width: 3, height: 2 }, bare).smoke).toBe(0);
    /* With no smokeless shot there is nothing to compare: no smoke is read. */
    expect(pixelStats(data, w, h, { x: 0, y: 1, width: 3, height: 2 }).smoke).toBe(0);
  });
});

describe('what the measurement does not read', () => {
  const page = (new JSDOM(`<body>
    <div class="kb-glass-overlay">
      <p id="outside">Glass words</p>
      <article class="kb-hold-post"><b id="inside">The board's post</b><span><i id="deeper">deeper still</i></span></article>
      <p class="kb-hold-post-line" id="lookalike">A glass line whose class only starts like the board's</p>
      <span data-kb-art><b id="art">VEND</b></span>
      <div class="kb-hand-board-post-bar"><span id="bar">Spritey · #41</span></div>
      <div class="kb-hand-board-post-foot"><span id="foot">quote</span></div>
      <div class="kb-profile-preview-post"><span id="postbit">Mrs. Hooligan</span><div><i id="signed">the signature</i></div></div>
      <div class="kb-tp-big" aria-hidden="true"><b id="mini">DIVIDED WORLD</b><span><u id="miniDeep">Start a thread</u></span></div>
      <p class="kb-tp-bigger" id="miniLookalike">A glass line whose class only starts like the miniature's</p>
      <p class="kb-profile-preview-postal" id="postLookalike">A glass line whose class only starts like the profile preview's post</p>
      <p class="kb-hand-board-post-barely" id="barLookalike">A glass line whose class only starts like the bar's</p>
      <p class="kb-hand-board-post-footer" id="footLookalike">A glass line whose class only starts like the foot's</p>
    </div></body>`) as { window: { document: Document } }).window.document;
  const at = (id: string) => page.getElementById(id)!;

  test('a node inside the post Stick Around lifts is skipped, however deep, and a glass line beside it is not', () => {
    expect(isSkipped(at('inside'))).toBe(true);
    expect(isSkipped(at('deeper'))).toBe(true);
    expect(isSkipped(at('outside'))).toBe(false);
    expect(isSkipped(at('lookalike'))).toBe(false);
  });

  test('a node inside the 2003 window\'s post bar or foot on the hand sheet\'s story is skipped, and one outside them is not', () => {
    expect(isSkipped(at('bar'))).toBe(true);
    expect(isSkipped(at('foot'))).toBe(true);
    expect(isSkipped(at('outside'))).toBe(false);
    expect(isSkipped(at('barLookalike'))).toBe(false);
    expect(isSkipped(at('footLookalike'))).toBe(false);
  });

  test('a node inside the postbit Edit profile previews as the thread will draw it is skipped, however deep, and a glass line beside it is not', () => {
    expect(isSkipped(at('postbit'))).toBe(true);
    expect(isSkipped(at('signed'))).toBe(true);
    expect(isSkipped(at('postLookalike'))).toBe(false);
  });

  test('a node inside Settings › The board\'s miniature is skipped, however deep, and a glass line whose class only starts like it is not', () => {
    expect(isSkipped(at('mini'))).toBe(true);
    expect(isSkipped(at('miniDeep'))).toBe(true);
    expect(isSkipped(at('miniLookalike'))).toBe(false);
  });

  test('the instance\'s art is skipped too', () => {
    expect(isSkipped(at('art'))).toBe(true);
  });
});


describe('the rectangle a clipped fill leaves (a lit row\'s)', () => {
  test('a slanted row\'s polygon leaves the rectangle between its two slants', () => {
    expect(clipInset('polygon(14px 0px, 100% 0px, calc(100% - 14px) 100%, 0px 100%)')).toEqual({ left: 14, right: 14 });
  });
  test('a polygon with the slant on one end only leaves that end\'s inset', () => {
    expect(clipInset('polygon(0px 0px, 100% 0px, calc(100% - 20px) 100%, 0px 100%)')).toEqual({ left: 0, right: 20 });
  });
  test('whole-box corners leave nothing', () => {
    expect(clipInset('polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)')).toEqual({ left: 0, right: 0 });
  });
  for (const [name, clip] of [
    ['none', 'none'],
    ['a circle', 'circle(50% at 50% 50%)'],
    ['an inset', 'inset(0px 14px)'],
    ['a triangle', 'polygon(0px 0px, 100% 0px, 50% 100%)'],
    ['a vertex inside the box', 'polygon(14px 0px, 100% 0px, calc(100% - 14px) 50%, 0px 100%)'],
    ['a percentage in between', 'polygon(14px 0px, 90% 0px, calc(100% - 14px) 100%, 0px 100%)'],
    ['a polygon with a fifth vertex', 'polygon(14px 0px, 100% 0px, 100% 50%, calc(100% - 14px) 100%, 0px 100%)'],
  ] as const) {
    test(`a poison: ${name} is no rectangle (the fill is not ground)`, () => {
      expect(clipInset(clip)).toBeNull();
    });
  }
});

describe('the opacity of a gradient fill (a lit control\'s)', () => {
  const lit = 'radial-gradient(circle at 70% 40%, rgba(255, 255, 255, 0.5), rgba(0, 0, 0, 0) 120px), linear-gradient(rgb(88, 236, 255), rgb(25, 227, 255), rgb(16, 195, 224))';
  test('is that of the bottom layer: opaque colors under a translucent highlight are an opaque fill', () => {
    expect(gradientFillOpacity(lit)).toBe(1);
  });
  test('the pressed fill, whose colors are mixed (color(srgb)), is opaque too', () => {
    expect(gradientFillOpacity('radial-gradient(circle at 1px 2px, rgba(255, 255, 255, 0.5), rgba(0, 0, 0, 0) 120px), linear-gradient(color(srgb 0.5 0.9 1), color(srgb 0.2 0.8 0.9))')).toBe(1);
  });
  test('a poison: a bottom layer with a translucent stop is not an opaque fill', () => {
    expect(gradientFillOpacity('linear-gradient(rgb(88, 236, 255), rgba(25, 227, 255, 0.4))')).toBe(0.4);
  });
  /* A computed color the parser does not read must not be skipped over: a layer of a translucent stop in one and an opaque rgb stop would read 1 (opaque). */
  for (const stop of ['oklch(0.7 0.1 200 / 0.3)', 'oklab(0.7 0.1 0.1 / 0.3)', 'lab(70 10 10 / 0.3)', 'lch(70 10 200 / 0.3)', 'hwb(200 10% 10% / 0.3)', 'color(display-p3 0.5 0.9 1 / 0.3)', 'hsl(200 50% 50% / 0.3)', '#0ff4']) {
    test(`a poison: a gradient with an unparsed stop (${stop}) is not read as opaque`, () => {
      expect(gradientFillOpacity(`linear-gradient(${stop}, rgb(88, 236, 255))`)).toBe(0);
      expect(gradientFillOpacity(`linear-gradient(rgb(88, 236, 255), ${stop})`)).toBe(0);
    });
  }
  test('a poison: a lone translucent highlight, or no gradient, is no fill', () => {
    expect(gradientFillOpacity('radial-gradient(circle at 1px 2px, rgba(255, 255, 255, 0.5), rgba(0, 0, 0, 0) 120px)')).toBe(0);
    expect(gradientFillOpacity('none')).toBe(0);
  });
});
