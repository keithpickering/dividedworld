import { expect, test, type Page } from '@playwright/test';

/* The demo account's address, and the code the in-memory backend accepts for any address. */
const EMAIL = 'demo-player@example.test';
const TEST_CODE = '123456';

/* The fake's link (engine/ui/data/fake.ts's TEST_LINK): it signs in the address of the last code asked for. */
const TEST_LINK = 'test-link-hash-0123456789_ABCDEF';

/** Moves the app to `to` as a link does, with no load: a load starts the demo world over, signed in. */
const goInApp = (page: Page, to: string) => page.evaluate((p) => { history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, to);

/**
 * A reader of a thread signs out and asks for a code on `/sign-in?next=<the thread>`, then opens the emailed link as
 * its button does: in the browser that asked, or (`elsewhere`) with the note that says so gone, as another browser finds it. `before`
 * runs just ahead of the link. Returns the thread's path.
 */
async function openLinkFromThread(page: Page, hash: string, { elsewhere = false, before }: { elsewhere?: boolean; before?: () => Promise<void> } = {}): Promise<string> {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeVisible();
  const thread = new URL(page.url()).pathname;
  await page.goto('/settings?section=account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
  await goInApp(page, `/sign-in?next=${encodeURIComponent(thread)}`);
  await page.getByLabel('Email address').fill(EMAIL);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Code from the email')).toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { __kbFake: { lastNext(): string | null } }).__kbFake.lastNext())).toBe(thread);
  /* The page the email's button opens: the same query, and the link in the fragment. */
  await goInApp(page, '/');
  await expect(page.getByLabel('Code from the email')).toHaveCount(0);
  if (elsewhere) await page.evaluate(() => localStorage.removeItem('kb-asked'));
  await before?.();
  await goInApp(page, `/sign-in?next=${encodeURIComponent(thread)}#token_hash=${hash}`);
  return thread;
}

test('signs out, then signs in again with a code, by keyboard alone', async ({ page }) => {
  await page.goto('/settings?section=board');
  await page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio', { name: 'Dark' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-kb-mode', 'dark');
  await expect(page.getByText('Saved to your account.')).toBeVisible();
  /* Sign out is at the foot of Settings › Account. */
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Account' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Sign out' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/u);
  /* Signed out: the page is the device's again, and the HUD offers Sign in (the drafts' removal is in Gate.test.tsx). */
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-mode', /.*/u);
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' })).toBeVisible();
  /* A reload would start the demo world over, signed in; the HUD's own link is the way. */
  await page.getByRole('link', { name: 'Sign in' }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email address').focus();
  await page.keyboard.type(EMAIL);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Code from the email')).toBeFocused();
  await page.keyboard.type(TEST_CODE);
  await page.keyboard.press('Enter');
  /* Playwright's 1280px window is above the switch (engine/ui/glass/board.ts): the Main board's HUD, scaled, whose swap is Swap mask. */
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('combobox', { name: 'Swap mask' })).toBeVisible();
});

test('a theme chosen in Settings is still there after a reload', async ({ page }) => {
  await page.goto('/settings?section=board');
  await page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio', { name: 'Dark' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-kb-mode', 'dark');
  await expect(page.getByText('Saved to your account.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-kb-mode', 'dark');
});

test('Register and Invites fit a 320px phone with no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/register', '/invites', '/settings', '/settings?section=board', '/settings?section=account']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(wide, path).toBe(false);
  }
});

test('on a phone the door\'s field rows are bare: the generic phone row\'s 16px padding does not reach them', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  /* The demo world starts signed in; the door is what a signed-out visit sees. */
  await page.goto('/settings?section=account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/u);
  for (const path of ['/sign-in', '/register']) {
    /* A reload would start the demo world over, signed in; the app's own navigation keeps it signed out. */
    await page.evaluate((to) => { window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
    await expect(page.getByRole('heading', { level: 1, name: path === '/sign-in' ? 'Sign in' : 'Register' })).toBeVisible();
    const pads = await page.locator('.kb-door .kb-acct-row').evaluateAll((rows) => rows.map((row) => {
      const style = getComputedStyle(row);
      return [style.paddingTop, style.paddingBottom];
    }));
    expect(pads.length, path).toBeGreaterThan(0);
    for (const pad of pads) expect(pad, path).toEqual(['0px', '0px']);
  }
});

/** The thread the code was asked from, as a player finds it once signed in. */
async function onThread(page: Page, thread: string): Promise<void> {
  await expect(page).toHaveURL((u) => u.pathname === thread);
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('combobox', { name: 'Swap mask' })).toBeVisible();
}

test('the emailed link in the browser that asked signs in and lands on the thread with nothing pressed', async ({ page }) => {
  await onThread(page, await openLinkFromThread(page, TEST_LINK));
});

test('the emailed link on a page not on show waits until it is looked at', async ({ page }) => {
  const thread = await openLinkFromThread(page, TEST_LINK, {
    before: () => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); }),
  });
  await expect(page.getByText('Signing you in…')).toBeVisible();
  /* Nothing to wait for says nothing was spent: a second is far past the tick a page on show takes. */
  await page.waitForTimeout(1_000);
  expect(new URL(page.url()).pathname).toBe('/sign-in');
  await page.evaluate(() => { Reflect.deleteProperty(document, 'visibilityState'); document.dispatchEvent(new Event('visibilitychange')); });
  await onThread(page, thread);
});

test('the emailed link in another browser: the page shows the panel, the press signs in, and Continue lands on the thread the code was asked from', async ({ page }) => {
  const thread = await openLinkFromThread(page, TEST_LINK, { elsewhere: true });
  await expect(page.getByText('This link signs you in. It works once.')).toBeVisible();
  await expect(page.getByLabel('Email address')).toHaveCount(0);
  /* Opening the page spent nothing, and no history entry holds the fragment. */
  expect(new URL(page.url()).hash).toBe('');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(`You are signed in as ${EMAIL}.`)).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await onThread(page, thread);
});

for (const elsewhere of [false, true]) {
  test(`a refused link ends on the form with the sentence (${elsewhere ? 'after the press' : 'with nothing pressed'})`, async ({ page }) => {
    await openLinkFromThread(page, 'not-the-link-0123456789_ABCDEF', { elsewhere });
    if (elsewhere) await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('That link does not work, or it has expired: ask for a new code.');
    await expect(page.getByLabel('Email address')).toBeVisible();
  });
}

/*
 * The sections' navigation on the phone layout is a row that scrolls sideways under the page head (the glass screens plan, Task 4): every section's tab is there, and the one for the
 * section on the page is brought into the row, by the row alone (the page does not scroll with it).
 */
test('on a phone the sections are a row that scrolls sideways, with the current section\'s tab in view and the page where it was', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings?section=notifications');
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(nav.getByRole('link', { name: 'Notifications' })).toHaveAttribute('aria-current', 'page');
  const read = await nav.evaluate((row) => {
    const links = [...row.querySelectorAll('a')];
    const r = row.getBoundingClientRect();
    const cur = row.querySelector('[aria-current]')!.getBoundingClientRect();
    const first = links[0]!.getBoundingClientRect();
    return { overflowX: getComputedStyle(row).overflowX, scrolls: row.scrollWidth > row.clientWidth, across: first.top === links[1]!.getBoundingClientRect().top, inView: cur.left >= r.left - 1 && cur.right <= r.right + 1, pageX: window.scrollX };
  });
  expect(read).toEqual({ overflowX: 'auto', scrolls: true, across: true, inView: true, pageX: 0 });
});

/* #1612: on a phone the rail of Settings' sections scrolls sideways, and the current section's tab is in view once the page has settled, whichever section is loaded, with the edge fade drawn where tabs wait. */
for (const [section, name] of [['account', 'Account'], ['accessibility', 'Accessibility'], ['sound', 'Sound'], ['board', 'The board'], ['notifications', 'Notifications']] as const) {
  test(`at 390 the rail holds the current tab in view, loaded fresh on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(section === 'accessibility' ? '/settings' : `/settings?section=${section}`);
    const rail = page.getByRole('navigation', { name: 'Settings sections' });
    await expect(rail.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    const read = () => rail.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const t = el.querySelector('[aria-current="page"]')!.getBoundingClientRect();
      return { inside: t.left >= r.left - 1 && t.right <= r.right + 1, more: el.scrollWidth > el.clientWidth + 1, fade: el.getAttribute('data-kb-fade'), mask: getComputedStyle(el).maskImage };
    });
    /* The tab is placed once the page has settled, so it is read until it is in view. */
    await expect.poll(async () => (await read()).inside, { message: 'the current tab is in view' }).toBe(true);
    const facts = await read();
    expect(facts.more, `the rail overflows at 390: ${JSON.stringify(facts)}`).toBe(true);
    expect(facts.fade, JSON.stringify(facts)).not.toBe('none');
    expect(facts.mask, JSON.stringify(facts)).not.toBe('none');
  });
}

/* The connect buttons stand as tall as the plain ones, and each company's mark keeps its clear space inside the border: the butterfly's own size for Bluesky, and for
   Discord half the symbol's width, past the third its page draws (docs/plans/2027-01-01-connected-accounts-plan.md, Task 6). */
for (const [device, viewport] of [['a desktop', { width: 1280, height: 900 }], ['a phone', { width: 390, height: 844 }]] as const) {
  test(`on ${device}, a provider's button is as tall as Cancel, with its mark clear of its border`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=account');
    const row = page.getByRole('group', { name: 'Connected accounts' });
    const tall = (name: string) => row.getByRole('button', { name }).evaluate((el) => (el as HTMLElement).offsetHeight);
    const connect = [await tall('Connect Bluesky / atproto'), await tall('Connect Discord')];
    for (const [provider, clear] of [['atproto', (_w: number, h: number) => h], ['discord', (w: number) => w / 2]] as const) {
      const mark = await row.locator(`[data-provider='${provider}']`).evaluate((el) => {
        const button = el.closest('button')!;
        return { w: (el as HTMLElement).offsetWidth, h: el.getBoundingClientRect().height, inside: button.clientHeight, scale: button.getBoundingClientRect().height / button.offsetHeight };
      });
      const h = mark.h / mark.scale;
      expect(h, `${provider} can be made out`).toBeGreaterThanOrEqual(12);
      expect((mark.inside - h) / 2, `${provider} is clear above and below`).toBeGreaterThanOrEqual(clear(mark.w, h) - 0.5);
    }
    await row.getByRole('button', { name: 'Connect Bluesky / atproto' }).click();
    const plain = await tall('Cancel');
    expect(connect).toEqual([plain, plain]);
  });
}

/* The providers' buttons on Sign in stand as tall as Send a code (docs/plans/2027-01-01-connected-accounts-plan.md, Task 7). */
for (const [device, viewport] of [['a desktop', { width: 1280, height: 900 }], ['a phone', { width: 390, height: 844 }]] as const) {
  test(`on ${device}, Sign in's provider buttons are as tall as Send a code`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=account');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/$/u);
    /* A reload would start the demo world over, signed in. */
    await page.evaluate(() => { window.history.pushState({}, '', '/sign-in'); window.dispatchEvent(new PopStateEvent('popstate')); });
    const tall = (name: string) => page.getByRole('button', { name }).evaluate((el) => (el as HTMLElement).offsetHeight);
    const providers = [await tall('Continue with Bluesky / atproto'), await tall('Continue with Discord')];
    const send = await tall('Send a code');
    expect(providers).toEqual([send, send]);
  });
}

/* The same plan's by-eye round: the handle's label, the unknown account's buttons and the ground under the last button. */
test('the handle step, the unknown account and high contrast keep to the page around them', async ({ page }) => {
  const signedOut = async (viewport: { width: number; height: number }) => {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=account');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/$/u);
    await page.evaluate(() => { window.history.pushState({}, '', '/sign-in'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByRole('button', { name: 'Continue with Discord' })).toBeVisible();
  };
  const label = (text: string) => page.getByText(text, { exact: true }).evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.fontSize, s.fontWeight, s.letterSpacing, s.lineHeight, s.textTransform, s.color];
  });

  await signedOut({ width: 1280, height: 900 });
  await page.evaluate(() => { document.documentElement.setAttribute('data-kb-contrast', 'high'); });
  const room = () => page.getByRole('button', { name: 'Continue with Discord' }).evaluate((el) => el.closest('.kb-door-form')!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom);
  /* Once the page has come to rest. */
  await page.waitForTimeout(1_000);
  expect.soft(await room()).toBeGreaterThanOrEqual(16);
  await page.getByRole('button', { name: 'Continue with Bluesky / atproto' }).click();
  await expect(page.getByRole('textbox', { name: 'Your handle' })).toBeVisible();
  expect.soft(await label('Your handle')).toEqual(await label('Email address'));

  await signedOut({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Continue with Discord' }).click();
  await expect(page.getByRole('heading', { name: 'No account here uses this Discord account yet' })).toBeVisible();
  const wide = (name: string) => page.getByRole('link', { name }).evaluate((el) => [(el as HTMLElement).offsetWidth, (el.parentElement as HTMLElement).offsetWidth]);
  for (const name of ['Register', 'I already have an account']) {
    const [own, row] = await wide(name);
    expect.soft(own, name).toBe(row);
  }
});
