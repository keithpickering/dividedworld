/**
 * The confetti's one canvas is the window's size from the moment it is on the page (issue #1187). A canvas is 300 by 150 until it is told
 * otherwise, and the first frame may come after a reader (a player's frame, the e2e check in e2e/its-curtains.spec.ts) has measured it; so
 * the size is read here straight after the throw, before any frame has run. A `.tsx` file because it needs jsdom (vitest.config.ts).
 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { __stopConfetti, confettiPieces, throwConfetti } from './confetti.ts';
import { TUNING } from './tuning.ts';

let realGetContext: typeof HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
  realGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ setTransform() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillRect() {}, fillStyle: '' })) as never;
  /* No frame runs during the test: anything the throw does before its first frame is all a reader can see. */
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
});

afterEach(() => {
  __stopConfetti();
  HTMLCanvasElement.prototype.getContext = realGetContext;
  vi.restoreAllMocks();
});

test('the canvas is the window\'s size as soon as it is attached, before its first frame', () => {
  const pieces = confettiPieces(1, { w: 600, h: 300 }, [TUNING.confetti.gold]);
  throwConfetti(null, pieces);
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.dw-confetti');
  expect(canvas, 'the throw attached its canvas').not.toBeNull();
  expect(window.requestAnimationFrame).toHaveBeenCalled();
  const dpr = window.devicePixelRatio || 1;
  expect({ w: canvas!.style.width, h: canvas!.style.height }).toEqual({ w: `${window.innerWidth}px`, h: `${window.innerHeight}px` });
  expect({ w: canvas!.width, h: canvas!.height }).toEqual({ w: Math.round(window.innerWidth * dpr), h: Math.round(window.innerHeight * dpr) });
});
