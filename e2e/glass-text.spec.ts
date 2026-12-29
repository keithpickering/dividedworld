import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';
import { judge, paletteOf, type CeilingsFile, type GlassColors, type SurfaceCeilings, type TextFact } from './glass-text.ts';
import { signInUnseasonedOnBoard } from './onboarding.ts';
import type * as Gatherer from './glass-text-page.ts';
import { FIXTURE_OVERLAYS, OVERLAYS, PAGES, PANES, SETTLEMENT, STORIES, open, type Probe, type Screen } from './glass-screens.ts';
import { settled } from './settled.ts';
import { holdScrollDriven } from './scroll-driven.ts';

/**
 * The rendered glass measurement (the web plan's glass amendment to Task 12; the glass build's
 * Task 2.5): every glass page and overlay, at 1920×1080 and on a phone at 390×844, under reduced
 * motion so the smoke holds still, each line of its text held to the glass's rules for text
 * (e2e/glass-text.ts says them, and e2e/glass-text.test.ts drives each red on plain data). The
 * ceilings are the ones tools/check-glass-contrast.mjs writes from each surface's own recipe
 * (e2e/glass-ceilings.json), which that guard keeps current against glass.json.
 *
 * The page is read through e2e/glass-text-page.ts, bundled here for the browser: it gathers every
 * line on a surface's smoke, then the text is made transparent and the window photographed, and
 * the pixels under each line are read from the photograph. A page taller than the window is read a
 * window at a time, each line where it first lies wholly in view (an open overlay scrolls itself,
 * not the page; the Main board's open hand, a modal, is read with the HUD's inert faded parts passed over, as the page behind an open overlay is). The poisons below plant each defect the measurement exists to catch in a real page
 * and expect it named; none ships in the page.
 *
 * It needs styles and scripts put into the page, which the site's policy would refuse
 * (e2e/csp.spec.ts holds the policy), so the policy is set aside here as the a11y spec does.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

const glass = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')) as GlassColors;
const CEILINGS_FILE = (JSON.parse(readFileSync(new URL('./glass-ceilings.json', import.meta.url), 'utf8')) as CeilingsFile)['divided-world']!;
const CEILINGS = CEILINGS_FILE.surfaces;
const TIPS = CEILINGS_FILE.overlays.tips!;

/**
 * The spotlight's panel as the judgment reads a surface: surface `tips`, whose worst pixel is the overlay's (the sheet over its base, which the
 * guard writes as `overlays.tips`), each token held at 4.5:1 as body text, large or not (a ceiling for large text is the looser, so the
 * stricter is read for every line); no calm and no panel, so a line stands where the worst is under its ceiling.
 */
const TIPS_SURFACE: SurfaceCeilings = {
  recipe: 'tips', calmAll: false, worst: TIPS.worst, calmedWorst: TIPS.worst,
  tokens: Object.fromEntries(Object.entries(TIPS.tokens).map(([token, c]) => [token, { body: c.body, large: c.body }])),
};

const GATHERER = buildSync({
  entryPoints: [new URL('./glass-text-page.ts', import.meta.url).pathname],
  bundle: true, format: 'iife', globalName: 'kbGlassText', target: 'es2022', write: false,
}).outputFiles[0]!.text;

type Bundled = typeof globalThis & { kbGlassText: typeof Gatherer };

/**
 * What a dialog scrolls in: the Lens keeps its bar standing and scrolls its body (`.kb-lens-body`), every other dialog scrolls the part inside its
 * frame (`.kb-glass-dialog-scroll`, where the frame is placed and capped; a centered one's overlay scrolls instead). A line the body cuts is read
 * where the body has scrolled it whole, so the Lens's longer states (the React tile is 44px, Who unfolded) are read to their end.
 */
const LENS_SCROLLER = '.kb-glass-dialog .kb-lens-body, .kb-glass-dialog-scroll';

/**
 * What else scrolls itself: the phone hand's sheet, capped to the room above the HUD's tab and scrolled past that (frame.css), as at 200% text. It is read a window at
 * a time as a dialog is, and a line its scroll cuts is read where the sheet has scrolled it whole (the gatherer's own scroll's cut, e2e/glass-text-page.ts).
 */
const SELF_SCROLLER = `${LENS_SCROLLER}, .kb-hand-drawer:not([hidden])`;

/** How far the window moves between reads: less than its clear band (below) by more than any line is tall. */
const OVERLAP = 240;

/**
 * Every line of glass text on the page as it stands, read and judged; [] is clean. With `panel`, the lines of that overlay panel alone (the spotlight's), read
 * against `overlays.tips`. With `planted`, the ceilings of the surfaces a poison has redrawn (`brighter`, below), in place of the file's for those surfaces.
 */
async function measure(page: Page, panel?: string, planted?: Readonly<Record<string, SurfaceCeilings>>): Promise<string[]> {
  /* Entrances are over: a line is read where it rests and at its full opacity. */
  await settled(page);
  /*
   * The smoke as it is drawn, not its ground alone: every smoke on the page has each layer's mask decoded (Smoke.tsx marks it drawn), and
   * each mask image is decoded, so the next frame paints it. A layer made late reads as solid ground, and a line on it as legible.
   */
  await page.waitForFunction(() => [...document.querySelectorAll('.kb-smoke-layers')].every((el) => el.hasAttribute('data-kb-drawn')), null, { timeout: 30_000 });
  await page.evaluate(async () => {
    const urls = new Set([...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el) => /url\("?([^")]+)"?\)/u.exec(el.style.getPropertyValue('--kb-field-mask'))?.[1]).filter((u): u is string => !!u));
    await Promise.all([...urls].map(async (src) => { const img = new Image(); img.src = src; await img.decode().catch(() => undefined); }));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.addScriptTag({ content: GATHERER });
  const { phone, key, height, paneSolid } = await page.evaluate(() => ({
    phone: document.documentElement.dataset.kbLayout === 'phone',
    key: document.documentElement.dataset.kbGlassKey ?? 'standard',
    height: innerHeight,
    /* Where the browser cannot blur the root is marked (apply.ts), and a line in a pane is read against the kind's solid worst. */
    paneSolid: document.documentElement.hasAttribute('data-kb-pane-solid'),
  }));
  const palette = paletteOf(glass, key);
  const facts = new Map<string, TextFact>();
  const seen = new Map<string, string>();
  /* Every line a full read of the page finds (the first window's), and every line the windows reached. After the first window each
     read is `near`, which passes over nodes outside the window, so the two must come out the same set. */
  const full = new Map<string, string>();
  const reached = new Set<string>();
  const width = page.viewportSize()?.width ?? 0;
  /* A dialog that scrolls itself (an anchored popover has only the room above its post) is read a window at a time as well. */
  const readWindow = async () => {
    /* Reads are full until one has found a line, so `seen` lists every line and a line that never lies wholly in a window is still
       found; after that a window reads only the nodes it shows. */
    const first = seen.size === 0;
    const lines = await page.evaluate(([only, near]) => (globalThis as Bundled).kbGlassText.gather(only, near), [panel, !first] as const);
    for (const l of lines) {
      seen.set(l.key, l.name);
      if (first) full.set(l.key, l.name);
      if (!first || (l.box.y + l.box.height > 0 && l.box.y < height && l.box.x + l.box.width > 0 && l.box.x < width)) reached.add(l.key);
    }
    const fresh = lines.filter((l) => l.inView && !facts.has(l.key));
    if (fresh.length) {
      const shoot = async (smoke: boolean) => {
        await page.evaluate((s) => (globalThis as Bundled).kbGlassText.hideText(true, s), smoke);
        /* The capture disables animations, and would draw the phone hand's scroll-driven card poses as though they were not there: they are held as drawn. */
        const release = await holdScrollDriven(page);
        try {
          return (await page.screenshot({ animations: 'disabled', caret: 'hide' })).toString('base64');
        } finally { await release(); }
      };
      const png = await shoot(true);
      /* Under high contrast, the same window with the smoke taken away: solid ground is ground the smoke changes nothing on. */
      const bare = key === 'high' ? await shoot(false) : undefined;
      await page.evaluate(() => (globalThis as Bundled).kbGlassText.hideText(false));
      const stats = await page.evaluate(([shot, boxes, without]) => (globalThis as Bundled).kbGlassText.pixels(shot, boxes, without), [png, fresh.map((l) => l.box), bare] as const);
      fresh.forEach((l, i) => facts.set(l.key, { ...l, ...stats[i]! }));
    }
  };
  /*
   * The sticky menu bar covers the window's head, which the gatherer passes over (a bar that is not sticky covers nothing), and the HUD docked at the foot covers
   * its foot: the window moves by what is clear between them, less the overlap. An overlay's scroller starts under the bar's foot (shell.css), so its band is its
   * own height, less the title row of a dialog in it, which sticks at its top. It is measured at each step, as the gatherer measures it at each read, so the two
   * cannot disagree. A window with no room left would never move.
   */
  const step = async () => {
    const clear = await page.evaluate((overlap) => {
      const overlay = document.querySelector('.kb-glass-overlay');
      if (overlay) return overlay.clientHeight - (overlay.querySelector('.kb-glass-dialog-bar')?.getBoundingClientRect().height ?? 0) - overlap;
      const bar = document.querySelector('nav.kb-glass-menu');
      const top = bar && getComputedStyle(bar).position === 'sticky' ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
      const hud = document.querySelector('[aria-label="Game HUD"]');
      const foot = hud && getComputedStyle(hud).position === 'fixed' ? Math.min(innerHeight, hud.getBoundingClientRect().top) : innerHeight;
      return foot - top - overlap;
    }, OVERLAP);
    if (clear <= 0) throw new Error(`The window is ${height}px tall: the menu bar, the HUD and the ${OVERLAP}px overlap leave no room to move it`);
    return clear;
  };
  for (let y = 0; ; y += await step()) {
    const at = await page.evaluate((top) => {
      const scroller = document.querySelector('.kb-glass-overlay') ?? document.scrollingElement!;
      scroller.scrollTop = top;
      return new Promise<{ top: number; max: number }>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done({ top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight }))));
    }, y);
    /* A box that clips and does not scroll (`overflow: clip`) holds its scroll at the top however far it is asked: once a step moves it nowhere, it has no more to show. */
    for (let d = 0, was = -1; ; d += 1) {
      const dlg = await page.evaluate(([step, lens]) => {
        const el = document.querySelector<HTMLElement>(lens) ?? document.querySelector<HTMLElement>('.kb-glass-dialog');
        if (!el) return { top: 0, max: 0 };
        el.scrollTop = step;
        return new Promise<{ top: number; max: number }>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight }))));
      }, [d * (await page.evaluate((lens) => Math.max(60, ((document.querySelector(lens) ?? document.querySelector('.kb-glass-dialog'))?.clientHeight ?? 400) - 100), SELF_SCROLLER)), SELF_SCROLLER] as const);
      await readWindow();
      if (dlg.top >= dlg.max || dlg.top <= was) break;
      was = dlg.top;
    }
    if (panel || at.top >= at.max) break;
  }
  const faults = [...facts.values()].flatMap((f) => judge(f, { ceilings: f.surface === 'tips' ? TIPS_SURFACE : planted?.[f.surface] ?? CEILINGS[f.surface], palette, phone, high: key === 'high', paneSolid }));
  const never = [...seen].filter(([k]) => !facts.has(k)).map(([, name]) => `${name}: never lies wholly in the window, so it is cut off`);
  const unreached = [...full].filter(([k]) => !reached.has(k)).map(([, name]) => `${name}: no window read it, so the near read missed a line a full read finds`);
  if (facts.size === 0) faults.push('no glass text was found on the page');
  return [...faults, ...never, ...unreached];
}

/** Puts a style into the page: a poison's plant. */
const plant = (page: Page, css: string) => page.addStyleTag({ content: css });

/*
 * A brighter air, for the poisons that need a line whose ground is too bright for it. The glass look's haze (its Tasks 1 and 2) made every
 * recipe dim enough that a line in any text token may stand bare on it (the page recipe's full worst is 0.107, under every body ceiling but
 * the dim status colors'), and a dialog's frame is a pane (its Task 3), which dims its air further; so a calm moved off its text, or a line
 * taken out of its calm, left nothing to catch. Such a poison redraws its surface's smoke in one ink on every layer, white at 0.8, and the
 * judgment reads that surface at the ceilings the guard itself works out for the redrawn recipe (tools/check-glass-contrast.mjs's
 * `glassCeilings`, on glass.json with the recipe replaced): its full worst (0.797) is over every text token's body ceiling, its calmed worst
 * (0.054) under them, and a pane's worst over it (0.075) over a class's large color's ceiling as body text (Heel's, 0.0617) and under its
 * large one (0.1175). The ceilings are the guard's, not the poison's, so the model and the drawing stay one.
 */
const BRIGHT_INK = '#ffffff';
const BRIGHT_ALPHA = 0.8;

/** Redraws `surface`'s smoke in the bright ink, and returns the ceilings the judgment reads it at. */
async function brighter(page: Page, surface: string): Promise<Record<string, SurfaceCeilings>> {
  const recipe = CEILINGS[surface]!.recipe;
  const redrawn = structuredClone(glass) as GlassColors & { smoke: { recipes: Record<string, { colors: unknown[]; narrowColors?: unknown[] }> } };
  const ink = { color: BRIGHT_INK, opacity: BRIGHT_ALPHA };
  const was = redrawn.smoke.recipes[recipe]!;
  redrawn.smoke.recipes[recipe] = { ...was, colors: was.colors.map(() => ink), ...(was.narrowColors ? { narrowColors: was.narrowColors.map(() => ink) } : {}) };
  const { glassCeilings } = await import('../tools/check-glass-contrast.mjs');
  await plant(page, `.kb-smoke[data-kb-surface='${surface}'] .kb-smoke-layer { background-color: color-mix(in srgb, ${BRIGHT_INK} ${BRIGHT_ALPHA * 100}%, transparent) !important; transition: none !important; }`);
  const surfaces = glassCeilings(redrawn).surfaces as Record<string, SurfaceCeilings>;
  return { [surface]: surfaces[surface]! };
}

/** A number in a pattern, as the judgment writes it. */
const num = (n: number) => String(n).replace('.', '\\.');

const SIZES = [['1920×1080', { width: 1920, height: 1080 }], ['a phone, 390×844', { width: 390, height: 844 }]] as const;

for (const [label, viewport] of SIZES) {
  test.describe(`at ${label}`, () => {
    test.use({ viewport });
    for (const s of [...PAGES, ...OVERLAYS, ...FIXTURE_OVERLAYS, ...STORIES]) {
      test(`${s.name.replace(' › ', ' > ')}: every line of glass text is legible on its smoke`, async ({ page }) => {
        /* The same read as the text sizes' and high contrast's below, at the default preferences: the Strategy Guide rewritten in Gabe's voice
           (#1133) takes about 23s alone at 1920×1080, and CI crossed the default 30s on it (PR #1150), so it gets their 90s. 90s still ends a hang. */
        test.setTimeout(90_000);
        await open(page, s);
        expect(await measure(page)).toEqual([]);
      });
    }
  });
}

/*
 * The panes (the glass look plan, Task 3). A line in a pane is read against the kind's worst pixel in the ceilings file (e2e/glass-text.ts), so the
 * gatherer must find the pane: the story's lines are gathered with their pane (the story is read as the page draws it with the other stories,
 * above), and again with the root marked `data-kb-pane-solid`, as apply.ts marks it where the browser cannot blur, so the solid fill is held
 * to the same ratios.
 */
for (const [label, viewport] of SIZES) {
  test.describe(`the panes, at ${label}`, () => {
    test.use({ viewport });
    test('the gatherer finds each line\'s pane, by kind', async ({ page }) => {
      await open(page, PANES);
      await settled(page);
      await page.addScriptTag({ content: GATHERER });
      const found = await page.evaluate(async () => (await (globalThis as Bundled).kbGlassText.gather()).map((l) => ({ name: l.name, pane: l.pane?.kind ?? null })));
      for (const [words, kind] of [['A pane', 'pane'], ['The menu bar', 'bar'], ['The title slab', 'slab'], ['A resting control', 'control']] as const) {
        expect(found.find((l) => l.name.includes(`"${words}`))?.pane, words).toBe(kind);
      }
      expect(found.filter((l) => l.pane === null).length, 'the lines outside any pane are the page head\'s and the menu bar\'s').toBeGreaterThan(0);
    });
    test('and on the solid fill, where the root is marked pane-solid', async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, PANES);
      await page.evaluate(() => document.documentElement.setAttribute('data-kb-pane-solid', ''));
      expect(await measure(page)).toEqual([]);
    });
  });
}

/*
 * A gradient pseudo-element that a mask or a clip-path cuts is not a full-box opaque well: the part the mask takes away shows what is under it, so the gatherer
 * (wellsOf) does not count it as the ground a line stands on. Planted on the line's own element: a plain opaque ::before is counted (the control, so the
 * plant is known to reach the gatherer's read), and the same one with a mask or a clip is not.
 */
test.describe('a masked or clipped pseudo-element is no opaque ground', () => {
  const PLANT = (extra: string) => `[data-kb-poison]{position:relative !important} [data-kb-poison]::before{content:'';position:absolute;inset:0;background:linear-gradient(rgb(0, 0, 0),rgb(0, 0, 0));${extra}}`;
  const wellsOfLine = async (page: Page) => {
    await settled(page);
    await page.addScriptTag({ content: GATHERER });
    return page.evaluate(async () => {
      const el = [...document.querySelectorAll('.kb-glass-page *')].find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').includes('A pane')))!;
      el.setAttribute('data-kb-poison', '');
      const lines = await (globalThis as Bundled).kbGlassText.gather();
      return lines.find((l) => l.name.includes('"A pane'))!.wells.length;
    });
  };
  for (const [label, extra] of [['a mask-image', 'mask-image:linear-gradient(black,transparent);-webkit-mask-image:linear-gradient(black,transparent)'], ['a clip-path', 'clip-path:inset(0 60% 0 0)']] as const) {
    test(`${label} on it`, async ({ page }) => {
      await open(page, PANES);
      const base = await wellsOfLine(page);
      await page.reload();
      await open(page, PANES);
      await plant(page, PLANT(''));
      const plain = await wellsOfLine(page);
      expect(plain, 'an unmasked opaque pseudo-element is a well (the plant reaches the read)').toBeGreaterThan(base);
      await page.reload();
      await open(page, PANES);
      await plant(page, PLANT(extra));
      expect(await wellsOfLine(page), `${label} takes it out of the wells`).toBe(base);
    });
  }
});

/*
 * The calm is drawn outside its element (engine/ui/glass/Calm.tsx, calm.css): the region adds no padding,
 * and the rect the smoke draws for it is blurred by the theme's feather, 60px (the phone's half of it,
 * 30px), and drawn out past the region's box by two blurs on every side, so the falloff lies outside the
 * box. Read as the browser computes it, which an inline root style must not outrank.
 */
for (const [label, viewport, blur] of [['1440 wide', { width: 1440, height: 900 }, 60], ['the phone, 390 wide', { width: 390, height: 844 }, 30]] as const) {
  test(`a calm region adds no padding, and its rect is blurred by the feather and drawn out past the box by two blurs, at ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, PAGES.find((p) => p.path === '/season?tab=rankings')!);
    for (const sel of ['.kb-rankings-lead']) {
      const got = await page.locator(`${sel}[data-kb-calm-region]`).evaluate((el) => {
        const s = getComputedStyle(el);
        const rect = [...document.querySelectorAll('.kb-smoke-calm')].find((r) => (r as Element & { kbRegion?: Element }).kbRegion === el)!;
        const b = getComputedStyle(rect, '::before');
        return { padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft], inset: [b.top, b.right, b.bottom, b.left], filter: b.filter, opacity: b.opacity };
      });
      expect(got.padding, `${sel} padding`).toEqual(['0px', '0px', '0px', '0px']);
      expect(got.filter, `${sel} blur`).toBe(`blur(${blur}px)`);
      expect(got.inset.map(parseFloat), `${sel} backing`).toEqual(Array(4).fill(-2 * blur));
      expect(parseFloat(got.opacity), `${sel} opacity`).toBeCloseTo(0.85, 5);
    }
  });
}

/*
 * A role's size is the one place a text's size is said: the Main layout's px, and on the phone layout the role's phone px, by the
 * `--kb-glass-type-<role>-size` swap in tokens.css (the glass language design, section 10). A text that takes the body role's size
 * computes to glass.json's body `phone` in pixels on the phone layout and its `px` on the Main layout.
 */
const bodyRole = (JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')) as { type: { body: { px: number; phone: number } } }).type.body;
for (const [label, viewport, want, layout] of [['the Main layout, 1440 wide', { width: 1440, height: 900 }, bodyRole.px, 'main'], ['the phone layout, 390 wide', { width: 390, height: 844 }, bodyRole.phone, 'phone']] as const) {
  test(`a text at the body role computes to the role's ${layout === 'phone' ? 'phone' : 'Main'} size on ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, PAGES.find((p) => p.path === '/season?tab=rankings')!);
    /* Real elements whose rules take the body role (rankings.css: `.kb-rankings-lead` and a table body's cells read `--kb-glass-type-body-size`), and a probe that takes the role's name alone. */
    const real = await page.locator('.kb-rankings-lead, .kb-rankings-table tbody > tr > td.kb-rankings-rank').evaluateAll((els) => els.map((el) => getComputedStyle(el).fontSize));
    expect(real.length, 'a rankings lead and a rank cell').toBeGreaterThanOrEqual(2);
    for (const size of real) expect(size).toBe(`${want}px`);
    const got = await page.evaluate(() => {
      const probe = document.createElement('p');
      probe.style.cssText = 'font-size: var(--kb-glass-type-body-size)';
      probe.textContent = 'body';
      document.body.append(probe);
      const out = { layout: document.documentElement.dataset.kbLayout ?? 'main', size: getComputedStyle(probe).fontSize };
      probe.remove();
      return out;
    });
    expect(got.layout === 'phone' ? 'phone' : 'main').toBe(layout);
    expect(got.size).toBe(`${want}px`);
  });
}

/*
 * The HUD's geometry is main's (read at 82599ef, at 1440 and 390): no word moves, the glass keeps its
 * height and no box takes a tap from the controls beside it. A box sized by its words is measured a pixel
 * or two apart by two Chromiums' text metrics (CI's clock was 132px wide where a local one was 134), so
 * each box is held within HUD_SLACK of main's, the board comparer's size tolerance, and the height exactly.
 */
const HUD_SLACK = 4;
const nearly = (got: Record<string, number | number[]>, want: Record<string, number | number[]>) => {
  expect(Object.keys(got).sort()).toEqual(Object.keys(want).sort());
  for (const [key, w] of Object.entries(want)) {
    const g = got[key]!;
    if (typeof w === 'number') expect(g, key).toBe(w);
    else (g as number[]).forEach((v, i) => expect(Math.abs(v - w[i]!), `${key}[${i}] is ${v}, main's ${w[i]}`).toBeLessThanOrEqual(HUD_SLACK));
  }
};
test.describe('the HUD keeps its geometry', () => {
  const read = (page: Page) => page.evaluate(() => {
    const top = document.querySelector('.kb-hud')!.getBoundingClientRect().top;
    const at = (sel: string) => { const b = document.querySelector(sel)!.getBoundingClientRect(); return [b.left, b.top - top, b.width, b.height].map(Math.round); };
    return { height: Math.round(document.querySelector('.kb-hud')!.getBoundingClientRect().height), avatar: at('.kb-hud-avatar'), select: at('.kb-hud-select'), aura: at('.kb-hud-aura-legend'), orbs: at('.kb-hud-orbs'), clock: at('.kb-hud-clock-time') };
  });
  test('at 1440', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { name: 'HUD', path: '/b/general' });
    /* The clock stands over Menu's leaning edge, 22px right and 9px down of where it stood before the right side's restyle (PR #951; engine/ui/frame/frame.css: `--kb-hud-row-width` sets its left, `--kb-hud-clock-top` its top). Its words are 120px wide and 30px tall where they were 134 and 34: they are drawn at most at the size that holds the longest time on one line (`.kb-hud-clock`, issue #2492). */
    nearly(await read(page), { height: 212, avatar: [59, 72, 84, 84], select: [256, 129, 151, 52], aura: [500, 10, 452, 29], orbs: [500, 47, 452, 113], clock: [1002, 68, 120, 30] });
  });
  test('at 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, { name: 'HUD', path: '/b/general' });
    const g = await read(page);
    /* The picker is 104px wide where main's was 96: the bar's column gap is the `xs` step (8px) where main's was 10px. The mapping gives `s` for 10 (it covers 10 to 13), but `s` starves the longest mask name in the picker (e2e/onboarding-polish.spec.ts), so the layout takes the next step down, `xs`, as the plan's "fix the layout with a step" allows (docs/plans/2026-12-03-glass-language-design.md section 10). */
    /* The phone's HUD takes the desk's tab (docs/plans/2026-12-12-phone-hud-tab-plan.md, Task 1): the orbs stand in the tab's row, the first, centered over the window, and the controls one row lower. */
    /* The picker is 114px wide where it was 98 (the bell and Menu are 48px, so the cluster is 184px where it was 200, issue #2043). It was 98px where it was 104: the bell, Menu and the hand are one cluster as wide as its widest state, here the default one, 200px where the three stood in 194 (the bell is Menu's width, 60px where it was 52), and the picker takes the rest of the row (issue #2018 and the owner's answers on it, the second of which took the armed hand's cap to 8rem; e2e/phone-hud-buttons.spec.ts holds the cluster). */
    nearly({ height: g.height, avatar: g.avatar, select: g.select, orbs: g.orbs }, { height: 124, avatar: [16, 60, 44, 44], select: [68, 69, 114, 48], orbs: [32, 8, 327, 30] });
  });
  for (const [label, viewport] of SIZES) {
    test(`no box takes the taps of the Menu control, the Hand or the picker's kinds, at ${label}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, { name: 'HUD', path: '/b/general' });
      const tapped = (sel: string) => page.locator(sel).first().evaluate((el) => {
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return hit !== null && el.contains(hit);
      });
      expect(await tapped('.kb-hud-menu'), 'Menu').toBe(true);
      expect(await tapped('.kb-hud-hand'), 'Hand').toBe(true);
      await open(page, OVERLAYS.find((o) => o.name.startsWith('The React picker'))!);
      /* A picker capped to its room scrolls its kinds: each is read where it is scrolled into view. */
      const kinds = await page.locator('.kb-picker-kind').evaluateAll((els) => els.map((el) => {
        el.scrollIntoView({ block: 'nearest' });
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return hit !== null && el.contains(hit);
      }));
      expect(kinds.length).toBeGreaterThan(0);
      expect(kinds.filter((ok) => !ok)).toEqual([]);
    });
  }
});

/*
 * High contrast (Settings › Accessibility; the design's section 4.5): every line of glass text
 * stands on solid ground (engine/ui/glass/contrast.css), with the high key on the root, so each
 * line is also held to the high key's colors. It is chosen as a player chooses it, by keyboard
 * (the radios are hidden inputs, as e2e/glass-preferences.spec.ts chooses them), and it is the
 * account's, so it holds across the load that opens each screen. Sign-in and register are left
 * out: signed out, no account's contrast applies (e2e/glass-preferences.spec.ts reads them under
 * the mark alone).
 */
async function chooseHighContrast(page: Page) {
  await page.goto('/settings');
  await page.getByRole('radiogroup', { name: 'Contrast' }).getByRole('radio', { name: 'High' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-kb-contrast', 'high');
  await expect(page.locator('html')).toHaveAttribute('data-kb-glass-key', 'high');
}

/* The boards' fixture signs in its own account, which has no preference; the HUD is read on the demo world's board, as the player who chose it. */
const onTheAccount = (s: Probe): Probe => (s.path.includes('fixture=boards') ? { name: 'The HUD, on a board page', path: '/b/general' } : s);

/*
 * Text size (Settings › Accessibility): the glass's words grow with the player's choice, from 150% up
 * on the Phone board's layout, and every line is held to the same rules at every size, its calm
 * growing with it. Chosen as a player chooses it, by keyboard, and kept by the account across the
 * load that opens each screen; signed-out screens are left out, as no account's size applies there.
 * 200% is read at both widths, 125% and 150% at 1920 and at 1280, where the Main board's layout is
 * drawn scaled (the phone at 390 is on the Phone board's layout at every size, and is read at 200%).
 */
async function chooseTextSize(page: Page, size: string) {
  await page.goto('/settings');
  await page.getByRole('radiogroup', { name: 'Text size' }).getByRole('radio', { name: `${size}%` }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-kb-text-size', size);
}

/* The Main board's layout drawn at the window's scale: 1280 is 1280/1440 of it, between the switch and the board's width. */
const SCALED = ['1280×1080, the Main board\'s layout scaled', { width: 1280, height: 1080 }] as const;

const TEXT_SIZES: readonly (readonly [string, readonly (readonly [string, { readonly width: number; readonly height: number }])[]])[] = [
  ['125', [SIZES[0], SCALED]],
  ['150', [SIZES[0], SCALED]],
  ['200', SIZES],
];

test('at 125% text the HUD\'s avatar grows on both sides with its plate, square', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await chooseTextSize(page, '125');
  await open(page, onTheAccount(PAGES.find((p) => p.path.includes('moment=01-main'))!));
  const box = await page.locator('.kb-hud-avatar').boundingBox();
  expect(box!.height).toBeCloseTo(105, 0);
  expect(box!.width).toBeCloseTo(box!.height, 0);
});

/*
 * The phone HUD's avatar stands beside the name, whole inside the HUD and clear of the name's and the label's boxes, on a tall window and on a short one (a
 * phone browser with its toolbar shows about 664px): it was once drawn low, under the name and past the HUD's foot, because the desk layout's offsets moved
 * it when it was made `relative`.
 */
for (const [label, viewport, size] of [['390x844', { width: 390, height: 844 }, '100'], ['390x664, a short window', { width: 390, height: 664 }, '100'], ['390x844 at 125% text', { width: 390, height: 844 }, '125']] as const) {
  test(`the phone HUD's avatar sits whole beside the name, clear of it, at ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    if (size !== '100') await chooseTextSize(page, size);
    await open(page, onTheAccount(PAGES.find((p) => p.path.includes('moment=01-main'))!));
    const boxes = await page.evaluate(() => {
      const b = (sel: string) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
      return { hud: b('.kb-hud'), avatar: b('.kb-hud-avatar'), name: b('.kb-hud-select'), label: b('.kb-hud-swap-label') };
    });
    const { hud, avatar } = boxes;
    expect(avatar.left, 'inside the HUD, left').toBeGreaterThanOrEqual(hud.left);
    expect(avatar.top, 'inside the HUD, top').toBeGreaterThanOrEqual(hud.top);
    expect(avatar.right, 'inside the HUD, right').toBeLessThanOrEqual(hud.right);
    expect(avatar.bottom, 'inside the HUD, bottom').toBeLessThanOrEqual(hud.bottom + 0.5);
    expect(avatar.bottom, 'inside the window').toBeLessThanOrEqual(viewport.height);
    const apart = (a: typeof avatar, c: typeof avatar) => a.right <= c.left + 0.5 || c.right <= a.left + 0.5 || a.bottom <= c.top + 0.5 || c.bottom <= a.top + 0.5;
    expect(apart(avatar, boxes.name), 'clear of the name').toBe(true);
    expect(apart(avatar, boxes.label), 'clear of "Posting as"').toBe(true);
  });
}

/*
 * A Choice's words stand inside their face: the Turn's two loudness tabs share a column, and at 200% text on a phone "Announced." is wider than half of it. A tab's own `max-width: 100%` lets
 * it shrink below its words (a percentage max-width clamps a flex item's automatic minimum), so the word ran out of the tab and over its slanted hairline, and the hairline's pale pixels
 * stood under the word. Each option now asks for the room of its words, and the two stack where they do not fit side by side.
 */
test('the Turn\'s loudness tabs hold their words inside their faces at 200% text on a phone', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await chooseTextSize(page, '200');
  await open(page, [...PAGES, ...OVERLAYS].find((p) => p.name === 'The Turn modal, from My characters')!);
  const tabs = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-turn-loud-row .kb-glass-choice-option .kb-glass-tab')].map((tab) => {
    const label = tab.querySelector<HTMLElement>('.kb-glass-label')!;
    const cs = getComputedStyle(tab);
    return { text: label.textContent, label: label.offsetWidth, room: tab.offsetWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2 * parseFloat(cs.borderLeftWidth) };
  }));
  expect(tabs.length, 'the Turn has its two loudness tabs').toBe(2);
  for (const t of tabs) expect(t.label, `"${t.text}" (${t.label}px) fits the room inside its tab (${t.room}px)`).toBeLessThanOrEqual(t.room + 0.5);
});

for (const [size, widths] of TEXT_SIZES) {
  test.describe(`at ${size}% text`, () => {
    for (const [label, viewport] of widths) {
      test.describe(`at ${label}`, () => {
        test.use({ viewport });
        for (const s of [...PAGES, ...OVERLAYS].filter((x) => !x.signedOut).map(onTheAccount)) {
          test(`${s.name.replace(' › ', ' > ')}: every line of glass text is legible on its smoke`, async ({ page }) => {
            /* Every line's pixels are read, against its smoke and under each preference: the Strategy Guide at 200% is read in
               many windows, and with tests spread fully parallel (playwright.config.ts) several of these share a machine. 90s still ends a hang. */
            test.setTimeout(90_000);
            await chooseTextSize(page, size);
            await open(page, s);
            await expect(page.locator('html')).toHaveAttribute('data-kb-text-size', size);
            expect(await measure(page)).toEqual([]);
          });
        }
      });
    }
  });
}

test.describe('under high contrast', () => {
  for (const [label, viewport] of SIZES) {
    test.describe(`at ${label}`, () => {
      test.use({ viewport });
      for (const s of [...PAGES, ...OVERLAYS].filter((x) => !x.signedOut).map(onTheAccount)) {
        test(`${s.name.replace(' › ', ' > ')}: every line of glass text stands on solid ground`, async ({ page }) => {
          /* The same read as the text sizes' (every line's pixels, against its smoke): the Strategy Guide grows a sheet with every card the
             instance adds, so it outgrew the default 30s at 1920×1080 when Buzzkill joined it. 90s still ends a hang, as above. */
          test.setTimeout(90_000);
          await chooseHighContrast(page);
          await open(page, s);
          await expect(page.locator('html')).toHaveAttribute('data-kb-glass-key', 'high');
          expect(await measure(page)).toEqual([]);
        });
      }
    });
  }

  test('the poison: a line in a color the high key does not name is named', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await chooseHighContrast(page);
    await open(page, PAGES.find((p) => p.path === '/season?tab=rankings')!);
    /* The standard key's --kb-glass-text-2, which the high key lifts to #f1ecff. */
    await plant(page, '.kb-rankings-lead { color: #e4def7 !important; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead \(surface rankings\): its color rgb\(228, 222, 247\) is not one of the glass's text colors in the high key$/u));
  });

  test('the poison: a line on solid ground too bright for its color at 7:1 is named', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await chooseHighContrast(page);
    await open(page, PAGES.find((p) => p.path === '/season?tab=rankings')!);
    /* The column is laid on the ground under high contrast (contrast.css); drawn white, it is still solid, and far too bright for the high key's white text. */
    await plant(page, '.kb-glass-content { background: #ffffff !important; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead \(surface rankings\): under high contrast its brightest pixel, luminance 1\.0000, is not under the 7:1 ceiling 0\.1 for its color, rgb\(255, 255, 255\)$/u));
  });

  /*
   * The smoke draws a layer only once its mask has decoded (engine/ui/glass/field.ts, a baked image the browser fetches and decodes off the main path),
   * and until then shows its ground alone, which the high key reads as solid. Under load that came after the shots: CI read the
   * line below as on solid ground and found nothing. The masks come late here, by 3s, so a measure that does not wait for
   * the smoke to be drawn reads it bare.
   */
  for (const late of [false, true]) test(`the poison: one line left on the smoke is named${late ? ', with the smoke\'s masks coming late' : ''}`, async ({ page }) => {
    if (late) {
      await page.route(/\/(?:wide|narrow)-\d+x\d+-\d+-[\w-]+\.webp$/u, async (route) => { await new Promise((done) => setTimeout(done, 3000)); await route.continue(); });
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await chooseHighContrast(page);
    await open(page, PAGES.find((p) => p.path === '/season?tab=rankings')!);
    /* One line of the page's own, left on its smoke below the column, with no ground under it. */
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      const p = document.createElement('p');
      p.className = 'kb-rankings-lead kb-planted';
      p.style.cssText = 'position: absolute; z-index: 1; left: 0; right: 0; top: 700px; margin: 0; text-align: center';
      p.textContent = 'A line the high contrast ground was not laid under, across the smoke from one edge of the window to the other.';
      glassPage.append(p);
    });
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead\.kb-planted \(surface rankings\): under high contrast the smoke shows through under it \(it changes a channel by \d+ levels\), not solid ground$/u));
  });
});

/*
 * The poisons: each defect the measurement exists to catch, planted in a real page, and named by
 * it. The web plan's five (the fifth, under high contrast, is above) and the glass plan's section
 * 6 two. Each plant lives only in its own test's page.
 */
test.describe('the instance\'s drawn art', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('the poison: a line in a color no token names is named, and the same line marked as the machine\'s art is left alone', async ({ page }) => {
    await open(page, PAGES.find((p) => p.path === '/vending')!);
    const plantLine = (art: boolean) => page.locator('.kb-vending-panel').evaluate((list, marked) => {
      document.querySelector('.kb-planted')?.remove();
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'color: #2ef0a0; font-size: 21px; margin: 0';
      if (marked) p.setAttribute('data-kb-art', '');
      p.textContent = 'A line printed on the machine in a color no token names.';
      list.append(p);
    }, art);
    await plantLine(false);
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-planted \(surface vending\): its color rgb\(46, 240, 160\) is not one of the glass's text colors in the standard key$/u));
    await plantLine(true);
    expect((await measure(page)).filter((m) => m.includes('kb-planted'))).toEqual([]);
  });
});

/*
 * The picked slot and the armed card are marked by a glow (box-shadow), which forced colors
 * (Windows High Contrast) drop: each is also marked by a border in the system's Highlight there.
 */
test.describe('the picked slot and the armed card in forced colors', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('are ringed in Highlight, and a slot that is not picked is not', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, PAGES.find((p) => p.path === '/vending')!);
    const slots = page.locator('button.kb-vending-slot');
    await slots.first().click();
    const ring = (selector: string) => page.locator(selector).first().evaluate((el) => {
      const probe = document.createElement('div');
      probe.style.cssText = 'forced-color-adjust: none; color: Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).color;
      probe.remove();
      const ring = getComputedStyle(el, '::after');
      /* In the element's own px: a slot's card is drawn at the machine's `zoom` (vending.css), which scales its 3px ring with it (the browser snaps the scaled width, so whole px). */
      const zoom = (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
      return { style: ring.borderTopStyle, width: `${Math.round(parseFloat(ring.borderTopWidth) / zoom)}px`, highlight: ring.borderTopColor === highlight };
    });
    expect(await ring('button.kb-vending-slot[aria-pressed="true"]')).toEqual({ style: 'solid', width: '3px', highlight: true });
    expect((await ring('button.kb-vending-slot[aria-pressed="false"]')).style).not.toBe('solid');
    await page.locator('button.kb-vending-slot .kb-postcard').first().evaluate((card) => card.setAttribute('data-armed', ''));
    expect(await ring('.kb-postcard[data-armed]')).toEqual({ style: 'solid', width: '3px', highlight: true });
  });
});

/*
 * The spotlight's panel (engine/ui/tips/Spotlight.tsx), the HUD tour's first step as a new account sees it (e2e/onboarding.ts). It stands on
 * `--kb-glass-pane-solid` (a solid pane's face, at its own alpha) over a scrim over the board, not on smoke, so tools/check-glass-contrast.mjs reads it as an overlay sheet and writes
 * its worst pixel and each token's ceiling (`overlays.tips`); the lines of the panel are read here against those. One scene is the panel
 * beside its target over a light board page at 1920×1080, the other the phone's sheet at 390×844 over the board on the phone layout.
 */
test.describe('the spotlight\'s first step', () => {
  const PANEL = '.kb-tips .kb-tips-panel';
  const open = async (page: Page) => {
    await signInUnseasonedOnBoard(page);
    await expect(page.locator(PANEL)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  };

  test.describe('beside its target over a light board page at 1920×1080', () => {
    test.use({ viewport: { width: 1920, height: 1080 }, colorScheme: 'light' });

    test('every line of the panel is legible on the sheet', async ({ page }) => {
      await open(page);
      expect(await page.evaluate(() => document.documentElement.dataset.kbLayout)).not.toBe('phone');
      /* The worst case behind the scrim is white: the page ground's channels are all high. At 1920 the board is a window over the glass ground, so the body is the
         dark glass ground and the page under the panel is the window's own ground (`.kb-frame-ground`, the frame's first child). */
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('.kb-frame > .kb-frame-ground')!).backgroundColor)).toMatch(/^rgb\((2[0-5]\d), (2[0-5]\d), (2[0-5]\d)\)$/u);
      expect(await measure(page, PANEL)).toEqual([]);
    });

    test('the poison: a face drawn at 0.3 over a scrim drawn at the step soft is named', async ({ page }) => {
      await open(page);
      await plant(page, '.kb-tips .kb-tips-panel > .kb-glass-pane-face { background: rgba(7, 5, 13, 0.3) !important; } .kb-tips-dim { background: color-mix(in srgb, var(--kb-glass-ground) var(--kb-glass-strength-soft), transparent) !important; }');
      expect(await measure(page, PANEL)).toContainEqual(expect.stringMatching(/\(surface tips\): its brightest pixel, luminance 0\.\d+, is not under the ceiling 0\.\d+ for --kb-glass-[\w-]+ as body text on surface tips \(recipe tips\)$/u));
    });
  });

  test.describe('as the phone\'s sheet at 390×844 over the dark board', () => {
    /* The device's dark: an account with no choice of its own follows the device (e2e/a11y.spec.ts reads both schemes the same way). */
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

    test('every line of the panel is legible on the sheet', async ({ page }) => {
      await open(page);
      expect(await page.evaluate(() => document.documentElement.dataset.kbLayout)).toBe('phone');
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toMatch(/^rgb\((\d|[1-5]\d), /u);
      expect(await measure(page, PANEL)).toEqual([]);
    });
  });
});

/*
 * The lit row (the glass flat controls plan, Task 4; before it, the glass look plan, Task 9): a row of the standings under the keys or the pointer is the soft tint of the neon over the
 * field with the neon edge and the light's sheen, and every word in it, its class's tag included, keeps the color it has at rest. The tint is the row's `::after`
 * (rankings.css), an ancestor of every cell's words, so each line is read against it; the tall window holds the whole table, so a hover is not moved by the read's scrolling. The board's
 * moment has the player's own rows first (washed, with a filled class) and, fourth, a public reveal.
 */
test.describe('a lit row of the standings', () => {
  test.use({ viewport: { width: 1440, height: 2000 } });
  /* The Rankings board's moment (e2e/boards/13-rankings.ts): the player's own three rows with their classes, and Gloomba's public reveal. */
  const rankings: Probe = { name: 'Rankings, on the Rankings board\'s moment', path: '/?fixture=boards&moment=13-rankings' };
  const link = (page: Page, n: number) => page.locator('.kb-rankings-table tbody > tr').nth(n).locator('a.kb-rankings-link');

  for (const [way, row] of [['the keys', 0], ['the keys', 3], ['a pointer', 0], ['a pointer', 3]] as const) {
    test(`under ${way}, row ${row + 1} stands legible: its words keep their colors on the tint and the tags keep their looks`, async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, rankings);
      const readRow = () => page.locator('.kb-rankings-table tbody > tr').nth(row).evaluate((tr) => {
        const look = (el: Element | null) => (el ? { bg: getComputedStyle(el).backgroundColor, ink: getComputedStyle(el).color, ring: getComputedStyle(el).boxShadow, edge: getComputedStyle(el).borderTopColor } : null);
        return {
          ink: getComputedStyle(tr.querySelector('td.kb-rankings-standing')!).color,
          fill: getComputedStyle(tr, '::after').backgroundImage,
          own: tr.hasAttribute('data-kb-own'),
          tags: { filled: look(tr.querySelector("[data-kb-tone='class']:not(.kb-rankings-revealed)")), revealed: look(tr.querySelector('.kb-rankings-revealed')) },
        };
      });
      await page.mouse.move(0, 0);
      const rest = await readRow();
      /* Rows 1 to 3 are the player's own, washed at rest (#2842); any other draws nothing. */
      const own = row < 3;
      expect(rest.own).toBe(own);
      expect(rest.fill, 'at rest the row draws no tint, but for the wash of the player\'s own').toMatch(own ? /gradient/u : /^none$/u);
      if (way === 'the keys') {
        await page.keyboard.press('Shift');
        await link(page, row).focus();
      } else {
        const box = (await page.locator('.kb-rankings-table tbody > tr').nth(row).locator('td.kb-rankings-rank').boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      }
      /* The row is lit: its tint is drawn, and its words and tags keep the colors they had at rest (the glass's text and the tags' own looks, not the dark ink the row's neon fill once made). */
      const lit = await readRow();
      expect(lit.fill).toMatch(/gradient/u);
      expect(lit.fill, 'and it is not what the row draws at rest').not.toBe(rest.fill);
      expect(lit.ink, 'the standing keeps its resting color').toBe(rest.ink);
      expect(lit.ink, 'and it is not the dark ink').not.toBe('rgb(0, 8, 10)');
      expect(lit.tags, 'the tags keep their looks').toEqual(rest.tags);
      /* Each row of the moment has the tags it is known by, and the others have none: rows 1 to 3 are the player's own (a filled class), row 4 is Gloomba's public reveal. */
      if (own) {
        expect(lit.tags.filled, `row ${row + 1} has its class, filled`).not.toBeNull();
        expect(lit.tags.revealed).toBeNull();
      } else {
        expect(lit.tags.revealed, `row ${row + 1} has the public reveal`).not.toBeNull();
        expect(lit.tags.filled).toBeNull();
      }
      expect(await measure(page)).toEqual([]);
    });
  }

  test('the poison: a word a lit row keeps in the dark ink on its dark tint is named', async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, rankings);
    await plant(page, '.kb-rankings-table tbody > tr:has(.kb-rankings-link:focus-visible) td.kb-rankings-standing { color: #000a0c !important; }');
    await page.keyboard.press('Shift');
    await link(page, 0).focus();
    expect((await measure(page)).filter((m) => m.includes('kb-rankings-standing'))).not.toEqual([]);
  });

  /* A tint the words cannot stand on (a bright one, where the neon's soft step should be) is named: the guard reads the words against it, as it does against any panel. */
  test('the poison: a lit row whose tint is bright is named', async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, rankings);
    await plant(page, '.kb-rankings-table tbody > tr::after { background: #ffffff !important; }');
    await page.keyboard.press('Shift');
    await link(page, 0).focus();
    expect((await measure(page)).filter((m) => m.includes('kb-rankings-place') || m.includes('kb-rankings-link'))).not.toEqual([]);
  });

  /* The pointer's way is its own rule (inside the hover media), so it has its own poison: the same defect planted in the rule only a hovering pointer reaches. */
  test('the poison, under a pointer: a word a hovered row keeps in the dark ink on its dark tint is named', async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, rankings);
    await plant(page, '.kb-rankings-table tbody > tr:hover td.kb-rankings-standing { color: #000a0c !important; }');
    const box = (await page.locator('.kb-rankings-table tbody > tr').nth(0).locator('td.kb-rankings-rank').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    expect((await measure(page)).filter((m) => m.includes('kb-rankings-standing'))).not.toEqual([]);
  });
});

test.describe('the poisons, planted in a real page', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  const rankings = PAGES.find((p) => p.path === '/season?tab=rankings')!;

  /* The lead on the brighter air, and nothing else planted: it stands in its calm, and is clean, so what names it below is the defect alone. */
  const lead = async (page: Page) => {
    await open(page, rankings);
    const planted = await brighter(page, 'rankings');
    expect((await measure(page, undefined, planted)).filter((m) => m.includes('p.kb-rankings-lead'))).toEqual([]);
    return planted;
  };

  test('a calm moved off its text', async ({ page }) => {
    const planted = await lead(page);
    await plant(page, '.kb-smoke-calm::before { transform: translateX(900px); }');
    /* The brighter air's full worst is over the lead's ceiling, so the calm is what it needs. */
    expect(await measure(page, undefined, planted)).toContainEqual(expect.stringMatching(new RegExp(` p\\.kb-rankings-lead \\(surface rankings\\): lies outside its calm's interior .* by [\\d.]+px, and its recipe's full worst, ${num(planted.rankings!.worst)}, is not under the ceiling 0\\.152`, 'u')));
  });

  test('an uncalmed line on a recipe too bright for its color', async ({ page }) => {
    /* The owner's answer on #53 lets a line stand bare on a recipe dim enough (the Turn modal's); the characters surface redrawn brighter is over every body ceiling. */
    await open(page, PAGES.find((p) => p.path === '/characters')!);
    const planted = await brighter(page, 'characters');
    expect((await measure(page, undefined, planted)).filter((m) => m.includes('p.kb-page-head-lead'))).toEqual([]);
    await page.locator('.kb-page-head-lead').evaluate((el) => el.removeAttribute('data-kb-calm-region'));
    expect(await measure(page, undefined, planted)).toContainEqual(expect.stringMatching(new RegExp(` p\\.kb-page-head-lead \\(surface characters\\): stands in no calm, in no pane and on no opaque well, and its recipe's full worst, ${num(planted.characters!.worst)}, is not under the ceiling 0\\.1288 for --kb-glass-text-2 as body text on surface characters \\(recipe characters\\)`, 'u')));
  });

  test('a feather that reaches into the text', async ({ page }) => {
    const planted = await lead(page);
    await plant(page, '.kb-smoke-calm::before { inset: -4px !important; }');
    expect(await measure(page, undefined, planted)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead \(surface rankings\): lies outside its calm's interior \(its backing inset by its 120px feather\)/u));
  });

  test('a rect pulled in on the phone\'s HUD door', async ({ page }) => {
    /* The phone's HUD door stands in its own region; a rect drawn only to its box, with none of the reach, leaves the door's words in the falloff, and is named. Measured against the real page: the title stands inside the box under the tab and is not named; the line under it (34px out) and the note under the actions (9px out) are, and each for the stated reason. */
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, { name: 'The HUD, signed out', path: '/b/general', signedOut: true });
    expect((await measure(page)).filter((m) => m.includes('kb-hud-door'))).toEqual([]);
    await plant(page, '.kb-smoke-calm::before { inset: 0 !important; }');
    const named = (await measure(page)).filter((m) => m.includes('kb-hud-door'));
    expect(named).toContainEqual(expect.stringMatching(/ p\.kb-hud-door-line \(surface hud\): lies outside its calm's interior \(its backing inset by its 60px feather\) by 34px/u));
    expect(named.filter((m) => m.includes('h2.kb-hud-door-title'))).toEqual([]);
  });

  test('a 19px label', async ({ page }) => {
    await open(page, rankings);
    await plant(page, '.kb-glass-menu-tab { font-size: 19px !important; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"Season" in .*\(surface rankings\): inks 17\.\dpx at 19px of Barlow Condensed, under the floor of 18px of ink$/u));
  });

  test('with no overlay open, text a page marks inert is still read', async ({ page }) => {
    /* Only an open overlay's page is passed over (the gatherer reads the overlay alone); a page's own inert text is the player's to read, and is held like the rest. */
    await open(page, rankings);
    await page.locator('.kb-rankings-lead').evaluate((el) => el.setAttribute('inert', ''));
    await plant(page, '.kb-rankings-lead { color: rgba(228, 222, 247, 0.8) !important; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead \(surface rankings\): its color rgba\(228, 222, 247, 0\.8\) is translucent/u));
  });

  test('with the hand open, the HUD\'s inert faded parts are passed over, and a translucent line in a part that is not inert is still read', async ({ page }) => {
    /* The open hand is a modal: the plate, the aura, Alerts and Menu are inert and fade to 40% (frame.css), the page behind it. The gatherer must not read their dimmed text, nor skip all of the HUD. */
    await open(page, PAGES.find((p) => p.name === 'The hand, open')!);
    expect(await measure(page)).toEqual([]);
    const plantIn = (selector: string, id: string) => page.locator(selector).first().evaluate((host, cls) => {
      const p = document.createElement('p');
      p.className = cls;
      p.style.cssText = 'color: rgba(228, 222, 247, 0.8); margin: 0';
      p.textContent = 'A translucent line planted here';
      host.append(p);
    }, id);
    /* In the faded, inert plate: passed over (the gatherer would otherwise name it, as it names the faded text it reads in the real HUD). */
    await plantIn('.kb-hud-plate', 'kb-planted-dim');
    expect((await measure(page)).filter((m) => m.includes('kb-planted-dim'))).toEqual([]);
    /* In the hand's own button, which stays live as the way to close it: still read (the wide layout's open hand draws its cards and no text of its own). */
    await plantIn('.kb-hud-hand', 'kb-planted-live');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-planted-live .*its color rgba\(228, 222, 247, 0\.8\) is translucent/u));
  });

  test('a class\'s large color under WCAG\'s large size, in the react frame\'s pane (#54)', async ({ page }) => {
    /*
     * The picker's quadrant labels back at the board's 22px: Heel's #ff959f is then body text. The picker's frame is a pane, so a label out of the
     * body's calm stands in it, and over the brighter air the pane's worst is over Heel's ceiling as body text, though under its large one.
     */
    await open(page, OVERLAYS.find((o) => o.name.startsWith('The React picker'))!);
    const planted = await brighter(page, 'react');
    await plant(page, '.kb-picker-label { font-size: 22px !important; }');
    expect((await measure(page, undefined, planted)).filter((m) => m.startsWith('"Heat" in '))).toEqual([]);
    /* The dialog's body is a region, so the labels stand in a calm; taken out of it they stand on the frame's pane alone. */
    await page.locator('.kb-glass-dialog-body').evaluate((el) => el.removeAttribute('data-kb-calm-region'));
    expect(await measure(page, undefined, planted)).toContainEqual(expect.stringMatching(new RegExp(`^"Heat" in .*div\\.kb-picker-label[^(]* \\(surface react\\): lies in a pane of kind pane, whose worst pixel is ${num(planted.react!.panes!.pane!.worst)}, not under the ceiling 0\\.0617 for class heel's large color as body text .* \\(this is 22px at weight 400\\)`, 'u')));
  });

  test('a calm shrunk by a transform, which leaves its text outside', async ({ page }) => {
    const planted = await lead(page);
    await plant(page, '.kb-smoke-calm::before { transform: scale(0.5); }');
    expect(await measure(page, undefined, planted)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead \(surface rankings\): lies outside its calm's interior \(its backing inset by its 60px feather\)/u));
  });

  test('a label shrunk by a transform above it is measured at the size it is drawn', async ({ page }) => {
    await open(page, rankings);
    /* 21px drawn at 0.9 is 18.9px, 17.4px of ink. */
    await plant(page, '.kb-glass-menu-list { transform: scale(0.9); transform-origin: left center; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"Season" in .*\(surface rankings\): inks 17\.\dpx at 18\.9px of Barlow Condensed, under the floor of 18px of ink$/u));
  });

  test('a line in a face the page has not loaded fails loudly, not in the fallback', async ({ page }) => {
    await open(page, rankings);
    await plant(page, '.kb-rankings-lead { font-family: "Barlow Condensed Missing", sans-serif !important; }');
    await expect(measure(page)).rejects.toThrow(/The face Barlow Condensed Missing 600 is not loaded \(no such face in the document\), so "The season's standings[^"]*" in div\.kb-rankings-area > p\.kb-rankings-lead would be measured in a fallback/u);
  });

  /* The page's face planted on a new line beside the lead, the line drawn or visually hidden (base.css's `.kb-visually-hidden`). */
  const plantInFace = (page: Page, hidden: boolean) => page.locator('.kb-rankings-lead').evaluate((lead, hide) => {
    const p = document.createElement('p');
    p.className = hide ? 'kb-planted kb-visually-hidden' : 'kb-planted';
    p.style.cssText = 'font-family: "Courier New", monospace; font-weight: 700; margin: 0';
    p.textContent = 'A line in a face no glass page loads';
    lead.after(p);
  }, hidden);

  test('a visually hidden line in a face the page has not loaded is not drawn, so it is not read', async ({ page }) => {
    await open(page, rankings);
    await plantInFace(page, true);
    expect((await measure(page)).filter((m) => m.includes('kb-planted'))).toEqual([]);
  });

  test('the same face on a line that is drawn still fails loudly', async ({ page }) => {
    await open(page, rankings);
    await plantInFace(page, false);
    await expect(measure(page)).rejects.toThrow(/The face Courier New 700 is not loaded \(no such face in the document\), so "A line in a face no glass page loads" in div\.kb-rankings-area > p\.kb-planted would be measured in a fallback/u);
  });

  test('a line that never lies wholly in the window is named as cut off', async ({ page }) => {
    await open(page, rankings);
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'position: fixed; left: 40px; bottom: -12px; margin: 0';
      p.textContent = 'A line the window always cuts';
      glassPage.append(p);
    });
    expect(await measure(page)).toContainEqual('"A line the window always cuts" in div.kb-glass > p.kb-planted: never lies wholly in the window, so it is cut off');
  });

  /** The fixed HUD the boards dock at the window's foot, drawn bright so a line read under it is read over the wrong pixels. */
  const dockHud = (page: Page) => page.locator('.kb-glass-page').evaluate((glassPage) => {
    const hud = document.createElement('div');
    hud.setAttribute('role', 'region');
    hud.setAttribute('aria-label', 'Game HUD');
    hud.style.cssText = 'position: fixed; left: 0; right: 0; bottom: 0; height: 120px; z-index: 50; background: #ffffff';
    glassPage.append(hud);
  });

  test('a line always behind the fixed HUD is named as cut off, not read over the HUD', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await dockHud(page);
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'position: fixed; left: 40px; bottom: 30px; margin: 0; z-index: 1';
      p.textContent = 'A line the HUD always covers';
      glassPage.append(p);
    });
    expect(await measure(page)).toContainEqual('"A line the HUD always covers" in div.kb-glass > p.kb-planted: never lies wholly in the window, so it is cut off');
  });

  test('a line behind the fixed HUD at one scroll position is read at another, where it is clear', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await dockHud(page);
    await page.locator('.kb-rankings').evaluate((main) => {
      /* In the first window the line lies under the HUD; a window down it stands clear on the smoke. */
      const spacer = document.createElement('div');
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.textContent = 'A line the HUD covers at first';
      const tail = document.createElement('div');
      tail.style.height = '1800px';
      main.append(spacer, p, tail);
      spacer.style.height = `${Math.max(0, innerHeight - 70 - p.getBoundingClientRect().top)}px`;
    });
    const found = await measure(page);
    /* Read in the clear it is a legible line on the smoke; read under the HUD it would be judged over the HUD's white. */
    expect(found.filter((f) => f.includes('A line the HUD covers at first'))).toEqual([]);
  });

  test('a line of an open overlay standing where the fixed HUD is docked is read where it stands, the overlay being above the HUD', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, OVERLAYS.find((o) => o.name.startsWith('The Turn modal'))!);
    await dockHud(page);
    await page.locator('.kb-glass-dialog-body').evaluate((body) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'position: fixed; left: 40px; bottom: 30px; margin: 0; color: rgba(241, 236, 255, 0.8)';
      p.textContent = 'A line over the HUD';
      body.append(p);
    });
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"A line over the HUD" in .*p\.kb-planted \(surface turn\): its color rgba\(241, 236, 255, 0\.8\) is translucent/u));
  });

  /* The sticky menu bar is the HUD's like: a line of the page behind it is read where it is clear. The bright ink (a translucent color) is what a read of the line names. */
  const translucent = (text: string) => expect.stringMatching(new RegExp(`^"${text}" in .*p\\.kb-planted \\(surface rankings\\): its color rgba\\(241, 236, 255, 0\\.8\\) is translucent`, 'u'));

  test('a line always behind the sticky menu bar is named as cut off, not read over the bar', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'position: fixed; left: 40px; top: 20px; margin: 0; z-index: 1';
      p.textContent = 'A line the bar always covers';
      glassPage.append(p);
    });
    expect(await measure(page)).toContainEqual('"A line the bar always covers" in div.kb-glass > p.kb-planted: never lies wholly in the window, so it is cut off');
  });

  test('a line always under another sticky cover, as a dialog\'s title row, is named as cut off, not read over the cover', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      /* A white row that sticks where a dialog's title row sticks, over a line it does not hold. */
      const row = document.createElement('div');
      row.className = 'kb-planted';
      row.style.cssText = 'position: sticky; top: 300px; height: 60px; background: #ffffff; z-index: 2';
      glassPage.prepend(row);
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'position: fixed; left: 40px; top: 310px; margin: 0; z-index: 1';
      p.textContent = 'A line the row always covers';
      glassPage.append(p);
    });
    expect(await measure(page)).toContainEqual('"A line the row always covers" in div.kb-glass > p.kb-planted: never lies wholly in the window, so it is cut off');
  });

  test('a sticky row in the page behind a box that scrolls of its own covers nothing in that box', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      /* A white row that sticks in the page, as a board's toolbar does behind a dialog, and a box over it that scrolls of its own, as the dialog does. */
      const row = document.createElement('div');
      row.className = 'kb-planted';
      row.style.cssText = 'position: sticky; top: 300px; height: 60px; background: #ffffff; z-index: 2';
      glassPage.prepend(row);
      const box = document.createElement('div');
      box.className = 'kb-planted';
      box.style.cssText = 'position: fixed; left: 40px; top: 290px; width: 600px; height: 100px; overflow: auto; z-index: 3';
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'margin: 20px 0 0';
      p.textContent = 'A line in its own box';
      box.append(p);
      glassPage.append(box);
    });
    expect(await measure(page)).not.toContainEqual(expect.stringMatching(/^"A line in its own box" .*cut off/u));
  });

  /*
   * The phone hand's sheet scrolls itself past its cap (frame.css), as a dialog does: it is read a window of its own at a time, and a line its own
   * scroll cuts is read where the sheet has scrolled it whole, never as the part the sheet shows.
   */
  const handOpen = [...PAGES, ...OVERLAYS].find((o) => o.name === 'The hand, open')!;

  test('a line below the phone hand sheet\'s fold is read, where the sheet has scrolled it clear', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, handOpen);
    await page.locator('.kb-hand-drawer').evaluate((sheet) => {
      /* A tall block before the sheet's last part, so the Vending Machine button lies past the sheet's fold until it is scrolled. */
      const tall = document.createElement('div');
      tall.className = 'kb-planted';
      tall.style.height = '900px';
      sheet.querySelector('.kb-hand-bar')!.after(tall);
    });
    expect(await page.locator('.kb-hand-drawer').evaluate((sheet) => sheet.scrollHeight > sheet.clientHeight + 200)).toBe(true);
    /* Its words drawn translucent, a fault any read of the line names: named, the line was read; not named, the sheet's fold hid it from the measurement. */
    await plant(page, '.kb-hand-drawer .kb-glass-label { color: rgba(241, 236, 255, 0.8) !important; }');
    const found = (await measure(page)).filter((f) => f.startsWith('"Vending Machine"'));
    expect(found).toEqual([expect.stringMatching(/^"Vending Machine" in .*\(surface hand\): its color rgba\(241, 236, 255, 0\.8\) is translucent/u)]);
  });

  test('a line the phone hand sheet\'s own clip always cuts is named as cut off, not read as the part it shows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, handOpen);
    /* The sheet raised clear of the HUD and clipped short, with a line across its foot that no scroll brings whole: only the sheet's clip cuts it. */
    await plant(page, ":where(:root[data-kb-layout='phone']) .kb-hand-drawer.kb-glass-pane { bottom: 400px !important; max-height: 200px !important; overflow: clip !important; }");
    await page.locator('.kb-hand-drawer').evaluate((sheet) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'position: absolute; left: 40px; bottom: -12px; margin: 0';
      p.textContent = 'A line the sheet always cuts';
      sheet.append(p);
    });
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"A line the sheet always cuts" in .*p\.kb-planted: never lies wholly in the window, so it is cut off$/u));
  });

  test('a line behind the sticky menu bar at one scroll position is read at another, and judged there', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await page.locator('.kb-rankings').evaluate((main) => {
      /* The second window's head is under the bar; the line stands there, and in the first window it is clear. */
      const spacer = document.createElement('div');
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'color: rgba(241, 236, 255, 0.8)';
      p.textContent = 'A line the bar covers at second';
      const tail = document.createElement('div');
      tail.style.height = '1800px';
      main.append(spacer, p, tail);
      const bar = document.querySelector('nav.kb-glass-menu')!.getBoundingClientRect().bottom;
      spacer.style.height = `${Math.max(0, innerHeight - bar - 240 + 30 - (p.getBoundingClientRect().top + scrollY))}px`;
    });
    expect(await measure(page)).toContainEqual(translucent('A line the bar covers at second'));
  });

  test('a bright line clear of the sticky menu bar is still read and judged', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, rankings);
    await page.locator('.kb-glass-page').evaluate((glassPage) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      const bar = document.querySelector('nav.kb-glass-menu')!.getBoundingClientRect().bottom;
      p.style.cssText = `position: fixed; left: 40px; top: ${bar + 60}px; margin: 0; z-index: 1; color: rgba(241, 236, 255, 0.8)`;
      p.textContent = 'A line clear of the bar';
      glassPage.append(p);
    });
    expect(await measure(page)).toContainEqual(translucent('A line clear of the bar'));
  });

  test('a line on a page longer than the window is found by reading it a window at a time', async ({ page }) => {
    await open(page, rankings);
    await page.locator('main').evaluate((main) => {
      const spacer = document.createElement('div');
      spacer.style.height = '3600px';
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.color = 'rgba(241, 236, 255, 0.8)';
      p.textContent = 'A line three windows down';
      main.append(spacer, p);
    });
    expect(await page.evaluate(() => document.documentElement.scrollHeight > 3 * innerHeight)).toBe(true);
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"A line three windows down" in .*p\.kb-planted \(surface rankings\): its color rgba\(241, 236, 255, 0\.8\) is translucent/u));
  });

  test('a line at the foot of an overlay that scrolls itself is found by scrolling the overlay', async ({ page }) => {
    await open(page, OVERLAYS.find((o) => o.name.startsWith('The Turn modal'))!);
    await page.locator('.kb-glass-dialog-body').evaluate((body) => {
      const spacer = document.createElement('div');
      spacer.style.height = '2400px';
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.color = 'rgba(241, 236, 255, 0.8)';
      p.textContent = 'A line at the dialog foot';
      body.append(spacer, p);
    });
    expect(await page.evaluate(() => { const o = document.querySelector('.kb-glass-overlay')!; return o.scrollHeight > 2 * o.clientHeight; })).toBe(true);
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"A line at the dialog foot" in .*p\.kb-planted \(surface turn\): its color rgba\(241, 236, 255, 0\.8\) is translucent/u));
  });

  test('on the phone, a 15px label is under the phone\'s floor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, rankings);
    await plant(page, '.kb-glass-menu-tab, .kb-glass-menu-tab * { font-size: 15px !important; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"Season" in .*\(surface rankings\): is 15px of [^,]+, under the phone's floor of 16px$/u));
  });

  test('a translucent text color', async ({ page }) => {
    await open(page, rankings);
    await plant(page, '.kb-rankings-lead { color: rgba(228, 222, 247, 0.8) !important; }');
    expect(await measure(page)).toContainEqual(expect.stringMatching(/ p\.kb-rankings-lead \(surface rankings\): its color rgba\(228, 222, 247, 0\.8\) is translucent; glass type is opaque$/u));
  });

  test('the settlement\'s title stands on the bare smoke, and is legible there', async ({ page }) => {
    await open(page, SETTLEMENT);
    expect(await page.locator('.kb-page-head-title').evaluate((el) => el.closest('[data-kb-calm-region]') !== null)).toBe(false);
    expect(await measure(page)).toEqual([]);
  });

  test('a class\'s large text on a surface the engine\'s list says does not draw it', async ({ page }) => {
    await open(page, PAGES.find((p) => p.path === '/characters')!);
    await page.locator('main').evaluate((main) => {
      const p = document.createElement('p');
      p.className = 'kb-planted';
      p.style.cssText = 'margin: 48px 0; font: 400 40px/1 var(--kb-glass-font-display); color: var(--kb-glass-class-face-large)';
      p.textContent = 'Face';
      main.prepend(p);
    });
    expect(await measure(page)).toContainEqual(expect.stringMatching(/^"Face" in .*p\.kb-planted \(surface characters\): is class face's large text, and surface characters draws no class's large text \(classLargeText says none\), so it has no ceiling there$/u));
  });
});
