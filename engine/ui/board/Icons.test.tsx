/**
 * The folder slot (docs/plans/2026-12-05-period-themes-plan.md, Task 4): a thread's folder is two drawings, the engine's and a theme's,
 * and a token says which one is shown (icons.css), so the markup writes both. Each is decoration, and the state is said by the text beside.
 */
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Folder } from './Icons.tsx';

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
