/** A copy's canvases turned into plain images (flat.ts). jsdom draws and decodes nothing, so both are given here. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { flatten } from './flat.ts';

const URL_OF = 'data:image/png;base64,AAAA';
let decoded: () => void;
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(URL_OF);
  HTMLImageElement.prototype.decode = vi.fn(() => new Promise<void>((r) => { decoded = r; }));
});
afterEach(() => { vi.restoreAllMocks(); delete (HTMLImageElement.prototype as { decode?: unknown }).decode; document.body.replaceChildren(); });

function copyOf(...styles: string[]) {
  const copy = document.createElement('div');
  copy.innerHTML = styles.map((s) => `<canvas class="ink" width="40" height="30" style="width: 200px; padding-left: 5px; ${s}"></canvas>`).join('');
  document.body.append(copy);
  return copy;
}

test('a canvas is swapped for one that was never drawn on, dressed the same, with the drawing behind its content box', async () => {
  const copy = copyOf('');
  const was = copy.querySelector('canvas')!;
  const flat = flatten(copy);
  expect(copy.querySelector('canvas'), 'the drawing stands until its image can be painted').toBe(was);
  decoded();
  await flat;
  const is = copy.querySelector('canvas')!;
  expect(is).not.toBe(was);
  expect([is.className, is.style.width, is.style.paddingLeft]).toEqual(['ink', '200px', '5px']);
  expect([is.width, is.height]).toEqual([1, 1]);
  expect(is.style.backgroundImage).toContain(URL_OF);
  expect(is.style.backgroundOrigin).toBe('content-box');
  expect(is.style.backgroundSize).toBe('100% 100%');
  expect(is.style.backgroundRepeat).toBe('no-repeat');
  expect(is.style.backgroundPosition, 'whatever the page said of its ground').toMatch(/^0(px)? 0(px)?$/);
  expect(is.style.getPropertyPriority('background-image')).toBe('important');
});

test('a canvas that shows nothing is swapped with no image made of it', async () => {
  const copy = copyOf('visibility: hidden');
  const was = copy.querySelector('canvas')!;
  await flatten(copy);
  expect(copy.querySelector('canvas')).not.toBe(was);
  expect(copy.querySelector('canvas')!.style.visibility).toBe('hidden');
  expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled();
});

test('one that cannot be read, or decoded, stays as it is, and the others are swapped', async () => {
  vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockImplementationOnce(() => { throw new Error('tainted'); });
  const copy = copyOf('', '');
  const [first, second] = copy.querySelectorAll('canvas');
  const flat = flatten(copy);
  decoded();
  await flat;
  expect(copy.querySelectorAll('canvas')[0]).toBe(first);
  expect(copy.querySelectorAll('canvas')[1]).not.toBe(second);

  HTMLImageElement.prototype.decode = vi.fn(() => Promise.reject(new Error('undecodable')));
  const other = copyOf('');
  const only = other.querySelector('canvas');
  await flatten(other);
  expect(other.querySelector('canvas')).toBe(only);
});
