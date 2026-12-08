/**
 * The confetti's one canvas places itself over the window (confetti.ts, `throwConfetti`), with no stylesheet's help: Present For You throws It's Curtains' confetti on a page where no curtain has
 * loaded curtains.css, and a canvas placed only by that sheet sat at the foot of the page, off the screen, with every piece drawn on it.
 *
 * It is also the window's size from the moment it is on the page (issue #1187). A canvas is 300 by 150 until it is told otherwise, and the first frame may come
 * after a reader (a player's frame, the e2e check in e2e/its-curtains.spec.ts) has measured it; so the size is read straight after the throw, before any frame has run.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { __stopConfetti, confettiPieces, throwConfetti } from './confetti.ts';

afterEach(() => { __stopConfetti(); vi.restoreAllMocks(); });

const drawable = () => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ setTransform() {}, clearRect() {}, fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillStyle: '' } as never);

test('the canvas is fixed over the window, above the page and pressing nothing, from its own inline style', () => {
  drawable();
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

test('the canvas is the window\'s size as soon as it is attached, before its first frame', () => {
  drawable();
  /* No frame runs during the test: anything the throw does before its first frame is all a reader can see. */
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  throwConfetti(null, confettiPieces(1, { w: 600, h: 300 }, ['#f00']));
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.dw-confetti');
  expect(canvas, 'the throw attached its canvas').not.toBeNull();
  expect(window.requestAnimationFrame).toHaveBeenCalled();
  const dpr = window.devicePixelRatio || 1;
  expect({ w: canvas!.style.width, h: canvas!.style.height }).toEqual({ w: `${window.innerWidth}px`, h: `${window.innerHeight}px` });
  expect({ w: canvas!.width, h: canvas!.height }).toEqual({ w: Math.round(window.innerWidth * dpr), h: Math.round(window.innerHeight * dpr) });
});
