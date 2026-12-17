/**
 * The ink's module, the builder's part (the glass flat controls plan, Task 1): the page's one `ink` is made on the real window at its
 * first hold and not before, `useInk` holds while a component is mounted, and `KayfaProvider` holds the page's ink. `createInk` itself
 * is the acceptance pack's (`ink.acceptance.test.tsx`).
 */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { createInk, ink, useInk, type Ink, type InkWindow } from './ink.ts';

afterEach(() => vi.restoreAllMocks());

function counted() {
  const add = vi.spyOn(window, 'addEventListener');
  const remove = vi.spyOn(window, 'removeEventListener');
  const types = (spy: typeof add) => spy.mock.calls.map((c) => c[0]).filter((t) => ['pointerdown', 'keydown', 'animationend', 'animationcancel'].includes(t)).sort();
  return { added: () => types(add), removed: () => types(remove) };
}

describe('ink, the page\'s one', () => {
  test('importing the module added no listener, and a hold makes it on the real window', () => {
    const c = counted();
    expect(c.added()).toEqual([]);
    const release = ink.hold();
    expect(c.added()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
    const button = document.createElement('button');
    button.className = 'kb-glass-button';
    document.body.appendChild(button);
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(button.getAttribute('data-kb-ink')).toBe('a');
    button.remove();
    release();
    expect(c.removed()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
  });

  test('a second hold on the page\'s ink is the same ink: nothing is added again', () => {
    const c = counted();
    const a = ink.hold();
    const b = ink.hold();
    expect(c.added()).toHaveLength(4);
    a();
    expect(c.removed()).toEqual([]);
    b();
    expect(c.removed()).toHaveLength(4);
  });
});

describe('useInk', () => {
  function Holder({ source }: { source?: Ink }) {
    useInk(source);
    return null;
  }

  function fake() {
    const holds: Array<{ released: number }> = [];
    const source: Ink = { hold() { const h = { released: 0 }; holds.push(h); return () => { h.released += 1; }; } };
    return { source, holds };
  }

  test('holds on mount and releases on unmount', () => {
    const { source, holds } = fake();
    const view = render(<Holder source={source} />);
    expect(holds).toHaveLength(1);
    expect(holds[0]!.released).toBe(0);
    view.unmount();
    expect(holds[0]!.released).toBe(1);
    expect(holds).toHaveLength(1);
  });

  test('a rerender with the same source holds once; a new source moves the hold', () => {
    const one = fake();
    const two = fake();
    const view = render(<Holder source={one.source} />);
    view.rerender(<Holder source={one.source} />);
    expect(one.holds).toHaveLength(1);
    view.rerender(<Holder source={two.source} />);
    expect(one.holds[0]!.released).toBe(1);
    expect(two.holds).toHaveLength(1);
  });

  test('with no source it holds the page\'s ink', () => {
    const c = counted();
    const view = render(<Holder />);
    expect(c.added()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
    view.unmount();
    expect(c.removed()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
  });
});

describe('KayfaProvider', () => {
  test('holds the page\'s ink while mounted', () => {
    const c = counted();
    const view = render(<KayfaProvider value={{} as unknown as Kayfa}>x</KayfaProvider>);
    expect(c.added()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
    expect(c.removed()).toEqual([]);
    view.unmount();
    expect(c.removed()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
  });
});

describe('createInk on a window', () => {
  function win(root: Element): InkWindow & { fire(type: string, e: unknown): void } {
    const map = new Map<string, EventListener>();
    return {
      document: { documentElement: root },
      addEventListener: (t, l) => { map.set(t, l); },
      removeEventListener: (t) => { map.delete(t); },
      fire: (t, e) => map.get(t)?.(e as Event),
    };
  }

  test('the pointer handler reads no layout when no control is under the press', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const plain = document.createElement('div');
    const rect = vi.spyOn(plain, 'getBoundingClientRect');
    w.fire('pointerdown', { target: plain, button: 0, clientX: 1, clientY: 1 });
    expect(rect).not.toHaveBeenCalled();
  });

  test('a press on nothing lit runs one closest', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const plain = document.createElement('div');
    const closest = vi.spyOn(plain, 'closest');
    w.fire('pointerdown', { target: plain, button: 0, clientX: 1, clientY: 1 });
    w.fire('keydown', { target: plain, key: ' ', repeat: false });
    expect(closest).toHaveBeenCalledTimes(2);
  });

  test('a card\'s own press still finds the plate, a host its host and a control its control', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const card = document.createElement('div');
    card.className = 'kb-glass-lit-host';
    card.innerHTML = '<span class="kb-glass-lit"><i></i></span><b></b>';
    const host = document.createElement('div');
    host.setAttribute('data-kb-lit-host', '');
    host.innerHTML = '<a class="kb-glass-button"></a>';
    const inHost = host.firstElementChild as Element;
    w.fire('pointerdown', { target: card.querySelector('b'), button: 0, clientX: 1, clientY: 1 });
    expect(card.querySelector('.kb-glass-lit')?.getAttribute('data-kb-ink')).toBe('a');
    w.fire('pointerdown', { target: inHost, button: 0, clientX: 1, clientY: 1 });
    expect(host.hasAttribute('data-kb-ink')).toBe(true);
    expect(inHost.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('the motion setting is asked only once a live control is found', () => {
    const asked = vi.fn(() => ({ matches: false }));
    const w = { ...win(document.documentElement), matchMedia: asked };
    createInk(w).hold();
    const plain = document.createElement('div');
    w.fire('pointerdown', { target: plain, button: 0, clientX: 1, clientY: 1 });
    w.fire('keydown', { target: plain, key: ' ', repeat: false });
    const off = document.createElement('button');
    off.className = 'kb-glass-button';
    off.disabled = true;
    w.fire('pointerdown', { target: off, button: 0, clientX: 1, clientY: 1 });
    w.fire('keydown', { target: off, key: 'Enter', repeat: false });
    expect(asked).not.toHaveBeenCalled();
    const live = document.createElement('button');
    live.className = 'kb-glass-button';
    w.fire('pointerdown', { target: live, button: 0, clientX: 1, clientY: 1 });
    expect(asked).toHaveBeenCalledTimes(1);
  });

  test('the pointer handler reads layout once for a control', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const b = document.createElement('button');
    b.className = 'kb-glass-button';
    const rect = vi.spyOn(b, 'getBoundingClientRect');
    w.fire('pointerdown', { target: b, button: 0, clientX: 1, clientY: 1 });
    expect(rect).toHaveBeenCalledTimes(1);
  });

  test('a card\'s plate is its .kb-glass-lit alone, not a button or tab before it', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const card = document.createElement('div');
    card.className = 'kb-glass-lit-host';
    card.innerHTML = '<button class="kb-glass-button">b</button><span class="kb-glass-tab">t</span><p class="plain">x</p><div class="kb-glass-lit">plate</div>';
    document.body.appendChild(card);
    w.fire('pointerdown', { target: card.querySelector('.plain'), button: 0, clientX: 1, clientY: 1 });
    expect(card.querySelector('.kb-glass-lit')!.getAttribute('data-kb-ink')).toBe('a');
    expect(card.querySelector('.kb-glass-button')!.hasAttribute('data-kb-ink')).toBe(false);
    expect(card.querySelector('.kb-glass-tab')!.hasAttribute('data-kb-ink')).toBe(false);
    const bare = document.createElement('div');
    bare.className = 'kb-glass-lit-host';
    bare.innerHTML = '<button class="kb-glass-button">b</button><p class="plain">x</p>';
    document.body.appendChild(bare);
    w.fire('pointerdown', { target: bare.querySelector('.plain'), button: 0, clientX: 1, clientY: 1 });
    expect(bare.querySelector('.kb-glass-button')!.hasAttribute('data-kb-ink')).toBe(false);
    card.remove(); bare.remove();
  });

  test('an SVG control\'s mark ends as an HTML one\'s does', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'kb-glass-lit');
    document.body.appendChild(svg);
    w.fire('pointerdown', { target: svg, button: 0, clientX: 1, clientY: 1 });
    expect(svg.getAttribute('data-kb-ink')).toBe('a');
    w.fire('animationend', { target: svg, animationName: 'kb-ink-a' });
    expect(svg.hasAttribute('data-kb-ink')).toBe(false);
    expect(svg.style.getPropertyValue('--kb-ink-x')).toBe('');
    svg.remove();
  });

  test('an animation event with no name, on a control or not, changes nothing and throws nothing', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const b = document.createElement('button');
    b.className = 'kb-glass-button';
    expect(() => w.fire('animationend', { target: b })).not.toThrow();
    w.fire('pointerdown', { target: b, button: 0, clientX: 1, clientY: 1 });
    expect(() => w.fire('animationcancel', { target: b })).not.toThrow();
    expect(() => w.fire('animationend', { target: b })).not.toThrow();
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a second press cancels the first pulse, and that cancel leaves the second pulse\'s mark', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const b = document.createElement('button');
    b.className = 'kb-glass-button';
    document.body.appendChild(b);
    w.fire('pointerdown', { target: b, button: 0, clientX: 1, clientY: 1 });
    w.fire('pointerdown', { target: b, button: 0, clientX: 1, clientY: 1 });
    expect(b.getAttribute('data-kb-ink')).toBe('b');
    /* Renaming the animation from a to b cancels a: that cancel is the first pulse's, not the second's. */
    w.fire('animationcancel', { target: b, animationName: 'kb-ink-a' });
    w.fire('animationcancel', { target: b, animationName: 'kb-ink-row-a' });
    expect(b.getAttribute('data-kb-ink')).toBe('b');
    w.fire('animationcancel', { target: b, animationName: 'kb-ink-row-b' });
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    b.remove();
  });

  test('a control that leaves the page before its animation ends is marked once and left as it is', () => {
    const w = win(document.documentElement);
    createInk(w).hold();
    const b = document.createElement('button');
    b.className = 'kb-glass-button';
    document.body.appendChild(b);
    w.fire('pointerdown', { target: b, button: 0, clientX: 1, clientY: 1 });
    b.remove();
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });
});
