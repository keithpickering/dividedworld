/**
 * Where the account menu stands where the HUD is a rail at the side (docs/plans/2026-12-30-landscape-phone-plan.md, Task 2): beside
 * the avatar, right of the rail, its top at the avatar's, and held whole in the window.
 */
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Frame } from './Frame.tsx';

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
const at = { avatarTop: 8, menuHeight: 150, menuWidth: 240 };

beforeEach(() => {
  Object.assign(at, { avatarTop: 8, menuHeight: 150, menuWidth: 240 });
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  vi.stubGlobal('innerWidth', 844);
  vi.stubGlobal('innerHeight', 390);
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('kb-hud-avatar')) return box(8, at.avatarTop, 44, 44);
    if (this.classList.contains('kb-hud')) return box(0, 0, 120, 390);
    if (this.classList.contains('kb-account-pop')) return box(0, 0, at.menuWidth, at.menuHeight);
    return box(0, 0, 0, 0);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-kb-motion');
});

async function open(): Promise<HTMLElement> {
  const fake = buildWorld();
  const me = fake.seed.account('me', { seasoned: true });
  fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  renderIn(fake, <Frame><p>page</p></Frame>, { path: '/b/general' });
  const hud = () => screen.getByRole('region', { name: 'Game HUD' });
  await userEvent.click(await within(hud()).findByRole('button', { name: /^Account menu/u }));
  await screen.findByRole('menu');
  return document.querySelector<HTMLElement>('.kb-account-pop')!;
}

/* The popover is placed against the region, at 0, 0 and 390 tall here: `left` is from its left edge and `bottom` from its foot. */
const placed = (pop: HTMLElement) => ({ left: pop.style.left, bottom: pop.style.bottom, room: pop.style.maxHeight });

describe('the account menu beside the rail', () => {
  test('starts right of the rail, its top at the avatar\'s, with the window\'s height to scroll in', async () => {
    expect(placed(await open())).toEqual({ left: '128px', bottom: '232px', room: '374px' });
  });

  test('is moved up to stay in the window, and never above its top', async () => {
    at.avatarTop = 300;
    const pop = await open();
    expect(pop.style.bottom).toBe('8px');
    at.menuHeight = 500;
    await act(async () => { window.dispatchEvent(new Event('resize')); });
    expect(pop.style.bottom).toBe('-118px');
  });

  test('is held inside the window\'s right edge', async () => {
    at.menuWidth = 800;
    expect((await open()).style.left).toBe('36px');
  });

  test('follows the avatar as the rail scrolls, and not its own scroll', async () => {
    const pop = await open();
    at.avatarTop = -40;
    await act(async () => { pop.dispatchEvent(new Event('scroll')); });
    expect(pop.style.bottom).toBe('232px');
    at.avatarTop = 60;
    await act(async () => { document.querySelector('.kb-hud-bar')!.dispatchEvent(new Event('scroll')); });
    expect(pop.style.bottom).toBe('180px');
  });

  test('stops listening to the rail once it is closed', async () => {
    const region = await open().then(() => screen.getByRole('region', { name: 'Game HUD' }));
    const off = vi.spyOn(region, 'removeEventListener');
    await userEvent.keyboard('{Escape}');
    expect(off).toHaveBeenCalledWith('scroll', expect.any(Function), true);
  });

  test('above the avatar, where the HUD is at the foot, a scroll in the HUD places nothing again', async () => {
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    at.avatarTop = 300;
    const pop = await open();
    const before = pop.style.bottom;
    at.avatarTop = 200;
    await act(async () => { document.querySelector('.kb-hud-bar')!.dispatchEvent(new Event('scroll')); });
    expect(pop.style.bottom).toBe(before);
    await act(async () => { window.dispatchEvent(new Event('resize')); });
    expect(pop.style.bottom).not.toBe(before);
  });
});
