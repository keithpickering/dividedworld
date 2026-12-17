import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { TrophyBadge } from './Trophy.tsx';

afterEach(cleanup);

describe('TrophyBadge beside the sprite rules', () => {
  test('an admin-made sprite carries its size in its custom properties and keeps the caller\'s class', () => {
    renderIn(buildWorld(), <TrophyBadge className="mine" trophy={{ trophy: 'made-1', name: 'Made', art: 'https://t.test/a.webp', belt: true, sprite: { width: 16, height: 9 } }} />);
    const img = screen.getByRole('img', { name: 'Made' }) as HTMLElement;
    expect(img.className.split(' ').sort()).toEqual(['kb-trophy', 'kb-trophy-belt', 'kb-trophy-sprite', 'mine']);
    expect(img.style.getPropertyValue('--kb-sprite-w')).toBe('16');
    expect(img.style.getPropertyValue('--kb-sprite-h')).toBe('9');
  });

  test('a smooth admin-made picture has no size attributes or properties', () => {
    renderIn(buildWorld(), <TrophyBadge trophy={{ trophy: 'made-2', name: 'Smooth', art: 'https://t.test/s.webp', belt: false, sprite: null }} />);
    const img = screen.getByRole('img', { name: 'Smooth' }) as HTMLElement;
    expect(img.hasAttribute('width')).toBe(false);
    expect(img.style.getPropertyValue('--kb-sprite-w')).toBe('');
  });
});
