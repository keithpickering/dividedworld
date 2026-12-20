import { expect, test, type Page } from '@playwright/test';
import { glassRestFaults, restVerdict, type RestFact } from './glass-rest.ts';
import { BAND_ORIGIN, FIXTURE_OVERLAYS, OVERLAYS, PAGES, STORIES, open, type E2eWindow } from './glass-screens.ts';
import { armCard } from './focus.ts';
import { openWithBack } from './back-world.ts';

/**
 * The glass at rest (docs/plans/2026-12-03-glass-screens-plan.md, Task 2; the design's section 8): on every glass screen of
 * e2e/glass-screens.ts, with no pointer on the page and nothing focused, at 1440 wide and on a phone 390 wide, no element blurs (a
 * box-shadow or text-shadow with a blur, a filter or backdrop-filter that blurs) unless it is a pane's face, a calm, a seam's bloom,
 * `.kb-glass-earned`, `.kb-glass-keyline` or `.kb-glass-scrim`, or stands inside a drawn object; and no control has the neon or a lit fill for its
 * background, since a lit fill says the pointer is here. e2e/glass-rest.ts is the judgment (e2e/glass-rest.test.ts drives each defect red on
 * plain data); this spec gathers each element's facts in the page and hands them over, a pseudo-element (`::before`, `::after`) that draws
 * something read as its element's.
 *
 * Every glass screen is held to it, with no list of screens not yet converted (the glass screens plan, Task 11 removed it).
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

const SIZES = [['1440', { width: 1440, height: 900 }], ['a phone, 390', { width: 390, height: 844 }]] as const;

/** What stands where the light is drawn on purpose: a pane's face, a calm, a seam's bloom, an earned bloom, a keyline, a scrim. */
const LIGHT = '.kb-glass-pane-face, .kb-smoke-calm, .kb-glass-seam-bloom, .kb-glass-earned, .kb-glass-keyline, .kb-glass-scrim';
/**
 * The board's own button Back to the board is drawn as (glass/MenuBar.tsx, docs/plans/2026-12-12-themed-back-design.md): a piece of the board in
 * the bar, in the board theme's face, glow and shadow, as a card is in its own. The link around it is the glass's control and is read as one.
 */
const BOARD_BUTTON = '.kb-glass-menu-back[data-kb-face="board"] > .kb-button';
/** The roots of the drawn objects (the design's section 11), the board's button in the bar, and what the instance marks as its art. A thing inside one is its own world. */
const OBJECTS = `[data-kb-art], .kb-postcard, .kb-pack, .kb-opening, .kb-orb, .kb-orbs, .kb-mark, .kb-ban-stamp, ${BOARD_BUTTON}`;
/** The glass's own roots, as e2e/glass-hover.spec.ts reads them: a glass page, an overlay, a float, the HUD and the hand's drawer. The board behind an overlay is the board's world and is not read. */
const GLASS = '.kb-glass, .kb-glass-overlay, .kb-float, .kb-hud, .kb-hand-drawer';
/**
 * The machine's own drawing that stands on a part which is also a screen's structure (docs/plans/2026-12-03-glass-screens-plan.md, Task 9): the glass of its front, its price
 * display, its tray and each slot's pressed glow are the instance's drawing (instances/divided-world/ui/vending/vending.css), and the engine cannot mark them `data-kb-art`,
 * since a slot's button, the info control and the unread machine's Try again stand in them. Each is exempt as itself and nothing inside it is: the controls and the words
 * in the machine are read as any glass is.
 */
const DRAWN_BY_THE_INSTANCE = '.kb-vending-front, .kb-vending-lcd, .kb-vending-tray, .kb-vending-slot';
/** A button, a link, a tab, a radio's face, a summary. */
const CONTROLS = 'button, a[href], [role="tab"], [role="button"], summary, .kb-glass-tab, .kb-glass-button, label:has(> input[type="radio"])';

/** Every element of the glass on the page, and each pseudo-element that is drawn, that has a shadow, a filter or is a control: its facts at rest. */
async function gather(page: Page): Promise<RestFact[]> {
  /* At rest: the pointer is off the page, nothing is focused, and no transition is still on its way back from a press. */
  await page.mouse.move(-10, -10);
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.evaluate(([light, objects, controls, glass, drawn]) => {
    const probe = (name: string) => {
      const el = document.createElement('span');
      el.style.color = `var(${name})`;
      document.body.append(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    };
    const lit = ['--kb-glass-neon', '--kb-glass-lit-hi'].map(probe);
    const primaryFills = ['--kb-glass-neon', '--kb-glass-ready'].map(probe);
    const out: RestFact[] = [];
    for (const el of document.querySelectorAll('body, body *')) {
      if (el.closest(glass) === null) continue;
      const control = el.matches(controls);
      const controlPane = el.matches('.kb-glass-button, .kb-glass-tab, [data-kb-pane]');
      const exempt = el.matches(light) || el.matches(drawn) || el.closest(objects) !== null;
      const reading = `${el.localName}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/u).join('.')}` : ''}`;
      const words = (el.textContent ?? '').trim().replace(/\s+/gu, ' ').slice(0, 40);
      for (const pseudo of [undefined, '::before', '::after'] as const) {
        const cs = getComputedStyle(el, pseudo);
        /* A pseudo-element with no content is not drawn, whatever a rule would give it. */
        if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
        const none = (v: string) => v === 'none' || v === '';
        if (!control && none(cs.boxShadow) && none(cs.textShadow) && none(cs.filter) && none(cs.backdropFilter)) continue;
        out.push({
          who: `${reading}${pseudo ?? ''}${words && !pseudo ? ` "${words}"` : ''}`,
          control,
          controlPane,
          exempt,
          background: `${cs.backgroundColor} ${cs.backgroundImage}`,
          boxShadow: cs.boxShadow,
          textShadow: cs.textShadow,
          filter: cs.filter,
          backdropFilter: cs.backdropFilter,
          lit,
          primary: el.matches("[data-kb-kind='primary']"),
          primaryFills,
        });
      }
    }
    return out;
  }, [LIGHT, OBJECTS, CONTROLS, GLASS, DRAWN_BY_THE_INSTANCE] as const);
}

for (const s of [...PAGES, ...OVERLAYS, ...FIXTURE_OVERLAYS, ...STORIES]) {
  test(`${s.name.replace(' › ', ' > ')}: nothing blurs and no control is lit at rest`, async ({ page }) => {
    test.setTimeout(120_000);
    const faults: string[] = [];
    for (const [label, viewport] of SIZES) {
      await page.setViewportSize(viewport);
      await open(page, s);
      faults.push(...glassRestFaults(await gather(page)).map((f) => `at ${label}: ${f}`));
    }
    const verdict = restVerdict(s.name, faults);
    expect(verdict, verdict ?? '').toBeNull();
  });
}

/*
 * The admin's screens are not a second look (docs/plans/2026-12-03-glass-screens-plan.md, Task 10): at both sizes each stands on the glass's parts. No box wears the
 * retired cut classes, the strip of the admin's pages is a nav of tabs and never of buttons, the queue's moves and the reports' items are panes, Write an update is a pane
 * cut as a dialog and the machine's Boss move is a Tag.
 */
const ADMIN_SCREENS = ['The admin queue', "The machine's admin page", 'The reports admin page', 'The jobs admin page', 'The trophies admin page', 'Updates, with Write an update open'] as const;
for (const [label, viewport] of SIZES) {
  test(`at ${label} the admin's screens stand on the glass's parts`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    for (const name of ADMIN_SCREENS) {
      await open(page, PAGES.find((p) => p.name === name)!);
      const facts = await page.evaluate(() => {
        const strip = document.querySelector('nav[aria-label="Admin pages"]');
        const rows = [...document.querySelectorAll('.kb-queue-move, .kb-reports-item')];
        const form = document.querySelector('form.kb-write-update-piece');
        return {
          retired: [...document.querySelectorAll('.kb-glass-cut-panel, .kb-glass-cut-dialog')].map((e) => e.className.toString()),
          strip: strip === null ? null : { tabs: strip.querySelectorAll('a.kb-glass-tab').length, buttons: strip.querySelectorAll('.kb-glass-button').length, current: strip.querySelectorAll('a.kb-glass-tab[aria-current="page"]').length },
          rows: rows.length,
          rowsNotPanes: rows.filter((r) => !r.matches('.kb-glass-pane[data-kb-pane][data-kb-solid]')).length,
          form: form === null ? null : form.matches('.kb-glass-pane[data-kb-pane="pane"][data-kb-cut="dialog"]'),
          tags: [...document.querySelectorAll('.kb-machine-tag')].filter((t) => !t.matches('.kb-glass-tag[data-kb-tone]')).length,
        };
      });
      if (facts.retired.length > 0) wrong.push(`${name}: retired cut classes on ${facts.retired.join(', ')}`);
      if (name !== 'Updates, with Write an update open') {
        if (facts.strip === null) wrong.push(`${name}: no strip of admin pages`);
        else if (facts.strip.tabs !== 6 || facts.strip.buttons !== 0 || facts.strip.current !== 1) wrong.push(`${name}: the strip is ${JSON.stringify(facts.strip)}, not six tabs with one current and no button`);
      }
      if (facts.rowsNotPanes > 0) wrong.push(`${name}: ${facts.rowsNotPanes} of ${facts.rows} rows are not solid panes`);
      if (name === 'The admin queue' && facts.rows === 0) wrong.push(`${name}: no move rows were read`);
      if (name === 'Updates, with Write an update open' && facts.form !== true) wrong.push(`${name}: the form is not a pane cut as a dialog`);
      if (facts.tags > 0) wrong.push(`${name}: a Boss move is not a Tag`);
    }
    expect(wrong).toEqual([]);
  });
}

/* Under forced colors an author's background color is replaced by Canvas, so a state bar drawn as a background would vanish into the row: the queue's bar stays a system color that is not the row's. */
test('under forced colors the queue moves keep their state bar, a system color apart from the row', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page, PAGES.find((p) => p.name === 'The admin queue')!);
  const facts = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'Canvas';
    document.body.append(probe);
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { canvas, bars: [...document.querySelectorAll('.kb-queue-move')].map((row) => getComputedStyle(row, '::before').backgroundColor) };
  });
  expect(facts.bars.length, 'there are moves to read').toBeGreaterThan(0);
  for (const bar of facts.bars) expect(bar, `a bar of ${facts.canvas}, the row's own color, is no mark`).not.toBe(facts.canvas);
});

/* Stick Around's view under forced colors: its bar, which fills toward being free, and the held post's frame are drawn in box-shadows and backgrounds, which forced colors takes away. The track keeps an edge, the fill is not the track's own color, and the post keeps a frame. */
test("under forced colors Stick Around's view keeps its track's edge, its fill apart from the track, and the post's frame", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page, FIXTURE_OVERLAYS.find((s) => s.name.startsWith("Stick Around's view"))!);
  /* A press fills the bar, so the fill is read while it has a width. */
  await page.getByRole('button', { name: 'Break free' }).click();
  await expect.poll(() => page.locator('.kb-hold-fill').evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(0);
  const facts = await page.evaluate(() => {
    const edge = (el: Element) => { const cs = getComputedStyle(el); return { border: parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none', outline: parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none' }; };
    const track = document.querySelector('.kb-hold-track')!;
    const fill = document.querySelector('.kb-hold-fill')!;
    const post = document.querySelector('.kb-hold-post')!;
    return { trackEdge: edge(track), trackBg: getComputedStyle(track).backgroundColor, fillBg: getComputedStyle(fill).backgroundColor, postFrame: edge(post), fillWidth: fill.getBoundingClientRect().width };
  });
  expect(facts.trackEdge.border || facts.trackEdge.outline, 'the track has an edge').toBe(true);
  expect(facts.fillWidth, 'the fill is drawn').toBeGreaterThan(0);
  expect(facts.fillBg, 'the fill is not the track\'s own color').not.toBe(facts.trackBg);
  expect(facts.postFrame.outline, 'the held post has a frame beyond its own 1px rule').toBe(true);
});

/*
 * The held post in the thread (the Hold board's stories that keep it there, plain and with Whoops!'s ink under it) wears a frame and a breathing ring: box-shadows in the ordinary modes, and under forced colors, which drops a shadow, a real outline and
 * border. A focused post keeps the base focus ring (2px at 2px) and not the frame's outline, so focus stays visible on it.
 */
for (const [story, forced] of [['held-in-thread', false], ['held-in-thread', true], ['whoops-under-hold', false], ['whoops-under-hold', true]] as const) {
  test(`in the thread (${story}) a held post is framed and ringed${forced ? ', under forced colors' : ''}, and focus shows on it`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    if (forced) await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(`/?fixture=boards&story=boards-08-hold--${story}`);
    await expect(page.locator('.kb-hold').first()).toBeVisible({ timeout: 15_000 });
    const read = () => page.evaluate(() => {
      const art = document.querySelector('.kb-hold')!.closest('article')!;
      const cs = getComputedStyle(art);
      const after = getComputedStyle(art, '::after');
      return { shadow: cs.boxShadow, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineOffset}`, ringShadow: after.boxShadow, ringBorder: after.borderTopWidth, ringContent: after.content, frameMatch: art.matches(':has(> .kb-act-grid > .kb-act-main .kb-hold)') };
    });
    const facts = await read();
    expect(facts.frameMatch, 'the rules find the held post\'s own article').toBe(true);
    if (forced) {
      expect(facts.outline, 'the frame is an outline').toMatch(/^2px solid 4px$/u);
      expect(facts.ringBorder, 'the ring is a border').toBe('2px');
    } else {
      expect(facts.shadow, 'the frame is the ground ring and the cyan ring').not.toBe('none');
      expect(facts.ringShadow, 'the breathing ring').not.toBe('none');
    }
    /* The keys are on the post: its ring is the base focus ring, not the frame. */
    /* Pages run side by side in one browser and only one is focused: this one is made to think it is, so the keys' focus ring is judged the same each time. */
    await (await page.context().newCDPSession(page)).send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.keyboard.press('Shift');
    await page.evaluate(() => (document.querySelector('.kb-hold')!.closest('article') as HTMLElement).focus({ focusVisible: true } as FocusOptions));
    const focused = await page.evaluate(() => { const a = document.querySelector('.kb-hold')!.closest('article')!; const cs = getComputedStyle(a); return { visible: a.matches(':focus-visible'), active: document.activeElement?.tagName + '.' + document.activeElement?.className, hasFocus: document.hasFocus(), outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineOffset}` }; });
    expect(focused.visible, JSON.stringify(focused)).toBe(true);
    expect(focused.outline, 'the focus ring shows on a focused held post').toBe('2px solid 2px');
  });
}

/* The reports' state bar, read in the browser: one failed mail is seeded and the page opened, and its bar is a system color apart from the row under forced colors. */
test('under forced colors a report row keeps its state bar', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ forcedColors: 'active' });
  /* Opening as an admin starts the demo over, so the mail is seeded after, from the queue, and the reports page is moved to in the app (a screen's document is read when it is first reached). */
  await open(page, PAGES.find((p) => p.name === 'The admin queue')!);
  await page.evaluate(() => {
    const w = globalThis as E2eWindow;
    w.__kbFake.seed.failedMail({ account: w.__kbDemo.me, template: 'nudge', kind: 'failed', error: 'the provider timed out' });
    history.pushState(null, '', '/admin/reports');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.locator('.kb-reports-item').first()).toBeVisible({ timeout: 15_000 });
  const facts = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'Canvas';
    document.body.append(probe);
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { canvas, bars: [...document.querySelectorAll('.kb-reports-item')].map((row) => { const cs = getComputedStyle(row, '::before'); return { color: cs.backgroundColor, width: cs.width }; }) };
  });
  expect(facts.bars.length, 'a failed mail is a row').toBeGreaterThan(0);
  for (const bar of facts.bars) { expect(bar.color).not.toBe(facts.canvas); expect(bar.width).toBe('3px'); }
});

/* The machine's exemption is its drawing's alone: a blur put on the info control inside it, or on the buy button, is a fault. */
test('the machine\'s drawn faces are exempt, and the controls inside them are not', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, PAGES.find((p) => p.name === 'The Vending Machine')!);
  await page.addStyleTag({ content: '.kb-vending-about, .kb-vending-buy { box-shadow: 0 0 9px red !important; }' });
  const faults = glassRestFaults(await gather(page));
  expect(faults.some((f) => /kb-vending-about/u.test(f)), faults.join('\n')).toBe(true);
  expect(faults.some((f) => /kb-vending-buy/u.test(f)), faults.join('\n')).toBe(true);
  expect(faults.some((f) => /kb-vending-(front|lcd|tray)/u.test(f)), faults.join('\n')).toBe(false);
});

/*
 * A control drawn over art keeps an opaque face (`data-kb-over`, engine/ui/glass/parts.css), and one that is not does not say so: on the Vending Machine and in the pack's opening, at
 * 1440 and on a phone, each glass button is read where it is (`document.elementsFromPoint` at its center, under it, and at four inset corners), and it carries `data-kb-over` exactly
 * when the machine's drawing, a card or a pack is under it. This is how the info control and Buy (over the machine's body) were found, and Your hand, Turn all and Close (on air or the
 * stage's ground) were not.
 */
const ART_UNDER = '[data-kb-art], .kb-postcard, .kb-pack, .kb-opening-stage, .kb-opening-card';
for (const [label, viewport] of SIZES) {
  test(`at ${label} a glass button carries data-kb-over exactly when art is under it, on the machine and in the opening`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    let judged = 0;
    const read = async (where: string, scope: string) => {
      const facts = await page.evaluate(([sel, art]) => [...document.querySelectorAll<HTMLElement>(sel!)].map((el) => {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.bottom < 0 || r.top > innerHeight) return null;
        const under = new Set<string>();
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
          const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
          for (const e of stack.slice(stack.indexOf(el) + 1)) if (e.matches(art!)) under.add(e.localName);
        }
        return { who: `${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}`, over: el.hasAttribute('data-kb-over'), under: under.size > 0 };
      }), [scope, ART_UNDER]);
      for (const f of facts) {
        if (f === null) continue;
        judged++;
        if (f.over !== f.under) wrong.push(`${where}: "${f.who}" ${f.under ? 'stands over art and does not say so' : 'says data-kb-over with no art under it'}`);
      }
    };
    await open(page, PAGES.find((p) => p.name === 'The Vending Machine')!);
    await read('the machine', '.kb-vending-frame .kb-glass-button');
    await page.goto('/?fixture=boards&story=boards-booster-packs--machine');
    await page.getByRole('button', { name: /^Buy Booster, 3\.00 orbs/u }).click();
    await page.getByRole('button', { name: 'Buy Booster · 3.00' }).click();
    await page.getByRole('dialog', { name: 'Opening a Booster' }).waitFor();
    await page.waitForTimeout(1500);
    await read('the opening', '.kb-opening .kb-glass-button');
    expect(judged, 'there are buttons to judge').toBeGreaterThan(3);
    expect(wrong).toEqual([]);
  });
}

/*
 * The account's pages (the glass screens plan, Task 4): Settings' sections, Sign in, Register and Reach a person each draw buttons, tabs and links drawn as buttons over a pane or the air, and the theme
 * picker's tiles hold a picture (the board's miniature, marked art) whose tile is a control. Measured as the machine's are, with `document.elementsFromPoint` at each control's center and four inset corners, at
 * 1440 and on a phone: no glass button or tab on these pages stands over art, and none carries `data-kb-over`. A tile's name plate, the part that lights, stands under the picture and not over it.
 */
const ACCOUNT_SCREENS = ['Settings', 'Settings › The board', 'Settings › Account, with the invites', 'Sign in', 'Register', 'Reach a person'] as const;
for (const [label, viewport] of SIZES) {
  test(`at ${label} no glass button or tab on the account's pages stands over art or says it does, and a theme tile's name plate stands clear of its picture`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    let judged = 0;
    for (const name of ACCOUNT_SCREENS) {
      await open(page, PAGES.find((p) => p.name === name)!);
      const facts = await page.evaluate((art) => [...document.querySelectorAll<HTMLElement>('.kb-glass .kb-glass-button, .kb-glass .kb-glass-tab')].map((el) => {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width < 2) return null;
        const under = new Set<string>();
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
          const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
          for (const e of stack.slice(stack.indexOf(el) + 1)) if (e.matches(art)) under.add(e.localName);
        }
        return { who: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), over: el.hasAttribute('data-kb-over'), under: under.size > 0 };
      }), ART_UNDER);
      for (const f of facts) {
        if (f === null) continue;
        judged++;
        if (f.over !== f.under) wrong.push(`${name}: "${f.who}" ${f.under ? 'stands over art and does not say so' : 'says data-kb-over with no art under it'}`);
      }
      if (name === 'Settings › The board') {
        const plates = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-tp-plate')].map((plate) => {
          const thumb = plate.closest('label')!.querySelector<HTMLElement>('.kb-tp-thumb')!.getBoundingClientRect();
          return plate.getBoundingClientRect().top >= thumb.bottom - 0.5;
        }));
        expect(plates.length, 'the theme tiles are drawn').toBeGreaterThan(1);
        expect(plates.every(Boolean), 'each name plate stands under its picture').toBe(true);
      }
    }
    expect(judged, 'there are buttons and tabs to judge').toBeGreaterThan(10);
    expect(wrong).toEqual([]);
  });
}

/*
 * The Lens's own controls (the glass screens plan, Task 7b): its tabs, the All button, the kinds, the Who fold, an ended row's compact button, the play's tiles and the kit. Each is read where it is
 * (`document.elementsFromPoint` at its center and four inset corners, as the machine's are), at 1440 and on a phone, on the Lens's four stories, and carries `data-kb-over` exactly when art (a card, a
 * pack, the instance's marked art) is under it. The Lens's tab icons are inside their faces, not under them; the Lens's controls stand on the float's own pane, so none stands over art and none says so.
 */
const LENS_STORIES = STORIES.filter((p) => /^(The Lens|The author's Lens)/u.test(p.name));
const LENS_CONTROLS = '.kb-lens [role="tab"], .kb-lens .kb-lens-all, .kb-lens .kb-lens-kind, .kb-lens .kb-lens-fold, .kb-lens .kb-lens-compact, .kb-lens .kb-kit-tile';
/** Each Lens control where it is: its words, whether it says `data-kb-over`, and whether art is under it. */
const readLensOver = (page: Page) => page.evaluate(([sel, art]) => [...document.querySelectorAll<HTMLElement>(sel!)].map((el) => {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || getComputedStyle(el).visibility === 'hidden') return null;
  const under = new Set<string>();
  for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
    const x = r.x + r.width * a;
    const y = r.y + r.height * b;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const stack = document.elementsFromPoint(x, y);
    const at = stack.indexOf(el);
    if (at < 0) continue;
    for (const e of stack.slice(at + 1)) if (e.matches(art!)) under.add(e.localName);
  }
  return { who: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), kind: el.matches('[role="tab"]') ? 'tab' : 'control', over: el.hasAttribute('data-kb-over'), under: under.size > 0 };
}), [LENS_CONTROLS, ART_UNDER] as const);
for (const [label, viewport] of SIZES) {
  test(`at ${label} the Lens's tabs, tiles and buttons stand on its pane, never over art, and carry data-kb-over exactly when art is under them`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (const story of LENS_STORIES) {
      await open(page, story);
      for (const f of await readLensOver(page)) {
        if (f === null) continue;
        seen.add(f.kind);
        if (f.over !== f.under) wrong.push(`${story.name}: "${f.who}" ${f.under ? 'stands over art and does not say so' : 'says data-kb-over with no art under it'}`);
      }
    }
    expect(LENS_STORIES.length, 'the four Lens stories').toBe(4);
    expect([...seen].sort(), 'tabs and other controls were judged').toEqual(['control', 'tab']);
    expect(wrong).toEqual([]);
  });
}

/* The judgment can fail: with a piece of marked art laid under the Lens's first tab, it reports that tab as standing over art without saying so, and says so once the tab does. */
test('the Lens over-art judgment finds a tab that stands over art and does not say so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, LENS_STORIES[0]!);
  const tab = page.locator('.kb-lens [role="tab"]').first();
  const box = (await tab.boundingBox())!;
  await page.evaluate((b) => {
    const art = document.createElement('div');
    art.setAttribute('data-kb-art', '');
    art.style.cssText = `position:fixed;left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px;z-index:-1`;
    document.body.append(art);
  }, box);
  const first = async () => (await readLensOver(page)).find((f) => f !== null && f.kind === 'tab')!;
  const bare = await first();
  expect(bare, 'art is under the tab and the tab says nothing').toMatchObject({ over: false, under: true });
  await tab.evaluate((el) => el.setAttribute('data-kb-over', ''));
  expect(await first(), 'saying so makes it right').toMatchObject({ over: true, under: true });
});

/*
 * The ghost mark and the visit's mark (Task 7b) stand in a post's date row, over the post and no art: each is read where it is, at 1440 and on a phone, and must have no art under it and no `data-kb-over`.
 */
for (const [label, viewport] of SIZES) {
  test(`at ${label} the ghost mark and the visit's mark stand over the post's date row, never art, and carry no data-kb-over`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (const story of ['boards-01-marks--armed', 'boards-01-lens-a-visit--quiz']) {
      await page.goto(`/?fixture=boards&story=${story}`);
      await page.locator('.kb-ghost-mark, .kb-visit-mark').first().waitFor();
      const facts = await page.evaluate((art) => [...document.querySelectorAll<HTMLElement>('.kb-ghost-mark, .kb-visit-mark')].map((el) => {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width < 2) return null;
        const under = new Set<string>();
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
          const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
          const at = stack.indexOf(el);
          if (at < 0) continue;
          for (const e of stack.slice(at + 1)) if (e.matches(art)) under.add(e.localName);
        }
        return { kind: el.matches('.kb-ghost-mark') ? 'ghost' : 'visit', over: el.hasAttribute('data-kb-over'), art: under.size > 0 };
      }), ART_UNDER);
      for (const f of facts) {
        if (f === null) continue;
        seen.add(f.kind);
        if (f.art) wrong.push(`${story}: a ${f.kind} mark stands over art`);
        if (f.over) wrong.push(`${story}: a ${f.kind} mark says data-kb-over`);
      }
    }
    expect([...seen].sort(), 'both marks were judged').toEqual(['ghost', 'visit']);
    expect(wrong).toEqual([]);
  });
}

/*
 * The reaction picker's kinds, the reaction tiles and the landed marks (Task 7c; the coordinator's answer on #1630): each is read where it is, at 1440 and on a phone, and carries `data-kb-over` exactly
 * when art is under it. The kinds stand on the picker's pane, the tiles and marks on a post's reactions row and its date row, over the post and no art, so none says so.
 */
const OVER_THEM = [
  { name: 'the picker\'s kinds', sel: '.kb-picker-kind', screen: 'The React picker, from a post' },
  { name: 'the reaction tiles', sel: '.kb-reaction', path: '/?fixture=boards&moment=03-react' },
  { name: 'the landed marks', sel: '.kb-mark:not(.kb-ghost-mark):not(.kb-visit-mark)', path: '/?fixture=boards&moment=01-main' },
  { name: 'a face-down back', sel: '.kb-mark[data-kb-back="down"]', open: openWithBack },
] as const;
const readOver = (page: Page, sel: string) => page.evaluate(([s, art]) => [...document.querySelectorAll<HTMLElement>(s!)].map((el) => {
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || getComputedStyle(el).visibility === 'hidden') return null;
  const under = new Set<string>();
  for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
    const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
    const at = stack.indexOf(el);
    if (at < 0) continue;
    for (const e of stack.slice(at + 1)) if (e.matches(art!)) under.add(e.localName);
  }
  return { who: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), over: el.hasAttribute('data-kb-over'), under: under.size > 0 };
}), [sel, ART_UNDER] as const);
const openOver = async (page: Page, c: (typeof OVER_THEM)[number]) => {
  if ('open' in c) await c.open(page);
  else if ('screen' in c) await open(page, [...PAGES, ...OVERLAYS, ...STORIES].find((p) => p.name === c.screen)!);
  else { await page.goto(c.path); await page.locator(c.sel).first().waitFor(); }
};
for (const [label, viewport] of SIZES) {
  test(`at ${label} the picker's kinds, the reaction tiles and the landed marks carry data-kb-over exactly when art is under them`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    for (const c of OVER_THEM) {
      await openOver(page, c);
      const facts = (await readOver(page, c.sel)).filter((f) => f !== null);
      expect(facts.length, `${c.name} were read`).toBeGreaterThan(0);
      for (const f of facts) if (f.over !== f.under) wrong.push(`${c.name}: "${f.who}" ${f.under ? 'stands over art and does not say so' : 'says data-kb-over with no art under it'}`);
    }
    expect(wrong).toEqual([]);
  });
}

/* The judgment can fail: with a piece of marked art laid under the picker's first kind, it reports the kind as over art without saying so. */
test('the picker over-art judgment finds a kind that stands over art and does not say so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openOver(page, OVER_THEM[0]);
  const kind = page.locator('.kb-picker-kind').first();
  const box = (await kind.boundingBox())!;
  await page.evaluate((b) => {
    const art = document.createElement('div');
    art.setAttribute('data-kb-art', '');
    art.style.cssText = `position:fixed;left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px;z-index:-1`;
    document.body.append(art);
  }, box);
  const first = async () => (await readOver(page, '.kb-picker-kind')).find((f) => f !== null)!;
  expect(await first(), 'art is under the kind and it says nothing').toMatchObject({ over: false, under: true });
  await kind.evaluate((el) => el.setAttribute('data-kb-over', ''));
  expect(await first(), 'saying so makes it right').toMatchObject({ over: true, under: true });
});

/*
 * The HUD's and the hand's glass buttons (the glass screens plan, Task 8, from step 2a's "Between 2a and 2b": the hand's Vending Machine link and the front door's Sign in and Register were
 * listed as possibly standing over art). Measured as the machine's are, with `document.elementsFromPoint` at each control's center and four inset corners, at 1440 and on a phone: the front
 * door's two buttons stand over the HUD's own ground (the bar, `.kb-hud-ground`) and the board page behind it, the phone sheet's Vending Machine link stands over the sheet's foot,
 * so none of them stands over art (`[data-kb-art]`, a card, a post's picture) and none carries `data-kb-over`. The phone sheet's Close stands over the board itself (the sheet draws no
 * ground there, the owner's note of 2026-12-20), so it is the one that says `data-kb-over`, and still stands over no art. The test names them, so a control that moved onto art is judged here.
 */
const OVER_THE_BOARD = ['Close the hand'];
const HUD_SCREENS = ['The HUD, signed out', 'The hand, open', "The HUD, on the Main board's moment"] as const;
for (const [label, viewport] of SIZES) {
  test(`at ${label} the HUD's and the hand's glass buttons stand over a pane, the HUD's ground or the board, never art, and only those over the board carry data-kb-over`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const seen = new Set<string>();
    const wrong: string[] = [];
    for (const name of HUD_SCREENS) {
      await open(page, PAGES.find((p) => p.name === name)!);
      const facts = await page.evaluate(([sel, art]) => [...document.querySelectorAll<HTMLElement>(sel!)].map((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || getComputedStyle(el).visibility === 'hidden') return null;
        const under = new Set<string>();
        const stands = new Set<string>();
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
          const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
          const at = stack.indexOf(el);
          if (at < 0) continue;
          for (const e of stack.slice(at + 1)) {
            if (e.matches(art!)) under.add(e.localName);
            if (e.matches('.kb-glass-pane, .kb-hud-ground, .kb-hud-bar')) stands.add(e.matches('.kb-glass-pane') ? 'a pane' : "the HUD's ground");
          }
        }
        return { who: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), over: el.hasAttribute('data-kb-over'), art: under.size > 0, stands: [...stands] };
      }), ['.kb-hud .kb-glass-button, .kb-hand-drawer .kb-glass-button', '[data-kb-art], .kb-postcard, .kb-pack, .kb-opening-stage, .kb-opening-card'] as const);
      for (const f of facts) {
        if (f === null) continue;
        seen.add(f.who);
        if (f.art) wrong.push(`${name}: "${f.who}" stands over art`);
        if (f.over !== OVER_THE_BOARD.includes(f.who)) wrong.push(f.over ? `${name}: "${f.who}" says data-kb-over though it stands over ${f.stands.join(' and ') || 'no art'}` : `${name}: "${f.who}" stands over the board and does not say data-kb-over`);
      }
    }
    for (const name of viewport.width === 390 ? ['Close the hand', 'Vending Machine', 'Sign in'] : ['Sign in']) expect([...seen], `the test judged "${name}"`).toContain(name);
    expect(wrong).toEqual([]);
  });
}

/*
 * The play form's glass buttons and tabs (the glass screens plan, Task 7a; the first-time callout the plan also named is gone from main, replaced by the effect cue). Measured as the machine's are, with `document.elementsFromPoint` at each control's center and four
 * inset corners, at 1440 and on a phone: in the play form on one of the player's own posts, with Set face down chosen and "Only when" open (Play, Cancel, "Only when", and the faces of How to play it and of Who, which stand on the form's own pane) no control stands over art (`[data-kb-art]`, a card, a pack), so none carries `data-kb-over`; a control that moved onto art is judged here. The controls found
 * over art on these screens: none.
 */
for (const [label, viewport] of SIZES) {
  test(`at ${label} the play form's glass buttons and tabs stand over a pane or the air, never art, and carry no data-kb-over`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const seen = new Set<string>();
    const wrong: string[] = [];
    const read = async (where: string, sel: string) => {
      const facts = await page.evaluate(([scope, art]) => [...document.querySelectorAll<HTMLElement>(scope!)].map((el) => {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        const under = new Set<string>();
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
          const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
          const at = stack.indexOf(el);
          if (at < 0) continue;
          for (const e of stack.slice(at + 1)) if (e.matches(art!)) under.add(e.localName);
        }
        return { who: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), over: el.hasAttribute('data-kb-over'), under: under.size > 0 };
      }), [sel, ART_UNDER] as const);
      for (const f of facts) {
        if (f === null) continue;
        seen.add(f.who);
        if (f.over !== f.under) wrong.push(`${where}: "${f.who}" ${f.under ? 'stands over art and does not say so' : 'says data-kb-over with no art under it'}`);
      }
    };
    /* The form on one of the player's own posts (the fixture's overlay is on the last, which offers no choice of how to play), so How to play it, Set face down and Only when are drawn. */
    await page.goto('/?fixture=boards&moment=05-cards');
    await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
    await armCard(page, /^Whoops!, Salty\b/);
    await page.getByRole('button', { name: /^Play Whoops! on post \d+$/u }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Whoops!' });
    await expect(dialog).toBeVisible();
    const controls = '.kb-play-dialog .kb-glass-button, .kb-play-dialog .kb-glass-tab';
    await read('the play form', controls);
    /* Choosing Set face down brings the set form's own controls: the "Only when" toggle, which is opened so the Who faces are drawn. */
    await dialog.getByRole('radio', { name: 'Set face down' }).check({ force: true });
    const toggle = dialog.getByRole('button', { name: /^Only when/u });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(dialog.getByRole('group', { name: 'Only when' })).toBeVisible();
    await read('the play form, Only when open', controls);
    const tabs = await dialog.locator('.kb-glass-tab').allTextContents();
    expect(tabs.length, 'the test read a tab face').toBeGreaterThan(0);
    for (const name of ['Play as Pipewrench', 'Cancel', 'Play it now', 'Set face down', 'Set face down as Spritey', 'Anyone']) expect([...seen], `the test judged "${name}"`).toContain(name);
    /* Whole names: a prefix match let "Play" be met by the "Play it now" tab and "Set face down" by the submit button's "Set face down as ..."; the submit buttons are named for the fixture's character. The "Only when" toggle's name carries what it holds, so it is matched by its start. */
    expect([...seen].some((who) => who.startsWith('Only when')), 'the test judged "Only when"').toBe(true);
    expect(wrong).toEqual([]);
  });
}

/*
 * The phone hand's sheet scrolls (overflow auto), so at large text a row below the fold once stood on bare board (the Task 8 review). The sheet now draws no ground
 * of its own (the owner's note of 2026-12-20): its last rows, the line and the Vending Machine link, stand in its foot, a pane whose face and smoke are its own box and
 * scroll with it. At 390 by 500 and 200% text the sheet is scrolled to its foot, and the foot's face and smoke are read behind its last row.
 */
test('the phone hand\'s sheet, scrolled to its last row at 200% text, stands on its foot\'s own face and smoke', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto('/settings');
  await page.getByRole('radiogroup', { name: 'Text size' }).getByRole('radio', { name: '200%' }).focus();
  await page.keyboard.press('Space');
  await open(page, PAGES.find((p) => p.name === 'The hand, open')!);
  const r = await page.evaluate(() => {
    const d = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    d.scrollTop = d.scrollHeight;
    const last = d.querySelector('.kb-hand-vending')!.getBoundingClientRect();
    const foot = d.querySelector('.kb-hand-foot')!;
    const face = foot.querySelector(':scope > .kb-glass-pane-face')!.getBoundingClientRect();
    const smoke = foot.querySelector(':scope > .kb-smoke')!.getBoundingClientRect();
    const ground = getComputedStyle(foot.querySelector(':scope > .kb-smoke > .kb-smoke-ground')!).backgroundColor;
    return { scrolls: d.scrollHeight > d.clientHeight, last: { top: last.top, bottom: last.bottom }, face: { top: face.top, bottom: face.bottom }, smoke: { top: smoke.top, bottom: smoke.bottom }, ground };
  });
  expect(r.scrolls, 'the sheet scrolls here').toBe(true);
  for (const [name, box] of [['face', r.face], ['smoke', r.smoke]] as const) {
    expect(box.top, `the foot's ${name} starts above the last row`).toBeLessThanOrEqual(r.last.top);
    expect(box.bottom, `the foot's ${name} reaches past the last row`).toBeGreaterThanOrEqual(r.last.bottom);
  }
  const m = /rgba?\(([^)]+)\)/u.exec(r.ground)!;
  expect(Number((m[1]!.split(/[\s,/]+/).filter(Boolean)[3] ?? 1)), `the foot's smoke ground (${r.ground}) is opaque, not bare board`).toBeGreaterThanOrEqual(0.9);
});

/*
 * The log's, the alerts' and the Settlement's character filters, and the toasts (the glass screens plan, Task 5). The filters stand in the page's head over the air, never over art, and say nothing of it. A toast stands over the board and not the air
 * (the board's frame is under it, the toast is a solid Pane), so it says `data-kb-over` and so does "+N more", and the dismiss button stands in a toast that does. Each is read where it is (`document.elementsFromPoint` at the center and four inset corners),
 * at 1440 and on a phone: a control carries `data-kb-over` (itself or what holds it) exactly when the board is under it.
 */
const TASK5_FILTER_PAGES = [
  { name: 'Alerts', path: '/alerts' },
  { name: 'My log', path: '/?fixture=boards&moment=12-log' },
  { name: 'The settlement', path: '/?fixture=boards&moment=09-settlement' },
] as const;
const readToastOver = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-toasts .kb-glass-button, .kb-toasts .kb-toast-x, .kb-toasts .kb-glass-pane')].map((el) => {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  const under = new Set<string>();
  for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
    const x = r.x + r.width * a;
    const y = r.y + r.height * b;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const stack = document.elementsFromPoint(x, y);
    const at = stack.indexOf(el);
    if (at < 0) continue;
    for (const e of stack.slice(at + 1)) if (e.matches('.kb-frame')) under.add(e.localName);
  }
  return { who: (el.getAttribute('aria-label') ?? el.className.toString()).slice(0, 30), solid: el.matches('.kb-glass-pane') ? el.hasAttribute('data-kb-solid') : null, over: el.closest('[data-kb-over]') !== null, under: under.size > 0 };
}));
for (const [label, viewport] of SIZES) {
  test(`at ${label} the character filters stand on the air and say nothing of art, and a toast, its dismiss and "+N more" stand over the board and say so`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    const wrong: string[] = [];
    let filters = 0;
    for (const p of TASK5_FILTER_PAGES) {
      await page.goto(p.path);
      await page.locator('.kb-tabs .kb-glass-tab').first().waitFor();
      const facts = await page.evaluate((art) => [...document.querySelectorAll<HTMLElement>('.kb-tabs .kb-glass-tab')].map((el) => {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width < 2) return null;
        const under = new Set<string>();
        for (const [a, b] of [[0.5, 0.5], [0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) {
          const stack = document.elementsFromPoint(r.x + r.width * a, r.y + r.height * b);
          for (const e of stack.slice(stack.indexOf(el) + 1)) if (e.matches(art)) under.add(e.localName);
        }
        return { who: (el.textContent ?? '').trim().slice(0, 30), over: el.closest('[data-kb-over]') !== null, under: under.size > 0 };
      }), ART_UNDER);
      for (const f of facts) {
        if (f === null) continue;
        filters++;
        if (f.over !== f.under) wrong.push(`${p.name}: "${f.who}" ${f.under ? 'stands over art and does not say so' : 'says data-kb-over with no art under it'}`);
      }
    }
    expect(filters, 'there are filters to judge').toBeGreaterThan(5);
    await page.goto('/?fixture=boards&moment=01-board-toasts');
    await page.locator('.kb-toasts-more').waitFor();
    const toasts = (await readToastOver(page)).filter((f) => f !== null);
    expect(toasts.filter((f) => f.solid !== null).length, 'the toasts are solid panes').toBeGreaterThanOrEqual(3);
    expect(toasts.length, 'the toasts, their dismiss buttons and "+N more" were read').toBeGreaterThanOrEqual(7);
    for (const f of toasts) {
      if (f.solid === false) wrong.push(`toasts: "${f.who}" is a pane that is not solid`);
      if (f.over !== f.under) wrong.push(`toasts: "${f.who}" ${f.under ? 'stands over the board and does not say so' : 'says data-kb-over with no board under it'}`);
    }
    expect(wrong).toEqual([]);
  });
}

/* The judgment can fail: with `data-kb-over` taken off "+N more" and off a toast, it reports each as standing over the board without saying so. */
test('the toasts\' over-the-board judgment finds a control that stands over the board and does not say so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?fixture=boards&moment=01-board-toasts');
  await page.locator('.kb-toasts-more').waitFor();
  await page.evaluate(() => document.querySelector('.kb-toasts-more')!.removeAttribute('data-kb-over'));
  const alone = (await readToastOver(page)).filter((f) => f !== null && f.under && !f.over).map((f) => f!.who);
  expect(alone, '"+N more" alone is reported').toEqual([expect.stringMatching(/more alerts/u)]);
  await page.evaluate(() => document.querySelectorAll('.kb-toasts [data-kb-over]').forEach((e) => e.removeAttribute('data-kb-over')));
  const facts = (await readToastOver(page)).filter((f) => f !== null);
  expect(facts.filter((f) => f.under && !f.over).length, 'the toasts, their buttons and "+N more" are reported').toBeGreaterThanOrEqual(7);
});

/*
 * On the phone a toast is the board's smaller one (toasts.css): the s step of padding and gap, a 32px icon in a 32px column. The toast became a solid Pane (Task 5), and
 * the phone's rule must still outweigh the pane's own toast rule; at 1440 the same toast keeps the m step and the 40px column, so the reading can tell the two apart.
 */
test('a toast on the phone is the smaller one: the s step of padding and gap, and a 32px icon in a 32px column; at 1440 it is not', async ({ page }) => {
  const read = () => page.evaluate(() => {
    const toast = document.querySelector<HTMLElement>('.kb-toasts .kb-toast')!;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;width:var(--kb-glass-space-s);height:var(--kb-glass-space-m)';
    toast.append(probe);
    const steps = probe.getBoundingClientRect();
    probe.remove();
    const cs = getComputedStyle(toast);
    const ico = toast.querySelector<HTMLElement>('.kb-toast-ico')!.getBoundingClientRect();
    return { s: steps.width, m: steps.height, padding: parseFloat(cs.paddingTop), gap: parseFloat(cs.columnGap), column: parseFloat(cs.gridTemplateColumns.split(' ')[0]!), ico: [ico.width, ico.height] };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?fixture=boards&moment=01-board-toasts');
  await page.locator('.kb-toasts .kb-toast').first().waitFor();
  const phone = await read();
  expect(phone.s, 'the s and m steps differ').toBeLessThan(phone.m);
  expect([phone.padding, phone.gap, phone.column, ...phone.ico]).toEqual([phone.s, phone.s, 32, 32, 32]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?fixture=boards&moment=01-board-toasts');
  await page.locator('.kb-toasts .kb-toast').first().waitFor();
  const wide = await read();
  expect([wide.padding, wide.gap, wide.column]).toEqual([wide.m, wide.m, 40]);
});

/*
 * The event band at rest (docs/plans/2026-12-14-event-band-plan.md, Task 7): in each of its stories, at 1440 and on a phone, nothing inside a band's window blurs but the pane's face and the seams' bloom,
 * and the entrance's flare (`.kb-event-bloom`, the earned bloom in the class's fill) is gone, which is to say it rests at no opacity. The window is read as a whole, its calm and its smoke included.
 * The generic read above holds the same stories to the glass's rules; this one names the band's own two exceptions and nothing more.
 */
const BAND_STORIES = STORIES.filter((s) => s.path.includes('story=boards-30-event-band--'));
/* The calm is the glass's own region of calm the pane stands in (the generic read's LIGHT list names it too): its soft pool is the one more blur a band's window holds. */
const BAND_REST_ALLOWED = '.kb-glass-pane-face, .kb-glass-seam-bloom, .kb-smoke-calm';
/** What inside a band's window blurs, as a sentence each, and the flares that are still drawn. */
const readBandRest = (page: Page) => page.evaluate((allowed) => {
  const blurs = (cs: CSSStyleDeclaration) => {
    const shadow = (v: string) => v !== 'none' && v.replace(/rgba?\([^)]*\)|color\([^)]*\)/gu, '').split(/,/u).some((part) => (part.match(/-?[\d.]+px/gu) ?? [])[2] !== undefined && parseFloat((part.match(/-?[\d.]+px/gu) ?? [])[2]!) > 0);
    return shadow(cs.boxShadow) || shadow(cs.textShadow) || (cs.filter !== 'none' && /blur\(/u.test(cs.filter)) || (cs.backdropFilter !== 'none' && /blur\(/u.test(cs.backdropFilter));
  };
  const windows = [...document.querySelectorAll('.kb-event-window')];
  const blurring: string[] = [];
  const flares: string[] = [];
  for (const root of windows) {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      for (const pseudo of [undefined, '::before', '::after'] as const) {
        const cs = getComputedStyle(el, pseudo);
        if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
        if (blurs(cs) && !el.closest(allowed)) blurring.push(`${el.localName}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/u).join('.')}` : ''}${pseudo ?? ''}`);
      }
      if (el.matches('.kb-event-bloom')) {
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0) flares.push(`${el.className} at opacity ${cs.opacity}`);
      }
    }
  }
  return { windows: windows.length, blurring, flares };
}, BAND_REST_ALLOWED);
for (const [label, viewport] of SIZES) {
  test(`at ${label} a band at rest blurs nothing but its pane's face, its calm and its seams' bloom, and its flare is gone`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    expect(BAND_STORIES.length, 'the band\'s stories').toBeGreaterThan(3);
    const wrong: string[] = [];
    for (const story of BAND_STORIES) {
      await open(page, story);
      await page.mouse.move(-10, -10);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      const read = await readBandRest(page);
      expect(read.windows, `${story.name}: bands were read`).toBeGreaterThan(0);
      wrong.push(...read.blurring.map((w) => `${story.name}: ${w} blurs`), ...read.flares.map((w) => `${story.name}: a flare is still drawn: ${w}`));
    }
    expect(wrong).toEqual([]);
  });
}

/*
 * The move band at rest (docs/plans/2026-12-17-move-band-plan.md, Task 9): in each of its stories, at 1440 and on a phone, a move band stands, nothing in its window blurs but the pane's face, its calm and the
 * seams' bloom, and the entrance's flare is gone. It is the event band's window (`.kb-event-window`), so the same read holds it.
 */
const MOVE_BAND_STORIES = STORIES.filter((s) => s.path.includes('story=boards-31-move-band--'));
for (const [label, viewport] of SIZES) {
  test(`at ${label} a move band at rest blurs nothing but its pane's face, its calm and its seams' bloom, and its flare is gone`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    expect(MOVE_BAND_STORIES.length, 'the move band\'s stories').toBeGreaterThanOrEqual(10);
    const wrong: string[] = [];
    for (const story of MOVE_BAND_STORIES) {
      await open(page, story);
      await page.mouse.move(-10, -10);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      expect(await page.locator('[data-kb-move]').count(), `${story.name}: a move band stands`).toBeGreaterThan(0);
      const read = await readBandRest(page);
      expect(read.windows, `${story.name}: bands were read`).toBeGreaterThan(0);
      wrong.push(...read.blurring.map((w) => `${story.name}: ${w} blurs`), ...read.flares.map((w) => `${story.name}: a flare is still drawn: ${w}`));
    }
    expect(wrong).toEqual([]);
  });
}

/*
 * The debut band at rest (docs/plans/2026-12-15-debut-band-plan.md, Task 8): in each of its stories, at 1440 and on a phone, a debut band stands (the page holds `[data-kb-debut]`, and its window is read),
 * nothing in it blurs but the pane's face, its calm and the seams' bloom, and the entrance's flare is gone.
 */
const DEBUT_STORIES = BAND_STORIES.filter((s) => s.path.includes('story=boards-30-event-band--debut-'));
for (const [label, viewport] of SIZES) {
  test(`at ${label} a debut band at rest blurs nothing but its pane's face, its calm and its seams' bloom, and its flare is gone`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    expect(DEBUT_STORIES.length, 'the debut band\'s stories').toBeGreaterThanOrEqual(4);
    const wrong: string[] = [];
    for (const story of DEBUT_STORIES) {
      await open(page, story);
      await page.mouse.move(-10, -10);
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      expect(await page.locator('[data-kb-debut] .kb-event-window').count(), `${story.name}: a debut band stands`).toBeGreaterThan(0);
      const read = await readBandRest(page);
      wrong.push(...read.blurring.map((w) => `${story.name}: ${w} blurs`), ...read.flares.map((w) => `${story.name}: a flare is still drawn: ${w}`));
    }
    expect(wrong).toEqual([]);
  });
}

/* The read can fail: a blur planted on a band's text is named, and so is a flare left drawn. */
test('the band rest read names a blur outside the pane\'s face and a flare left drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, BAND_STORIES[0]!);
  expect(await readBandRest(page), 'the band at rest is clean').toMatchObject({ blurring: [], flares: [] });
  await page.addStyleTag({ content: '.kb-event-name { text-shadow: 0 0 9px red !important; } .kb-event-bloom { opacity: 1 !important; visibility: visible !important; }' });
  const poisoned = await readBandRest(page);
  expect(poisoned.blurring.some((w) => w.includes('kb-event-name'))).toBe(true);
  expect(poisoned.flares.length).toBeGreaterThan(0);
});

/*
 * A band's seams stay in its window: the seam's line is drawn far longer than any window (Seam.tsx's points run to 10000), so the band's holder is what ends it at the window's two sides. In each story,
 * for each band, the page beside the window (the strip out to the viewport's edge, at the seam's height and its bloom's) is pictured with the seams drawn and with them hidden, and the two are the same.
 * A story sets its thread flush to the viewport, where a seam's spill is off the screen, so the read first stands each window 60px in from both sides, as the frame's gutters stand it in on a real page.
 */
const SEAM_STRIP = 16;
/**
 * The page beside a band is the last post's above it and the next post's below it, and a post's footer gradient or a button's shadow is repainted a level off when anything on the page changes style (the hidden seams
 * are one), so two pictures of the same page may differ by a level in a channel. A seam beside a window is a bright line and its glow, far past that, so the pictures are the same when no channel differs by more than this.
 */
const RASTER_NOISE = 2;
/** The most any channel of any pixel differs between two screenshots of one size; the page decodes them, since the test runner here has no PNG decoder. */
const mostDifferent = (page: Page, a: Buffer, b: Buffer): Promise<number> =>
  page.evaluate(async ([one, two]) => {
    const read = async (b64: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const g = canvas.getContext('2d')!;
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [x, y] = [await read(one!), await read(two!)];
    let most = 0;
    for (let i = 0; i < x.length; i++) if (i % 4 !== 3) most = Math.max(most, Math.abs(x[i]! - y[i]!));
    return most;
  }, [a.toString('base64'), b.toString('base64')]);
const SEAM_STOOD_IN = '.kb-event-window { margin-inline: 60px !important; }';
const seamSpill = async (page: Page, story: string): Promise<{ strips: number; wrong: string[] }> => {
  const wrong: string[] = [];
  let strips = 0;
  const width = page.viewportSize()!.width;
  const bands = page.locator('.kb-event-window');
  for (let i = 0; i < await bands.count(); i++) {
    await bands.nth(i).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await bands.nth(i).boundingBox())!;
    for (const [edge, y] of [['top', box.y], ['foot', box.y + box.height]] as const) {
      for (const [side, x, w] of [['left', 0, Math.floor(box.x)], ['right', Math.ceil(box.x + box.width), width - Math.ceil(box.x + box.width)]] as const) {
        if (w < 2) continue;
        strips++;
        const clip = { x, y: Math.max(0, y - SEAM_STRIP), width: w, height: 2 * SEAM_STRIP };
        const drawn = await page.screenshot({ clip });
        const hide = await page.addStyleTag({ content: '.kb-event-seam { visibility: hidden !important; }' });
        const hidden = await page.screenshot({ clip });
        await hide.evaluate((el) => (el as HTMLStyleElement).remove());
        if (!drawn.equals(hidden) && (await mostDifferent(page, drawn, hidden)) > RASTER_NOISE) wrong.push(`${story}: band ${i + 1}'s ${edge} seam is drawn on the page to the window's ${side}`);
      }
    }
  }
  return { strips, wrong };
};
test('at 1440 a band\'s seams are drawn inside its window and nowhere beside it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const wrong: string[] = [];
  let strips = 0;
  for (const story of BAND_STORIES) {
    await open(page, story);
    await page.mouse.move(-10, -10);
    await page.addStyleTag({ content: `*, *::before, *::after { transition: none !important; } ${SEAM_STOOD_IN}` });
    const read = await seamSpill(page, story.name);
    strips += read.strips;
    wrong.push(...read.wrong);
  }
  expect(strips, 'strips of page beside a band were pictured').toBeGreaterThan(0);
  expect(wrong).toEqual([]);
});

/* The read can fail: with the holder's ends taken off, the seam is found on the page beside the window. */
test('the seam spill read names a seam drawn past its window', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, BAND_STORIES[0]!);
  await page.mouse.move(-10, -10);
  await page.addStyleTag({ content: `.kb-event-seam { mask-image: none !important; clip-path: none !important; } ${SEAM_STOOD_IN}` });
  const poisoned = await seamSpill(page, 'poisoned');
  expect(poisoned.wrong.some((w) => w.includes('to the window\'s right'))).toBe(true);
});

/* A thread spun from a reveal keeps the ORIGIN box's one line (the design's section 9): the line quotes where the thread came from, and no band is drawn in the box or the thread for the reveal. The spun thread's first post is a new character's (Pipewrench's), so the thread opens on that character's debut band, which is its own entrance and no copy of the reveal's. */
for (const [label, viewport] of SIZES) {
  test(`at ${label} a spun thread's ORIGIN box keeps its line and draws no band`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, BAND_ORIGIN);
    await expect(page.locator('.kb-origin')).toBeVisible();
    await expect(page.locator('.kb-origin')).toContainText('Spritey');
    await expect(page.locator('.kb-origin .kb-event-window')).toHaveCount(0);
    await expect(page.locator('.kb-act:not([data-kb-debut]) .kb-event-window')).toHaveCount(0);
    await expect(page.locator('[data-kb-debut] .kb-event-window')).toHaveCount(1);
  });
}
