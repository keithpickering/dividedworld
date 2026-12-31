import { afterEach, describe, expect, test } from 'vitest';
import { hudTopOf, placePopover, toolbarHeight, type Box } from './place.ts';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });
/* A 1000x500 window whose HUD starts at y=450, a popover 300 wide and 200 tall, and a 4px gap and margin. */
const base = { viewport: { width: 1000, height: 500 }, hudTop: 450, size: { width: 300, height: 200 }, container: box(20, 80, 900, 40) };

afterEach(() => document.documentElement.style.removeProperty('--kb-toolbar-height'));

describe('placing the desktop popover', () => {
  test('on a board page it is held below the browser toolbar (--kb-toolbar-height), not 4px from the window\'s top; without the variable it is unchanged', () => {
    const scrolledOut = { ...base, container: box(20, 0, 900, 40), button: box(20, -300, 60, 20) };
    expect(0 + placePopover(scrolledOut).top).toBe(4);
    document.documentElement.style.setProperty('--kb-toolbar-height', '30px');
    expect(0 + placePopover(scrolledOut).top).toBe(30 + 4);
    /* Above the button it has 30px less room. */
    const crowded = { ...base, hudTop: 300, size: { width: 300, height: 400 }, container: box(20, 200, 900, 40), button: box(20, 200, 60, 20) };
    expect(placePopover(crowded).maxHeight).toBe(200 - 4 - 34);
  });

  test('a rem toolbar height is resolved against the root font size, so it follows the player\'s text size', () => {
    document.documentElement.style.setProperty('--kb-toolbar-height', '1.875rem');
    const root = document.documentElement.style;
    root.fontSize = '32px';
    try {
      expect(toolbarHeight()).toBe(60);
      root.fontSize = '16px';
      expect(toolbarHeight()).toBe(30);
    } finally {
      root.removeProperty('font-size');
    }
  });

  test('goes below the button when it fits above the HUD', () => {
    const p = placePopover({ ...base, button: box(20, 80, 60, 20) });
    expect(p).toMatchObject({ side: 'below', top: 100 + 4 - 80, left: 0, maxHeight: null });
  });

  test('goes above the button when below would run under the HUD', () => {
    const p = placePopover({ ...base, container: box(20, 380, 900, 40), button: box(20, 400, 60, 20) });
    expect(p).toMatchObject({ side: 'above', top: 400 - 4 - 200 - 380, maxHeight: null });
  });

  test('takes the roomier side and scrolls when neither fits', () => {
    const p = placePopover({ ...base, hudTop: 300, size: { width: 300, height: 400 }, container: box(20, 200, 900, 40), button: box(20, 200, 60, 20) });
    expect(p.side).toBe('above');
    expect(p.maxHeight).toBe(200 - 4 - 4);
    expect(200 + p.top).toBe(4); // its top edge is the margin below the viewport's top
  });

  test('is kept inside the window when its button has scrolled out of it, above or below', () => {
    const up = placePopover({ ...base, container: box(20, 0, 900, 40), button: box(20, -300, 60, 20) });
    expect(up.side).toBe('below');
    expect(0 + up.top).toBe(4);
    const down = placePopover({ ...base, hudTop: 500, container: box(20, 0, 900, 40), button: box(20, 900, 60, 20) });
    expect(down.side).toBe('above');
    expect(0 + down.top + 200).toBe(500 - 4);
  });

  test('is pulled back inside the right edge', () => {
    const p = placePopover({ ...base, container: box(900, 80, 80, 40), button: box(900, 80, 60, 20) });
    expect(900 + p.left + 300).toBe(1000 - 4);
  });

  test('is pulled back inside the left edge, and narrowed when the window is narrower than it', () => {
    expect(placePopover({ ...base, container: box(-10, 80, 900, 40), button: box(-10, 80, 60, 20) }).left).toBe(4 + 10);
    const narrow = placePopover({ ...base, viewport: { width: 200, height: 500 }, button: box(20, 80, 60, 20) });
    expect(narrow.maxWidth).toBe(200 - 8);
  });
});

describe('a left limit', () => {
  test('holds the popover right of it and narrows it to what is left; with none, the window\'s own edge', () => {
    const held = placePopover({ ...base, minLeft: 120, button: box(20, 80, 60, 20) });
    expect(20 + held.left).toBe(124);
    expect(held.maxWidth).toBe(1000 - 120 - 8);
    expect(placePopover({ ...base, button: box(20, 80, 60, 20) })).toEqual(placePopover({ ...base, minLeft: 0, button: box(20, 80, 60, 20) }));
    /* One wider than the room beside the limit ends at the window's right. */
    const wide = placePopover({ ...base, minLeft: 800, button: box(20, 80, 60, 20) });
    expect(20 + wide.left).toBe(804);
    expect(wide.maxWidth).toBe(192);
  });
});

describe('the HUD\'s top where the HUD is at the side', () => {
  const rect = (top: number, height: number) => () => ({ top, height, bottom: top + height, left: 0, right: 0, width: 0 }) as DOMRect;
  afterEach(() => { document.documentElement.removeAttribute('data-kb-hud'); document.body.innerHTML = ''; });

  function hud(late: number | null): void {
    document.body.innerHTML = `<section class="kb-hud">${late === null ? '' : '<p class="kb-hud-late"></p>'}</section>`;
    document.querySelector<HTMLElement>('.kb-hud')!.getBoundingClientRect = rect(0, 390);
    const note = document.querySelector<HTMLElement>('.kb-hud-late');
    if (note) note.getBoundingClientRect = late === 0 ? rect(0, 0) : rect(late!, 390 - late!);
  }

  test('is the window\'s foot, or the late note\'s top', () => {
    hud(null);
    expect(hudTopOf(390)).toBe(0);
    document.documentElement.setAttribute('data-kb-hud', 'side');
    expect(hudTopOf(390)).toBe(390);
    hud(340);
    expect(hudTopOf(390)).toBe(340);
    expect(hudTopOf(300)).toBe(300);
    hud(0);
    expect(hudTopOf(390)).toBe(390);
  });
});
