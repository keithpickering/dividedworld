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
  state: 'ended', story: 'handover', label: 'A Moderator locked this thread', title: 'Thread locked', chip: { text: 'ENDS AT THE HANDOVER', meter: 0.07, lit: false }, plate: { word: 'Set aside', cap: 'hand', hollow: true },
  ghost: 'Set aside', sub: 'Landed Dec 10 · Ended Dec 14', said: 'A Moderator locked this thread. It has ended: it ended at the handover.', playKey: 'm:e',
};
const draw = (c: MoveCard = card) => render(<MoveFace card={c} star={<i />} meta={<i />} line={<i />} />).container.firstElementChild as HTMLElement;
const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'move-band.css'), 'utf8');
const bare = css.replace(/\/\*[\s\S]*?\*\//gu, '');

describe('MoveFace', () => {
  test('the headline is the title, drawn as given, and the floor of --kb-event-word stays 1', () => {
    const name = draw().querySelector<HTMLElement>('.kb-event-name')!;
    expect(name.textContent).toBe('Thread locked');
    expect(name.style.getPropertyValue('--kb-event-word')).toBe('6');
    cleanup();
    const empty = draw({ ...card, title: '' }).querySelector<HTMLElement>('.kb-event-name')!;
    expect(empty.textContent).toBe('');
    expect(empty.style.getPropertyValue('--kb-event-word')).toBe('1');
  });

  test('the meter is a clean percentage, with no float tail', () => {
    expect(draw().querySelector<HTMLElement>('.kb-move-meter')!.style.getPropertyValue('--kb-move-meter')).toBe('7%');
    const at = (meter: number) => draw({ ...card, chip: { ...card.chip, meter } }).querySelector<HTMLElement>('.kb-move-meter')!.style.getPropertyValue('--kb-move-meter');
    cleanup();
    expect(at(0.125)).toBe('12.5%');
    cleanup();
    expect(at(0.3)).toBe('30%');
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
  test('forced colors draw the chip, the plate and the meter in system colors, and the meter keeps its share as a filled part of an outlined track', () => {
    const forced = bare.split('@media (forced-colors: active)').slice(1).join('\n');
    for (const c of ['.kb-move-chip', '.kb-event-plate', '.kb-move-meter']) expect(forced, c).toContain(c);
    expect(forced).toMatch(/\.kb-move-meter \{[^}]*background: Canvas;[^}]*outline:[^}]*CanvasText/u);
  });

  test('a lit meter stands taller as well as filling with the neon, so lit is not told by color alone', () => {
    expect(bare).toMatch(/\.kb-move-chip\[data-kb-lit\] \.kb-move-meter::before \{[^}]*background: var\(--kb-glass-neon\);/u);
    expect(bare).toMatch(/\.kb-move-chip\[data-kb-lit\] \.kb-move-meter \{[^}]*height: var\(--kb-glass-space-2xs\);/u);
  });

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
