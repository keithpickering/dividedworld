/**
 * The confetti's one canvas places itself over the window (confetti.ts, `throwConfetti`), with no stylesheet's help: Present For You throws It's Curtains' confetti on a page where no curtain has
 * loaded curtains.css, and a canvas placed only by that sheet sat at the foot of the page, off the screen, with every piece drawn on it.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { __stopConfetti, confettiPieces, throwConfetti } from './confetti.ts';

afterEach(() => { __stopConfetti(); vi.restoreAllMocks(); });

test('the canvas is fixed over the window, above the page and pressing nothing, from its own inline style', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ setTransform() {}, clearRect() {}, fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {} } as never);
  const box = document.createElement('div');
  document.body.appendChild(box);
  throwConfetti(box, confettiPieces(1, { w: 300, h: 200 }, ['#f00']));
  const canvas = document.querySelector<HTMLCanvasElement>('.dw-confetti');
  expect(canvas).not.toBeNull();
  expect(canvas!.style.position).toBe('fixed');
  expect(canvas!.style.top).toBe('0px');
  expect(canvas!.style.left).toBe('0px');
  expect(Number(canvas!.style.zIndex)).toBeGreaterThan(0);
  expect(canvas!.style.pointerEvents).toBe('none');
});
