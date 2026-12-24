/**
 * Divided World's themes: the house theme and the five tributes (docs/plans/2026-11-06-board-look-plan.md, Task 17). The picker
 * lists one tile for each, a one-mode theme's modes are the keys of the preview its own file gives, and each tribute sets its
 * tokens so the board stays in its mode (on :root and in both dark blocks alike for a dark-only theme).
 */
import { readFileSync } from 'node:fs';
import { cleanup, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { KayfaProvider, useKayfa } from '../../../engine/ui/context.tsx';
import { SettingsScreen } from '../../../engine/ui/account/Settings.tsx';
import { buildWorld, renderIn } from '../../../engine/ui/test-world.tsx';
import { instanceUiProblems } from '../../../engine/ui/tips/problems.ts';
import { MODES, backgroundStops, parseColor, resolveToken, tokensOf } from '../../../engine/ui/contrast.ts';
import glassData from './glass.json';
import { instance } from '../index.ts';
import { instanceUi } from './index.ts';

afterEach(cleanup);

/** The screen under Divided World's own theme list, as the app hands it: the test world's other words stay. */
function UnderRealThemes({ children }: { readonly children: ReactNode }) {
  const kayfa = useKayfa();
  return <KayfaProvider value={{ ...kayfa, ui: { ...kayfa.ui, themes: instanceUi.themes } }}>{children}</KayfaProvider>;
}

describe('Divided World\'s glass type', () => {
  test('the display role sets its leading by the display leading, 0.95, the title lockup\'s (the glass look plan, Task 8)', () => {
    const g = glassData as unknown as { type: { display: { leading: string } }; leadings: Record<string, number> };
    expect(g.type.display.leading).toBe('display');
    expect(g.leadings.display).toBe(0.95);
  });
});

describe('Divided World\'s themes', () => {
  test('are the house theme and the five tributes, each holding the modes its file holds', () => {
    expect(instanceUi.themes.map((t) => [t.key, t.name, t.modes])).toEqual([
      ['house', 'House', 'both'],
      ['blue-steel', 'Blue Steel', 'light'],
      ['midnight', 'Midnight', 'dark'],
      ['hot-rod', 'Hot Debate', 'dark'],
      ['fan-site', 'Fan Site', 'dark'],
      ['minimal-green', 'Minimal Green', 'dark'],
    ]);
    expect(new Set(instanceUi.themes.map((t) => t.href)).size, 'each theme loads its own stylesheet').toBe(6);
    expect(instanceUiProblems(instanceUi, instance).filter((p) => /theme/iu.test(p))).toEqual([]);
  });

  test('the picker lists six tiles, with their modes in words', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('me'));
    renderIn(fake, <UnderRealThemes><SettingsScreen /></UnderRealThemes>, { path: '/settings?section=board' });
    const group = await screen.findByRole('radiogroup', { name: 'Theme' });
    expect(within(group).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual([
      'HouseLight and dark', 'Blue SteelLight only', 'MidnightDark only', 'Hot DebateDark only', 'Fan SiteDark only', 'Minimal GreenDark only',
    ]);
  });

  test('House draws the coin beside its name in every mode, and letters the name in a face the instance bundles', () => {
    const tokens = tokensOf(readFileSync('instances/divided-world/ui/theme.css', 'utf8'));
    const bundled = new Set(glassData.fonts.map((f) => f.family));
    for (const mode of MODES) {
      const t = tokens[mode];
      expect(t['--kb-logo-mark'], mode).toMatch(/^url\("data:image\/svg\+xml,<svg /u);
      expect(t['--kb-logo-mark-size'], mode).toMatch(/^[1-9]/u);
      const first = /^"?([^",]+)"?/u.exec(t['--kb-font-logo'] ?? '')?.[1];
      expect(bundled.has(first ?? ''), `${mode}: ${t['--kb-font-logo']}`).toBe(true);
    }
  });

  test('House in dark is the black skin, under the light version\'s column heads, boards\' bar and primary button', () => {
    const tokens = tokensOf(readFileSync('instances/divided-world/ui/theme.css', 'utf8'));
    const bars = [
      '--kb-head-bg', '--kb-head-fg', '--kb-head-shadow', '--kb-nav-bg', '--kb-nav-fg',
      '--kb-button-primary-bg', '--kb-button-primary-fg', '--kb-button-primary-hover-bg', '--kb-button-primary-hover-fg',
    ];
    for (const mode of ['dark', 'dark (device)'] as const) {
      const t = tokens[mode];
      expect(t['--kb-bg'], `${mode} --kb-bg`).toBe('#000');
      for (const name of bars) {
        expect(tokens.light[name], `light ${name}`).toBeDefined();
        expect(t[name], `${mode} ${name}`).toBe(tokens.light[name]);
      }
    }
  });

  test('Fan Site draws its primary and creating buttons as red blocks, search as yellow, the rest blue, and its heads with no bronze block', () => {
    const tokens = tokensOf(readFileSync('engine/ui/tokens.css', 'utf8'), readFileSync('instances/divided-world/ui/themes/fan-site.css', 'utf8'));
    /* The hue of every stop a face paints, its rivets included: 0 to 360. */
    const hues = (t: (typeof tokens)['dark'], name: string) => backgroundStops(resolveToken(t, name)).map((stop) => {
      const [r, g, b] = parseColor(stop).map((c) => c / 255) as [number, number, number];
      const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      if (d === 0) return Number.NaN;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    });
    const red = (h: number) => h <= 12 || h >= 348, yellow = (h: number) => h >= 35 && h <= 60, blue = (h: number) => h >= 215 && h <= 250;
    for (const mode of MODES) {
      const t = tokens[mode];
      for (const face of ['--kb-button-primary-bg', '--kb-button-primary-hover-bg', '--kb-button-create-bg', '--kb-button-create-hover-bg']) expect(hues(t, face).every(red), `${mode} ${face}`).toBe(true);
      for (const face of ['--kb-button-search-bg', '--kb-button-search-hover-bg', '--kb-button-primary-search-bg', '--kb-button-primary-search-hover-bg']) expect(hues(t, face).every(yellow), `${mode} ${face}`).toBe(true);
      for (const face of ['--kb-button-bg', '--kb-button-hover-bg']) expect(hues(t, face).every(blue), `${mode} ${face}`).toBe(true);
      expect(resolveToken(t, '--kb-button-primary-edge'), mode).not.toBe(resolveToken(t, '--kb-button-edge'));
      const head = resolveToken(t, '--kb-head-bg').toLowerCase();
      for (const bronze of ['%235a3a00', '%236e4800', '%232a1800']) expect(head, `${mode} ${bronze}`).not.toContain(bronze);
    }
  });

  test('Hot Debate\'s banner fire is credited as CREDITS.md, beside the files, credits it, and only Hot Debate has art', () => {
    const art = instanceUi.themes.filter((t) => t.banner).map((t) => [t.key, t.banner!.credit]);
    expect(art.map(([k]) => k)).toEqual(['hot-rod']);
    const credit = instanceUi.themes.find((t) => t.key === 'hot-rod')!.banner!.credit;
    const notice = readFileSync('instances/divided-world/ui/themes/hot-debate/CREDITS.md', 'utf8');
    for (const file of ['fire.gif', 'fire-still.png', 'fire-frames.png']) {
      const row = notice.split('\n').find((l) => l.startsWith(`| \`${file}\``));
      expect(row, file).toBeDefined();
      expect(row).toContain(credit.author);
      expect(row).toContain(credit.source);
      expect(row).toContain(`[${credit.license}](${credit.licenseUrl})`);
    }
    expect(notice).toContain(`"${credit.work}"`);
  });
});
