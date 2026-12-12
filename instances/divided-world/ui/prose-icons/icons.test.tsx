/** Divided World's prose icons (./icons.tsx): each is Phosphor's Duotone drawing as copied into ./paths.ts, tint and all, in the words' color, and /license credits them (../credits.ts). */
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { credits } from '../credits.ts';
import { PROSE_ICONS_CREDIT, proseIcons } from './icons.tsx';
import { PHOSPHOR_DUOTONE } from './paths.ts';

const DRAWING: Readonly<Record<string, keyof typeof PHOSPHOR_DUOTONE>> = { masks: 'mask-happy', megaphone: 'megaphone', cards: 'cards', robot: 'robot' };

describe('the prose icons', () => {
  test('each name draws its Phosphor drawing on the 256 square in the current color, the tint at its opacity and the outline solid', () => {
    expect(Object.keys(proseIcons).sort()).toEqual(Object.keys(DRAWING).sort());
    for (const [name, drawing] of Object.entries(DRAWING)) {
      const svg = render(<>{proseIcons[name]}</>).container.querySelector('svg')!;
      expect(svg).toHaveAttribute('viewBox', '0 0 256 256');
      expect(svg).toHaveAttribute('fill', 'currentColor');
      expect(svg).toHaveAttribute('focusable', 'false');
      const paths = [...svg.querySelectorAll('path')].map((p) => [p.getAttribute('d'), p.getAttribute('opacity')]);
      expect(paths).toEqual(PHOSPHOR_DUOTONE[drawing].map((p) => [p.d, 'opacity' in p ? String(p.opacity) : null]));
      expect(paths.map(([, o]) => o)).toEqual(['0.2', null]);
    }
  });
  test('/license credits Phosphor for them, under the MIT License', () => {
    expect(credits).toContainEqual({ ...PROSE_ICONS_CREDIT });
    expect(PROSE_ICONS_CREDIT).toEqual({
      work: 'Prose icons (mask, megaphone, cards, robot)', maker: 'Phosphor Icons', terms: 'MIT License',
      termsUrl: 'https://github.com/phosphor-icons/react/blob/HEAD/LICENSE', source: 'https://phosphoricons.com',
    });
  });
});
