import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReadFailure } from '../../engine/ui/data/api.ts';
import { createFake, TEST_LINK } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { frameData, MotionGlobalConfig, processFrame } from 'motion/react';
import { App, BOARD_HOLD_LIMIT_MS, ESTIMATE_WAIT_MS, holdBoardFor, NO_MENU } from './App.tsx';
import { menuEntries } from '../../engine/ui/glass/menu.ts';
import { LOAD_LIMIT_MS } from '../../engine/ui/router.tsx';
import { startLoad } from '../../engine/ui/log/Settlement.tsx';
import { seedDemo } from './demo.ts';
import { seedMoves } from '../../engine/ui/board/move-world.ts';
import { fallbackSettings } from './data/settings.ts';
import { SPLASH_KEY, SPLASH_TOKENS } from '../../engine/ui/frame/splash/stored.ts';
import { light } from '../../engine/ui/shine/light.ts';
import { resetTilt, tiltState } from '../../engine/ui/shine/tilt.ts';

/* The demo keeps a player's preferences in session storage (web/src/demo.ts): one test's must not be the next one's account's. */
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

/*
 * A glass screen loads on first use, inside the glass page that is already drawn (its menu bar and smoke). Until it lands the page
 * says it is loading: a reader is told, and nothing reads the empty page as the screen. First in this file, so the screen's chunk
 * has not been loaded by an earlier test.
 */
test('a glass screen that has not landed yet leaves its page marked busy', async () => {
  window.history.pushState(null, '', '/updates');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  const bare: string[] = [];
  const watch = new MutationObserver(() => {
    const menu = document.querySelector('nav[aria-label="Menu"]');
    if (menu && !document.querySelector('main h1') && !document.querySelector('[aria-busy="true"]')) bare.push(document.body.innerHTML.slice(0, 200));
  });
  watch.observe(document.body, { childList: true, subtree: true, attributes: true });
  render(<App api={fake} />);
  await screen.findByRole('heading', { level: 1, name: /Updates/u });
  watch.disconnect();
  expect(bare).toEqual([]);
});

test('the app runs on the demo world: the frame, the HUD with its character and orbs', async () => {
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  render(<App api={fake} />);
  const hud = await screen.findByRole('region', { name: 'Game HUD' });
  await waitFor(() => expect(within(hud).getByRole('combobox', { name: 'Swap mask' })).toBeInTheDocument());
  await waitFor(() => expect(within(hud).getByRole('img', { name: /^Wallet 2\.40 of 6 orbs, 0\.85 pending/ })).toBeInTheDocument());
  expect(screen.getByRole('banner')).toHaveTextContent('Divided World');
});

test('signing out puts the page back to the device\'s look', async () => {
  document.documentElement.removeAttribute('data-kb-mode');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  await fake.setPreferences({ theme: 'default', mode: 'dark' });
  render(<App api={fake} />);
  await waitFor(() => expect(document.documentElement.getAttribute('data-kb-mode')).toBe('dark'));
  await fake.signOut();
  await waitFor(() => expect(document.documentElement.hasAttribute('data-kb-mode')).toBe(false));
  expect(await within(await screen.findByRole('region', { name: 'Game HUD' })).findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
});

/*
 * A device shared by two players: the session changes under an open screen (another tab signed the
 * other in), and nothing the last account typed or was told stays on the screen for the next one.
 * Each signed-in screen starts afresh for the account signed in now.
 */
test('another account signing in starts the open screen afresh: the last account\'s draft is not left for the next', async () => {
  window.history.pushState(null, '', '/characters/new');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  render(<App api={fake} />);
  const field = await screen.findByRole('textbox', { name: /name/iu });
  await userEvent.click(field);
  await userEvent.paste('Zzyzx the Draft');
  expect(field).toHaveValue('Zzyzx the Draft');
  fake.signInAs(fake.seed.account('next'));
  await waitFor(() => expect(screen.getByRole('textbox', { name: /name/iu })).not.toHaveValue('Zzyzx the Draft'));
  expect(screen.queryByDisplayValue('Zzyzx the Draft')).toBeNull();
}, 15_000);

test('another account signing in starts the open screen afresh: the last account\'s flash is not left for the next', async () => {
  window.history.pushState(null, '', '/characters');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  const pipe = (await fake.myCharacters()).find((c) => c.name === 'Pipewrench')!;
  await fake.turn(pipe.id, instance.classes.find((c) => c.key !== pipe.class)!.key, 'silent', false, false);
  render(<App api={fake} />);
  await userEvent.click(await screen.findByRole('tab', { name: /^Pipewrench/u }));
  await userEvent.click(await screen.findByRole('button', { name: 'Withdraw Pipewrench\'s Turn' }));
  expect(await screen.findByText('Pipewrench\'s Turn is withdrawn.')).toBeInTheDocument();
  fake.signInAs(fake.seed.account('next'));
  /* The next account's roster loaded and settled: the flash is gone then, not only for a commit. */
  await screen.findByRole('heading', { level: 1, name: /^Your characters/u });
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByText('Pipewrench\'s Turn is withdrawn.')).toBeNull();
}, 15_000);

/*
 * What the player's provider holds is the account's it was read for: in the very commit the account
 * becomes known, or changes, nothing read for another account (or for none) shows, so a signed-in
 * load never flashes the empty roster (the next player never seeing the last one's HUD is held in
 * engine/ui/player.test.tsx, where every commit is read).
 */
function watchText(text: RegExp): { seen: () => boolean; stop: () => void } {
  /*
   * Every commit's words, including the ones a later commit took back: a node added and removed
   * again is in its records' removed nodes with its words, and changed words keep their old value,
   * so a commit that showed the words for a moment is seen even when the test's act() ran the next
   * commit before the observer was told.
   */
  let seen = false;
  const has = (t: string | null | undefined) => { if (t && text.test(t)) seen = true; };
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => has(n.textContent));
      r.removedNodes.forEach((n) => has(n.textContent));
      has(r.oldValue);
      if (r.type === 'characterData') has(r.target.textContent);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
  return { seen: () => { has(document.body.textContent); observer.takeRecords().forEach((r) => { r.addedNodes.forEach((n) => has(n.textContent)); r.removedNodes.forEach((n) => has(n.textContent)); has(r.oldValue); }); return seen; }, stop: () => observer.disconnect() };
}

for (const path of ['/characters', '/characters/edit']) {
  test(`a signed-in load of ${path} never shows "You have no characters yet"`, async () => {
    window.history.pushState(null, '', path);
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    const empty = watchText(/You have no characters yet/u);
    render(<App api={fake} />);
    await screen.findByRole('heading', { level: 1, name: path === '/characters' ? /^Your characters/u : /^Edit /u });
    await new Promise((r) => setTimeout(r, 50));
    empty.stop();
    expect(empty.seen()).toBe(false);
  });
}

test('a signed-in load of /characters is one myCharactersPage, and the screen reads no settlement of its own', async () => {
  window.history.pushState(null, '', '/characters');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  const asked = vi.spyOn(fake, 'myCharactersPage');
  const settlement = vi.spyOn(fake, 'nextSettlementAt');
  render(<App api={fake} />);
  await screen.findByRole('heading', { level: 1, name: /^Your characters/u });
  await waitFor(() => expect(asked).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 50));
  expect(asked).toHaveBeenCalledTimes(1);
  expect(settlement).not.toHaveBeenCalled();
});

test('a signed-in page load mounts its screen once: each of its reads is asked once, not again when the session becomes known', async () => {
  window.history.pushState(null, '', '/standings');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  const asked = vi.spyOn(fake, 'seasonPage');
  render(<App api={fake} />);
  await screen.findByRole('heading', { level: 1 });
  await waitFor(() => expect(asked).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 50));
  expect(asked).toHaveBeenCalledTimes(1);
});

test('another account signing in takes the last account\'s look off the page, and keeps the device\'s if its own cannot be read', async () => {
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  await fake.setPreferences({ textSize: 200, contrast: 'high', effects: 'bright' });
  render(<App api={fake} />);
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-kb-text-size', '200'));
  expect(document.documentElement).toHaveAttribute('data-kb-effects', 'bright');
  fake.preferences = () => Promise.reject(new Error('no answer came back'));
  fake.signInAs(fake.seed.account('next'));
  await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-kb-text-size'));
  expect(document.documentElement).not.toHaveAttribute('data-kb-contrast');
  expect(document.documentElement).not.toHaveAttribute('data-kb-effects');
}, 15_000);

test('the instance\'s glass is on the page: its standard key on the root, and its fonts in the font set', async () => {
  /* jsdom has no font set and no FontFace; the browser's are stood in for, as far as the app reaches. */
  const fonts = new Set<{ family: string }>();
  Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
  vi.stubGlobal('FontFace', class { constructor(readonly family: string) {} });
  try {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' });
    expect(document.documentElement.getAttribute('data-kb-glass-key')).toBe('standard');
    expect(document.documentElement.style.getPropertyValue('--kb-glass-ground')).toBe('#07050d');
    expect([...fonts].map((f) => f.family)).toContain('Anton');
  } finally {
    vi.unstubAllGlobals();
    delete (document as { fonts?: unknown }).fonts;
  }
});

/* Each glass route and what only its own screen shows, so the wrapped content is that screen's, unchanged. */
const OWN: readonly [string, () => HTMLElement][] = [
  ['/characters', () => screen.getByRole('heading', { level: 1, name: /^Your characters \(/ })],
  ['/characters/new', () => screen.getByRole('button', { name: 'Make the character' })],
  ['/characters/edit', () => screen.getByRole('heading', { level: 1, name: /^Edit / })],
  ['/settings', () => screen.getByRole('radiogroup', { name: 'Smoke' })],
  ['/season', () => screen.getByRole('heading', { level: 1, name: /^Season/u })],
  ['/log', () => screen.getByRole('heading', { level: 1, name: 'My log' })],
];

for (const [path, own] of OWN) {
  test(`${path} is a glass page: the menu bar and no banner or HUD, its own screen's content inside`, async () => {
    window.history.pushState(null, '', path);
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    render(<App api={fake} />);
    expect(await screen.findByRole('navigation', { name: 'Menu' })).toBeInTheDocument();
    /* A screen may swap its loading content for its own; what holds is that its own is there, in main. */
    await waitFor(() => expect(within(screen.getByRole('main')).getByText((_, el) => el === own())).toBeInTheDocument());
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Game HUD' })).toBeNull();
  });
}

/* The glass build's Tasks 2.2 and 2.4 restyle the characters pages and Settings: drawn on the glass, with no board panel. */
for (const path of ['/characters', '/characters/new', '/characters/edit', '/settings'] as const) {
  test(`${path} is drawn on the glass, with no board panel`, async () => {
    window.history.pushState(null, '', path);
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    render(<App api={fake} />);
    await screen.findByRole('navigation', { name: 'Menu' });
    expect(document.querySelector('.kb-glass-content-panel')).toBeNull();
  });
}

/* The bar's tabs come once the session is read, which a page drawn signed out (Season) can beat, so a test that reads a tab finds it. */
test('/pound is the Pound\'s page on the glass', async () => {
  window.history.pushState(null, '', '/pound');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 1, name: 'The Pound' })).toBeInTheDocument();
});

test('/season is drawn on the glass with no board panel, and its menu bar tab is the current page', async () => {
  window.history.pushState(null, '', '/season');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  render(<App api={fake} />);
  const bar = await screen.findByRole('navigation', { name: 'Menu' });
  await screen.findByRole('heading', { level: 1, name: /^Season/u });
  expect(screen.getByRole('main').querySelector('.kb-glass-content-panel')).toBeNull();
  expect(screen.getByRole('main').closest('[data-kb-surface]')).toHaveAttribute('data-kb-surface', 'rankings');
  expect(await within(bar).findByRole('link', { name: 'Season' })).toHaveAttribute('aria-current', 'page');
});

/* The old addresses open the season page's Rankings tab in their place (the alerts design, section 7); a page asked for goes with them. */
for (const [from, to] of [['/rankings', '/season?tab=rankings'], ['/standings', '/season?tab=rankings'], ['/rankings?page=2', '/season?tab=rankings&page=2'], ['/standings?page=3', '/season?tab=rankings&page=3']] as const) {
  test(`${from} goes to ${to}, on the glass, and Back does not return to it`, async () => {
    window.history.pushState(null, '', from);
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    render(<App api={fake} />);
    const bar = await screen.findByRole('navigation', { name: 'Menu' });
    await screen.findByRole('heading', { level: 1, name: /^Season/u });
    await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe(to));
    expect(screen.getByRole('tab', { name: 'Rankings' })).toHaveAttribute('aria-selected', 'true');
    expect(await within(bar).findByRole('link', { name: 'Season' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('banner')).toBeNull();
  });
}

test('/log stands on the log\'s smoke, and its menu bar tab is the current page', async () => {
  window.history.pushState(null, '', '/log');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  render(<App api={fake} />);
  const bar = await screen.findByRole('navigation', { name: 'Menu' });
  await screen.findByRole('heading', { level: 1, name: 'My log' });
  expect(screen.getByRole('main').closest('[data-kb-surface]')).toHaveAttribute('data-kb-surface', 'log');
  expect(await within(bar).findByRole('link', { name: 'My log' })).toHaveAttribute('aria-current', 'page');
});

/** A demo world with a settlement of the player's own just made, as a board load after it meets it. */
async function settledWorld() {
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  const [mine] = await fake.myCharacters();
  fake.seed.settle({ at: fake.clock.now(), turns: false, ledger: [{ character: mine!.id, reason: 'heel.drewHeat', amount: 20 }] });
  return fake;
}

test('the first load of a board page after a settlement opens its summary, a glass page with no menu bar, once', async () => {
  const fake = await settledWorld();
  const view = render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 1, name: 'While you were away' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/log/settlement');
  expect(screen.getByRole('main').closest('[data-kb-surface]')).toHaveAttribute('data-kb-surface', 'settlement');
  expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Game HUD' })).toBeNull();
  view.unmount();
  /* A new page load, on the same backend's data: only the device's mark keeps it from opening again. */
  startLoad();
  window.history.pushState(null, '', '/');
  render(<App api={fake} />);
  await screen.findByRole('region', { name: 'Game HUD' });
  await new Promise((r) => setTimeout(r, 30));
  expect(window.location.pathname).toBe('/');
});

test('a load of a glass page after a settlement is not taken over by the summary, nor is a move to the board after it', async () => {
  window.history.pushState(null, '', '/settings');
  const fake = await settledWorld();
  render(<App api={fake} />);
  await screen.findByRole('radiogroup', { name: 'Smoke' });
  await new Promise((r) => setTimeout(r, 30));
  expect(window.location.pathname).toBe('/settings');
  /* Back to the board, in the same load: the summary is the first load's, and this load's was a glass page. */
  await userEvent.click(screen.getByRole('link', { name: 'Back to the board' }));
  await screen.findByRole('region', { name: 'Game HUD' });
  await new Promise((r) => setTimeout(r, 30));
  expect(window.location.pathname).toBe('/');
});

for (const path of ['/sign-in', '/register']) {
  test(`${path}, signed out, is a glass page with Back to the board alone`, async () => {
    window.history.pushState(null, '', path);
    const fake = createFake({ instance, settings: fallbackSettings });
    render(<App api={fake} />);
    const bar = await screen.findByRole('navigation', { name: 'Menu' });
    await waitFor(() => expect(within(bar).getAllByRole('link').map((a) => a.textContent)).toEqual(['Back to the board']));
    expect(screen.queryByRole('banner')).toBeNull();
  });
}

test('/contact, signed out, is a glass page on the settings smoke that shows the admins\' links', async () => {
  window.history.pushState(null, '', '/contact');
  const fake = createFake({ instance, settings: fallbackSettings });
  fake.seed.contact([{ label: 'Email', href: 'admin@example.test' }]);
  render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Reach a person' })).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'admin@example.test' })).toHaveAttribute('href', 'mailto:admin@example.test');
  expect(screen.queryByRole('banner')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Game HUD' })).toBeNull();
  expect(document.querySelector('.kb-glass-content-panel')).toBeNull();
  await userEvent.click(within(await screen.findByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
  expect(window.location.pathname).toBe('/');
});

test('/conduct, signed out, is a glass page on the settings smoke that lists the instance\'s sections', async () => {
  window.history.pushState(null, '', '/conduct');
  const fake = createFake({ instance, settings: fallbackSettings });
  render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Code of conduct' })).toBeInTheDocument();
  expect(document.getElementById('person')).not.toBeNull();
  expect(screen.queryByRole('banner')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Game HUD' })).toBeNull();
  expect(document.querySelector('.kb-glass-content-panel')).toBeNull();
  await userEvent.click(within(await screen.findByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
  expect(window.location.pathname).toBe('/');
});

test('/license, signed out, is a glass page on the settings smoke that shows the engine\'s notice and the instance\'s terms', async () => {
  window.history.pushState(null, '', '/license');
  const fake = createFake({ instance, settings: fallbackSettings });
  render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 1, name: 'License & credits' })).toBeInTheDocument();
  expect(document.getElementById('kayfabb')).not.toBeNull();
  expect(screen.queryByRole('banner')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Game HUD' })).toBeNull();
  expect(document.querySelector('.kb-glass-content-panel')).toBeNull();
  await userEvent.click(within(await screen.findByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
  expect(window.location.pathname).toBe('/');
});

test('/invites opens Settings › Account, where invites now live, and keeps the address working', async () => {
  window.history.pushState(null, '', '/invites');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 2, name: 'Account' })).toBeInTheDocument();
  expect(window.location.pathname + window.location.search).toBe('/settings?section=account');
  expect(await screen.findByRole('button', { name: 'Make an invite' })).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
});

test('the restyled account screens draw on the glass itself, with no board panel', async () => {
  for (const path of ['/settings', '/sign-in', '/register']) {
    window.history.pushState(null, '', path);
    const fake = createFake({ instance, settings: fallbackSettings });
    if (path === '/settings') seedDemo(fake);
    const view = render(<App api={fake} />);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(document.querySelector('.kb-glass-content-panel'), path).toBeNull();
    view.unmount();
  }
});

test('the account\'s glass preferences are applied as the app loads them: smoke, the high key and the text size', async () => {
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  await fake.setPreferences({ smoke: 'off', contrast: 'high', textSize: 200 });
  render(<App api={fake} />);
  const root = document.documentElement;
  await waitFor(() => expect(root).toHaveAttribute('data-kb-glass-key', 'high'));
  expect(root).toHaveAttribute('data-kb-smoke-level', 'off');
  expect(root).toHaveAttribute('data-kb-contrast', 'high');
  expect(root).toHaveAttribute('data-kb-text-size', '200');
  expect(root.style.getPropertyValue('--kb-glass-text')).toBe(instanceUi.glass.keys.high['--kb-glass-text']!.value);
  /* The Game HUD's own smoke follows the preference: none drawn. */
  const hud = await screen.findByRole('region', { name: 'Game HUD' });
  await waitFor(() => expect(hud.querySelector('[data-kb-smoke]')).toBeNull());
  await fake.signOut();
  await waitFor(() => expect(root).toHaveAttribute('data-kb-glass-key', 'standard'));
  expect(root).not.toHaveAttribute('data-kb-text-size');
});

test('the account\'s tilt choice reaches the light wherever the app is, and goes when the account does', async () => {
  vi.stubGlobal('DeviceOrientationEvent', function DeviceOrientationEvent() {});
  resetTilt();
  try {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ tilt: 'on' });
    expect(tiltState()).toBe('off');
    render(<App api={fake} />);
    await waitFor(() => expect(tiltState()).toBe('on'));
    expect(light.input().tilt).toBe(true);
    await fake.signOut();
    await waitFor(() => expect(tiltState()).toBe('off'));
    expect(light.input().tilt).toBe(false);
  } finally { vi.unstubAllGlobals(); resetTilt(); }
});

/* A glass page has no frame and so no tips provider, whose own read of the preferences would hand the tilt over on the board's pages: here the
 * app's own appearance is what hands it over, from boot when the page loaded with boot. */
test('the account\'s tilt choice reaches the light on a glass page, from boot', async () => {
  vi.stubGlobal('DeviceOrientationEvent', function DeviceOrientationEvent() {});
  resetTilt();
  try {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ tilt: 'on' });
    const boot = vi.spyOn(fake, 'boot');
    window.history.pushState(null, '', '/log');
    render(<App api={fake} />);
    await waitFor(() => expect(boot).toHaveBeenCalled());
    await waitFor(() => expect(tiltState()).toBe('on'));
    expect(light.input().tilt).toBe(true);
  } finally { vi.unstubAllGlobals(); resetTilt(); }
});

/*
 * A page drawn with no menu bar has no bar's Back, and a touch screen has no Esc: every state of every such page carries
 * Back to the board itself (#90). The set is read from the app, so a page added to it is held here too.
 */
const STATES: readonly [string, (fake: ReturnType<typeof createFake>) => void][] = [
  ['loading', (fake) => { seedDemo(fake); vi.spyOn(fake, 'logPage').mockReturnValue(new Promise(() => {})); }],
  ['failed', (fake) => { seedDemo(fake); vi.spyOn(fake, 'logPage').mockRejectedValue(new Error('down')); }],
  ['empty', (fake) => { const me = fake.seed.account('me'); fake.seed.character(me, 'Pipewrench', 'heel'); fake.signInAs(me); }],
  ['signed out', () => {}],
];

for (const path of NO_MENU) {
  for (const [state, make] of STATES) {
    test(`${path}, ${state}, has Back to the board`, async () => {
      window.history.pushState(null, '', path);
      const fake = createFake({ instance, settings: fallbackSettings });
      make(fake);
      /* The router lets a load that never answers go for 20 seconds, then draws the glass's error screen ("Error") with its Back to the board;
         a load that fails draws it at once. The ready, empty and signed-out pages carry the link themselves. */
      if (state === 'loading') vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
      try {
        render(<App api={fake} />);
        await screen.findByRole('main');
        if (state === 'loading') {
          await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull());
          await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
        }
        if (state === 'loading' || state === 'failed') {
          await screen.findByRole('heading', { name: 'Error' });
          expect(await screen.findByRole('button', { name: 'Back to the board' })).toBeInTheDocument();
        } else {
          await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
          const back = await screen.findByRole('link', { name: 'Back to the board' });
          expect(back.closest('[aria-busy="true"]')).toBeNull();
          expect(back).toHaveAttribute('href', '/');
        }
      } finally { vi.useRealTimers(); }
      expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
    }, 15_000);
  }
}

test('the admin queue is a glass page at /admin/queue, with the ADMIN tab on the menu, for an admin', async () => {
  window.history.pushState(null, '', '/admin/queue');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedMoves(fake, instance, { signIn: 'admin' });
  render(<App api={fake} />);
  expect(await screen.findByRole('heading', { level: 1, name: 'The System\'s moves' })).toBeInTheDocument();
  expect(await within(screen.getByRole('navigation', { name: 'Menu' })).findByRole('link', { name: 'Admin' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('region', { name: /^Waiting to land/u })).toBeInTheDocument();
});

test('a player has no ADMIN tab and is told the queue is for admins', async () => {
  window.history.pushState(null, '', '/admin/queue');
  const fake = createFake({ instance, settings: fallbackSettings });
  seedMoves(fake, instance, { signIn: 'player' });
  render(<App api={fake} />);
  expect(await screen.findByText('The admin queue is for admins.')).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Menu' })).queryByRole('link', { name: 'Admin' })).toBeNull();
});

/*
 * The welcome (the onboarding plan's Task 7): the session listener sends a signed-in account with no welcomedAt, with a character or
 * without, to /welcome from a board page, once; the sign-in pages and the glass pages are let through.
 */
describe('the welcome', () => {
  type Fake = ReturnType<typeof createFake>;
  /**
   * Count the reads `SendToWelcome` makes (and the player's own, which come first) as they settle, so a test waits for the answer it is
   * about and then looks at the page, instead of waiting a while and finding nothing. `hold` makes one read wait to be released.
   */
  function watchReads(fake: Fake, how: { readonly characters?: (call: number, real: () => ReturnType<Fake['myCharacters']>) => ReturnType<Fake['myCharacters']>; readonly preferences?: (call: number, real: () => ReturnType<Fake['preferences']>) => ReturnType<Fake['preferences']> } = {}) {
    const seen = { characters: 0, preferences: 0, settledCharacters: 0, settledPreferences: 0 };
    const realCharacters = fake.myCharacters.bind(fake);
    const realPreferences = fake.preferences.bind(fake);
    vi.spyOn(fake, 'myCharacters').mockImplementation(async () => {
      const call = ++seen.characters;
      try { return await (how.characters ? how.characters(call, realCharacters) : realCharacters()); } finally { seen.settledCharacters += 1; }
    });
    vi.spyOn(fake, 'preferences').mockImplementation(async () => {
      const call = ++seen.preferences;
      try { return await (how.preferences ? how.preferences(call, realPreferences) : realPreferences()); } finally { seen.settledPreferences += 1; }
    });
    return seen;
  }
  /** Let what the settled reads set going run to its end: every microtask, then a render. */
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const move = (path: string) => act(() => { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')); });

  /** An account the invite opened just now, on a board page: the state `openAccount` leaves. */
  async function newAccount() {
    const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'invite' } });
    fake.signInAs(fake.seed.account('host'));
    const invite = await fake.createInvite();
    if (!invite.ok) throw new Error('the host could not invite');
    fake.signInAs(null);
    fake.seed.login('new@example.test');
    await fake.verifyCode('new@example.test', '123456');
    window.history.pushState(null, '', '/');
    return { fake, code: invite.value.code };
  }

  test('a new account lands on /welcome after openAccount, and the page marks the welcome seen', async () => {
    const { fake, code } = await newAccount();
    render(<App api={fake} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'You are signed in, with no account yet' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    await fake.openAccount(code);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/welcome');
    expect(screen.getByRole('heading', { level: 2, name: 'Hi, I\'m Gabe.' })).toBeInTheDocument();
    await waitFor(async () => expect((await fake.preferences()).welcomedAt).not.toBeNull());
  });

  test('changing motion there changes the account\'s preferences, and the button opens New character', async () => {
    const { fake, code } = await newAccount();
    render(<App api={fake} />);
    await screen.findByRole('heading', { level: 2, name: 'You are signed in, with no account yet' });
    await fake.openAccount(code);
    const before = await screen.findByRole('region', { name: 'Before you start' });
    /* The radio's face takes the press, as a pointer reaches it (the radio itself is under the face). */
    await userEvent.click((await within(await within(before).findByRole('radiogroup', { name: 'Motion' })).findByRole('radio', { name: 'Off' })).closest('label')!);
    await waitFor(async () => expect((await fake.preferences()).motion).toBe('reduce'));
    await userEvent.click(screen.getByRole('link', { name: 'Make your first character' }));
    expect(await screen.findByRole('textbox', { name: /name/iu })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/characters/new');
  });

  test('a second visit to the board goes nowhere: the welcome shows once', async () => {
    const { fake, code } = await newAccount();
    render(<App api={fake} />);
    await screen.findByRole('heading', { level: 2, name: 'You are signed in, with no account yet' });
    await fake.openAccount(code);
    await screen.findByRole('heading', { level: 1, name: 'Welcome' });
    await waitFor(async () => expect((await fake.preferences()).welcomedAt).not.toBeNull());
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
    await screen.findByRole('region', { name: 'Game HUD' });
    expect(window.location.pathname).not.toBe('/welcome');
    /* It has decided for this account; going to another board page asks nothing and sends nobody. */
    const asked = vi.spyOn(fake, 'preferences');
    /* At / the logo is text (Frame.tsx), so the move is a board's link in the boards bar. */
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await waitFor(() => expect(within(nav).getAllByRole('link').some((a) => a.getAttribute('href')?.startsWith('/b/'))).toBe(true));
    await userEvent.click(within(nav).getAllByRole('link').find((a) => a.getAttribute('href')?.startsWith('/b/'))!);
    await waitFor(() => expect(window.location.pathname).toMatch(/^\/b\//));
    await screen.findByRole('region', { name: 'Game HUD' });
    await flush();
    expect(asked).not.toHaveBeenCalled();
    expect(window.location.pathname).not.toBe('/welcome');
  });

  test('a load of the board by an account that has seen the welcome and has no character goes nowhere, and asks for nothing but boot', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('seen'));
    await fake.seeWelcome();
    const seen = watchReads(fake);
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' });
    await flush();
    expect(window.location.pathname).toBe('/');
    /* The sender decides from boot's preferences and roster: it reads neither again. */
    expect(seen.characters).toBe(0);
    expect(seen.preferences).toBe(0);
  });

  test('a boot that fails sends nobody: the page cannot be displayed, with the way to try again', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('unread'));
    vi.spyOn(fake, 'boot').mockRejectedValue(new Error('down'));
    render(<App api={fake} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'The page cannot be displayed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await flush();
    expect(window.location.pathname).toBe('/');
    expect(screen.queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull();
  });

  test('a boot that could not be sent says it was never sent when the device is offline', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('unread'));
    vi.spyOn(fake, 'boot').mockRejectedValue(new ReadFailure('offline'));
    render(<App api={fake} />);
    expect(await screen.findByText(/You are not connected/u)).toBeInTheDocument();
  });

  test('an account with a character from before (seed.character) has seen the welcome: it is not sent, and nothing is read for it', async () => {
    for (const options of [{}, { debuted: false }, { retired: true }]) {
      cleanup();
      window.history.pushState(null, '', '/');
      const fake = createFake({ instance, settings: fallbackSettings });
      const me = fake.seed.account('veteran');
      fake.seed.character(me, 'Old Hand', 'heel', options);
      fake.signInAs(me);
      const seen = watchReads(fake);
      render(<App api={fake} />);
      await screen.findByRole('region', { name: 'Game HUD' });
      await flush();
      expect(seen.characters).toBe(0);
      expect(window.location.pathname).toBe('/');
    }
  });

  test('a new account with a character it made is sent too, from boot alone', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('applied'));
    expect((await fake.createCharacter('Gloomba', 'heel')).ok).toBe(true);
    const seen = watchReads(fake);
    render(<App api={fake} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/welcome');
    expect(seen.characters).toBe(0);
  });

  test('a sign-in on the page, before boot is read again, reads the preferences itself; an answer that arrives after the player opened Settings does not pull them away from it', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    const quick = fake.seed.account('quick');
    /* The page loads signed out (boot is not asked), then the account signs in; boot cannot be read, so the sender reads the preferences itself. */
    vi.spyOn(fake, 'boot').mockRejectedValue(new Error('down'));
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => { release = r; });
    const seen = watchReads(fake, { preferences: async (_, real) => { await held; return real(); } });
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' });
    const before = seen.preferences;
    act(() => { fake.signInAs(quick); });
    await waitFor(() => expect(seen.preferences).toBeGreaterThan(before));
    await move('/settings');
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    release();
    await waitFor(() => expect(seen.settledPreferences).toBe(seen.preferences));
    await flush();
    expect(window.location.pathname).toBe('/settings');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });

  test('that read, answered while the player is still on a board page, sends them', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    const quick = fake.seed.account('quick');
    vi.spyOn(fake, 'boot').mockRejectedValue(new Error('down'));
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' });
    act(() => { fake.signInAs(quick); });
    await waitFor(() => expect(window.location.pathname).toBe('/welcome'));
  });

  test('a glass page is let through: an account with no character that opens Settings first is not sent, and is sent from the board after', async () => {
    window.history.pushState(null, '', '/settings');
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('settings-first'));
    render(<App api={fake} />);
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    await flush();
    expect(window.location.pathname).toBe('/settings');
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/welcome');
  });

  test('the welcome page has the menu, so every tab is a way out', async () => {
    window.history.pushState(null, '', '/welcome');
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('tabs'));
    render(<App api={fake} />);
    const menu = await screen.findByRole('navigation', { name: 'Menu' });
    expect(within(menu).getByRole('link', { name: 'Back to the board' })).toBeInTheDocument();
    const { copy } = instanceUi;
    /* The tabs are the menu's one list (engine/ui/glass/menu.ts), not a second copy of it. */
    const tabs = menuEntries({ market: copy.marketName, vending: copy.shopName, trading: copy.tradingPostName }, false).map((e) => e.label);
    expect(tabs.length).toBeGreaterThan(1);
    for (const tab of tabs) expect(await within(menu).findByRole('link', { name: new RegExp(`^${tab}`, 'iu') })).toBeInTheDocument();
  });
});

/*
 * The first page draws once (the forum-load plan, Task 12): the banner's links, the HUD and the screen arrive together, from one `boot`
 * and one `estimate`, with none of the reads the frame and the HUD made one by one.
 */
describe('the first load draws once, from boot', () => {
  /* What the first load of a thread may ask, and how many times; every method not named here is held to zero. */
  const ASKED: Readonly<Record<string, number>> = {
    boot: 1,
    estimate: 1,
    /* The thread draws from its document (Task 13): one read, started with boot and not after it, and the catch-up's one read of the drawn page again once its channels are joined: the only read the thread makes of its own. */
    threadPage: 2,
  };
  const HELD_TO_ZERO = ['boards', 'myCharacters', 'wallet', 'myCards', 'alertsUnread', 'nextSettlementAt', 'lastSettledAt', 'log', 'preferences', 'characters', 'acts', 'reading', 'board', 'tallies', 'myReactions', 'postPlays', 'effectsAbove', 'following', 'characterStats', 'standingAmounts', 'classReveals', 'turnsAnnounced', 'thread'] as const;

  test('/t/<id> asks boot and the estimate once and none of the frame\'s own reads, and the banner and HUD are in the first render after aria-busy clears', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    const demo = seedDemo(fake);
    window.history.pushState(null, '', `/t/${demo.thread}`);
    const firstPost = String((await fake.acts(demo.thread, 1, 1))[0]!.currentPayload.body).replace(/\[[^\]]*\]/gu, '').slice(0, 20);
    const names = [...Object.keys(ASKED), ...HELD_TO_ZERO];
    const counted = new Map<string, number>();
    for (const name of new Set(names)) {
      const real = (fake as unknown as Record<string, (...a: unknown[]) => unknown>)[name]!.bind(fake);
      (fake as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { counted.set(name, (counted.get(name) ?? 0) + 1); return real(...a); };
    }
    /* The first commit in which the page's main is no longer busy: what stands in the frame at that moment. */
    let first: { banner: string; hud: string; main: string } | null = null;
    const look = () => {
      if (first) return;
      const main = document.querySelector('main');
      if (!main || main.getAttribute('aria-busy') === 'true') return;
      first = { banner: document.querySelector('nav[aria-label="Main"]')?.textContent ?? '', hud: document.querySelector('[aria-label="Game HUD"]')?.textContent ?? '', main: main.textContent ?? '' };
    };
    const observer = new MutationObserver(look);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' });
    await new Promise((r) => setTimeout(r, 700));
    observer.disconnect();
    for (const name of new Set(names)) expect({ name, n: counted.get(name) ?? 0 }).toEqual({ name, n: ASKED[name] ?? 0 });
    expect(first).not.toBeNull();
    expect(first!.banner).toContain('General');
    expect(first!.hud).toContain('Pipewrench');
    /* The first post is in the same first render: the thread drew from its document. */
    expect(first!.main).toContain(firstPost);
  });

  test('a switch of account after the first load reads boot again, so the HUD never shows the last account\'s mask', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    const one = fake.seed.account('one');
    fake.seed.character(one, 'First Mask', 'heel');
    const two = fake.seed.account('two');
    fake.seed.character(two, 'Second Mask', 'face');
    fake.signInAs(one);
    const booted = vi.spyOn(fake, 'boot');
    render(<App api={fake} />);
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(hud).toHaveTextContent('First Mask'));
    expect(booted).toHaveBeenCalledTimes(1);
    act(() => { fake.signInAs(two); });
    await waitFor(() => expect(screen.getByRole('region', { name: 'Game HUD' })).toHaveTextContent('Second Mask'));
    expect(screen.getByRole('region', { name: 'Game HUD' })).not.toHaveTextContent('First Mask');
    expect(booted).toHaveBeenCalledTimes(2);
  });
});

/*
 * The first load's rows are an account's own (the forum-load plan, Task 12 review): a sign-out forgets them, so signing in again as the same
 * account reads them afresh; a failed boot can be tried again; an estimate that was late still reaches the HUD.
 */
describe('after the first load', () => {
  test('signing out and in again as the same account reads boot, the wallet and the estimate afresh', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    const demo = seedDemo(fake);
    const booted = vi.spyOn(fake, 'boot');
    const wallet = vi.spyOn(fake, 'wallet');
    const estimate = vi.spyOn(fake, 'estimate');
    render(<App api={fake} />);
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(hud).toHaveTextContent('Pipewrench'));
    expect([booted.mock.calls.length, wallet.mock.calls.length, estimate.mock.calls.length]).toEqual([1, 0, 1]);
    act(() => { fake.signInAs(null); });
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Game HUD' })).getByRole('link', { name: 'Sign in' })).toBeInTheDocument());
    act(() => { fake.signInAs(demo.me); });
    await waitFor(() => expect(screen.getByRole('region', { name: 'Game HUD' })).toHaveTextContent('Pipewrench'));
    await waitFor(() => expect(booted).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(estimate).toHaveBeenCalledTimes(2));
    /* A sign-in's wallet comes with its boot (the one-move-in plan, Task 2), so it is not read beside it. */
    expect(wallet).not.toHaveBeenCalled();
  });

  test('Try again after a failed boot reads boot again and draws the page', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    const booted = vi.spyOn(fake, 'boot').mockRejectedValueOnce(new Error('down'));
    render(<App api={fake} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Game HUD' })).toHaveTextContent('Pipewrench');
    expect(booted).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  test('an estimate that lands after the wait reaches the HUD', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    const real = fake.estimate.bind(fake);
    vi.spyOn(fake, 'estimate').mockImplementation(() => new Promise((done) => { setTimeout(() => done(real()), ESTIMATE_WAIT_MS + 400); }));
    render(<App api={fake} />);
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    /* The page drew without it... */
    expect(within(hud).queryByRole('img', { name: /0\.85 pending/u })).toBeNull();
    /* ...and it fills in when it lands. */
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Game HUD' })).getByRole('img', { name: /0\.85 pending/u })).toBeInTheDocument(), { timeout: 3000 });
  });
});

/*
 * The crossing between the board and the glass (the glass polish plan, Task 13). Motion runs in jsdom on its own clock (requestAnimationFrame), so
 * an exit really takes the feel's time: the tests look right after the move, while the exit is held, and then wait for it to end. Which motion
 * the app is in is the account's setting, set before the first render (the root's mark alone is reset by Appearance to the device's).
 */
describe('the crossing', () => {
  const open = async (motion: 'full' | 'reduce' | 'snappy') => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ motion });
    render(<App api={fake} />);
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-motion')).toBe(motion === 'reduce' ? 'reduce' : 'full'));
    return { hud, menu: await within(hud).findByRole('button', { name: /Menu/u }) };
  };
  const worlds = () => Array.from(document.querySelectorAll<HTMLElement>('.kb-world'));
  const kinds = () => worlds().map((w) => w.dataset.kbWorld);
  /*
   * The crossing is a spring in time, so these tests drive Motion's clock themselves: with `useManualTiming` Motion's own frames carry no time, and
   * the crossing moves only when `play` hands it frames of 16ms. A read made between presses then sees the crossing where the test left it, however
   * slow the run (the mutation job's first, unmutated pass was slow enough that the glass had opened or gone before such reads). The board's stall
   * limit (App.tsx) is the window's clock, and it let the board go before Back in that same slow run, so here it is a minute (`holdBoardFor`), out
   * of any test's way; the stall's own tests set it short, or leave it at its own.
   */
  const clock = { t: 0 };
  beforeEach(() => {
    MotionGlobalConfig.useManualTiming = true;
    clock.t = Math.max(frameData.timestamp, performance.now()) + 1000;
    processFrame(clock.t);
    holdBoardFor(60_000);
  });
  afterEach(() => { MotionGlobalConfig.useManualTiming = false; holdBoardFor(undefined); });
  /** Frames of 16ms until `done` holds, for at most `ms` of the crossing's time; whether it held is for the test to say. */
  const play = async (done: () => boolean, ms = 3000) => {
    for (let i = 0; i * 16 < ms && !done(); i++) await act(async () => { processFrame((clock.t += 16)); });
  };
  /* The menu's screen is a chunk whose first import is slower than one press; it is loaded once here, before any test of the crossing runs (alone or
   * among the rest, as a mutation run picks them), so the menu is open when its press resolves. */
  beforeAll(async () => {
    const { menu } = await open('reduce');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    cleanup();
  });

  test('at full motion the board is held while the glass opens, inert and hidden from the first frame, and only the glass has a main to reach', async () => {
    const { menu } = await open('full');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    /* Two worlds are in the page, so this is not the single-world case. */
    expect(kinds()).toEqual(['board', 'glass']);
    const [board, glass] = worlds();
    expect(board).toHaveAttribute('inert');
    expect(board).toHaveAttribute('aria-hidden', 'true');
    expect(glass).not.toHaveAttribute('inert');
    expect(document.querySelectorAll('main')).toHaveLength(2);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toBe(glass!.querySelector('main'));
    /* The board leaves when its hold ends, and the glass is alone. */
    await play(() => kinds().length === 1);
    expect(kinds()).toEqual(['glass']);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  /* A glass whose enter never ends (a tab in the background pauses animation frames) lets the board go at the stall limit; here no frame is played. */
  test('a board held under a glass that never finishes opening is let go at the stall limit', async () => {
    holdBoardFor(50);
    const { menu } = await open('full');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    /* Well under the stall limit's own 2s, so the test's 50ms is the one that let it go. */
    await waitFor(() => expect(kinds()).toEqual(['glass']), { timeout: BOARD_HOLD_LIMIT_MS / 2 });
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  /* Unset, the stall limit is its own: the board's hold asks the window for a timer of 2s and no other length. */
  test('the stall limit is 2s unless a test sets another', async () => {
    holdBoardFor(undefined);
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const { menu } = await open('full');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    const asked = timers.mock.calls.map(([, ms]) => ms);
    timers.mockRestore();
    expect(BOARD_HOLD_LIMIT_MS).toBe(2000);
    expect(asked).toContain(BOARD_HOLD_LIMIT_MS);
  });

  test('Back mid-crossing brings the board back, present again and not remounted', async () => {
    const { menu } = await open('full');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    await play(() => false, 64);
    expect(kinds(), 'Back is pressed mid-crossing').toEqual(['board', 'glass']);
    const board = worlds()[0]!;
    const page = board.querySelector('main');
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
    /* At once the glass is the one that is held: hidden and inert, and the board it came from is present. */
    expect(screen.queryByRole('navigation', { name: 'Menu' })).toBeNull();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(board).not.toHaveAttribute('inert');
    await play(() => kinds().length === 1);
    expect(kinds()).toEqual(['board']);
    expect(worlds()[0]).toBe(board);
    expect(board).not.toHaveAttribute('inert');
    expect(board.querySelector('main')).toBe(page);
  });

  test('at Snappy the board is held until the glass has opened, then goes, and the glass is never held', async () => {
    const { menu } = await open('snappy');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    expect(kinds()).toEqual(['board', 'glass']);
    expect(worlds()[1]).not.toHaveAttribute('inert');
    await play(() => kinds().length === 1, 4000);
    expect(kinds()).toEqual(['glass']);
  });

  test('once the crossing has settled, the glass world and its screen carry no filter, transform or clip-path', async () => {
    const { menu } = await open('full');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    await play(() => kinds().length === 1);
    expect(kinds()).toEqual(['glass']);
    const glass = worlds()[0]!;
    const content = glass.querySelector<HTMLElement>('.kb-glass-screen')!;
    const settled = () => [glass, content].every((el) => ['', 'none'].includes(el.style.filter) && ['', 'none'].includes(el.style.transform) && ['', 'none'].includes(el.style.clipPath));
    await play(settled);
    for (const el of [glass, content]) {
      expect(['', 'none']).toContain(el.style.filter);
      expect(['', 'none']).toContain(el.style.transform);
      expect(['', 'none']).toContain(el.style.clipPath);
    }
  });

  test('a glass world that leaves is pinned where the window was scrolled', async () => {
    const { menu } = await open('full');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    await play(() => kinds().length === 1);
    expect(kinds()).toEqual(['glass']);
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true, writable: true });
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Menu' })).getByRole('link', { name: 'Back to the board' }));
    const leaving = worlds().find((w) => w.dataset.kbWorld === 'glass')!;
    expect(leaving, 'the glass is leaving').toBeDefined();
    expect(leaving.style.top).toBe('-300px');
    /* The scroll reaches the exit itself: the clip closes into the HUD's rect in the window's coordinates, 300px lower than the pinned world's own
       (the window's foot less 72 is where the rect stands with no HUD to read, 696px; scrolled it is 996px), so the clip passes the unscrolled end. */
    let deepest = 0;
    const watch = new MutationObserver(() => { deepest = Math.max(deepest, Number(/^inset\((-?[\d.]+)px/u.exec(leaving.style.clipPath)?.[1] ?? 0)); });
    watch.observe(leaving, { attributes: true, attributeFilter: ['style'] });
    await play(() => !kinds().includes('glass'));
    watch.disconnect();
    expect(kinds()).toEqual(['board']);
    expect(deepest).toBeGreaterThan(window.innerHeight - 72);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
  });

  test('under Off the new world is drawn in the same frame and the old one is gone at once', async () => {
    const { menu } = await open('reduce');
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    expect(worlds().map((w) => w.dataset.kbWorld)).toEqual(['glass']);
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  test('a glass screen that leaves is hidden and inert while the next arrives, and the old one stays the page it was', async () => {
    const { menu } = await open('full');
    await userEvent.click(menu);
    const bar = await screen.findByRole('navigation', { name: 'Menu' });
    await screen.findByRole('heading', { level: 1 });
    await userEvent.click(within(bar).getByRole('link', { name: 'Settings' }));
    /* The move waits for Settings' chunk and document, so the second screen arrives a moment after the press; the first is held, inert, until its exit ends. */
    await waitFor(() => expect(document.querySelectorAll('.kb-glass-screen')).toHaveLength(2));
    const screens = Array.from(document.querySelectorAll<HTMLElement>('.kb-glass-screen'));
    expect(screens[0]).toHaveAttribute('inert');
    expect(screens[0]).toHaveAttribute('aria-hidden', 'true');
    expect(screens[0]!.querySelector('h1')).not.toHaveTextContent(/Settings/u);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    await play(() => document.querySelectorAll('.kb-glass-screen').length === 1);
    expect(document.querySelectorAll('.kb-glass-screen')).toHaveLength(1);
  });
});

/*
 * The emailed link, through the real shell. The press changes the session's account, which starts the routed screen afresh (Shell, above);
 * the screen's link in hand must outlive that, so "You are signed in as ..." shows and nothing moves on until Continue.
 */
describe('The emailed link, through the app', () => {
  const linked = async (next: string | null) => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.signOut();
    fake.seed.account('known', { email: 'known@example.test' });
    await fake.requestCode('known@example.test', null, next);
    return fake;
  };

  test('the press shows the signed-in sentence and moves on only at Continue', async () => {
    const fake = await linked('/settings');
    window.history.pushState(null, '', `/sign-in?next=%2Fsettings#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    await screen.findByText('This link signs you in. It works once.');
    await waitFor(() => expect(window.location.hash).toBe(''));
    await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(window.location.pathname).toBe('/sign-in');
    expect(screen.getByText('You are signed in as known@example.test.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(window.location.pathname).toBe('/settings'));
    expect(window.location.href).not.toContain(TEST_LINK);
  });

  test('a link left in hand never revives a panel on a later visit', async () => {
    const fake = await linked(null);
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    await screen.findByText('This link signs you in. It works once.');
    /* Leave for the board, then come back by the HUD's Sign in: the address has no fragment, and the old token is not what the page shows. */
    await userEvent.click(screen.getByRole('link', { name: 'Back to the board' }));
    /* The glass that left is held for its exit (and would be the same screen again if the move were undone in that time); the visit is a later one once it is gone. */
    await waitFor(() => expect(Array.from(document.querySelectorAll<HTMLElement>('[data-kb-world]')).map((e) => e.dataset.kbWorld)).toEqual(['board']), { timeout: 5000 });
    await userEvent.click(await within(await screen.findByRole('region', { name: 'Game HUD' })).findByRole('link', { name: 'Sign in' }));
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
  });

  test('a link opened by an in-app move from a board page keeps its signed-in sentence through the press', async () => {
    const fake = await linked('/settings');
    window.history.pushState(null, '', '/');
    render(<App api={fake} />);
    await screen.findByRole('region', { name: 'Game HUD' });
    /* A move inside the app, from a board page to the link's address, crosses worlds: both hold the routed screen until the old one is released. */
    act(() => { window.history.pushState(null, '', `/sign-in?next=%2Fsettings#token_hash=${TEST_LINK}`); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByText('This link signs you in. It works once.');
    await waitFor(() => expect(Array.from(document.querySelectorAll<HTMLElement>('[data-kb-world]')).map((e) => e.dataset.kbWorld)).toEqual(['glass']), { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(window.location.pathname).toBe('/sign-in');
    expect(screen.getByText('You are signed in as known@example.test.')).toBeInTheDocument();
  });

  test('an in-app move to the other screen sets the link aside: the ordinary form, no panel, nothing spent', async () => {
    const fake = await linked(null);
    const verify = vi.spyOn(fake, 'verifyLink');
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    await screen.findByText('This link signs you in. It works once.');
    await userEvent.click(within(screen.getByRole('complementary', { name: 'Other ways in' })).getByRole('link', { name: 'Register' }));
    await waitFor(() => expect(window.location.pathname).toBe('/register'));
    expect(await screen.findByRole('textbox', { name: /Desired Login Email/u })).toBeInTheDocument();
    /* The screen that is leaving is held for its exit: the page settles on the one world's form alone. */
    await waitFor(() => expect(screen.queryByText(/This link/u)).toBeNull(), { timeout: 5000 });
    expect(screen.queryByText('This link signs you in, and finishes signing you up if you are new. It works once.')).toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });

  test('Not you? Sign out shows the signed-out form and never the false "You are signed in."', async () => {
    const fake = await linked(null);
    window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    /* The backend's answer for a session with no account is a refusal, as the real one's is (the fake's is an empty address). */
    const real = fake.signInAddress.bind(fake);
    vi.spyOn(fake, 'signInAddress').mockImplementation(async () => { const a = await real(); if (a === null) throw new Error('not signed in'); return a; });
    /* The session's change reaches the app before the sign-out call answers, as a real backend's auth event can: the screen starts afresh while the call is still awaited. */
    const realOut = fake.signOut.bind(fake);
    vi.spyOn(fake, 'signOut').mockImplementation(async () => { await realOut(); await new Promise((r) => setTimeout(r, 100)); });
    await screen.findByText('This link signs you in. It works once.');
    await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
    /* Even a sentence that only flashes is seen: every change of the page is checked for the fallback. */
    let flashed = false;
    const watch = new MutationObserver(() => { if (/You are signed in\.(?!\w)/u.test(document.body.textContent ?? '')) flashed = true; });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 200));
    watch.disconnect();
    expect(flashed).toBe(false);
    expect((await fake.session()).account).toBeNull();
    expect(screen.queryByText(/You are signed in/u)).toBeNull();
    expect(window.location.pathname).toBe('/sign-in');
  });

  test('a refused link shows the form with the refusal, and a screen started afresh brings no panel back', async () => {
    const fake = await linked(null);
    window.history.pushState(null, '', '/sign-in#token_hash=aaaaaaaaaaaaaaaaaaaa');
    render(<App api={fake} />);
    await userEvent.click(await screen.findByRole('button', { name: /^Sign in$/u }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That link does not work, or it has expired: ask for a new code');
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
    expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
  });

  test('a link that opens no account shows the way on, and no panel returns', async () => {
    const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'closed' } });
    seedDemo(fake);
    await fake.signOut();
    fake.seed.login('new@example.test');
    await fake.requestCode('new@example.test', null, null);
    window.history.pushState(null, '', `/register#token_hash=${TEST_LINK}`);
    render(<App api={fake} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.queryByText('This link signs you in, and finishes signing you up if you are new. It works once.')).toBeNull());
    expect(screen.queryByLabelText('Email address')).toBeNull();
    expect(screen.getByRole('heading', { name: /./u, level: 2 })).toBeInTheDocument();
  });

  test('a signed-in player who opens /sign-in with no link is moved on at once', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    window.history.pushState(null, '', '/sign-in?next=%2Fsettings');
    render(<App api={fake} />);
    await waitFor(() => expect(window.location.pathname).toBe('/settings'));
  });
});

/* The first-load splash (index.html's #kb-splash) covers Gate's wait and goes in the commit the page draws in. */
describe('the first-load splash', () => {
  const splash = () => document.getElementById('kb-splash');
  beforeEach(() => { document.body.insertAdjacentHTML('afterbegin', '<div id="kb-splash"></div>'); });
  afterEach(() => { splash()?.remove(); });

  test('it stays up while boot is held and is gone in the render that opens the page', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    const boot = fake.boot.bind(fake);
    vi.spyOn(fake, 'boot').mockImplementation(async () => { await held; return boot(); });
    render(<App api={fake} />);
    expect(splash()).not.toBeNull();
    const gone: boolean[] = [];
    const watch = new MutationObserver(() => {
      if (document.querySelector('main[aria-busy="true"]') === null && document.querySelector('[role="banner"], header') !== null) gone.push(splash() === null);
    });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true });
    release();
    await screen.findByRole('banner');
    watch.disconnect();
    expect(splash()).toBeNull();
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.every(Boolean)).toBe(true);
    expect(screen.getAllByRole('status').some((e) => e.textContent === 'Page loaded')).toBe(true);
  });

  test('with boot rejected it is gone when CannotDisplay draws', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    fake.signInAs(fake.seed.account('unread'));
    vi.spyOn(fake, 'boot').mockRejectedValue(new ReadFailure('offline'));
    render(<App api={fake} />);
    await screen.findByText(/You are not connected/u);
    expect(splash()).toBeNull();
  });

  /* Issue #1301: the app claims the splash, so its own 20 s script limit stands down; a boot that never answers must still end in CannotDisplay. */
  describe('a first load that never answers', () => {
    afterEach(() => { vi.useRealTimers(); });
    /* shouldAdvanceTime lets the fake clock creep forward with real time (20 ms per real 20 ms); a test that stops the clock one tick short of the limit passes false, or a slow machine crosses the limit by itself. */
    const hang = (shouldAdvanceTime = true) => {
      vi.useFakeTimers({ shouldAdvanceTime, toFake: ['setTimeout', 'clearTimeout'] });
      const fake = createFake({ instance, settings: fallbackSettings });
      seedDemo(fake);
      fake.signInAs(fake.seed.account('unread'));
      let release = () => {};
      const held = new Promise<void>((resolve) => { release = resolve; });
      const boot = fake.boot.bind(fake);
      const spy = vi.spyOn(fake, 'boot').mockImplementation(async () => { await held; return boot(); });
      return { fake, release, boot, spy };
    };
    const SILENT = /did not answer in time/u;

    test('one tick short of the limit the splash is still up and nothing failed', async () => {
      const { fake } = hang(false);
      render(<App api={fake} />);
      await act(async () => { vi.advanceTimersByTime(LOAD_LIMIT_MS - 1); });
      expect(splash()).not.toBeNull();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });

    test('at the limit the splash is gone and CannotDisplay offers Try again', async () => {
      const { fake } = hang();
      render(<App api={fake} />);
      await act(async () => { vi.advanceTimersByTime(LOAD_LIMIT_MS); });
      expect(await screen.findByText(SILENT)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(splash()).toBeNull();
    });

    test('a boot that answers after the limit does not replace CannotDisplay', async () => {
      const { fake, release } = hang();
      render(<App api={fake} />);
      await act(async () => { vi.advanceTimersByTime(LOAD_LIMIT_MS); });
      await screen.findByText(SILENT);
      release();
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      expect(screen.getByText(SILENT)).toBeInTheDocument();
      expect(screen.queryByRole('banner')).toBeNull();
    });

    test('Try again after the limit, with boot answering, draws the page', async () => {
      const { fake, boot, spy } = hang();
      render(<App api={fake} />);
      await act(async () => { vi.advanceTimersByTime(LOAD_LIMIT_MS); });
      await screen.findByText(SILENT);
      spy.mockImplementation(async () => boot());
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(document.querySelector('.kb-world')).not.toBeNull());
      /* The frame is drawn again (the bare failure page has none) and the splash is over; the route's own load had hit its own limit at the same moment, which Try again does not rerun. */
      expect(splash()).toBeNull();
    });
  });
});

/* The splash's board flag and the recent pages are what a signed-in player's device kept; what a load that could not tell who is signed in does to them. */
describe('what a load leaves of the device\'s board flag and recent pages', () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 300)); });
  beforeEach(() => { localStorage.setItem('kb-splash-board', '1'); localStorage.setItem('kb-recent', '["/b/general"]'); });

  test('a session read that failed (offline) clears neither: the player may well still be signed in', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    vi.spyOn(fake, 'session').mockRejectedValue(new ReadFailure('offline'));
    render(<App api={fake} />);
    await settle();
    expect(localStorage.getItem('kb-splash-board')).toBe('1');
    expect(localStorage.getItem('kb-recent')).toContain('/b/general');
  });

  test('a server answer of signed out clears the board flag, which only says how to draw the next splash, and keeps the recent pages', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    render(<App api={fake} />);
    await settle();
    expect(localStorage.getItem('kb-splash-board')).toBeNull();
    expect(localStorage.getItem('kb-recent')).toContain('/b/general');
  });
});

/*
 * The address's look is for a signed-out visitor alone (docs/plans/2026-12-11-address-theme-design.md section 1), and the account
 * wins: signed in, a move between addresses applies nothing, so the account's look never flickers to the device's and back.
 */
describe('the appearance across moves', () => {
  test('a signed-in player moving between addresses has nothing applied to the root or the theme link', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ theme: 'hot-rod' });
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={fake} />);
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-theme')).toBe('hot-rod'));
    const menu = await within(hud).findByRole('button', { name: /Menu/u });
    const writes: string[] = [];
    const watch = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && (r.target === document.documentElement || (r.target as Element).id === 'kb-theme')) writes.push(`attribute:${r.attributeName}`);
        if (r.type === 'childList') for (const n of [...r.addedNodes, ...r.removedNodes]) if ((n as Element).id === 'kb-theme') writes.push('theme link');
      }
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-theme', 'data-kb-mode', 'data-kb-motion'] });
    watch.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
    await userEvent.click(menu);
    await screen.findByRole('navigation', { name: 'Menu' });
    act(() => { window.history.back(); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(window.location.search).toBe('?theme=midnight'));
    await new Promise((done) => { setTimeout(done, 50); });
    watch.disconnect();
    expect(writes).toEqual([]);
    expect(document.documentElement.getAttribute('data-kb-theme')).toBe('hot-rod');
  });

  test('a signed-in player opening a themed address never wears its look, not even for a moment', async () => {
    const fake = createFake({ instance, settings: fallbackSettings });
    seedDemo(fake);
    await fake.setPreferences({ theme: 'hot-rod' });
    window.history.pushState(null, '', '/?theme=midnight');
    const seen: (string | null)[] = [];
    /* Each record's old value is the value the one before it set, so a look put on and taken off within one effect is still seen. */
    const watch = new MutationObserver((records) => { for (const r of records) seen.push(r.oldValue); });
    watch.observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['data-kb-theme'] });
    render(<App api={fake} />);
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-theme')).toBe('hot-rod'));
    for (const r of watch.takeRecords()) seen.push(r.oldValue);
    watch.disconnect();
    expect(seen).not.toContain('midnight');
  });

  describe('the splash memory', () => {
    /* jsdom resolves no theme's tokens, so they are put on the root by hand, as the theme's sheet would, for the splash to have colors to keep. */
    const root = document.documentElement;
    const colors = ['#101010', '#fafafa', '#202020', '#303030', '#404040', '#505050', '#606060', '#707070'];
    beforeEach(() => {
      SPLASH_TOKENS.forEach((t, i) => root.style.setProperty(t, colors[i]!));
      root.style.setProperty('--kb-titlebar-default-from', '#000080');
      root.style.setProperty('--kb-titlebar-default-to', '#1084d0');
    });
    afterEach(() => {
      SPLASH_TOKENS.forEach((t) => root.style.removeProperty(t));
      root.style.removeProperty('--kb-titlebar-default-from');
      root.style.removeProperty('--kb-titlebar-default-to');
    });
    const loaded = () => { act(() => { document.querySelector('link#kb-theme')!.dispatchEvent(new Event('load')); }); };
    test('a signed-out visitor at a plain address has the device look remembered once its sheet loads', async () => {
      render(<App api={createFake({ instance, settings: fallbackSettings })} />);
      await screen.findByRole('link', { name: 'Sign in' });
      loaded();
      expect(localStorage.getItem(SPLASH_KEY)).not.toBeNull();
    });
    test('a signed-out visitor at a themed address has nothing remembered, so the next plain visit loads in the house colors', async () => {
      window.history.pushState(null, '', '/?theme=midnight');
      render(<App api={createFake({ instance, settings: fallbackSettings })} />);
      await waitFor(() => expect(root.getAttribute('data-kb-theme')).toBe('midnight'));
      loaded();
      expect(localStorage.getItem(SPLASH_KEY)).toBeNull();
    });
  });

  /* A board address: a glass page that names nothing wears the look of the board its Back returns to (App.back-theme.test.tsx). */
  test('a signed-out visitor who moves to a board address that names nothing is back on the device look', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={createFake({ instance, settings: fallbackSettings })} />);
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-theme')).toBe('midnight'));
    await screen.findByRole('link', { name: 'Sign in' });
    act(() => { window.history.pushState(null, '', '/t/anything'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-theme')).toBe('house'));
  });
});
