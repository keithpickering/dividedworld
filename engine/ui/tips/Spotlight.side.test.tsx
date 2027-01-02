/**
 * Where a tip stands beside a HUD at the side (Spotlight.tsx), with stubbed rects: a window of 844 by 390, a rail 120 wide.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { testGlass } from '../test-world.tsx';
import { RouterProvider } from '../router.tsx';
import { Spotlight } from './Spotlight.tsx';

const root = document.documentElement;
const kayfa = { api: {}, instance: {}, ui: { glass: testGlass }, settings: {} } as unknown as Kayfa;
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => null }) as DOMRect;
let holder: HTMLElement;
let panel = 200;
let rail = 120;

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('kb-hud')) return rect(0, 0, rail, 390);
    if (this.classList.contains('kb-tips-panel')) return rect(0, 0, 300, panel);
    const at = this.dataset['at'];
    if (at !== undefined) { const [l, t, w, h] = at.split(' ').map(Number); return rect(l!, t!, w!, h!); }
    return rect(0, 0, 0, 0);
  });
  holder = document.createElement('div');
  holder.innerHTML = '<div class="kb-hud"><button data-at="8 340 104 44">Hand</button></div><div class="kb-page"><button data-at="130 150 60 30">x</button><button data-at="130 20 60 30">y</button><button data-at="780 340 40 30">z</button></div>';
  document.body.append(holder);
  root.setAttribute('data-kb-hud', 'side');
});
afterEach(() => { cleanup(); holder.remove(); root.removeAttribute('data-kb-hud'); vi.restoreAllMocks(); panel = 200; rail = 120; vi.unstubAllGlobals(); });

function tip(selector: string) {
  render(
    <KayfaProvider value={kayfa}><RouterProvider>
      <Spotlight tipKey="t" title="T" line="L" target={holder.querySelector<HTMLElement>(selector)!} persona={{ name: 'G', picture: undefined }} onGotIt={() => {}} onSkip={() => {}} />
    </RouterProvider></KayfaProvider>,
  );
  const el = document.querySelector<HTMLElement>('.kb-tips-panel')!;
  const arrow = document.querySelector<HTMLElement>('.kb-tips-arrow')!;
  const v = (n: string) => el.style.getPropertyValue(n);
  return { place: document.querySelector('.kb-tips')!.getAttribute('data-kb-tips-place'), left: v('--kb-tip-left'), width: v('--kb-tip-width'), top: v('--kb-tip-top'), arrow: [arrow.style.left, arrow.style.top] };
}

describe('beside a HUD at the side', () => {
  test('a target in the HUD: right of the rail, its middle at the target\'s as near as the window allows', () => {
    /* The target's middle is 362; the panel is 200 tall, so its top is held at 390 - 200 - 8, and the arrow stays 28 clear of the foot. */
    expect(tip('.kb-hud button')).toEqual({ place: 'right', left: '136px', width: '580px', top: '182px', arrow: ['137px', '354px'] });
  });

  test('a target on the page: above or below it, kept right of the rail', () => {
    panel = 100;
    expect(tip('.kb-page button:first-child')).toEqual({ place: 'below', left: '128px', width: '580px', top: '212px', arrow: ['160px', '213px'] });
  });

  test('a page target near the foot and the right: above it, held in the window, its arrow under it', () => {
    panel = 100;
    const t = tip('.kb-page button:last-child');
    /* Above: 340 - 6 of ring - 26 - 100. The panel ends 8 short of the window; the arrow keeps 28 from its corner. */
    expect(t).toEqual({ place: 'above', left: '256px', width: '580px', top: '208px', arrow: ['800px', '307px'] });
    expect(document.querySelector<HTMLElement>('.kb-tips-panel')!.style.getPropertyValue('--kb-tip-arrow')).toBe('544px');
  });

  test('a target against the window\'s right edge: the arrow\'s place along the panel stops 28 short of its end', () => {
    holder.querySelector<HTMLElement>('.kb-page button:last-child')!.dataset['at'] = '820 340 20 30';
    expect(tip('.kb-page button:last-child')).toMatchObject({ left: '256px', width: '580px' });
    expect(document.querySelector<HTMLElement>('.kb-tips-panel')!.style.getPropertyValue('--kb-tip-arrow')).toBe('552px');
  });

  test('in a narrow window the width is what the rail leaves, for either target', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 });
    rail = 119.6;
    expect(tip('.kb-page button:first-child')).toMatchObject({ left: '128px', width: '464px' });
    cleanup();
    expect(tip('.kb-hud button')).toMatchObject({ left: '136px', width: '456px' });
  });

  test('a rail that widens moves the tip, and the rail is watched for it', async () => {
    const watched: Element[] = [];
    vi.stubGlobal('ResizeObserver', class { observe(e: Element) { watched.push(e); } disconnect() {} });
    tip('.kb-hud button');
    expect(watched).toContain(holder.querySelector('.kb-hud'));
    rail = 168;
    await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise((r) => setTimeout(r, 40)); });
    expect(document.querySelector<HTMLElement>('.kb-tips-panel')!.style.getPropertyValue('--kb-tip-left')).toBe('184px');
  });

  test('a target at the rail\'s top: the arrow keeps 28 from the panel\'s corner', () => {
    holder.querySelector<HTMLElement>('.kb-hud button')!.dataset['at'] = '8 0 40 10';
    expect(tip('.kb-hud button')).toMatchObject({ top: '8px', arrow: ['137px', '36px'] });
  });

  test('a target that moves only across takes the tip with it', async () => {
    const t = tip('.kb-page button:last-child');
    holder.querySelector<HTMLElement>('.kb-page button:last-child')!.dataset['at'] = '740 340 40 30';
    await act(async () => { window.dispatchEvent(new Event('resize')); await new Promise((r) => setTimeout(r, 40)); });
    expect(t.arrow[0]).toBe('800px');
    expect(document.querySelector<HTMLElement>('.kb-tips-arrow')!.style.left).toBe('760px');
  });

  test('with no side mark the tip is as it was', () => {
    root.removeAttribute('data-kb-hud');
    expect(tip('.kb-hud button')).toMatchObject({ place: 'above', left: '8px', width: '580px' });
  });
});
