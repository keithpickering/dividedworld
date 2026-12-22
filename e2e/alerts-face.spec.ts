import { expect, test } from '@playwright/test';
import { open } from './glass-screens.ts';

/**
 * The face in an Alerts row's character tag (engine/ui/alerts/alerts.css; the owner's answer on PR #2304): a picture is framed by the tag's own edge and
 * has none, and a letter, which would read as a stray initial before the name, stands in a small box, edged in the neon as an own face is in every list.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce' });

for (const width of [390, 1440]) {
  test(`a letter in an Alerts tag stands in a box and a picture does not, in tags of one height (${width} wide)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, { name: 'Alerts, the board story', path: '/?fixture=boards&story=boards-02-alerts--open' });
    await expect(page.locator('.kb-alerts-who .kb-list-face').first()).toBeVisible();
    const faces = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--kb-glass-neon)';
      document.querySelector('.kb-alerts-who')!.append(probe);
      const neon = getComputedStyle(probe).color;
      probe.remove();
      return [...document.querySelectorAll<HTMLElement>('.kb-alerts-who > .kb-list-face')].map((f) => {
        const s = getComputedStyle(f);
        return { letter: f.querySelector('.kb-avatar-none') !== null, edge: parseFloat(s.borderTopWidth), neon: s.borderTopColor === neon, size: f.offsetWidth, tag: f.parentElement!.offsetHeight };
      });
    });
    const letters = faces.filter((f) => f.letter);
    const pictures = faces.filter((f) => !f.letter);
    expect(letters.length).toBeGreaterThan(0);
    expect(pictures.length).toBeGreaterThan(0);
    for (const f of letters) expect(f, 'a letter').toMatchObject({ neon: true, size: pictures[0]!.size, tag: pictures[0]!.tag });
    for (const f of letters) expect(f.edge, 'a letter\'s edge').toBeGreaterThan(0);
    for (const f of pictures) expect(f.edge, 'a picture\'s edge').toBe(0);
  });
}
