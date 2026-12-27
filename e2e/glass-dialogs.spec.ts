import { expect, test, type Page } from '@playwright/test';
import { FIXTURE_OVERLAYS, OVERLAYS, STORIES, open, type E2eWindow, type Screen } from './glass-screens.ts';

/**
 * The glass dialogs' one frame (engine/ui/glass/Frame.tsx; the glass polish plan, "Modals"), read on every real dialog the layout
 * check opens (the Turn, the Reveal, the play form, card info, the React picker, Stick Around's view, the Lens),
 * in the browser:
 *  - the frame is the same: a pane of the pane kind with the dialog's cut (the glass look plan, Task 3), the chamfer's size, the edge's
 *    width and colors, its face's filter, the ground it is drawn on, and Close's look, read from the computed style of each (a stylesheet
 *    that drew its own would show here, and in engine/ui/glass/frame.test.tsx's read of them);
 *  - the title row is sticky: a dialog made taller than the window, its body scrolled to the foot, still has its title and Close
 *    in the window and Close is what a press at its place reaches, at a phone (390×664) and a desktop (1440×900), at 100% and 200% text;
 *  - the menu bar of a glass page (the pause menu's top nav, Back and the tabs) stays at the top of the window as the page scrolls.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

const LENS = STORIES.find((s) => s.name.startsWith('The Lens on Whoops!'))!;
const DIALOGS: readonly Screen[] = [...OVERLAYS, ...FIXTURE_OVERLAYS, LENS];
const VIEWPORTS = [['a phone, 390×664', { width: 390, height: 664 }], ['a desktop, 1440×900', { width: 1440, height: 900 }]] as const;
const TEXT_SIZES = [100, 200] as const;

async function setTextSize(page: Page, textSize: (typeof TEXT_SIZES)[number]) {
  await page.goto('/characters');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (t) => { await (globalThis as E2eWindow).__kbFake.setPreferences({ textSize: t }); }, textSize);
}

interface Frame {
  readonly pane: string; readonly cut: string; readonly border: string; readonly color: string; readonly clip: string;
  readonly face: string; readonly edge: string; readonly edgeClip: string;
  readonly close: null | { readonly width: string; readonly height: string; readonly border: string; readonly borderColor: string; readonly background: string; readonly mark: string };
}

async function frameOf(page: Page): Promise<Frame> {
  /* Close answers a hover (shell.css): the frame is read at rest, with the pointer off whatever the last dialog's Close left it on. */
  await page.mouse.move(0, 0);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.evaluate(() => {
    const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
    const cs = getComputedStyle(box);
    const face = getComputedStyle(box.querySelector(':scope > .kb-glass-pane-face')!);
    const edge = getComputedStyle(box.querySelector(':scope > .kb-glass-pane-edge')!);
    const close = box.querySelector<HTMLElement>('.kb-glass-dialog-close');
    const c = close && getComputedStyle(close);
    const before = close && getComputedStyle(close, '::before');
    return {
      pane: `${box.dataset.kbPane} ${box.dataset.kbCut}`, cut: cs.getPropertyValue('--kb-cut').trim(), border: cs.getPropertyValue('--kb-border').trim(), color: cs.backgroundColor, clip: cs.clipPath.replace(/[\d.]+px/gu, 'N'),
      face: face.backdropFilter, edge: edge.backgroundImage, edgeClip: edge.clipPath.replace(/[\d.]+px/gu, 'N'),
      close: c && before ? { width: c.width, height: c.height, border: c.borderTopWidth, borderColor: c.borderTopColor, background: c.backgroundColor, mark: before.inset } : null,
    };
  });
}

for (const [label, viewport] of VIEWPORTS) {
  test.describe(`at ${label}`, () => {
    test.use({ viewport });

    test('every dialog wears the same frame: chamfer, 1.5px border, color and Close', async ({ page }) => {
      test.setTimeout(180_000);
      const seen: { name: string; frame: Frame }[] = [];
      for (const s of DIALOGS) {
        await setTextSize(page, 100);
        await open(page, s);
        seen.push({ name: s.name, frame: await frameOf(page) });
      }
      const [first, ...rest] = seen;
      expect(first!.frame.pane).toBe('pane dialog');
      expect(first!.frame.cut).toBe('40px');
      expect(first!.frame.border).toBe('1.5px');
      expect(first!.frame.face).toMatch(/^blur\(/u);
      expect(first!.frame.edgeClip).toMatch(/^polygon\(evenodd, /u);
      for (const s of rest) expect(s.frame, s.name).toEqual({ ...first!.frame, close: s.frame.close === null ? null : first!.frame.close });
      const closes = seen.filter((s) => s.frame.close !== null);
      expect(closes.length).toBeGreaterThanOrEqual(DIALOGS.length - 1);
      for (const s of closes) expect(s.frame.close, s.name).toEqual(closes[0]!.frame.close);
    });
  });
}

/*
 * A dialog its overlay stretches to the window's height (the Turn, the play form: `align-items: stretch` on their overlays) is a column
 * whose words fill it, so its foot (the Turn's commit row, the play form's Play and Cancel) stands at the frame's foot, not partway up the
 * pane with empty glass under it. The words stand in the frame's part that scrolls (Frame.tsx's `FRAME_SCROLL`), so that part is the column
 * that takes the frame's height and the body fills it (characters.css, play.css). Read where the words are shorter than the window: the foot's
 * bottom is the scrolling part's foot padding above the frame's bottom, in a window tall enough (2400px) that both dialogs' words are shorter
 * than their room at a phone's width and a desktop's.
 */
const STRETCHED: readonly (readonly [Screen, string])[] = [
  [OVERLAYS.find((s) => s.name.startsWith('The Turn modal'))!, '.kb-turn-foot'],
  [FIXTURE_OVERLAYS.find((s) => s.name.startsWith('The play form'))!, '.kb-play-dialog .kb-button-row'],
];
const TALL = [['a phone, 390×2400', { width: 390, height: 2400 }], ['a desktop, 1440×2400', { width: 1440, height: 2400 }]] as const;
for (const [label, viewport] of TALL) {
  test.describe(`a stretched dialog's foot at ${label}`, () => {
    test.use({ viewport });
    for (const [s, foot] of STRETCHED) {
      test(`${s.name}: its foot stands at the frame's foot`, async ({ page }) => {
        await setTextSize(page, 100);
        await open(page, s);
        const at = await page.evaluate((footSelector) => {
          const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
          const scroller = box.querySelector<HTMLElement>(':scope > .kb-glass-dialog-scroll')!;
          const f = box.querySelector<HTMLElement>(footSelector)!;
          const b = box.getBoundingClientRect();
          return {
            boxHeight: Math.round(b.height),
            overlayRoom: Math.round(box.parentElement!.clientHeight - parseFloat(getComputedStyle(box.parentElement!).paddingTop) - parseFloat(getComputedStyle(box.parentElement!).paddingBottom)),
            gap: Math.round(b.bottom - f.getBoundingClientRect().bottom),
            pad: Math.round(parseFloat(getComputedStyle(scroller).paddingBottom)),
          };
        }, foot);
        /* The frame is stretched to its overlay's room (so there is room under short words for the foot to stand at). */
        expect(Math.abs(at.boxHeight - at.overlayRoom), `the frame fills its overlay (${JSON.stringify(at)})`).toBeLessThanOrEqual(2);
        expect(Math.abs(at.gap - at.pad), `the foot is the foot padding above the frame's bottom (${JSON.stringify(at)})`).toBeLessThanOrEqual(2);
      });
    }
  });
}

for (const [label, viewport] of VIEWPORTS) {
  for (const size of TEXT_SIZES) {
    test.describe(`sticky title row at ${label}, text ${size}%`, () => {
      test.use({ viewport });
      for (const s of DIALOGS.filter((d) => !d.name.startsWith('Stick Around'))) {
        test(`${s.name}: the title and Close stay in view and clickable`, async ({ page }) => {
          await setTextSize(page, size);
          await open(page, s);
          const out = await page.evaluate(async () => {
            const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
            const filler = document.createElement('div');
            filler.style.cssText = 'height:3000px;position:relative;z-index:1';
            filler.textContent = 'Filler';
            (box.querySelector(':scope > .kb-glass-dialog-scroll') ?? box.lastElementChild!).append(filler);
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            /* Whatever scrolls (the box itself, the overlay it stands in, the window) is scrolled to its foot. */
            /* What scrolls is the box where it has its own room (a popover, a float, a sheet), else the overlay it stands in. */
            /* The Lens's body scrolls inside its fixed panel (backfill boards, Task 10): where the box's last child is a scroller of its own, that is what scrolls. */
            const inner = (box.querySelector(':scope > .kb-glass-dialog-scroll') ?? box.lastElementChild) as HTMLElement;
            const innerScrolls = ['auto', 'scroll'].includes(getComputedStyle(inner).overflowY);
            const toFoot = () => {
              if (innerScrolls) { inner.scrollTop = 1e6; return; }
              const own = box.scrollHeight > box.clientHeight + 1;
              (own ? box : box.parentElement!).scrollTop = 1e6;
            };
            /* A float places itself again when its content changes size: scrolled twice, with the browser's few frames to say "stuck" after each. */
            toFoot();
            await new Promise((r) => setTimeout(r, 300));
            toFoot();
            await new Promise((r) => setTimeout(r, 300));
            const bar = box.querySelector<HTMLElement>('.kb-glass-dialog-bar')!;
            const close = box.querySelector<HTMLElement>('.kb-glass-dialog-close')!;
            const title = bar.querySelector<HTMLElement>('h2, [role="tablist"]')!;
            const inWindow = (r: DOMRect) => r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5;
            const at = close.getBoundingClientRect();
            const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
            const t = title.getBoundingClientRect();
            /* Under the body scrolling the bar has its ground (its own, or the backing it lays once it is stuck), so the body does not show through it. */
            const bs = getComputedStyle(bar);
            /* A bar that stands outside the scrolling part (the Lens's) has nothing scrolling under it, so it needs no ground. */
            const grounded = innerScrolls || bs.backgroundColor !== 'rgba(0, 0, 0, 0)' || getComputedStyle(bar, '::before').opacity === '1';
            const scrolled = [box, box.parentElement!, inner].some((e) => e.scrollTop > 100);
            return { grounded, scrolled, closeInWindow: inWindow(at), titleInWindow: t.top >= -0.5 && t.top < window.innerHeight, hitsClose: hit !== null && close.contains(hit), barTop: Math.round(bar.getBoundingClientRect().top) };
          });
          expect(out.scrolled, 'the dialog was made to scroll').toBe(true);
          expect(out.grounded, 'the bar has its ground while the body scrolls under it').toBe(true);
          expect(out.closeInWindow, 'Close is in the window').toBe(true);
          expect(out.titleInWindow, 'the title is in the window').toBe(true);
          expect(out.hitsClose, 'a press at Close reaches Close').toBe(true);
          await page.getByRole('dialog').last().getByRole('button', { name: 'Close' }).click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
        });
      }
    });
  }
}

/*
 * WCAG 2.4.11 (Focus Not Obscured): the sticky title row sits over a scrolling dialog, so a control reached with Tab or Shift+Tab must
 * be scrolled clear of it. The browser scrolls a focused control to the scrollport's edge unless the container's `scroll-padding-top`
 * says the bar is there; Shift+Tab, going up, is the way that puts a control just under the bar. Read in a dialog made taller than
 * the window, at a phone and at 200% text, through every control of it forward and back.
 */
for (const s of DIALOGS.filter((d) => !d.name.startsWith('Stick Around'))) {
  test(`${s.name}: Tab and Shift+Tab never leave a focused control under the stuck title row (phone, 200% text)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 664 });
    await setTextSize(page, 200);
    await open(page, s);
    const tabbables = await page.evaluate(async () => {
      const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
      const filler = document.createElement('div');
      filler.style.cssText = 'position:relative;z-index:1;display:grid;gap:40px;padding:40px 0';
      for (let i = 1; i <= 14; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `Filler control ${i}`;
        filler.append(b);
      }
      (box.querySelector(':scope > .kb-glass-dialog-scroll') ?? box.lastElementChild!).append(filler);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return box.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])').length;
    });
    const obscured = async () => page.evaluate(() => {
      const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
      const bar = box.querySelector<HTMLElement>('.kb-glass-dialog-bar')!;
      const f = document.activeElement as HTMLElement | null;
      if (!f || !box.contains(f) || bar.contains(f)) return null;
      const a = f.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return overlap > 0.5 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 ? `${f.textContent?.trim().slice(0, 30) || f.tagName}: control ${Math.round(a.top)}-${Math.round(a.bottom)}, bar ${Math.round(b.top)}-${Math.round(b.bottom)}` : null;
    });
    expect(tabbables, 'the dialog has controls to walk').toBeGreaterThan(14);
    const found: string[] = [];
    for (const key of ['Tab', 'Shift+Tab'] as const) {
      for (let i = 0; i < tabbables + 2; i++) {
        await page.keyboard.press(key);
        const o = await obscured();
        if (o) found.push(`${key}: ${o}`);
      }
    }
    expect(found).toEqual([]);
  });
}

/*
 * The keys that scroll (PageDown, Space, the arrows) scroll a long dialog's words wherever focus stands in it, not only from a control: the
 * dialog's box is no scroller (the glass look plan, Task 3: what scrolls is inside it), so a press on its words, which focuses the nearest
 * thing that takes focus, or focus given to the box itself where nothing in it takes focus, must leave the keys with what scrolls. Read at a
 * phone and a desktop, where a popover's and a sheet's own part scrolls and a centered dialog's overlay does: the words are pressed (and,
 * separately, the box is given focus as the modal layer does with nothing to focus), PageDown is pressed, and the words move up.
 *
 * What is read is where the key's scroll goes, not how it moves, so the browser runs with smooth scrolling off and a key's scroll lands at
 * once. Smoothed, it is an animation the browser starts and ticks on later frames, and on a loaded machine, a frame every 200 to 300ms, it
 * now and then ends having moved nothing: focus on the part that scrolls, the key reaching it with nothing preventing it, no script
 * scrolling or moving focus after it, and a second PageDown scrolling, all as in a run that passes (the Reveal at a desktop lost one press
 * in 3 to 8; with smooth scrolling off, none in 24 at the same load).
 */
const instantScroll = test.extend<object, object>({
  launchOptions: [async ({ launchOptions }, use) => { await use({ ...launchOptions, args: [...(launchOptions.args ?? []), '--disable-smooth-scrolling'] }); }, { scope: 'worker' }],
});
for (const [label, viewport] of VIEWPORTS) {
  instantScroll.describe(`the scroll keys at ${label}`, () => {
    instantScroll.use({ viewport });
    for (const s of DIALOGS) {
      for (const how of ['a press on its words', 'focus on its box'] as const) {
        instantScroll(`${s.name}: PageDown after ${how} scrolls its words`, async ({ page }) => {
          await setTextSize(page, 100);
          await open(page, s);
          const framed = await page.evaluate(async () => {
            const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
            const words = document.createElement('p');
            words.id = 'kb-probe-words';
            words.style.cssText = 'height:3000px;position:relative;z-index:1;margin:0';
            words.textContent = 'Words to scroll past.';
            box.querySelector('.kb-glass-dialog-body, .kb-lens-body')!.prepend(words);
            /* Two frames, so the words are laid out and drawn before they are pressed. */
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            /* An overlay's words stand in the frame's own part that scrolls, the box's child, which is what Overlay.tsx keeps the scroll of when it places the box again. */
            return box.classList.contains('kb-float-box') || box.querySelector(':scope > .kb-glass-dialog-scroll[data-kb-frame-scrolls] > .kb-glass-dialog-body') !== null;
          });
          expect(framed, 'an overlay\'s body stands in the frame\'s part that scrolls').toBe(true);
          const words = page.locator('#kb-probe-words');
          if (how === 'a press on its words') await words.click({ position: { x: 4, y: 4 } });
          else await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!.focus());
          const top = async () => (await words.boundingBox())!.y;
          const before = await top();
          await page.keyboard.press('PageDown');
          await expect.poll(top, { message: 'the words moved up', timeout: 3_000 }).toBeLessThan(before - 100);
          await expect(page.getByRole('dialog').last(), 'focus is still inside the dialog').toContainText('Words to scroll past.');
          expect(await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].at(-1)!.contains(document.activeElement))).toBe(true);
        });
      }
    }
  });
}

for (const [label, viewport] of VIEWPORTS) {
  for (const size of TEXT_SIZES) {
    test.describe(`sticky menu bar at ${label}, text ${size}%`, () => {
      test.use({ viewport });
      for (const path of ['/guide', '/settings', '/characters']) {
        test(`${path}: the menu stays at the top of the window, Back and the tabs clickable`, async ({ page }) => {
          await setTextSize(page, size);
          await page.goto(path);
          const menu = page.getByRole('navigation', { name: 'Menu' });
          await expect(menu).toBeVisible();
          /* The menu shows before the page's own content has come (My characters' roster is the backend's answer), and a page no
             taller than the window has nothing to scroll: so the scroll waits until there is something under the window to scroll to. */
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), { message: 'the page is taller than the window' }).toBeGreaterThan(50);
          const out = await page.evaluate(async () => {
            window.scrollTo(0, document.documentElement.scrollHeight);
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            const nav = document.querySelector<HTMLElement>('nav[aria-label="Menu"]')!;
            const back = nav.querySelector<HTMLElement>('.kb-glass-menu-back')!;
            /* A tab in the window's width: the strip scrolls sideways at large text, and the tabs past its edge are for a swipe. */
            const tab = [...nav.querySelectorAll<HTMLElement>('.kb-glass-menu-tab')].find((t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; });
            const hit = (el: HTMLElement) => { const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h !== null && el.contains(h); };
            return { scrolled: window.scrollY, top: nav.getBoundingClientRect().top, backHit: hit(back), tabHit: tab === undefined || hit(tab) };
          });
          expect(out.scrolled, 'the page scrolled').toBeGreaterThan(50);
          expect(Math.round(out.top)).toBe(0);
          expect(out.backHit, 'Back is what a press at it reaches').toBe(true);
          expect(out.tabHit, 'a tab is what a press at it reaches').toBe(true);
        });
      }
    });
  }
}

/** The color of one pixel of a screenshot, read through a canvas in the page (the repository carries no PNG decoder). */
async function pixelAt(page: Page, shot: Buffer, x: number, y: number): Promise<readonly [number, number, number]> {
  return page.evaluate(async ([b64, px, py]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(px as number, py as number, 1, 1).data;
    return [d[0]!, d[1]!, d[2]!] as const;
  }, [shot.toString('base64'), x, y] as const);
}

/** The mean of the three channels over each of `count` rows of pixels, `width` wide, down from (`x`, `y`). */
async function rowMeans(page: Page, shot: Buffer, x: number, width: number, y: number, count: number): Promise<number[]> {
  return page.evaluate(async ([b64, left, w, top, n]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    return Array.from({ length: n }, (_, i) => {
      const d = g.getImageData(left, top + i, w, 1).data;
      let sum = 0;
      for (let p = 0; p < d.length; p += 4) sum += d[p]! + d[p + 1]! + d[p + 2]!;
      return sum / (w * 3);
    });
  }, [shot.toString('base64'), x, width, y, count] as const);
}

/*
 * The sticky menu bar is opaque while a dialog dims it: the page scrolls under it, and what scrolls there must never read through.
 * A white sheet is laid under the bar (below its layer), the page scrolled so that it lies there, and a pixel of the bar that carries
 * no letter is read: it is the bar's own ground, black, not the sheet through a 60% bar.
 */
for (const [label, viewport] of VIEWPORTS) {
  test.describe(`the dimmed menu bar at ${label}`, () => {
    test.use({ viewport });
    test('what scrolls under it never reads through', async ({ page }) => {
      test.setTimeout(60_000);
      const reveal = OVERLAYS.find((s) => s.name === 'The Reveal modal, from My characters')!;
      await setTextSize(page, 100);
      await open(page, reveal);
      const menu = page.getByRole('navigation', { name: 'Menu' });
      await expect(menu).toHaveAttribute('data-kb-dimmed', '');
      await page.evaluate(async () => {
        const sheet = document.createElement('div');
        sheet.setAttribute('data-probe', '');
        sheet.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:4000px;background:#fff;z-index:1;pointer-events:none';
        /* A sibling of the bar's, so the two stack against each other as the page's own content and the bar do. */
        document.querySelector('nav[aria-label="Menu"]')!.parentElement!.prepend(sheet);
        window.scrollTo(0, 300);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      });
      const bar = (await menu.boundingBox())!;
      expect(Math.round(bar.y), 'the bar is stuck at the top').toBe(0);
      const shot = await page.screenshot();
      /* The bar's far right edge carries no tab or letter. */
      const [r, g, b] = await pixelAt(page, shot, viewport.width - 3, Math.floor(bar.height / 2));
      expect(Math.max(r, g, b), `the bar's ground is black, not the sheet under it (rgb ${r} ${g} ${b})`).toBeLessThan(40);
    });
  });
}

/*
 * The stuck title row's top right corner: the body scrolling under the row must not show through it. The row is cut at that corner at
 * its place at the frame's top, and the page may stick it elsewhere (a dialog taller than the window scrolls in its overlay, the frame's own
 * corner far above), where a cut would be a notch showing the body behind it. A red sheet runs the body's whole width, the dialog is scrolled
 * to its foot, and the pixels of the row's top right 48px square that lie inside the frame's own cut (and off Close) are read: none is the sheet.
 */
for (const [label, viewport] of VIEWPORTS) {
  test.describe(`the stuck title row's corner at ${label}`, () => {
    test.use({ viewport });
    for (const s of DIALOGS.filter((d) => !d.name.startsWith('Stick Around'))) {
      test(`${s.name}: no body shows through the corner`, async ({ page }) => {
        test.setTimeout(60_000);
        await setTextSize(page, 100);
        await open(page, s);
        const at = await page.evaluate(async () => {
          const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
          const sheet = document.createElement('div');
          sheet.style.cssText = 'height:3000px;position:relative;z-index:1;background:#f00;margin:0 -200px';
          (box.querySelector(':scope > .kb-glass-dialog-scroll') ?? box.lastElementChild!).append(sheet);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          /* What scrolls: the frame's inner part where the frame is placed and capped (a popover, a sheet), else the overlay it stands in. */
          const inner = (box.querySelector(':scope > .kb-glass-dialog-scroll') ?? box.lastElementChild) as HTMLElement;
          const toFoot = () => { ((inner.scrollHeight > inner.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(inner).overflowY)) ? inner : box.parentElement!).scrollTop = 1e6; };
          toFoot();
          await new Promise((r) => setTimeout(r, 300));
          toFoot();
          await new Promise((r) => setTimeout(r, 300));
          const r = box.getBoundingClientRect();
          const bar = box.querySelector<HTMLElement>('.kb-glass-dialog-bar')!.getBoundingClientRect();
          const close = box.querySelector<HTMLElement>('.kb-glass-dialog-close')!.getBoundingClientRect();
          const cs = getComputedStyle(box);
          return { box: { right: r.right, top: r.top }, bar: { right: bar.right, top: bar.top, bottom: bar.bottom }, close: { left: close.left, right: close.right, top: close.top, bottom: close.bottom }, cut: parseFloat(cs.getPropertyValue('--kb-cut')), border: parseFloat(cs.getPropertyValue('--kb-border')) };
        });
        const shot = await page.screenshot();
        const bad: string[] = [];
        for (let dx = 3; dx <= 48; dx += 5) {
          for (let dy = 3; dy <= 48; dy += 5) {
            const x = at.bar.right - dx;
            const y = Math.max(at.bar.top, 0) + dy;
            if (y > at.bar.bottom - 2) continue;
            /* Inside the frame's own cut (its diagonal moved in by the border, and a margin), not on Close. */
            if ((at.box.right - x) + (y - at.box.top) < at.cut + at.border * 1.5 + 4 || y < at.box.top) continue;
            if (x > at.close.left - 3 && x < at.close.right + 3 && y > at.close.top - 3 && y < at.close.bottom + 3) continue;
            const [r, g, b] = await pixelAt(page, shot, Math.round(x), Math.round(y));
            if (r > 120 && g < 70 && b < 70) bad.push(`(${Math.round(x)}, ${Math.round(y)}) is rgb ${r} ${g} ${b}`);
          }
        }
        expect(bad, 'pixels of the title row where the sheet under it shows').toEqual([]);
      });
    }
  });
}

/*
 * A dialog that scrolls in its own box fades what lies below at its foot (shell.css's mask on what scrolls; the Lens's own fade). The fade ends
 * where what scrolls is cut: short of it, the lines scrolled past show again under it. A red sheet runs through the body and the rows of pixels
 * just over the edge are read across the middle of it: none is the sheet. The picker is read with its control hints' foot and, on a touch
 * device, without.
 */
for (const [label, options] of [
  ['a popover, 1440×900', { viewport: { width: 1440, height: 900 } }],
  ['a sheet, 390×664', { viewport: { width: 390, height: 664 } }],
  ['a sheet with no control hints, 390×664 touch', { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }],
] as const) {
  test.describe(`the fade at the foot, ${label}`, () => {
    test.use(options);
    for (const s of [DIALOGS.find((d) => d.name.startsWith('The React picker'))!, LENS]) {
      test(`${s.name}: nothing shows under it`, async ({ page }) => {
        await setTextSize(page, 100);
        await open(page, s);
        await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1000 }).catch(() => {});
        const at = await page.evaluate(async () => {
          const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
          const scroller = box.querySelector<HTMLElement>(':scope > .kb-glass-dialog-scroll, :scope > .kb-lens-body')!;
          /* A tall piece, so that more lies below, and a red sheet over all the body holds, under the fade's own layer. */
          const body = scroller.querySelector<HTMLElement>(':scope > .kb-glass-dialog-body') ?? scroller;
          const tall = document.createElement('div');
          tall.style.cssText = 'height:3000px';
          const sheet = document.createElement('div');
          sheet.style.cssText = 'position:absolute;inset:0;z-index:1;background:#f00';
          body.append(tall, sheet);
          await new Promise((r) => setTimeout(r, 500));
          const r = scroller.getBoundingClientRect();
          return { left: r.left, width: r.width, bottom: r.bottom };
        });
        const shot = await page.screenshot();
        const bad: string[] = [];
        for (let up = 1; up <= 5; up++) {
          const x = Math.round(at.left + at.width / 2);
          const y = Math.floor(at.bottom) - up;
          const [r, g, b] = await pixelAt(page, shot, x, y);
          if (r > 90 && g < 60 && b < 60) bad.push(`(${x}, ${y}), ${up}px over the edge, is rgb ${r} ${g} ${b}`);
        }
        expect(bad).toEqual([]);
      });

      /* With nothing in what scrolls, the fade has nothing to fade: the glass runs on through it and past the scroll edge, with no band or line. */
      if (s !== LENS) {
        test(`${s.name}: it leaves no edge of its own`, async ({ page }) => {
          await setTextSize(page, 100);
          await open(page, s);
          await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1000 }).catch(() => {});
          const at = await page.evaluate(async () => {
            const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
            const scroller = box.querySelector<HTMLElement>(':scope > .kb-glass-dialog-scroll')!;
            const body = scroller.querySelector<HTMLElement>(':scope > .kb-glass-dialog-body')!;
            for (const el of [...body.children, ...box.querySelectorAll(':scope > .kb-glass-dialog-foot > *')]) (el as HTMLElement).style.visibility = 'hidden';
            const tall = document.createElement('div');
            tall.style.cssText = 'height:3000px';
            body.append(tall);
            await new Promise((r) => setTimeout(r, 500));
            const r = scroller.getBoundingClientRect();
            return { left: r.left, width: r.width, bottom: r.bottom, fade: parseFloat(getComputedStyle(scroller).scrollPaddingBottom) };
          });
          const from = Math.floor(at.bottom - at.fade) - 4;
          const rows = await rowMeans(page, await page.screenshot(), Math.round(at.left + at.width * 0.2), Math.round(at.width * 0.6), from, Math.ceil(at.bottom) + 4 - from);
          const steps = rows.map((v, i) => Math.abs(v - rows[Math.max(0, i - 3)]!));
          expect(Math.max(...steps), `rows ${rows.map((v) => v.toFixed(1)).join(' ')}`).toBeLessThan(1.5);
        });
      }

      /* The title row's ground starts one border down, on the edge's inner line: what has scrolled up under it is cut there too, and never shows on the frame's edge. */
      test(`${s.name}: nothing shows over its title row`, async ({ page }) => {
        await setTextSize(page, 100);
        await open(page, s);
        await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1000 }).catch(() => {});
        const at = await page.evaluate(async () => {
          const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
          const scroller = box.querySelector<HTMLElement>(':scope > .kb-glass-dialog-scroll, :scope > .kb-lens-body')!;
          const sheet = document.createElement('div');
          sheet.style.cssText = 'height:3000px;position:relative;z-index:1;background:#f00;margin:0 -200px';
          (scroller.querySelector<HTMLElement>(':scope > .kb-glass-dialog-body') ?? scroller).append(sheet);
          await new Promise((r) => setTimeout(r, 300));
          scroller.scrollTop = 1500;
          await new Promise((r) => setTimeout(r, 300));
          const r = box.getBoundingClientRect();
          return { left: r.left, width: r.width, top: r.top, right: r.right, cut: parseFloat(getComputedStyle(box).getPropertyValue('--kb-cut')) };
        });
        const shot = await page.screenshot();
        const points = [0, 1, 2].map((down) => [Math.round(at.left + at.width / 2), Math.ceil(at.top) + down] as const);
        /* And down the top right cut, on its edge. */
        for (const along of [0.25, 0.5, 0.75]) points.push([Math.floor(at.right - at.cut * (1 - along)) - 2, Math.ceil(at.top + at.cut * along)]);
        const bad: string[] = [];
        for (const [x, y] of points) {
          const [r, g, b] = await pixelAt(page, shot, x, y);
          if (r > g + 60 && r > b + 60) bad.push(`(${x}, ${y}) is rgb ${r} ${g} ${b}`);
        }
        expect(bad).toEqual([]);
      });
    }
  });
}

/* The pause menu's current tab is in the window as the page opens, at every text size: the strip scrolls it into view (MenuBar.tsx). */
for (const [label, viewport] of VIEWPORTS) {
  for (const size of TEXT_SIZES) {
    test.describe(`the menu's current tab at ${label}, text ${size}%`, () => {
      test.use({ viewport });
      for (const path of ['/settings', '/guide', '/season']) {
        test(`${path}: the current tab is in the window`, async ({ page }) => {
          await setTextSize(page, size);
          await page.goto(path);
          /* The tab, not a page of it: a tab with pages (Market, the Guide) marks its current page in the strip under it as well. */
          const tab = page.getByRole('navigation', { name: 'Menu' }).locator('.kb-glass-menu-tab[aria-current="page"]');
          await expect(tab).toBeVisible();
          await expect.poll(async () => {
            const r = (await tab.boundingBox())!;
            return r.x >= -0.5 && r.x + r.width <= viewport.width + 0.5;
          }, { message: 'the current tab lies inside the window' }).toBe(true);
        });
      }
    });
  }
}
