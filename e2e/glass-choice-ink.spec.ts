import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';

/**
 * A chosen `Choice` face is drawn in the neon text color, and an unchosen one in the plain text color (the owner's answer on #1587). The cascade decides it, so it is read
 * in the real browser: `.kb-glass-tab { color }` (tabs.css) once outranked the chosen rule, which sat under `:where`, and the chosen face kept the plain ink. Read at rest, with
 * the pointer away and nothing focused, so the lit state's own ink is not what is measured. A link tab is inked as every row of tabs is: the plain text color, and the neon text color on the current one (Settings' rail and the Season's tabs read alike).
 */
async function ink(page: Page, token: string): Promise<string> {
  return page.evaluate((t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${t})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);
}

const faceInk = (radio: ReturnType<Page['locator']>) => radio.evaluate((el) => getComputedStyle(el.nextElementSibling!).color);

test('on the account\'s Choice rows, the chosen face is in the neon text color and the others in the plain one', async ({ page }) => {
  await page.goto('/settings');
  await settled(page);
  const neon = await ink(page, '--kb-glass-neon-text');
  const plain = await ink(page, '--kb-glass-text');
  expect(neon).not.toBe(plain);
  await page.mouse.move(0, 0);
  const smoke = page.getByRole('radiogroup', { name: 'Smoke' });
  const radios = smoke.getByRole('radio');
  const count = await radios.count();
  expect(count).toBeGreaterThan(1);
  let chosen = 0;
  for (let i = 0; i < count; i += 1) {
    const radio = radios.nth(i);
    const isChosen = await radio.isChecked();
    if (isChosen) chosen += 1;
    expect(await faceInk(radio)).toBe(isChosen ? neon : plain);
  }
  expect(chosen).toBe(1);
});

test('on the Turn dialog\'s How loud, the announced row (the default) is in the neon text color and Silent in the plain one', async ({ page }) => {
  await page.goto('/characters');
  await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
  await page.getByRole('tabpanel', { name: 'Pipewrench' }).getByRole('button', { name: 'Turn Pipewrench' }).click();
  const dialog = page.getByRole('dialog', { name: 'Turn Pipewrench' });
  await expect(dialog).toBeVisible();
  await settled(page);
  const neon = await ink(page, '--kb-glass-neon-text');
  const plain = await ink(page, '--kb-glass-text');
  const loud = dialog.getByRole('radiogroup', { name: 'How loud' });
  await page.mouse.move(0, 0);
  /* Focus is on the first class card, not on these radios, so neither face is lit by a key. */
  const announced = loud.getByRole('radio', { name: /^Announced/u });
  await expect(announced).toBeChecked();
  expect(await faceInk(announced)).toBe(neon);
  expect(await faceInk(loud.getByRole('radio', { name: /^Silent/u }))).toBe(plain);
});

test('link tabs are inked as every row of tabs is: the plain text color, the neon text color on the current one, in Settings\' rail as on the Season\'s tabs', async ({ page }) => {
  for (const [path, name] of [['/settings', 'Settings sections'], ['/season', 'Season']] as const) {
    await page.goto(path);
    await settled(page);
    const neon = await ink(page, '--kb-glass-neon-text');
    const plain = await ink(page, '--kb-glass-text');
    await page.mouse.move(0, 0);
    const row = page.getByRole(path === '/season' ? 'tablist' : 'navigation', { name });
    const tabs = row.locator('a.kb-glass-tab');
    expect(await tabs.count(), path).toBeGreaterThan(1);
    const marks = await tabs.evaluateAll((els) => els.map((el) => [el.hasAttribute('aria-current') || el.getAttribute('aria-selected') === 'true', getComputedStyle(el).color] as const));
    expect(marks.filter(([current]) => current), path).toHaveLength(1);
    for (const [current, color] of marks) expect(color, `${path}${current ? ', the current tab' : ''}`).toBe(current ? neon : plain);
  }
});
