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
  test('is a 16 by 12 drawing at its own size, aria-hidden, with an eye and a square pupil in the eye\'s own tone', () => {
    const { container } = render(<EyeIcon />);
    const svg = container.querySelector('svg.kb-icon')!;
    expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox'), svg.getAttribute('aria-hidden')]).toEqual(['16', '12', '0 0 16 12', 'true']);
    expect(svg.querySelectorAll('path.eye, path.pupil')).toHaveLength(2);
  });
  test('takes a system color in forced colors, which leave an svg\'s own fill as it is', () => {
    const css = readFileSync(join(import.meta.dirname, 'icons.css'), 'utf8');
    const forced = css.split('@media (forced-colors: active)')[1]!;
    expect(forced).toMatch(/\.kb-icon \.eye,\s*\.kb-icon \.pupil \{ fill: CanvasText; \}/u);
  });
});
