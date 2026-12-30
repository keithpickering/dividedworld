/**
 * The folder slot (docs/plans/2026-12-05-period-themes-plan.md, Task 4): a thread's folder is two drawings, the engine's and a theme's,
 * and a token says which one is shown (icons.css), so the markup writes both. Each is decoration, and the state is said by the text beside.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { EyeIcon, Folder } from './Icons.tsx';

describe('Folder', () => {
  test.each([
    [false, false, 'old'],
    [true, false, 'new'],
    [false, true, 'hot'],
    [true, true, 'new-hot'],
  ] as const)('new %s, hot %s writes the engine\'s folder and the theme\'s slot, each aria-hidden, with the state "%s" on the art', (isNew, isHot, state) => {
    const { container } = render(<Folder isNew={isNew} isHot={isHot} />);
    const own = container.querySelector('.kb-folder-own');
    const art = container.querySelector('.kb-folder-art');
    expect(own).not.toBeNull();
    expect(own!.getAttribute('aria-hidden')).toBe('true');
    expect(own!.querySelector('svg.kb-icon')).not.toBeNull();
    expect(art).not.toBeNull();
    expect(art!.getAttribute('aria-hidden')).toBe('true');
    expect(art!.getAttribute('data-kb-folder')).toBe(state);
  });
});

describe('EyeIcon', () => {
  const css = readFileSync(join(import.meta.dirname, 'icons.css'), 'utf8');
  const [plain, forced] = css.split('@media (forced-colors: active)') as [string, string];
  /** What a rule that names one part of the eye, and nothing else, sets on it. */
  const rule = (sheet: string, part: string) => sheet.match(new RegExp(`^\\s*\\.kb-icon \\.${part} \\{([^}]*)\\}`, 'mu'))?.[1]?.split(';').map((d) => d.trim()).filter(Boolean);

  test('is a 16 by 12 drawing at its own size, aria-hidden: one smooth outline and one round pupil', () => {
    const { container } = render(<EyeIcon />);
    const svg = container.querySelector('svg.kb-icon')!;
    expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox'), svg.getAttribute('aria-hidden')]).toEqual(['16', '12', '0 0 16 12', 'true']);
    expect([...svg.children].map((part) => `${part.tagName}.${part.getAttribute('class')}`)).toEqual(['path.eye', 'circle.pupil']);
    expect(svg.querySelector('.eye')!.getAttribute('d')).toBe('M1 6C2.6 3.1 5.1 1.5 8 1.5S13.4 3.1 15 6C13.4 8.9 10.9 10.5 8 10.5S2.6 8.9 1 6Z');
    expect(['cx', 'cy', 'r'].map((at) => svg.querySelector('.pupil')!.getAttribute(at))).toEqual(['8', '6', '2.2']);
  });
  test('strokes the outline and fills the pupil, both in the eye\'s own tone', () => {
    expect(rule(plain, 'eye')).toEqual(['fill: none', 'stroke: var(--kb-icon-eye)', 'stroke-width: 1.25', 'stroke-linecap: round', 'stroke-linejoin: round']);
    expect(rule(plain, 'pupil')).toEqual(['fill: var(--kb-icon-eye)', 'stroke: none']);
  });
  test('strokes the outline in the system\'s text color in forced colors, which leave an svg\'s own stroke as it is', () => {
    expect(rule(forced, 'eye')).toEqual(['stroke: CanvasText']);
  });
  test('fills the pupil in the system\'s text color in forced colors, which leave an svg\'s own fill as it is', () => {
    expect(rule(forced, 'pupil')).toEqual(['fill: CanvasText']);
  });
});
