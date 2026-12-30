import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';
import { controlsWithoutFocusIndicator, focusedIndicator } from './focus.ts';

/* These specs inject axe and poison styles into the page; the site's policy (e2e/csp.spec.ts holds it) would block them. */
test.use({ bypassCSP: true });

/**
 * How far a post's top is below the toolbar's bottom edge. The browser toolbar (docs/plans/2026-12-06-browser-toolbar-design.md, section 8) is fixed over the
 * top of the board and the page's scroll-padding-top keeps what is scrolled to clear of it, so "at the top of the view" is measured from where the
 * toolbar ends, read from the toolbar itself and not a literal. A post still left far down the view fails the bound.
 */
async function belowToolbar(post: Locator): Promise<number> {
  return post.evaluate((el) => Math.round(el.getBoundingClientRect().top - document.querySelector('.kb-tb')!.getBoundingClientRect().bottom));
}

const PAGES = ['/', '/b/general', '/characters', '/settings'];
/* A glass page is ready when its menu bar is; a board page when its Game HUD is. */
const GLASS = new Set(['/characters', '/settings']);

for (const path of PAGES) {
  test(`${path}: every control Tab reaches shows a focus indicator`, async ({ page }) => {
    await page.goto(path);
    await expect(GLASS.has(path) ? page.getByRole('navigation', { name: 'Menu' }) : page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
    expect(await controlsWithoutFocusIndicator(page)).toEqual([]);
  });
}

test('a thread with its reply box: every stop shows a focus indicator', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeVisible();
  expect(await controlsWithoutFocusIndicator(page)).toEqual([]);
});

test('Stick Around\'s view: the post\'s scroller, the checkbox and the button each show a focus indicator', async ({ page }) => {
  await page.goto('/?fixture=boards&moment=08-hold');
  await expect(page.getByRole('dialog', { name: 'Stick Around' })).toBeVisible({ timeout: 10_000 });
  expect(await controlsWithoutFocusIndicator(page)).toEqual([]);
});

test('the reaction picker: every kind the arrows reach shows a focus indicator', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  /* Opened by keyboard, as the picker's own focus is only drawn for a keyboard user. */
  await page.locator('#post-3').getByRole('button', { name: 'React' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
  const seen = new Set<string>();
  for (let i = 0; i < 12; i += 1) {
    const f = await focusedIndicator(page);
    expect(f?.visible, f?.name).toBe(true);
    seen.add(f!.name);
    await page.keyboard.press(i % 4 === 3 ? 'ArrowDown' : 'ArrowRight');
  }
  expect(seen.size).toBeGreaterThan(3);
});

test('the spin form: its fields show a focus indicator', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await page.locator('#post-1').getByRole('button', { name: 'Spin thread' }).click();
  await expect(page.getByLabel('Thread title')).toBeFocused();
  expect((await focusedIndicator(page))?.visible).toBe(true);
});

/* The poisons: the same check, on pages where a control's outline is taken away, finds that control and no other. */
test('the check finds a link with outline: none, and only that link', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  await page.addStyleTag({ content: 'a[href="/b/announcements"] { outline: none !important; box-shadow: none !important; }' });
  const bare = await controlsWithoutFocusIndicator(page);
  expect(bare).toHaveLength(1);
  expect(bare[0]).toContain('Staff Announcements');
});

test('the check finds an outline that is transparent or the color of the page', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  /* The color of the page is the theme's own (the Silver house's gray, not white), read where the check reads it. */
  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.addStyleTag({ content: `a[href="/b/announcements"] { outline-color: transparent !important; } .kb-nav a[href="/"] { outline-color: ${ground} !important; }` });
  const bare = await controlsWithoutFocusIndicator(page);
  expect(bare.some((b) => b.includes('Staff Announcements'))).toBe(true);
  expect(bare.some((b) => b.includes('Index'))).toBe(true);
});

/* A control that wears a face (`data-kb-face`, the themed Back) draws its ring on the face inside it and leaves its own outline off (shell.css), so the check reads the face: no ring on either is a fault, a ring on the face is none. */
test('the check reads the face of a control that wears one, and finds the face with its ring taken away', async ({ page }) => {
  await page.goto('/characters');
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  expect((await controlsWithoutFocusIndicator(page)).filter((b) => b.includes('menu-back'))).toEqual([]);
  await page.addStyleTag({ content: '.kb-glass-menu-back[data-kb-face] > * { outline: none !important; box-shadow: none !important; }' });
  expect((await controlsWithoutFocusIndicator(page)).some((b) => b.includes('menu-back'))).toBe(true);
});

test('the check does not count a box-shadow the control always has', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  await page.addStyleTag({ content: 'a[href="/b/announcements"] { outline: none !important; box-shadow: 0 0 0 2px red !important; }' });
  const bare = await controlsWithoutFocusIndicator(page);
  expect(bare.some((b) => b.includes('Staff Announcements'))).toBe(true);
});

test('Tab cycles back to the start on a page, and the check throws when it cannot', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  await expect(controlsWithoutFocusIndicator(page, 3)).rejects.toThrow(/never came round/u);
});

/* Going back from the glass (the web plan's glass amendment to Task 3): the board's route and the post that was in view. */
for (const how of ['Back', 'Esc'] as const) {
  test(`${how} from a glass page returns to the same post in the thread`, async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'The long one', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
    const thread = new URL(page.url()).pathname;
    /* Read down to a post past the first screen: it is the one at the top of the view. */
    const post = page.locator('#post-6');
    await post.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect.poll(() => belowToolbar(post)).toBeLessThan(40);
    await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/characters');
    if (how === 'Back') await page.getByRole('link', { name: 'Back to the board' }).click();
    else await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(thread);
    await expect(post).toBeFocused();
    await expect.poll(() => post.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })).toBe(true);
  });
}

/*
 * The crossing at full motion (the glass polish plan, Task 13): the menu opens and Esc is pressed at once, while the board is still held
 * under the glass. The crossing reverses from where it is, the board is back with focus where it was, and at no moment is there more
 * than one main for a keyboard or a reader to reach.
 */
test('Esc pressed the moment the menu opens, at full motion, returns to the same post with only one main reachable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  const thread = new URL(page.url()).pathname;
  const post = page.locator('#post-6');
  await post.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect.poll(() => belowToolbar(post)).toBeLessThan(40);
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
  /* The moment the glass is in (the board still held under it): an Esc before that stops the load and leaves the board where it was, which is another test's. */
  await expect(page.locator('[data-kb-world="glass"]')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(thread);
  await expect(page.locator('.kb-world')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(post).toBeFocused();
});

/* At rest the glass world and its screen carry no filter, transform or clip-path: any of them would make it the containing block of the glass's fixed smoke and overlays. */
for (const feel of ['smooth', 'snappy'] as const) {
  test(`${feel}: once the crossing has settled the glass world and its screen have no filter, transform or clip-path`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/b/general');
    await page.evaluate((f) => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', f); }, feel);
    await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
    /* The world changes when the load lands, not at the press: wait for the glass, then for the board to have left. */
    await expect(page.locator('[data-kb-world="glass"]')).toBeAttached();
    await expect(page.locator('.kb-world')).toHaveCount(1);
    for (const sel of ['.kb-world', '.kb-glass-screen']) {
      await expect.poll(() => page.locator(sel).evaluate((el) => { const c = getComputedStyle(el); return [c.filter, c.transform, c.clipPath].join('|'); })).toBe('none|none|none');
    }
  });
}

/* Closing from rest animates: the clip never starts from `none` (which Motion cannot interpolate), it starts from the open shape and moves through shapes in between. */
for (const feel of ['smooth', 'snappy'] as const) {
  test(`${feel}: Back from a glass page at rest closes by visibly animating its clip-path`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/b/general');
    await page.evaluate((f) => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', f); }, feel);
    await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
    /* The world changes when the load lands, not at the press: wait for the glass, then for the board to have left. */
    await expect(page.locator('[data-kb-world="glass"]')).toBeAttached();
    await expect(page.locator('.kb-world')).toHaveCount(1);
    await expect.poll(() => page.locator('.kb-world').evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
    await page.evaluate(() => {
      const w = globalThis as unknown as { __clips: string[] };
      w.__clips = [];
      const tick = () => {
        const el = document.querySelector('[data-kb-world="glass"]');
        if (el && el.hasAttribute('data-kb-exiting')) w.__clips.push(getComputedStyle(el).clipPath);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.getByRole('link', { name: 'Back to the board' }).click();
    /* The glass has left: the exit ran, and the clips were read while it did (it starts when the board's load lands, not at the press). */
    await expect(page.locator('[data-kb-world="glass"]')).toHaveCount(0);
    const sampled = await page.evaluate(() => (globalThis as unknown as { __clips: string[] }).__clips);
    /* The frame that marks the exit may be drawn before Motion's first write of the clip (the open shape, as `none` is); the clip never stays `none`. */
    const clips = sampled.slice(sampled.findIndex((c) => c !== 'none'));
    expect(clips.length).toBeGreaterThan(2);
    expect(clips).not.toContain('none');
    expect(new Set(clips).size).toBeGreaterThan(2);
  });
}

/*
 * Every way into the glass keeps the board's place, not only the HUD's Menu (keepBoardPlace,
 * engine/ui/glass/back.ts): the reply box's "Make a character", for an account with none, is a
 * plain link, and Back from where it leads still lands at the post that was in view. And the
 * place is the board the glass was last entered from: a crumb out of the glass forgets the one
 * before, so a link in from another thread never lands back on the first.
 */
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo };

/**
 * Signs in an account with no characters, so the reply box offers "Make a character". It is a seasoned one (it has seen the welcome): a new
 * account with no character is sent to /welcome from a board page, once (the onboarding plan's Task 7), and these tests are about Back
 * from the glass page the reply box leads to, not the welcome.
 */
async function signInWithNoCharacters(page: Page): Promise<void> {
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const w = globalThis as E2eWindow;
    w.__kbFake.signInAs(w.__kbFake.seed.account('e2e-no-characters', { seasoned: true }));
  });
}

/** Reads down to a post: it is the one at the top of the view. */
async function readTo(page: Page, seq: number) {
  const post = page.locator(`#post-${seq}`);
  await post.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect.poll(() => belowToolbar(post)).toBeLessThan(40);
  return post;
}

const inView = (post: Locator) => post.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });

/**
 * Follows the reply box's "Make a character" as a reader does, with it in view (the page scrolls to
 * it), and says which posts were in view as it was followed: Back should land at one of them.
 */
async function makeACharacter(page: Page): Promise<string[]> {
  const link = page.getByRole('main').getByRole('link', { name: 'Make a character' });
  await link.scrollIntoViewIfNeeded();
  const seen = await page.evaluate(() => [...document.querySelectorAll('article[id^="post-"]')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })
    .map((el) => el.id));
  expect(seen.length).toBeGreaterThan(0);
  await link.click();
  return seen;
}

/** Back lands at a post that was in view when the reader left, with focus on it and it in view. */
async function backAtOneOf(page: Page, seen: readonly string[]): Promise<void> {
  await expect(page.locator('article:focus')).toHaveCount(1);
  const focused = await page.evaluate(() => document.activeElement?.id ?? '');
  expect(seen).toContain(focused);
  await expect.poll(() => inView(page.locator(`#${focused}`))).toBe(true);
}

test('Back from "Make a character" in the reply box returns to the same post in the thread', async ({ page }) => {
  await page.goto('/b/general');
  await signInWithNoCharacters(page);
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  const thread = new URL(page.url()).pathname;
  const seen = await makeACharacter(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/characters/new');
  await page.getByRole('link', { name: 'Back to the board' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(thread);
  await backAtOneOf(page, seen);
});

test('a link out of the glass forgets the thread, and Back lands on the one the glass was last entered from', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Who keeps reacting with a thumbs up?' })).toBeVisible();
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  /*
   * Out of the glass by a link that is not Back: a character's name on the season page's Rankings tab, which opens its
   * profile on the board. (My characters' crumb, then the Rankings tab while it stood in on the
   * board's standings, were this link until the glass build's Tasks 2.2 and 2.3.)
   */
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Season' }).click();
  await page.getByRole('main').getByRole('table').getByRole('link').first().click();
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toHaveCount(0);
  /*
   * The crumb forgot the thread, which entering again would overwrite anyway; a glass page opened and
   * then reloaded, with no move into the glass, reads what the tab kept, and shows it was forgotten.
   */
  await page.goto('/settings');
  await page.reload();
  const back = page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Back to the board' });
  await expect(back).toHaveAttribute('href', '/');
  await back.click();
  await page.getByRole('main').getByRole('link', { name: 'General', exact: true }).click();
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  const thread = new URL(page.url()).pathname;
  await signInWithNoCharacters(page);
  const seen = await makeACharacter(page);
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the board' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(thread);
  await backAtOneOf(page, seen);
});

/*
 * A thread that grew while the reader was in the glass: Back reopens it at the post the reader was
 * at, the post that came waits behind the thread's "new posts" bar, and a post edited meanwhile
 * shows as it is now. The other player's post and the edit are made on the fake while the reader
 * is in the glass, as another player and another tab would.
 */
test('Back to a thread that grew while the reader was in the glass holds the new post behind the bar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Pages, top' }).getByRole('link', { name: 'Page 9' }).click();
  await expect(page.locator('#post-170')).toBeAttached();
  const post = await readTo(page, 162);
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  /* The reader is away from the board: the crossing has settled and the board's page has left (until then it is held, subscribed, under the glass). */
  await expect(page.locator('.kb-world')).toHaveCount(1);
  await page.evaluate(async () => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
    fake.seed.post(demo.longThread, demo.characters.spritey, 'Post 171, written while you were away.');
    /* Post 164 is Pipewrench's, the reader's own: edited from another tab. */
    const [own] = await fake.acts(demo.longThread, 164, 164);
    const edited = await fake.edit(own!.id, demo.characters.pipewrench, 'Post 164, edited while you were away.');
    if (!edited.ok) throw new Error(edited.error);
  });
  await page.getByRole('link', { name: 'Back to the board' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  await expect(post).toBeFocused();
  await expect.poll(() => inView(post)).toBe(true);
  await expect(page.locator('#post-164')).toContainText('Post 164, edited while you were away.');
  await expect(page.locator('#post-171')).toHaveCount(0);
  const bar = page.getByRole('button', { name: '1 new post', exact: true });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(page.locator('#post-171')).toContainText('Post 171, written while you were away.');
});

/*
 * The HUD clips what it draws to the glass's own shape (frame.css), so a calm's feather never
 * darkens the board beside it. A clip cuts whatever is drawn past it, focus outlines included, so
 * each control Tab reaches in the HUD is held to this: its whole outline (its box grown by the
 * outline's offset and width) lies inside every clip above it, read from each ancestor's computed
 * clip-path (a polygon or an inset) and overflow.
 */
async function hudOutlinesCut(page: Page): Promise<string[]> {
  const cut: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press('Tab');
    const found = await page.evaluate(() => {
      const el = document.activeElement;
      const hud = document.querySelector('section[aria-label="Game HUD"]');
      if (!el || !hud || !hud.contains(el)) return null;
      const s = getComputedStyle(el);
      const grow = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth);
      const r = el.getBoundingClientRect();
      const box = { l: r.left - grow, t: r.top - grow, r: r.right + grow, b: r.bottom + grow };
      const mx = (box.l + box.r) / 2;
      const my = (box.t + box.b) / 2;
      const points = [[box.l, box.t], [box.r, box.t], [box.r, box.b], [box.l, box.b], [mx, box.t], [mx, box.b], [box.l, my], [box.r, my]] as const;
      /* A length in a clip: px, %, calc(% ± px), or a min() or max() of those (the phone bar's clamped tab points), against the clipping box's side. */
      const len = (v: string, side: number): number => {
        const clamp = /^(min|max)\((.*)\)$/.exec(v.trim());
        if (clamp) {
          const args = clamp[2]!.split(/,(?![^(]*\))/).map((a) => len(a, side));
          return clamp[1] === 'min' ? Math.min(...args) : Math.max(...args);
        }
        const calc = /^calc\(\s*(-?[\d.]+)%\s*([+-])\s*(-?[\d.]+)px\s*\)$/.exec(v.trim());
        if (calc) return (+calc[1]! / 100) * side + (calc[2] === '+' ? 1 : -1) * +calc[3]!;
        return v.trim().endsWith('%') ? (parseFloat(v) / 100) * side : parseFloat(v);
      };
      const parts = (v: string) => v.split(/\s+(?![^(]*\))/).filter(Boolean);
      const inside = (x: number, y: number, a: Element, overflowClips: boolean): boolean => {
        const z = (a as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
        const ar = a.getBoundingClientRect();
        const cs = getComputedStyle(a);
        const lx = (x - ar.left) / z;
        const ly = (y - ar.top) / z;
        const w = ar.width / z;
        const h = ar.height / z;
        if (overflowClips && (cs.overflowX === 'clip' || cs.overflowX === 'hidden') && (lx < -0.5 || lx > w + 0.5)) return false;
        if (overflowClips && (cs.overflowY === 'clip' || cs.overflowY === 'hidden') && (ly < -0.5 || ly > h + 0.5)) return false;
        const poly = /^polygon\((.*)\)$/.exec(cs.clipPath);
        if (poly) {
          const pts = poly[1]!.split(/,(?![^(]*\))/).map((p) => { const [px, py] = parts(p); return [len(px!, w), len(py!, h)] as const; });
          let inPoly = false;
          for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) {
            const [xi, yi] = pts[k]!;
            const [xj, yj] = pts[j]!;
            if ((yi > ly) !== (yj > ly) && lx < ((xj - xi) * (ly - yi)) / (yj - yi) + xi) inPoly = !inPoly;
          }
          /* A point within half a pixel of the polygon's edge is drawn, as it is for an overflow or an inset: an outline that ends on the clip's edge is whole. */
          const onEdge = pts.some(([xi, yi], k) => {
            const [xj, yj] = pts[(k + 1) % pts.length]!;
            const dx = xj - xi;
            const dy = yj - yi;
            const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((lx - xi) * dx + (ly - yi) * dy) / (dx * dx + dy * dy)));
            return Math.hypot(lx - (xi + t * dx), ly - (yi + t * dy)) <= 0.5;
          });
          if (!inPoly && !onEdge) return false;
        }
        const ins = /^inset\((.*)\)$/.exec(cs.clipPath);
        if (ins) {
          const [t, r2 = t, b = t, l = r2] = parts(ins[1]!);
          if (ly < len(t!, h) - 0.5 || lx > w - len(r2!, w) + 0.5 || ly > h - len(b!, h) + 0.5 || lx < len(l!, w) - 0.5) return false;
        }
        return true;
      };
      const name = el.getAttribute('aria-label') ?? (el.textContent?.trim() || el.tagName.toLowerCase());
      const out: string[] = [];
      /* A fixed box escapes the overflow of every ancestor that is not its containing block (one with a transform, a filter, a perspective or a
         containment makes itself one); a clip-path still clips it. The HUD is fixed inside the board's frame, which is the window's width while
         windowed and clips its overflow sideways, and the HUD is drawn the screen's width over it all the same. */
      const holdsFixed = (cs: CSSStyleDeclaration) => cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain);
      let escaped = getComputedStyle(el).position === 'fixed';
      for (let a: Element | null = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const host = a;
        const hs = getComputedStyle(host);
        if (escaped && holdsFixed(hs)) escaped = false;
        const clips = !escaped;
        if (hs.position === 'fixed') escaped = true;
        if (points.some(([x, y]) => !inside(x, y, host, clips))) out.push(`${name}: its focus outline is cut by .${[...host.classList].join('.') || host.tagName.toLowerCase()}`);
      }
      return { key: el.outerHTML.slice(0, 120), out };
    });
    if (!found) { if (seen.size > 0) break; continue; }
    if (seen.has(found.key)) break;
    seen.add(found.key);
    cut.push(...found.out);
  }
  if (seen.size === 0) cut.push('Tab reached no control in the Game HUD');
  return cut;
}

for (const [label, viewport] of [['the Main board\'s layout, 1440 wide', { width: 1440, height: 900 }], ['a phone, 390 wide', { width: 390, height: 844 }]] as const) {
  test(`on ${label}, every HUD control Tab reaches has its whole focus outline inside the HUD's clip`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/b/general');
    await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await hudOutlinesCut(page)).toEqual([]);
  });
}

test('the check sees a focus outline the HUD\'s clip cuts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  /* The bar's clip drawn 31px short of its foot: Menu's and the hand's outlines reach 6px past their foot, 177px down (the lower row's place since the
     right side's restyle, PR #951; it was 194px, and the clip 14px short). */
  await page.addStyleTag({ content: '.kb-hud-bar { clip-path: inset(0 0 31px 0) !important; }' });
  expect(await hudOutlinesCut(page)).toEqual(expect.arrayContaining([expect.stringMatching(/Menu: its focus outline is cut by \.kb-hud-bar$/u)]));
});

/*
 * The phone's bar clamps its tab's outer points to its own sides (frame.css: `max(0px, …)`, `min(100%, …)`), and the computed clip keeps them as written: a
 * min() or a max() is read as its value, so a control the clip holds is not named and one it cuts still is.
 */
test('the check reads a min() or max() in the clip as its value', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/b/general');
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  /* The bar's right side cut away from 150px across, written with the clamps: the avatar, at the left, is whole; the Hand, at the right, is cut. */
  await page.addStyleTag({ content: '.kb-hud-bar { clip-path: polygon(max(0px, -20px) 0, min(100%, 150px) 0, min(100%, 150px) 100%, max(0px, -20px) 100%) !important; }' });
  const cut = await hudOutlinesCut(page);
  expect(cut).toEqual(expect.arrayContaining([expect.stringMatching(/^Hand, \d+ postcards?: its focus outline is cut by \.kb-hud-bar$/u)]));
  expect(cut.filter((c) => c.startsWith('Account menu'))).toEqual([]);
});

/*
 * A ring the computed style says is there can still be cut away: an outline is drawn outside the border box, and a control
 * cut by clip-path (the glass's chamfered buttons) clips everything outside its polygon. So these read the pixels: the
 * control focused by the keyboard must look different from the same control unfocused (impeccable's audit of the cards, P1-1).
 */
async function ringShows(page: Page, control: Locator): Promise<boolean> {
  await control.scrollIntoViewIfNeeded();
  const box = (await control.boundingBox())!;
  const clip = { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 };
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const before = await page.screenshot({ clip, animations: 'disabled' });
  await control.focus();
  await page.keyboard.press('Shift');
  const after = await page.screenshot({ clip, animations: 'disabled' });
  return !before.equals(after);
}

test('the Vending Machine\'s Buy, a chamfered button, shows its focus ring inside its cut', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?fixture=boards&moment=07-vending');
  /* The board's state: Whoops! picked by its slot, then the machine's own Buy, the chamfered one. */
  await page.getByRole('button', { name: 'Buy Whoops!, 1.00 orb, common Move' }).click({ timeout: 10_000 });
  const buy = page.locator('.kb-vending-buy');
  await expect(buy).toBeEnabled();
  expect(await ringShows(page, buy)).toBe(true);
});

test('Stick Around\'s Break free, a chamfered button, shows its focus ring inside its cut', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?fixture=boards&moment=08-hold');
  await expect(page.getByRole('dialog', { name: 'Stick Around' })).toBeVisible({ timeout: 10_000 });
  expect(await ringShows(page, page.getByRole('button', { name: /^Break free/u }))).toBe(true);
});

/*
 * The phone's hand is a swiped row of one card per kind: every card can be brought into the window at the narrowest width the brief names (320), by the ends'
 * keys, and the middle card is never cut by the window's edge. The moment's hand holds two kinds, which never need the row to scroll, so the check first
 * widens the hand the way a player does: through the page's own Vending Machine, buying the four kinds the moment's wallet (4.62 orbs) pays for, which makes six.
 * There is no fixture option for a larger hand; this is the real purchase path on the in-memory backend, and it needs nothing outside the page.
 */
for (const width of [320, 390]) {
  test(`the hand on a phone ${width} wide, six kinds: every card can be brought into the window, and the middle card is never cut by its edge`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?fixture=boards&moment=02-phone');
    const hand = page.getByRole('dialog', { name: 'Your hand' });
    const button = page.getByRole('button', { name: /^Hand, \d+ postcards?/u });
    if (!(await hand.isVisible())) await button.click();
    await page.getByRole('link', { name: 'Vending Machine' }).click();
    await expect(page).toHaveURL(/vending/u);
    for (const kind of ['Feelin. Fab', 'Autocorrect', 'You Were Saying.', 'Below the Fold']) {
      /* The kind's name as a pattern: the apostrophe and question mark of two of them are left to a dot. */
      await page.getByRole('button', { name: new RegExp(`^Buy ${kind}, `, 'u') }).click();
      await page.locator('.kb-vending-buy').click();
      /* The machine says the card is in the hand once the purchase has landed. */
      await expect(page.getByText(new RegExp(`^${kind} is in your hand`, 'u'))).toBeAttached();
    }
    await page.goBack();
    if (!(await hand.isVisible())) await button.click();
    await expect(hand).toBeVisible();
    const row = page.locator('ul.kb-hand-cards');
    const cards = page.locator('.kb-hand-cards > li');
    await expect(cards).toHaveCount(6);
    const boxes = () => row.evaluate((ul) => {
      const w = ul.getBoundingClientRect();
      return {
        scrollWidth: ul.scrollWidth, clientWidth: ul.clientWidth, scrollLeft: ul.scrollLeft, window: { left: w.left, right: w.right },
        cards: [...ul.children].map((li) => { const r = li.getBoundingClientRect(); return { left: r.left, right: r.right, middle: li.hasAttribute('data-kb-middle') }; }),
      };
    });
    const insideWindow = (c: { left: number; right: number }, w: { left: number; right: number }) => c.left >= w.left - 0.5 && c.right <= w.right + 0.5;
    /* The row is wider than its window, so it really scrolls: with fewer cards every check below would pass if scrolling were broken. */
    const start = await boxes();
    expect(start.scrollWidth, 'the row is wider than its window').toBeGreaterThan(start.clientWidth);
    await expect(cards.first().locator('button')).toBeFocused();
    await page.keyboard.press('End');
    await expect(cards.last().locator('button')).toBeFocused();
    await expect.poll(async () => (await boxes()).cards[5]!.middle).toBe(true);
    await expect.poll(async () => (await boxes()).scrollLeft).toBeGreaterThan(0);
    let at = await boxes();
    expect(insideWindow(at.cards[5]!, at.window), `the last card (${JSON.stringify(at.cards[5])}) is inside the window ${JSON.stringify(at.window)}`).toBe(true);
    await page.keyboard.press('Home');
    await expect(cards.first().locator('button')).toBeFocused();
    await expect.poll(async () => (await boxes()).cards[0]!.middle).toBe(true);
    await expect.poll(async () => (await boxes()).scrollLeft).toBe(0);
    at = await boxes();
    expect(insideWindow(at.cards[0]!, at.window), `the first card (${JSON.stringify(at.cards[0])}) is inside the window`).toBe(true);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(cards.nth(2).locator('button')).toBeFocused();
    await expect.poll(async () => (await boxes()).cards[2]!.middle).toBe(true);
    at = await boxes();
    expect(insideWindow(at.cards[2]!, at.window), `the middle card (${JSON.stringify(at.cards[2])}) is inside the window`).toBe(true);
  });
}

/* A change of section within Settings keeps the screen mounted and swaps only its body: the title is never filtered or faded, and focus ends on the section's own link. */
test('smooth: pressing Settings > The board swaps the body without ever filtering or fading the title, and leaves focus on The board', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/settings?section=account');
  await page.evaluate(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', 'smooth'); });
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(nav).toBeVisible();
  /* The screen's own arrival has settled, so nothing sampled below is left over from it. */
  await expect.poll(() => page.locator('h1').first().evaluate((h) => { for (let el: Element | null = h; el && el.tagName !== 'MAIN'; el = el.parentElement) { const c = getComputedStyle(el); if ((c.filter !== 'none' && c.filter !== 'blur(0px)') || c.opacity !== '1') return false; } return true; })).toBe(true);
  await page.evaluate(() => {
    const w = globalThis as unknown as { __h1: string[]; __bad: string[]; __exiting: number; __stop: boolean };
    w.__h1 = []; w.__bad = []; w.__exiting = 0; w.__stop = false;
    const tick = () => {
      const shown = [...document.querySelectorAll('h1')].find((h) => !h.closest('[data-kb-exiting]'));
      /* Every element from the shown title up to main: a filter or fade on any of them is the title blurring (the head keeps a spent blur(0px) at rest, which is no blur).
         The same test as the settle poll above; the two run in separate evaluates, so each spells it out. */
      for (let el: Element | null = shown ?? null; el && el.tagName !== 'MAIN'; el = el.parentElement) {
        const c = getComputedStyle(el);
        w.__h1.push('ok');
        if ((c.filter !== 'none' && c.filter !== 'blur(0px)') || c.opacity !== '1') w.__bad.push(`${el.tagName}.${el.className}: ${c.filter} ${c.opacity}`);
      }
      /* A frame counts as mid-transition only while the old part of this page is leaving: its body (the fix) or its whole screen (the defect). */
      if (document.querySelector('.kb-screen-body > [data-kb-exiting], .kb-glass-screen[data-kb-exiting]')) w.__exiting += 1;
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  /* The feel at the press is Smooth as motion.ts's currentFeel reads it: the account's appearance may replace the attributes set above, and with no motion asked
     for and no reduced motion it falls back to Smooth; only reduce or snappy would change it. */
  expect(await page.evaluate(() => [document.documentElement.getAttribute('data-kb-motion') === 'reduce', document.documentElement.getAttribute('data-kb-motion-feel') === 'snappy', matchMedia('(prefers-reduced-motion: reduce)').matches])).toEqual([false, false, false]);
  await nav.getByRole('link', { name: 'The board' }).click();
  await expect(page).toHaveURL(/section=board/);
  /* The new section has landed (its link is current), and then the exit has run and gone. */
  await expect(nav.getByRole('link', { name: 'The board' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-kb-exiting]')).toHaveCount(0);
  const { h1, bad, exiting } = await page.evaluate(() => {
    const w = globalThis as unknown as { __h1: string[]; __bad: string[]; __exiting: number; __stop: boolean };
    w.__stop = true;
    return { h1: w.__h1, bad: w.__bad, exiting: w.__exiting };
  });
  /* The samples were taken while the old body was leaving, and the title was plain in every one. */
  expect(exiting, 'frames drawn while the old body or screen was leaving').toBeGreaterThan(2);
  expect(h1.length).toBeGreaterThan(2);
  expect(bad, 'ancestors of the shown title with a filter or a fade').toEqual([]);
  await expect(nav.getByRole('link', { name: 'The board' })).toBeFocused();
});

test('the emailed link\'s panel: its button is reached and pressed by keyboard, and focus lands on the signed-in sentence', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeVisible();
  const thread = new URL(page.url()).pathname;
  await page.goto('/settings?section=account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
  const goInApp = (to: string) => page.evaluate((p) => { history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, to);
  await goInApp('/sign-in');
  await page.getByLabel('Email address').fill('demo-player@example.test');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Code from the email')).toBeVisible();
  await goInApp('/');
  await expect(page.getByLabel('Code from the email')).toHaveCount(0);
  /* As another browser finds it: with the note that this one asked gone, the panel waits for its press. */
  await page.evaluate(() => localStorage.removeItem('kb-asked'));
  await goInApp(`/sign-in?next=${encodeURIComponent(thread)}#token_hash=test-link-hash-0123456789_ABCDEF`);
  /* The panel's first sentence has focus as it stands, and the button is the next stop. */
  const lead = page.getByText('This link signs you in. It works once.');
  await expect(lead).toBeFocused();
  const press = page.getByRole('button', { name: 'Sign in', exact: true });
  await page.keyboard.press('Tab');
  await expect(press).toBeFocused();
  await page.keyboard.press('Enter');
  const signedIn = page.getByText('You are signed in as demo-player@example.test.');
  await expect(signedIn).toBeFocused();
  /* Continue is the next stop, and Enter on it lands on the thread. */
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL((u) => u.pathname === thread);
});
