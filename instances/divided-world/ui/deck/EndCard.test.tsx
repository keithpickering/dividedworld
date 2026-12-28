/**
 * The end card (EndCard.tsx, end.css; issue #2545). Its looks are by eye; held here: its words, that the coin is the site's own drawing on both faces with
 * a whole, filled rim between them, and what end.css must keep so it is the same picture at any 16:9 size and stands finished under
 * reduced motion.
 */
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import coinUrl from '../icon/coin.svg?url';
import { EndCard } from './EndCard.tsx';

afterEach(cleanup);
const draw = () => ({ container: renderIn(buildWorld(undefined, instance), <EndCard />, { instance }).container.querySelector<HTMLElement>('.kb-deck-end')! });

const css = fs.readFileSync(path.join(import.meta.dirname, 'end.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('it says "Divided World" and "dw.gripe", the first as the page\'s heading, and nothing else', () => {
  const { container } = draw();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Divided World');
  expect(container.textContent).toBe('Divided Worlddw.gripe');
});

test('the coin is coin.svg on its front and its back, with a rim that goes all the way round, and is hidden from a screen reader', () => {
  const { container } = draw();
  const coin = container.querySelector('.kb-deck-end-coin')!;
  const faces = [...coin.querySelectorAll('.kb-deck-end-face')];
  expect(faces.map((f) => f.getAttribute('data-side'))).toEqual(['back', 'front']);
  for (const f of faces) expect(f.querySelector('img')?.getAttribute('src')).toBe(coinUrl);
  const rim = [...coin.querySelectorAll<HTMLElement>('.kb-deck-end-facet')].map((f) => Number(f.style.getPropertyValue('--i')));
  const step = Number(/var\(--i\) \+ \.5\) \* ([\d.]+)deg/.exec(css)![1]);
  expect(rim).toEqual(Array.from({ length: 360 / step }, (_, i) => i));
  expect(coin.closest('[aria-hidden="true"]')).not.toBeNull();
});

test('discs fill the coin from its back face to its front one, so no dark shows between two facets of the rim', () => {
  const { container } = draw();
  const step = Number(/translateZ\(calc\(var\(--i\) \* ([\d.]+) \* var\(--px\)\)\)/.exec(css)![1]);
  const face = Number(/translateZ\(calc\(([\d.]+) \* var\(--px\)\)\)/.exec(css)![1]);
  const at = [...container.querySelectorAll<HTMLElement>('.kb-deck-end-coin > .kb-deck-end-disc')].map((d) => Number(d.style.getPropertyValue('--i')) * step);
  expect(at).toEqual(Array.from({ length: (2 * (face - 1)) / step + 1 }, (_, i) => 1 - face + i * step));
});

test('every length in end.css is of the frame: no fixed px, rem or em but a letter\'s own', () => {
  const fixed = css.split('\n').filter((l) => /\d(px|rem|em)\b/.test(l) && !/^\s*(gap|letter-spacing|text-indent):/.test(l));
  expect(fixed).toEqual([]);
});

test('under reduced motion nothing in the card is animated, so it stands in its own finished style', () => {
  const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';
  expect(reduced.replace(/\s+/g, ' ').trim()).toBe('.kb-deck-end *, .kb-deck-end *::after { animation: none !important; }');
});
