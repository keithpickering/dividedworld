/** The move face: what the builder holds beyond the acceptance pack (a meter that is a clean percentage, no class color anywhere, and the stylesheet's own promises). */
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { MoveFace } from './MoveFace.tsx';
import type { MoveCard } from './move-card.ts';

afterEach(cleanup);

const card: MoveCard = {
  state: 'ended', story: 'handover', label: 'A Moderator locked this thread', chip: { text: 'ENDS AT THE HANDOVER', meter: 0.07, lit: false }, plate: { word: 'Set aside', cap: 'hand', hollow: true },
  ghost: 'Set aside', sub: 'Landed Dec 10 · Ended Dec 14', said: 'A Moderator locked this thread. It has ended: it ended at the handover.', playKey: 'm:e',
};
const draw = (c: MoveCard = card) => render(<MoveFace card={c} star={<i />} meta={<i />} line={<i />} />).container.firstElementChild as HTMLElement;
const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'move-band.css'), 'utf8');
const bare = css.replace(/\/\*[\s\S]*?\*\//gu, '');

describe('MoveFace', () => {
  test('the meter is a clean percentage, with no float tail', () => {
    expect(draw().querySelector<HTMLElement>('.kb-move-meter')!.style.getPropertyValue('--kb-move-meter')).toBe('7%');
  });

  test('no class color is drawn: the plate carries no class variable or class attribute', () => {
    const root = draw();
    const plate = root.querySelector<HTMLElement>('.kb-event-plate')!;
    expect(plate.getAttribute('style')).toBeNull();
    expect(root.querySelector('[data-kb-class]')).toBeNull();
    expect(root.querySelector('[style*="--kb-class"]')).toBeNull();
  });

  test('a card without a lit chip leaves data-kb-lit off, and a hollow plate says so', () => {
    const root = draw();
    expect(root.querySelector('.kb-move-chip')!.hasAttribute('data-kb-lit')).toBe(false);
    expect(root.querySelector('.kb-event-plate')!.hasAttribute('data-kb-hollow')).toBe(true);
  });
});

describe('move-band.css', () => {
  test('is the glass\'s, and says so on its first line', () => {
    expect(css.split('\n')[0]).toBe('/* world: glass */');
  });

  test('writes no color literal: the glass\'s tokens are the only colors', () => {
    expect(bare).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
    expect(bare).not.toMatch(/\b(?:rgba?|hsla?)\(/iu);
  });

  test('draws each cap\'s pattern, the hollow plate, the lit meter and the drained chip\'s two forms', () => {
    for (const cap of ['met', 'gone', 'down', 'hand']) expect(bare).toContain(`[data-kb-cap='${cap}']`);
    expect(bare).toMatch(/\[data-kb-hollow\]/u);
    expect(bare).toMatch(/\[data-kb-lit\][^{]*\{[^}]*--kb-glass-neon/u);
    expect(bare).toMatch(/data-kb-move-state='force'/u);
    expect(bare).toMatch(/data-kb-move-story='drain'/u);
    expect(bare).toMatch(/data-kb-move-story='handover'/u);
  });

  test('every rule is scoped to the move face, so the event band and the Random Event dialog are untouched', () => {
    const selectors = [...bare.matchAll(/(?:^|\})\s*([^{}@]+?)\s*\{/gu)].flatMap((m) => m[1]!.split(',').map((s) => s.trim()));
    for (const s of selectors) expect(s, s).toMatch(/^\.kb-move-|\.kb-move-face\b|^:root/u);
  });
});
