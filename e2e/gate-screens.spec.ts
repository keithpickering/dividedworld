import { expect, test, type Page } from '@playwright/test';
import { TEST_LINK, type Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';
import { pageViolations } from './axe.ts';

/**
 * The account gate's screens in place of a page (engine/ui/account/OpenAccount.tsx, AccountGate): the bar, whose sign-in an emailed link was,
 * the code of conduct, and a sign-in with no account yet. Each is met wherever the player is, on the glass or on a board page, and each holds
 * the player's way on or out, so its words, its links and its focus rings are read on both, in the light theme and the dark. The bar stands on
 * the glass at every address (web/src/App.tsx, Shell); the others stand on a board page at a board's address. The colors are
 * the browser's to compute, so jsdom cannot hold this. The title's slab is a gradient, which axe does not judge: its contrast is #2998's.
 */
test.use({ bypassCSP: true });

type Exposed = { readonly __kbFake: Fake; readonly __kbDemo: Demo };
const NEWCOMER = 'newcomer@example.test';

/** Lands an emailed link this browser asked for as `asked`, which signs in an address with no account, then leaves the sign-in page for `path`. */
async function landLink(page: Page, asked: string, path: string): Promise<void> {
  await page.evaluate(async ([asked, newcomer]) => {
    const { __kbFake: fake } = globalThis as unknown as Exposed;
    fake.signInAs(null);
    /* An address with a login and no account: what an application leaves once its invite is spent. */
    fake.seed.login(newcomer!);
    await fake.requestCode(newcomer!, null, '/');
    localStorage.setItem('kb-asked', JSON.stringify({ address: asked, at: await fake.now(), on: 'sign-in' }));
  }, [asked, NEWCOMER] as const);
  await go(page, `/sign-in#token_hash=${TEST_LINK}`);
  await expect(page.getByRole('button', { name: 'Not you? Sign out' }).or(page.getByRole('heading', { name: 'You are signed in, with no account yet' }))).toBeVisible();
  await go(page, path);
}

/** A move within the open page, as the browser's own Back or Forward makes one, so the session is kept. */
async function go(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate', { state: null })); }, path);
}

const failSignOut = (page: Page): Promise<void> => page.evaluate(() => { (globalThis as unknown as Exposed).__kbFake.signOut = () => Promise.reject(new Error('lost')); });

interface Screen {
  readonly name: string;
  /** What it stands on at a board's address. */
  readonly at: 'board' | 'glass';
  /** Run before the page loads. */
  readonly before?: (page: Page) => Promise<void>;
  /** Opens the screen with everything it can say showing: its refusal too, and a notice where it has one. */
  readonly open: (page: Page, path: string) => Promise<void>;
  /** The words of what Tab reaches in it, in order; a field and a checkbox have none of their own. */
  readonly stops: readonly string[];
}

const SCREENS: readonly Screen[] = [
  {
    name: 'the bar',
    at: 'glass',
    open: async (page) => {
      await page.evaluate(() => { const { __kbFake: fake, __kbDemo: demo } = globalThis as unknown as Exposed; fake.seed.bar(demo.me, null); fake.signInAs(demo.me); });
      await expect(page.getByText('This account is banned. An admin may have emailed you the details.')).toBeVisible();
      await failSignOut(page);
      await page.getByRole('button', { name: 'Sign out' }).click();
    },
    stops: ['Reach a person', 'Sign out'],
  },
  {
    name: 'whose sign-in a link was',
    at: 'board',
    open: async (page, path) => {
      await landLink(page, 'someone-else@example.test', path);
      await expect(page.getByText(`You are signed in as ${NEWCOMER}.`)).toBeVisible();
      await failSignOut(page);
      await page.getByRole('button', { name: 'Not you? Sign out' }).click();
    },
    stops: ['Continue', 'Not you? Sign out'],
  },
  {
    name: 'the code of conduct',
    at: 'board',
    open: async (page) => {
      await page.evaluate(() => { const { __kbFake: fake, __kbDemo: demo } = globalThis as unknown as Exposed; fake.seed.unaccepted(demo.me); fake.signInAs(demo.me); });
      await page.getByRole('button', { name: 'I agree' }).click();
      await expect(page.getByRole('alert')).toHaveText('Check the box to say you are 18 or older; then agree.');
      /* An instance's code is Markdown and may link; this one's does not, so a link is stood in it. */
      await page.locator('.kb-conduct-text p').first().evaluate((el) => { const a = document.createElement('a'); a.href = '/guide'; a.textContent = 'the guide'; el.append(' ', a); });
    },
    stops: ['the guide', '', 'I agree', 'Sign out'],
  },
  {
    name: 'a sign-in with no account',
    at: 'board',
    open: async (page, path) => {
      await landLink(page, NEWCOMER, path);
      await expect(page.locator('.kb-open-account .kb-acct-notice')).toBeVisible();
      await page.getByRole('button', { name: 'Open the account' }).click();
    },
    stops: ['', 'Open the account', 'Sign out', 'Use another address'],
  },
  {
    name: 'a sign-in with no account while registration is closed',
    at: 'board',
    before: async (page) => { await page.addInitScript(() => {
      let demo: Demo | undefined;
      Object.defineProperty(globalThis, '__kbDemo', {
        configurable: true,
        get: () => demo,
        set: (value: Demo) => {
          demo = value;
          const { __kbFake: fake } = globalThis as unknown as Exposed;
          const [settings, boot] = [fake.settings.bind(fake), fake.boot.bind(fake)];
          fake.settings = async () => ({ ...await settings(), registrationMode: 'closed' });
          fake.boot = async (...args) => { const b = await boot(...args); return { ...b, settings: { ...b.settings, registrationMode: 'closed' } }; };
        },
      });
    }); },
    open: async (page, path) => {
      await landLink(page, NEWCOMER, path);
      await expect(page.getByText('Registration is closed. When an admin opens it, your next sign-in opens your account.')).toBeVisible();
      await failSignOut(page);
      await page.getByRole('button', { name: 'Sign out' }).click();
    },
    stops: ['Sign out', 'Use another address'],
  },
];

/** The focused element's ring: its words, whether it is drawn, and its contrast with the ground the screen stands on (WCAG 1.4.11 asks 3:1). */
const ring = (page: Page): Promise<{ readonly words: string; readonly drawn: boolean; readonly contrast: number }> => page.evaluate(() => {
  const at = document.activeElement as HTMLElement;
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (color: string): readonly number[] => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = color; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data]; };
  const light = (c: readonly number[]): number => {
    const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  /* The first opaque ground behind the screen; the glass's smoke lies over its ground token, which no element behind the words carries. */
  const glass = at.closest('[data-kb-world="glass"]');
  let ground = glass ? rgba(getComputedStyle(glass).getPropertyValue('--kb-glass-ground')) : [0, 0, 0, 0];
  for (let el = at.closest('.kb-acct'); ground[3] !== 255 && el; el = el.parentElement) ground = rgba(getComputedStyle(el).backgroundColor);
  if (ground[3] !== 255) throw new Error('no opaque ground behind the screen');
  const s = getComputedStyle(at);
  const [a, b] = [light(rgba(s.outlineColor)), light(ground)];
  return { words: at.textContent!.trim(), drawn: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
});

for (const { name, at, before, open, stops } of SCREENS) {
  for (const scheme of ['light', 'dark'] as const) {
    for (const [where, path] of [['a board\'s address', '/'], ['the glass\'s', '/settings']] as const) {
      test(`${name}: its words, links and focus rings are legible at ${where}, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await before?.(page);
        await page.goto(path);
        await page.waitForFunction(() => (globalThis as unknown as Partial<Exposed>).__kbDemo !== undefined);
        await open(page, path);
        await expect(page.locator('.kb-acct').getByRole('alert')).toBeVisible();
        await expect(page.locator(`[data-kb-world="${path === '/' ? at : 'glass'}"] .kb-acct`)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect.soft(await pageViolations(page, '.kb-acct'), 'at rest').toEqual([]);

        /* From the screen's own start, each stop in turn: its ring, and its words as focus leaves them. */
        await page.locator('.kb-acct').evaluate((el) => { el.setAttribute('tabindex', '-1'); (el as HTMLElement).focus(); });
        for (const words of stops) {
          await page.keyboard.press('Tab');
          const got = await ring(page);
          expect(got.words).toBe(words);
          expect.soft(got.drawn, `a ring on "${words}"`).toBe(true);
          expect.soft(got.contrast, `the ring on "${words}"`).toBeGreaterThanOrEqual(3);
          expect.soft(await pageViolations(page, '.kb-acct'), `focus on "${words}"`).toEqual([]);
        }
      });
    }
  }
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`the form for a sign-in with no account keeps a button's gap between its two rows of buttons, ${viewport.width} wide`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForFunction(() => (globalThis as unknown as Partial<Exposed>).__kbDemo !== undefined);
    await landLink(page, NEWCOMER, '/settings');
    /** The room between the two rows, and the gap a row's own buttons have. The buttons' slant leans over that gap, so it is read from the style. */
    const room = async (): Promise<readonly [number, number] | null> => {
      const [open, out] = await Promise.all(['Open the account', 'Sign out'].map((name) => page.getByRole('button', { name, exact: true }).boundingBox()));
      const gap = await page.locator('.kb-open-account > .kb-button-row').first().evaluate((el) => parseFloat(getComputedStyle(el).columnGap));
      return open && out ? [Math.round(out.y - (open.y + open.height)), gap] : null;
    };
    await expect.poll(async () => { const r = await room(); return r !== null && r[1] > 0 && r[0] === r[1] ? 'the gap' : r; }).toBe('the gap');
  });
}
