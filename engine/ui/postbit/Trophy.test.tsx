import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { KayfaProvider, useKayfa } from '../context.tsx';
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

  test('a plain badge with no caller class carries only its own classes', () => {
    renderIn(buildWorld(), <TrophyBadge trophy={{ trophy: 'made-3', name: 'Plain', art: 'https://t.test/p.webp', belt: false, sprite: null }} />);
    expect((screen.getByRole('img', { name: 'Plain' }) as HTMLElement).className).toBe('kb-trophy');
  });

  test('an instance with no trophy art table shows an unknown kind as its name', () => {
    function Bare({ children }: { readonly children: React.ReactNode }) {
      const k = useKayfa();
      return <KayfaProvider value={{ ...k, ui: { ...k.ui, trophies: undefined as never } }}>{children}</KayfaProvider>;
    }
    renderIn(buildWorld(), <Bare><TrophyBadge trophy={{ trophy: 'ghost', name: 'Ghost', art: null, belt: false, sprite: null }} /></Bare>);
    expect(screen.getByText('Ghost')).toBeInTheDocument();
  });
});
