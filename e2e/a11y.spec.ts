import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import { boardSwitch, MAIN_BOARD_WIDTH } from '../engine/ui/glass/board.ts';
import type { Demo } from '../web/src/demo.ts';
import { violations } from './axe.ts';
import { armCard } from './focus.ts';
import { throttle } from './throttle.ts';
import { boardStoryIds, E2E_DIR, ENGINE_UI, instanceUis, routeStoryIds } from './board-stories.ts';
import { settled } from './settled.ts';

/**
 * axe-core in the real browser, over the built demo world, with the color-contrast rule jsdom
 * cannot run (engine/ui/a11y.ts says why), in the device's light and dark, on the Phone board's
 * layout wide and narrow and on the Main board's just above the switch. The token pairs are held
 * separately in engine/ui/contrast.test.tsx.
 *
 * Every board story (`engine/ui/**\/*.board.stories.tsx`) is read the same way, through the
 * end-to-end build's story route, so a story the board match opens is held as a page is; the ids
 * are worked out from the story files (e2e/board-stories.ts) and checked against the route's own
 * list, so a new story is never left out. Over the glass's smoke axe cannot read contrast and
 * reports it as incomplete, not as a violation: tools/check-glass-contrast.mjs and
 * e2e/glass-text.spec.ts decide it there.
 */
/* These specs inject axe and poison styles into the page; the site's policy (e2e/csp.spec.ts holds it) would block them. */
test.use({ bypassCSP: true });

/* A glass page is ready when its menu bar is; a board page when its Game HUD is. */
const GLASS = new Set(['/characters', '/characters/new', '/characters/edit', '/settings', '/settings?section=board', '/invites', '/sign-in', '/register', '/season?tab=rankings&season=1', '/season?tab=news', '/alerts', '/updates', '/guide', '/contact', '/vending', '/trading', '/pound', '/admin/queue']);
const ready = (page: import('@playwright/test').Page, path: string) => (GLASS.has(path)
  ? page.getByRole('navigation', { name: 'Menu' })
  : page.getByRole('region', { name: 'Game HUD' }));

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo };

/**
 * What the Game HUD shows that runs past its glass or the window, by class, side and pixels over:
 * what it holds must fit, or its last row is cut at the window's foot or a figure at its edge. Each
 * box is held below by the glass's foot or the window's, whichever is higher, and each side by the
 * glass's edge or the window's, whichever is nearer. Measured once the faces have loaded, since the
 * fallback's metrics are not what a player sees. The smoke is drawn wider than the glass on purpose
 * and clipped to it (engine/ui/glass/Smoke.tsx), and the seam runs on past the window's edge (its
 * points end at x = 10000, engine/ui/frame/Hud.tsx), so neither is read.
 */
async function hudCut(page: Page): Promise<(readonly [string, string, number])[]> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const hud = document.querySelector('[aria-label="Game HUD"]')!;
    const glass = (hud.querySelector('.kb-hud-glass') ?? hud).getBoundingClientRect();
    const floor = Math.min(glass.bottom, window.innerHeight);
    const right = Math.min(glass.right, window.innerWidth);
    const left = Math.max(glass.left, 0);
    return [...hud.querySelectorAll('*')]
      .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('.kb-smoke, .kb-hud-seam'))
      .flatMap((el) => {
        const box = el.getBoundingClientRect();
        const name = el.getAttribute('class') ?? el.tagName;
        return ([['bottom', box.bottom - floor], ['right', box.right - right], ['left', left - box.left]] as const)
          .map(([side, over]) => [name, side, Math.round(over)] as const);
      })
      .filter(([, , over]) => over > 0);
  });
}

/* The check can go red: the aura, a calm, and the orbs in it, each pushed below the glass are named. */
test.describe('hudCut names what runs past the glass', () => {
  test.use({ viewport: { width: 1000, height: 800 } });
  for (const [what, css] of [['a calm', '.kb-hud-aura { position: relative; top: 400px; }'], ['a control in a calm', '.kb-hud-orbs { position: relative; top: 400px; }']] as const) {
    test(`${what} pushed past the glass's foot`, async ({ page }) => {
      await page.goto('/b/general');
      await expect(page.locator('.kb-hud-orbs .kb-orb').first()).toBeVisible();
      await page.addStyleTag({ content: css });
      const names = (await hudCut(page)).map(([name, side]) => `${name}:${side}`);
      /* The orbs' link is a lit plate (`kb-hud-orbs kb-glass-lit`, the glass screens plan, Task 8), so its class attribute names both. */
      expect(names).toContainEqual(what === 'a calm' ? 'kb-hud-aura:bottom' : 'kb-hud-orbs kb-glass-lit:bottom');
    });
  }
});

/*
 * Where the Main board's layout becomes the Phone board's, worked out from Divided World's size
 * tokens (engine/ui/glass/board.ts), and a window just either side of it.
 */
const SWITCH = boardSwitch(JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')));
const ABOVE_SWITCH = SWITCH + 8;
const BELOW_SWITCH = SWITCH - 8;

const PAGES: readonly [string, string][] = [
  ['index', '/'], ['board', '/b/general'], ['characters', '/characters'], ['season rankings', '/season?tab=rankings&season=1'], ['season news', '/season?tab=news'], ['alerts', '/alerts'], ['updates', '/updates'], ['guide', '/guide'], ['contact', '/contact'], ['vending', '/vending'], ['trading post', '/trading'], ['pound', '/pound'], ['settings', '/settings'], ['settings board', '/settings?section=board'], ['invites', '/invites'], ['admin queue', '/admin/queue'],
];

/** Opens a page; the admin queue is the demo player made an admin in the app (a load starts the demo over), then moved to. */
async function visit(page: Page, path: string) {
  if (path !== '/admin/queue') {
    await page.goto(path);
    return;
  }
  await page.goto('/settings');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => { const w = globalThis as typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo }; w.__kbFake.seed.admin(w.__kbDemo.me, true); });
  await page.evaluate(() => { history.pushState(null, '', '/admin/queue'); window.dispatchEvent(new PopStateEvent('popstate')); });
}


/**
 * What a glass page draws outside the window's width, or off-center in it: every element of the page's content whose box runs past either side of the window, not counting what sits inside a row
 * that scrolls sideways on purpose (a phone's tab row, a table's wrapper), and the page column's left and right insets, which must match. A page-level "does not scroll sideways" check passes while a clipped
 * `overflow-x: hidden` ancestor hides the overrun, so this reads every box.
 */
async function clippedBoxes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const content = document.querySelector('.kb-glass-content');
    if (!content) return [];
    const out: string[] = [];
    const scrolls = (el: Element) => { const o = getComputedStyle(el).overflowX; return (o === 'auto' || o === 'scroll') && el !== content; };
    for (const el of content.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      let inside = false;
      for (let a = el.parentElement; a && a !== content; a = a.parentElement) if (scrolls(a)) { inside = true; break; }
      if (scrolls(el) && !(r.left < -0.5 || r.right > width + 0.5)) continue;
      if (inside) continue;
      /* The glass's panes draw their faces and edges past the box on purpose (a bleed the light sits in), and the page head's title slab runs off the column's edge by design. */
      if (el.closest('.kb-visually-hidden, .kb-glass-pane, .kb-page-head-lockup')) continue;
      /* An element that paints nothing of its own and holds nothing (a hit area such as the roster's `.kb-roster-hit`, a plate's reach over its card) draws nothing past the window. */
      const cs = getComputedStyle(el);
      const paints = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' || cs.outlineStyle !== 'none'
        || ['Top', 'Right', 'Bottom', 'Left'].some((s) => cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== 'none' && parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) > 0);
      if (!paints && el.childNodes.length === 0) continue;
      if (r.left < -0.5 || r.right > width + 0.5) out.push(`${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').split(' ')[0]} ${Math.round(r.left)}..${Math.round(r.right)} of ${width}`);
    }
    return out.slice(0, 8);
  });
}

/* Every story the route serves, the test-only ones of e2e/ included (e2e/board-stories.ts says who reads them). */
const STORIES = boardStoryIds([ENGINE_UI, ...instanceUis(), E2E_DIR]);

/** A story is ready once the route has rendered it, its faces have loaded, and its scripted moves have run (`settled` waits for them first: engine/ui/story-moves.ts). */
async function openStory(page: Page, id: string) {
  await page.goto(`/?fixture=boards&story=${id}`);
  await expect(page.locator('#root > *').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  /* A story's frame enters as a page's does (the HUD's Aura fades in from 0.4), and so does the dialog a story's press opens, which may come after a seed in which nothing
     animates; contrast read mid-entrance is of text the player sees only for a moment, so it is read once the story's moves are done and it has settled. */
  await settled(page, { loops: true });
  await bandsAndLandingsAtRest(page);
}

/**
 * An event band (a reveal, a Turn, a debut) waits for its first sight and begins its entrance a moment after the page has framed it (`data-kb-phase` "waiting", then "play", EventBand.tsx;
 * FRAMED_MS is 300): a frame the page settles into late (the HUD's inset measured, a face loaded) starts the entrance after `settled` has passed, and its Debut tag read mid-way is text at a
 * half opacity. A moment's play lands the same way (Landing.tsx, LANDING_FRAMED_MS): its card is thrown at the post once the post is framed, and rests between its parts long enough for `settled`
 * to pass with the card still up, so axe could read the words of a card in flight (likely #2250). So the bands' phases and the landings are looked at twice, longer apart than the wait before one begins: the page
 * is at rest once no band is playing, no card is landing at either look and no band has changed phase since the first. What begins after the last look is `storyViolations`'s to see.
 */
async function bandsAndLandingsAtRest(page: Page) {
  const read = () => page.evaluate(() => ({
    phases: [...document.querySelectorAll('.kb-event-window')].map((b) => b.getAttribute('data-kb-phase')).join(),
    landing: document.querySelector('.kb-landing-layer') !== null,
    moment: document.querySelector('.kb-moment-plate') !== null,
  }));
  /* A story with no band, no card and no moment's plate is as `settled` left it: waiting here would only let something else begin (the vending machine's marquee read mid-way, 3 runs in 84). */
  const first = await read();
  if (first.phases === '' && !first.landing && !first.moment) return;
  for (let tries = 0; ; tries++) {
    const before = await read();
    await page.waitForTimeout(400);
    const after = await read();
    /* Settled again after the wait, so what began in it is done before the read. */
    if (before.phases === after.phases && !after.phases.split(',').includes('play') && !before.landing && !after.landing) { await settled(page, { loops: true }); return; }
    if (tries >= 20) throw new Error(`an event band or a landing never came to rest: ${JSON.stringify(after)}`);
    await settled(page, { loops: true });
  }
}

/**
 * A settled story's violations, from a read in which nothing was landing. A page does not say that a landing is still to come (a gift's waits for the gift to open), so a card may be thrown after the
 * last look at it, while axe reads (#2337). A read with a card up or a band playing at any moment of it is of the landing, not of the story: whatever it found, it is dropped, and the story is read
 * again once it is at rest.
 */
async function storyViolations(page: Page): Promise<string[]> {
  for (let tries = 0; ; tries++) {
    const watch = await page.evaluateHandle(() => {
      const w = { moved: false, stop: () => { look(); seen.disconnect(); } };
      const look = () => { if (document.querySelector('.kb-landing-layer, .kb-event-window[data-kb-phase="play"]')) w.moved = true; };
      const seen = new MutationObserver(look);
      seen.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-kb-phase'] });
      look();
      return w;
    });
    const found = await violations(page);
    const moved = await watch.evaluate((w) => { w.stop(); return w.moved; });
    await watch.dispose();
    if (!moved) return found;
    if (tries >= 4) throw new Error('something was landing during every one of 5 reads of the story');
    await settled(page, { loops: true });
    await bandsAndLandingsAtRest(page);
  }
}

test('every board story the route serves is one the axe case reads', async ({ page }) => {
  await page.goto('/?fixture=boards&story=boards-none--listed');
  await expect(page.getByRole('heading', { name: 'This site could not start' })).toBeVisible();
  expect(routeStoryIds(await page.locator('body').innerText())).toEqual(STORIES);
});

/*
 * Words too faint to pass, thrown just as axe starts, after the last look at the page: on a card landing or in an event band playing, gone when that read ends, as a landing's are; or left on the page for good.
 * `every` throws them in each read there is.
 */
for (const [title, thrown] of [
  ['not held against a story when they are a card landing while axe reads (#2337)', { className: 'kb-landing-layer' }],
  ['not held against a story when they are in an event band playing while axe reads (#2349)', { className: 'kb-event-window', band: true }],
  ['never passed over: the check fails when a card lands in every read (#2349)', { className: 'kb-landing-layer', every: true }],
  ['reported when they stay on the page', { className: 'too-faint', stays: true }],
] as [string, { className: string; band?: boolean; every?: boolean; stays?: boolean }][]) {
  test(`words too faint to read are ${title}`, async ({ page }) => {
    await openStory(page, 'boards-01-marks--spent');
    await page.evaluate(({ className, band, every, stays }) => {
      /* The style axe's helper adds just before a read and takes away just after it (axe.ts, OBSTACLE) says when. */
      const words = document.createElement('div');
      words.className = className;
      words.style.cssText = 'position: fixed; inset: 0 auto auto 0; z-index: 9999; background: #fff; color: #ddd;';
      words.textContent = 'Move';
      const start = new MutationObserver(() => {
        const reading = [...document.querySelectorAll('style')].some((el) => el.textContent?.startsWith('[data-kb-obstacle]'));
        if (reading === words.isConnected) return;
        if (reading) {
          document.body.append(words);
          /* A band is on the page before it plays. */
          if (band) { words.dataset.kbPhase = 'waiting'; setTimeout(() => { words.dataset.kbPhase = 'play'; }); }
          document.documentElement.setAttribute('data-thrown', '');
          if (!stays) return;
        } else {
          words.remove();
          if (every) return;
        }
        start.disconnect();
      });
      start.observe(document, { subtree: true, childList: true });
    }, thrown);
    if (thrown.every) await expect(storyViolations(page)).rejects.toThrow('something was landing during every one of 5 reads of the story');
    else if (thrown.stays) expect((await storyViolations(page)).join()).toContain('color-contrast');
    else expect(await storyViolations(page)).toEqual([]);
    await expect(page.locator('html[data-thrown]'), 'the words were thrown').toHaveCount(1);
  });
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, width] of [['phone layout, wide', 1000], ['Main board layout, just above the switch', ABOVE_SWITCH], ['phone layout, narrow', 360]] as const) {
    test.describe(`${scheme}, ${name}`, () => {
      test.use({ colorScheme: scheme, viewport: { width, height: 800 } });

      for (const [label, path] of PAGES) {
        test(`${label} has no axe violation, color contrast included`, async ({ page }) => {
          await visit(page, path);
          await expect(ready(page, path)).toBeVisible();
          /* The menu bar shows before the screen under it has landed and entered (a redirect, as /invites is, or a module still loading), and contrast
             read mid-entrance is of a half-faded title the player sees only for a moment; it is read once the screen has settled, as the sign-in screens are. */
          await settled(page, { loops: true });
          expect(await violations(page)).toEqual([]);
        });
        test(`${label} does not scroll sideways`, async ({ page }) => {
          await visit(page, path);
          await expect(ready(page, path)).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        });
        if (GLASS.has(path)) test(`${label} draws nothing past the window's sides`, async ({ page }) => {
          await visit(page, path);
          await expect(ready(page, path)).toBeVisible();
          await settled(page, { loops: true });
          expect(await clippedBoxes(page)).toEqual([]);
        });
        if (!GLASS.has(path)) test(`${label}'s Game HUD holds all it shows inside its glass and the window`, async ({ page }) => {
          await visit(page, path);
          await expect(ready(page, path)).toBeVisible();
          await expect(page.locator('.kb-hud-orbs .kb-orb').first()).toBeVisible();
          expect(await hudCut(page)).toEqual([]);
        });
      }

      for (const id of STORIES) {
        test(`the board story ${id} has no axe violation, color contrast included`, async ({ page }) => {
          await openStory(page, id);
          expect(await storyViolations(page)).toEqual([]);
        });
      }

      /* The longest the HUD's wallet gets: a full wallet with an estimate on top, and the part past the cap with the way out under it. */
      test('the Game HUD holds a wallet past its cap inside its glass and the window', async ({ page }) => {
        await page.goto('/b/general');
        await expect(ready(page, '/b/general')).toBeVisible();
        await page.waitForFunction(() => '__kbFake' in globalThis);
        await page.evaluate(() => {
          const w = globalThis as E2eWindow;
          /* A full wallet: the demo's estimate then lies wholly past the cap. */
          w.__kbFake.seed.wallet(w.__kbDemo.me, 600);
          /* The HUD reads the wallet when the account changes: out, and once the HUD has seen that, back in. */
          w.__kbFake.signInAs(null);
        });
        await expect(page.locator('.kb-hud-orbs')).toHaveCount(0);
        await page.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.signInAs(w.__kbDemo.me); });
        /* Both layouts say the figure once and the way out under it (the backfill design, section 7); the Phone board's also marks the last orb. */
        /* On the Phone board the line is drawn in a row of its own after the controls, outside the orbs' link, whose name keeps the way out (the phone HUD tab plan, Task 1). */
        const noteAt = width < ABOVE_SWITCH ? '.kb-hud-orbs-note' : '.kb-hud-orbs';
        await expect(page.locator(`${noteAt} .kb-orbs-over`)).toHaveText(/^\+\d\.\d\d est\. past the cap$/);
        await expect(page.locator(`${noteAt} .kb-orbs-way`)).toHaveText("Spend some before the settlement, or it won't fit.");
        if (width < ABOVE_SWITCH) {
          await expect(page.locator('.kb-hud-orbs .kb-orb:last-child .kb-orb-over')).toBeVisible();
          /* The demo's estimate lies wholly past a full wallet, so the name carries that estimate as its amount. */
          const name = await page.locator('.kb-hud-orbs [role="img"]').getAttribute('aria-label');
          const pending = /, (\d\.\d\d) pending until the next settlement/.exec(name ?? '')?.[1];
          expect(pending).toBeDefined();
          expect(name).toMatch(new RegExp(`, ${pending!.replace('.', '\\.')} past the cap$`));
          /* A mark a sighted player can tell from the orb under it: a disc in the over-cap color, ringed and crossed in the ground's. */
          const mark = await page.locator('.kb-hud-orbs .kb-orb:last-child .kb-orb-over').evaluate((el) => {
            const s = getComputedStyle(el);
            const root = getComputedStyle(document.documentElement);
            const probe = (v: string) => { const p = document.createElement('i'); p.style.color = v; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
            return { fill: s.backgroundColor, ring: s.borderTopColor, over: probe(root.getPropertyValue('--kb-glass-over')), ground: probe(root.getPropertyValue('--kb-glass-ground')) };
          });
          expect(mark.fill).toBe(mark.over);
          expect(mark.ring).toBe(mark.ground);
          /* Under forced colors the mark keeps its cross, in the system's colors, so it still reads as more than an empty orb. */
          await page.emulateMedia({ forcedColors: 'active' });
          expect(await page.locator('.kb-hud-orbs .kb-orb:last-child .kb-orb-over').evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/gradient.*gradient/);
          await page.emulateMedia({ forcedColors: 'none' });
        }
        expect(await hudCut(page)).toEqual([]);
        /* On a phone the docked HUD is 124px within its cap, and past it it grows by the line that says the way out (board 36), which then lies inside it. */
        if (width < ABOVE_SWITCH) {
          const glass = (await page.locator('.kb-hud-glass').boundingBox())!;
          const way = (await page.locator('.kb-hud-orbs-note .kb-orbs-way').boundingBox())!;
          expect(glass.height).toBeGreaterThan(124);
          expect(way.y).toBeGreaterThanOrEqual(glass.y);
          expect(way.y + way.height).toBeLessThanOrEqual(glass.y + glass.height + 0.5);
        }
        expect(await violations(page)).toEqual([]);
      });

      /* A dialog, a drawer or a screen opened in the app enters by a fade (an overlay by its mask, glass/Frame.tsx's pane by its opacity), and
         axe reads contrast at the opacity the words stand at when it runs: a read just after the opener shows is of a half-faded line the player
         sees only for a moment. So each is read once the page has settled (e2e/settled.ts), as the pages and stories above are. */
      test('a thread, a picker and a spin form have none', async ({ page }) => {
        await page.goto('/b/general');
        await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.locator('#post-1').getByRole('button', { name: 'Spin thread' }).click();
        await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
        await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });

      test('the open hand, its postcards named by what they show, has none', async ({ page }) => {
        await page.goto('/b/general');
        await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
        await expect(page.locator('.kb-hand-card button').first()).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });

      test('the play form, reached through an armed card and its button on a post, has none', async ({ page }) => {
        await throttle(page);
        await page.goto('/b/general');
        await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
        await armCard(page, /^Whoops!, Salty\b/);
        await expect(page.getByRole('button', { name: /^Play Whoops! on post \d+$/u }).first()).toBeVisible();
        await page.getByRole('button', { name: /^Play Whoops! on post \d+$/u }).first().click();
        await expect(page.getByRole('dialog', { name: 'Whoops!' })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });

      test('a profile and its record have none, reached through a character link', async ({ page }) => {
        await page.goto('/season?tab=rankings');
        await page.getByRole('link', { name: 'Pipewrench' }).click();
        await expect(page.getByRole('table', { name: 'About Pipewrench' })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        await page.getByRole('link', { name: 'See the full record' }).click();
        await expect(page.getByRole('table')).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });

      test('the new-character page has none', async ({ page }) => {
        await page.goto('/characters/new');
        await expect(page.getByRole('heading', { level: 1, name: 'New character' })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });

      test('the Turn and Reveal dialogs have none', async ({ page }) => {
        await page.goto('/characters');
        /* On the glass a character's controls are in its panel, chosen by its card (the Roster board). */
        await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
        await page.getByRole('button', { name: 'Turn Pipewrench' }).click();
        await expect(page.getByRole('dialog', { name: 'Turn Pipewrench' })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: "Reveal Pipewrench's class" }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        await page.keyboard.press('Escape');
      });

      test('the Vending Machine\'s card info has none', async ({ page }) => {
        await page.goto('/vending');
        await page.getByRole('button', { name: 'About Whoops!' }).click();
        await expect(page.getByRole('dialog', { name: 'Whoops!' })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'About Whoops!' })).toBeFocused();
      });

      test('signed out: sign-in and register have none', async ({ page }) => {
        /* The demo world starts signed in and starts over on a load, so sign out in the app and go on from there. */
        await page.goto('/settings?section=account');
        await page.getByRole('button', { name: 'Sign out' }).click();
        await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
        await page.getByRole('link', { name: 'Sign in' }).first().click();
        await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
        /* Each move here is made in the app, so its screen is read once it has entered: a screen drawn whole on its first render staggers its head
           in from transparent (engine/ui/glass/enter.ts), and contrast read mid-entrance is of a title the player sees only for a moment. */
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        await page.evaluate(() => { history.pushState(null, '', '/register?invite=ab12cd34'); window.dispatchEvent(new PopStateEvent('popstate')); });
        await expect(page.getByRole('heading', { level: 1, name: /register|create|join/iu })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });

      /* On the form's own story, whose registration is open: the demo world asks for an invite. */
      test('the application, answered: its placement and the code\'s step have none', async ({ page }) => {
        await page.goto('/?fixture=boards&story=boards-00-application--form');
        await expect(page.getByRole('button', { name: 'Submit application' })).toBeVisible();
        /* The placement: the last answer starts the analysis, and its dialog opens by itself. */
        const questions = page.getByRole('radiogroup');
        for (let i = 0; i < await questions.count(); i += 1) await questions.nth(i).getByRole('radio').nth(1).check();
        await expect(page.getByRole('dialog', { name: 'Your placement' })).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        await page.getByRole('button', { name: /^Keep /u }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        /* The code's step, once the form is sent. */
        await page.getByRole('textbox', { name: /Email/u }).fill('fighter@example.test');
        await page.getByRole('textbox', { name: /Name/u }).fill('Gloomba');
        for (const name of ['she/her', /I hereby certify/u, /18 or older/u, /code of conduct/u]) await page.getByRole('checkbox', { name }).check();
        await page.getByRole('button', { name: 'Submit application' }).click();
        await expect(page.getByLabel('Code from the email')).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
      });
    });
  }
}

/*
 * The board's pages in the window (the board-window plan, Task 8): at 1920 by 1080 the board is a 1280px window on the desktop, and its pages are read as they are at the other widths.
 * The window is held by the thread's own address as well as the Index and a board: the long thread is the one that scrolls and draws the window's own scrollbar.
 */
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme}, windowed at 1920 by 1080`, () => {
    test.use({ colorScheme: scheme, viewport: { width: 1920, height: 1080 } });
    const BOARD_PAGES = [['index', '/'], ['board', '/b/general'], ['the long thread', '/t/00000000-0000-4000-8000-00000000000f']] as const;

    for (const [label, path] of BOARD_PAGES) {
      test(`${label} is a window, has no axe violation (color contrast included), does not scroll sideways, and its Game HUD fits`, async ({ page }) => {
        await page.goto(path);
        if (label === 'the long thread') await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
        await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
        await expect(page.locator('.kb-desktop')).toHaveCount(1);
        await expect(page.locator('.kb-hud-orbs .kb-orb').first()).toBeVisible();
        await settled(page, { loops: true });
        expect(await violations(page)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        expect(await hudCut(page)).toEqual([]);
      });
    }
  });
}

test.describe('between the boards\' widths', () => {
  test(`the switch is worked out from the size tokens: 1440 × 16 / 20 = ${SWITCH}px`, () => {
    expect(SWITCH).toBe(1152);
  });

  for (const width of [MAIN_BOARD_WIDTH, ABOVE_SWITCH]) {
    const scale = width / MAIN_BOARD_WIDTH;
    test(`at ${width}px the HUD is the Main board's, its three groups drawn at ${width}/1440 of their size`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/b/general');
      await expect(ready(page, '/b/general')).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Swap mask' })).toBeVisible();
      const got = await page.evaluate(async () => {
        await document.fonts.ready;
        const width = (selector: string) => {
          const el = document.querySelector<HTMLElement>(selector)!;
          /* The plate is skewed; its width is the panel's own, upright. */
          const was = el.style.transform;
          el.style.transform = 'none';
          const w = el.getBoundingClientRect().width;
          el.style.transform = was;
          return w;
        };
        return { board: document.documentElement.dataset.kbLayout, plate: width('.kb-hud-plate'), aura: width('.kb-hud-aura'), side: width('.kb-hud-side') };
      });
      expect(got.board).toBe('main');
      expect(got.plate).toBeCloseTo(420 * scale, 0);
      expect(got.aura).toBeCloseTo(452 * scale, 0);
      expect(got.side).toBeCloseTo(426 * scale, 0);
      expect(await hudCut(page)).toEqual([]);
    });
  }

  test(`at ${BELOW_SWITCH}px the HUD is the Phone board's, at the phone's sizes`, async ({ page }) => {
    await page.setViewportSize({ width: BELOW_SWITCH, height: 900 });
    await page.goto('/b/general');
    await expect(ready(page, '/b/general')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Posting as' })).toBeVisible();
    await expect(page.locator('.kb-hud-key')).toBeHidden();
    const got = await page.evaluate(() => ({
      board: document.documentElement.dataset.kbLayout,
      scale: document.documentElement.style.getPropertyValue('--kb-board-scale'),
      glass: document.querySelector('.kb-hud-glass')!.getBoundingClientRect().height,
      label: getComputedStyle(document.querySelector('.kb-hud-swap')!).fontSize,
    }));
    expect(got).toEqual({ board: 'phone', scale: '1', glass: expect.any(Number), label: '16px' });
    expect(got.glass).toBeGreaterThanOrEqual(124);
  });

  for (const [width, board] of [[ABOVE_SWITCH, 'main'], [BELOW_SWITCH, 'phone']] as const) {
    test(`at ${width}px a glass page's menu bar is the ${board === 'main' ? 'Main board\'s, scaled' : 'Phone board\'s'}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/settings');
      await expect(ready(page, '/settings')).toBeVisible();
      const got = await page.evaluate(async () => {
        await document.fonts.ready;
        const back = document.querySelector('.kb-glass-menu-back')!.getBoundingClientRect();
        const tabs = document.querySelector('.kb-glass-menu-list')!.getBoundingClientRect();
        const key = document.querySelector('.kb-glass-menu-key')!.getClientRects().length > 0;
        return { board: document.documentElement.dataset.kbLayout, tabsUnderBack: tabs.top >= back.bottom, key, backHeight: back.height };
      });
      if (board === 'main') {
        expect(got).toMatchObject({ board, tabsUnderBack: false, key: true });
        /* The boards' tabs are 52px tall (they were 48 before the menu bar took the boards' look, in the glass build's Task 2.2). */
        expect(got.backHeight).toBeCloseTo(52 * (width / MAIN_BOARD_WIDTH), 0);
      } else {
        expect(got).toMatchObject({ board, tabsUnderBack: true, key: false, backHeight: 48 });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    });
  }

  /*
   * The menu bar is the boards' (06, 07, 10, 11 and 12 draw it alike): 85px tall over the strong
   * panel with a seam at its foot (it had a pale rule), its tabs skewed -10 degrees in uppercase Barlow Condensed
   * 800 at 21px spaced 1.5px (the label tracking, 0.09em, is 1.89px at 21px: the board's spacing taken to the glass's scale, docs/plans/2026-12-03-glass-language-design.md section 10), the current
   * tab lit with a neon rule along its foot. Back departs from the boards by decision (docs/plans/2026-12-12-themed-back-design.md): it is the board theme's
   * Chrome button, a face inside the bar's target, edged as the theme edges a button, with its ESC key cap before its words. Its lettering is the theme's,
   * held to a board button's by e2e/glass-back-face.spec.ts, so it is not the tabs' here.
   */
  test('at 1440px a glass page\'s menu bar is drawn as the boards draw it', async ({ page }) => {
    await page.setViewportSize({ width: MAIN_BOARD_WIDTH, height: 900 });
    /* A page with no strip under its tabs (My characters and the Market's pages have one, which makes the bar taller). */
    await page.goto('/settings');
    await expect(ready(page, '/settings')).toBeVisible();
    const got = await page.evaluate(async () => {
      await document.fonts.ready;
      const nav = document.querySelector('nav.kb-glass-menu')!;
      const back = nav.querySelector('a[aria-keyshortcuts="Escape"]')!;
      const tab = nav.querySelector('a[aria-current="page"]')!;
      const words = (a: Element) => {
        const s = getComputedStyle(a.querySelector('.kb-glass-upright') ?? a);
        return { family: s.fontFamily.split(',')[0]!.replace(/"/g, ''), size: s.fontSize, weight: s.fontWeight, spacing: s.letterSpacing, upper: s.textTransform };
      };
      const key = getComputedStyle(back.querySelector('.kb-glass-menu-key')!, '::before');
      /* The key cap comes before Back's words. */
      const keyFirst = (a: Element) => {
        const kids = [...(a.querySelector('.kb-glass-upright') ?? a).childNodes];
        return kids.findIndex((n) => n instanceof Element && n.classList.contains('kb-glass-menu-key')) < kids.findIndex((n) => n.nodeType === Node.TEXT_NODE && /\S/.test(n.textContent ?? ''));
      };
      /* The boards light the current tab with a neon rule 3px high along its foot, skewed with the tab (an inset shadow); the build draws it as one element that glides between tabs, so it is read as that rule: 3px, neon, on the tab's foot, in a holder skewed as the tab is. */
      const lit = (a: Element) => {
        const rule = a.parentElement!.querySelector<HTMLElement>('.kb-glass-menu-underline');
        if (!rule) return false;
        const probe = document.createElement('i');
        probe.style.color = 'var(--kb-glass-neon)';
        document.body.appendChild(probe);
        const neon = getComputedStyle(probe).color;
        probe.remove();
        const r = rule.getBoundingClientRect();
        const t = a.getBoundingClientRect();
        return Math.round(r.height) === 3 && getComputedStyle(rule).backgroundColor === neon && Math.abs(r.bottom - t.bottom) < 0.5
          && getComputedStyle(rule.parentElement!).transform === getComputedStyle(a).transform;
      };
      return {
        height: Math.round(nav.getBoundingClientRect().height),
        /* The bar's foot is a seam (Seam.tsx; the glass language design, section 7), a 2px line, in place of the border and shadow it had. */
        seam: getComputedStyle(nav.querySelector('svg.kb-glass-seam .kb-glass-seam-line')!).strokeWidth,
        border: getComputedStyle(nav).borderBottomStyle,
        back: (() => {
          const face = back.querySelector(':scope > .kb-button');
          return { face: face !== null, border: face ? getComputedStyle(face).borderTopStyle : 'none', keyFirst: keyFirst(face?.querySelector('.kb-button-label') ?? back), key: key.content };
        })(),
        current: { ...words(tab), skewed: getComputedStyle(tab).transform !== 'none', lit: lit(tab) },
      };
    });
    const type = { family: 'Barlow Condensed', size: '21px', weight: '800', spacing: '1.89px', upper: 'uppercase' };
    expect(got).toEqual({
      height: 85, seam: '2px', border: 'none',
      back: { face: true, border: 'solid', keyFirst: true, key: '"ESC"' },
      current: { ...type, skewed: true, lit: true },
    });
  });

  /*
   * The strip under the Market tab (engine/ui/glass/MenuBar.tsx) holds what the tabs hold: a focus ring that is drawn and lies inside the strip's visible box
   * (its ring room is the strip's own padding), and words at 4.5:1 against what is behind them, the current link's cyan ink included. The bar's ground is
   * opaque and the link's tint is laid on it, so the contrast is read from the two colors, as axe cannot read it over the smoke.
   */
  for (const [path, width] of [['/vending', MAIN_BOARD_WIDTH], ['/trading', MAIN_BOARD_WIDTH], ['/vending', 390], ['/trading', 390]] as const) {
    test(`at ${width}px the strip on ${path} keeps a focus ring inside its box and its words at 4.5:1`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(ready(page, path)).toBeVisible();
      await settled(page, { loops: true });
      const links = page.locator('nav[aria-label="Market"] a');
      await expect(links).toHaveCount(2);
      for (const i of [0, 1]) {
        await links.nth(i).focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        const got = await page.evaluate(() => {
          const link = document.activeElement as HTMLElement;
          const cs = getComputedStyle(link);
          const reach = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
          const r = link.getBoundingClientRect();
          const box = link.closest('.kb-glass-menu-strip-row')!.getBoundingClientRect();
          const pixel = (layers: readonly string[]) => {
            const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
            c.canvas.width = c.canvas.height = 1;
            for (const color of layers) { c.fillStyle = color; c.fillRect(0, 0, 1, 1); }
            return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)];
          };
          const root = getComputedStyle(document.documentElement);
          const probe = (v: string) => { const p = document.createElement('i'); p.style.color = v; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
          const back = pixel([probe(root.getPropertyValue('--kb-glass-ground')), cs.backgroundColor]);
          const ink = pixel([cs.color]);
          const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          const [hi, lo] = [Math.max(lum(back), lum(ink)), Math.min(lum(back), lum(ink))];
          return { style: cs.outlineStyle, top: r.top - reach - box.top, bottom: box.bottom - (r.bottom + reach), left: r.left - reach - box.left, right: box.right - (r.right + reach), ratio: (hi + 0.05) / (lo + 0.05) };
        });
        expect(got.style, `link ${i}`).not.toBe('none');
        expect(Math.min(got.top, got.bottom, got.left, got.right), `link ${i}'s ring inside the strip`).toBeGreaterThanOrEqual(0);
        expect(got.ratio, `link ${i}'s words`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  /*
   * A text block's backing once reached 32px past its words, wider than the phone's 16px gutter, so a restyled
   * glass page whose text runs to the column's edge would push the page sideways. The page shell
   * contains it for every glass page (shell.css), so no page has to remember to. Read on the
   * Rankings story, a restyled page with calms to the column's edge, and on the restyled pages of
   * the app, at the Phone board's width.
   */
  for (const [label, path] of [['Rankings', '/?fixture=boards&story=boards-13-rankings--season'], ['Alerts', '/?fixture=boards&story=boards-02-alerts--open'], ['Updates', '/?fixture=boards&story=boards-03-updates--newest'], ['Season news', '/?fixture=boards&story=boards-04-season-news--news'], ['My characters', '/characters'], ['New character', '/characters/new'], ['the Pound', '/pound'], ['Settings', '/settings'], ['Settings › Account', '/settings?section=account']] as const) {
    test(`on a phone 390 wide, the restyled ${label.replace(' › ', ' > ')} page does not scroll sideways`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.dataset.kbLayout)).toBe('phone');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    });
  }

  /*
   * The menu bar and the content column are drawn at the board's scale, and since every glass page
   * is restyled (the glass build's Task 2.4 restyled the last of them) its content is the glass's own
   * type and takes the column's scale with it: no page draws the board's content panel any more.
   */
  test(`at ${ABOVE_SWITCH}px a glass page's content takes the column's zoom, with the menu bar, and no board panel`, async ({ page }) => {
    await page.setViewportSize({ width: ABOVE_SWITCH, height: 900 });
    await page.goto('/settings');
    await expect(ready(page, '/settings')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    const got = await page.evaluate(() => ({
      layout: document.documentElement.dataset.kbLayout,
      menu: document.querySelector('.kb-glass-menu')!.currentCSSZoom,
      column: document.querySelector('.kb-glass-content')!.currentCSSZoom,
      heading: document.querySelector('main h1')!.currentCSSZoom,
      panel: document.querySelector('.kb-glass-content-panel'),
    }));
    expect(got.layout).toBe('main');
    expect(got.menu).toBeCloseTo(ABOVE_SWITCH / MAIN_BOARD_WIDTH, 3);
    expect(got.column).toBeCloseTo(ABOVE_SWITCH / MAIN_BOARD_WIDTH, 3);
    expect(got.heading).toBeCloseTo(ABOVE_SWITCH / MAIN_BOARD_WIDTH, 3);
    expect(got.panel).toBeNull();
  });
});

test('the check sees low-contrast text in the browser', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  await page.addStyleTag({ content: 'body, main, .kb-box, .kb-table { background: #fff !important; } h1, h2, td, th, a, p { color: #ccc !important; }' });
  const found = await violations(page);
  expect(found.some((f) => f.startsWith('color-contrast'))).toBe(true);
});

/* Where the guide's table of every card stood is a door to the Cards page: its link is reachable on a phone and goes to the page, which draws the cards as the phone's row. */
test('the Guide\'s cards door leads to the Cards page on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/guide');
  const door = page.getByRole('link', { name: 'Browse the cards' });
  await expect(door).toBeAttached();
  await door.scrollIntoViewIfNeeded();
  expect(await page.getByRole('table', { name: 'The cards' }).count()).toBe(0);
  await door.click();
  await expect(page).toHaveURL(/\/guide\/cards$/u);
  await expect(page.getByRole('heading', { level: 1, name: 'Cards' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Card in view' })).toBeVisible();
});

/**
 * The Trading Post with offers on it, at the phone's width, the wide one and at 200% text (which is the phone's one column at any width): the rows, their corners, the rail and the switch stay inside the window, and the
 * column's two insets match; and each part's controls are reached by the keys (the filter, the toggle, Take, Withdraw, Post an offer, and on the phone the switch and the part it chose).
 */
const TRADING_LOOKS = [['390px', 390, 100], ['1440px', 1440, 100], ['1440px at 200% text', 1440, 200]] as const;
async function seedTrading(page: Page, tab: string, textSize: number): Promise<void> {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (size) => {
    const w = globalThis as unknown as { __kbFake: Fake; __kbDemo: Demo };
    const f = w.__kbFake;
    f.seed.cards(w.__kbDemo.me, { whoops: 12, 'stick-around': 5 });
    f.seed.cards(w.__kbDemo.other, { whoops: 9, 'stick-around': 7 });
    f.signInAs(w.__kbDemo.other);
    await f.postOffer([{ item: 'card', card: 'whoops', n: 3 }], [{ group: { item: 'card', alignment: 'sweet' }, n: 2 }]);
    await f.postOffer([{ item: 'card', card: 'stick-around', n: 2 }], [{ exact: { item: 'card', card: 'whoops' }, n: 2 }]);
    f.signInAs(w.__kbDemo.me);
    await f.postOffer([{ item: 'card', card: 'whoops', n: 2 }], [{ exact: { item: 'card', card: 'stick-around' }, n: 1 }]);
    if (size !== 100) await f.setPreferences({ textSize: size as 200 });
  }, textSize);
  await page.evaluate((t) => { history.pushState(null, '', `/trading${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, tab);
  await expect(page.locator('.kb-trade-main, .kb-trade-pane').first()).toBeVisible();
  await page.waitForTimeout(500);
  await settled(page, { loops: true });
}
/**
 * An offer posted and an offer taken with the keyboard alone, at the wide width (the Trading Post look plan, Task 5): Tab and Shift+Tab to a control, Enter or Space to press it, the arrow keys in a stepper and a picker.
 * Nothing here calls `.focus()` or `selectOption`; a control that cannot be reached by the keys leaves the loop without it and the case fails.
 */
async function keyTo(page: Page, want: (label: string) => boolean, direction: 'Tab' | 'Shift+Tab' = 'Tab'): Promise<string> {
  for (let i = 0; i < 160; i++) {
    const label = await page.evaluate(() => { const el = document.activeElement as HTMLElement | null; return el === null || el === document.body ? '' : (el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? '').trim().replace(/\s+/gu, ' '); });
    if (label !== '' && want(label)) return label;
    await page.keyboard.press(direction);
  }
  throw new Error('the keys never reached the control');
}
test.describe('the Trading Post by the keyboard alone at 1440px', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('an offer is posted with Tab, Shift+Tab, Space, the arrow keys and Enter, and another is taken with Tab and Enter', async ({ page }) => {
    await seedTrading(page, '', 100);
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await keyTo(page, (l) => l === 'Post an offer');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Post an offer' });
    await expect(dialog).toBeVisible();
    /* A count by Space on its plus and by the arrow keys in its field, reached backward by Shift+Tab. */
    await keyTo(page, (l) => l === 'One more Whoops!');
    await page.keyboard.press('Space');
    await keyTo(page, (l) => l === 'Whoops!', 'Shift+Tab');
    await page.keyboard.press('ArrowUp');
    await expect(dialog.getByRole('textbox', { name: 'Whoops!' })).toHaveValue('2');
    /* A picker by an arrow key, shut by Enter, which leaves the line as its name. */
    await keyTo(page, (l) => l === 'Item, line 1');
    await page.keyboard.press('ArrowDown');
    const picked = await page.evaluate(() => (document.activeElement as HTMLSelectElement).selectedOptions[0]!.textContent!);
    expect(picked).not.toBe('Choose an item');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('combobox', { name: 'Item, line 1' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: `${picked}, change`, exact: true })).toBeVisible();
    await keyTo(page, (l) => l === 'Post offer');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Posted\. It stays open until /u)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    /* Take: the offer's button by Tab, the dialog's Take by Tab, both by Enter. */
    await keyTo(page, (l) => l.startsWith('Take:'));
    await page.keyboard.press('Enter');
    const take = page.getByRole('dialog', { name: 'Take this offer' });
    await expect(take).toBeVisible();
    await keyTo(page, (l) => l === 'Take');
    await expect(take.getByRole('button', { name: 'Take', exact: true })).not.toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');
    await expect(take).toHaveCount(0);
  });
});
for (const [name, width, textSize] of TRADING_LOOKS) {
  test.describe(`the Trading Post holds its content inside the window at ${name}`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const tab of ['', '?tab=mine', '?tab=recent']) {
      test(`tab ${tab || 'open'}`, async ({ page }) => {
        await seedTrading(page, tab, textSize);
        expect(await clippedBoxes(page)).toEqual([]);
        const insets = await page.evaluate(() => { const r = document.querySelector('.kb-trading')!.getBoundingClientRect(); return [Math.round(r.left), Math.round(document.documentElement.clientWidth - r.right)]; });
        expect(insets[0]).toBe(insets[1]);
      });
    }
    test('every part\'s controls are reached by the keys', async ({ page }) => {
      await seedTrading(page, '', textSize);
      const phone = await page.evaluate(() => document.documentElement.getAttribute('data-kb-layout') === 'phone');
      const reached = async (): Promise<string[]> => {
        const seen: string[] = [];
        await page.locator('body').click({ position: { x: 1, y: 1 } });
        for (let i = 0; i < 80; i++) {
          await page.keyboard.press('Tab');
          const label = await page.evaluate(() => { const el = document.activeElement as HTMLElement | null; return el === null || el === document.body ? '' : (el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? '').trim().replace(/\s+/gu, ' '); });
          if (label !== '') seen.push(label);
        }
        return seen;
      };
      const open = await reached();
      expect(open).toContain('Post an offer');
      expect(open).toContain('Only ones I can fill');
      expect(open.some((l) => l.startsWith('Take: 3 Whoops!'))).toBe(true);
      if (!phone) {
        expect(open.some((l) => l.startsWith('Withdraw: 2 Whoops!'))).toBe(true);
        return;
      }
      expect(open).not.toContainEqual(expect.stringMatching(/^Withdraw:/u));
      await page.getByRole('tab', { name: /^Yours/u }).click();
      expect((await reached()).some((l) => l.startsWith('Withdraw: 2 Whoops!'))).toBe(true);
    });
  });
}
