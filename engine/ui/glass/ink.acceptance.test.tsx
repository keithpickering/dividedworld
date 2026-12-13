/**
 * Acceptance (the glass flat controls plan, Task 1): `createInk`, the page's listener that marks the
 * glass control a press lands on (`data-kb-ink`, `--kb-ink-x/y`) and clears the mark when its
 * animation ends. It holds the listening, the motion gate, the control lookup, both presses and the end.
 */
import { afterEach, describe, expect, test } from 'vitest';
import { createInk, type InkWindow } from './ink.ts';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

interface Rig {
  win: InkWindow;
  root: HTMLElement;
  adds: Array<{ type: string; fn: EventListener }>;
  removes: Array<{ type: string; fn: EventListener }>;
  active: Map<string, EventListener>;
  media: { reduce: boolean; asked: string[] };
}

function rig(options: { media?: 'absent' | boolean } = {}): Rig {
  const root = document.createElement('html');
  const adds: Rig['adds'] = [];
  const removes: Rig['removes'] = [];
  const active = new Map<string, EventListener>();
  const media = { reduce: options.media === true, asked: [] as string[] };
  const win: InkWindow = {
    document: { documentElement: root },
    addEventListener(type, fn) {
      adds.push({ type, fn });
      active.set(type, fn);
    },
    removeEventListener(type, fn) {
      removes.push({ type, fn });
      if (active.get(type) === fn) active.delete(type);
    },
    ...(options.media === 'absent'
      ? {}
      : {
          matchMedia(query: string) {
            media.asked.push(query);
            return { matches: query === REDUCE_QUERY && media.reduce };
          },
        }),
  };
  return { win, root, adds, removes, active, media };
}

const mounted: Element[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  attrs: Record<string, string> = {},
  parent: Element = document.body,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.appendChild(node);
  if (parent === document.body) mounted.push(node);
  return node;
}

function box(node: Element, left: number, top: number): void {
  node.getBoundingClientRect = () =>
    ({ left, top, right: left + 80, bottom: top + 30, width: 80, height: 30, x: left, y: top }) as DOMRect;
}

function listener(r: Rig, type: string): EventListener {
  const fn = r.active.get(type);
  expect(fn, `a ${type} listener is on the window`).toBeTypeOf('function');
  return fn as EventListener;
}

function down(
  r: Rig,
  target: unknown,
  extra: { button?: number; clientX?: number; clientY?: number; pointerType?: string } = {},
): void {
  listener(r, 'pointerdown')({
    target,
    button: 0,
    clientX: 0,
    clientY: 0,
    pointerType: 'mouse',
    ...extra,
  } as unknown as Event);
}

function key(r: Rig, target: unknown, k: string, repeat = false): void {
  listener(r, 'keydown')({ target, key: k, repeat } as unknown as Event);
}

function ended(r: Rig, target: unknown, animationName: string): void {
  listener(r, 'animationend')({ target, animationName } as unknown as Event);
}

function cancelled(r: Rig, target: unknown, animationName: string): void {
  listener(r, 'animationcancel')({ target, animationName } as unknown as Event);
}

function xy(node: Element): [string, string] {
  const s = (node as HTMLElement).style;
  return [s.getPropertyValue('--kb-ink-x'), s.getPropertyValue('--kb-ink-y')];
}

/** Holds, and proves the ink is live by marking a probe control the test owns. */
function live(r: Rig): { release: () => void; probe: HTMLElement } {
  const release = createInk(r.win).hold();
  const probe = el('button', 'kb-glass-button');
  box(probe, 0, 0);
  down(r, probe);
  expect(probe.getAttribute('data-kb-ink')).toBe('a');
  ended(r, probe, 'kb-ink-a');
  expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  return { release, probe };
}

function held(r: Rig): { release: () => void } {
  return { release: createInk(r.win).hold() };
}

describe('listening', () => {
  test('adds no listener before the first hold', () => {
    const r = rig();
    createInk(r.win);
    expect(r.adds).toEqual([]);
    // the same ink then listens once held, so an empty list means "not yet"
    createInk(r.win).hold();
    expect(r.adds).not.toEqual([]);
  });

  test('a hold adds exactly pointerdown, keydown, animationend and animationcancel', () => {
    const r = rig();
    createInk(r.win).hold();
    expect(r.adds.map((a) => a.type).sort()).toEqual(['animationcancel', 'animationend', 'keydown', 'pointerdown']);
    for (const a of r.adds) expect(a.fn).toBeTypeOf('function');
  });

  test('a second hold adds nothing more', () => {
    const r = rig();
    const ink = createInk(r.win);
    ink.hold();
    ink.hold();
    expect(r.adds).toHaveLength(4);
  });

  test('releasing one of two holds removes nothing', () => {
    const r = rig();
    const ink = createInk(r.win);
    const first = ink.hold();
    ink.hold();
    expect(r.adds).toHaveLength(4);
    first();
    expect(r.removes).toEqual([]);
    expect(r.active.size).toBe(4);
  });

  test('releasing the last hold removes all four by the functions that were added', () => {
    const r = rig();
    const ink = createInk(r.win);
    const a = ink.hold();
    const b = ink.hold();
    expect(r.adds).toHaveLength(4);
    a();
    b();
    expect(r.removes).toHaveLength(4);
    for (const add of r.adds) {
      expect(r.removes.some((rm) => rm.type === add.type && rm.fn === add.fn)).toBe(true);
    }
    expect(r.active.size).toBe(0);
  });

  test('a release called twice releases once and leaves another hold in place', () => {
    const r = rig();
    const ink = createInk(r.win);
    const a = ink.hold();
    const b = ink.hold();
    expect(r.adds).toHaveLength(4);
    a();
    a();
    expect(r.removes).toEqual([]);
    expect(r.active.size).toBe(4);
    b();
    expect(r.removes).toHaveLength(4);
  });

  test('a release called twice after the last removes the listeners once', () => {
    const r = rig();
    const release = createInk(r.win).hold();
    expect(r.adds).toHaveLength(4);
    release();
    release();
    expect(r.removes).toHaveLength(4);
  });

  test('a hold after the last release listens again', () => {
    const r = rig();
    const ink = createInk(r.win);
    ink.hold()();
    expect(r.adds).toHaveLength(4);
    expect(r.active.size).toBe(0);
    ink.hold();
    expect(r.adds).toHaveLength(8);
    expect(r.active.size).toBe(4);
  });
});

describe('motion off', () => {
  test('root data-kb-motion reduce starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    r.root.setAttribute('data-kb-motion', 'reduce');
    down(r, probe);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(probe)).toEqual(['', '']);
  });

  test('root reduce starts nothing even when the media does not match', () => {
    const r = rig({ media: false });
    const { probe } = live(r);
    r.root.setAttribute('data-kb-motion', 'reduce');
    down(r, probe);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('no mark on the root and a matching media starts nothing', () => {
    const r = rig({ media: true });
    const root = r.root;
    root.setAttribute('data-kb-motion', 'full');
    const { probe } = live(r);
    root.removeAttribute('data-kb-motion');
    down(r, probe);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
    expect(r.media.asked).toContain(REDUCE_QUERY);
  });

  test('a root mark that is neither full nor reduce lets a matching media stop the ink', () => {
    const r = rig({ media: true });
    r.root.setAttribute('data-kb-motion', 'full');
    const { probe } = live(r);
    r.root.setAttribute('data-kb-motion', 'auto');
    down(r, probe);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a root mark that is neither full nor reduce still inks when the media does not match', () => {
    const r = rig({ media: false });
    createInk(r.win).hold();
    r.root.setAttribute('data-kb-motion', 'auto');
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('data-kb-motion full starts ink whatever the media says', () => {
    const r = rig({ media: true });
    createInk(r.win).hold();
    r.root.setAttribute('data-kb-motion', 'full');
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a window with no matchMedia is not reduced', () => {
    const r = rig({ media: 'absent' });
    expect(r.win.matchMedia).toBeUndefined();
    createInk(r.win).hold();
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('the media is asked with the reduced-motion query', () => {
    const r = rig({ media: false });
    createInk(r.win).hold();
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(r.media.asked).toContain(REDUCE_QUERY);
  });

  test('motion is read at each press, not at the hold', () => {
    const r = rig({ media: false });
    r.root.setAttribute('data-kb-motion', 'reduce');
    createInk(r.win).hold();
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    r.root.setAttribute('data-kb-motion', 'full');
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    ended(r, b, 'kb-ink-a');
    r.root.setAttribute('data-kb-motion', 'reduce');
    down(r, b);
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('the media is read at each press', () => {
    const r = rig({ media: false });
    createInk(r.win).hold();
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    ended(r, b, 'kb-ink-a');
    r.media.reduce = true;
    down(r, b);
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a key press starts nothing while motion is off', () => {
    const r = rig();
    const { probe } = live(r);
    r.root.setAttribute('data-kb-motion', 'reduce');
    key(r, probe, 'Enter');
    key(r, probe, ' ');
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a key press inks with data-kb-motion full whatever the media says', () => {
    const r = rig({ media: true });
    createInk(r.win).hold();
    r.root.setAttribute('data-kb-motion', 'full');
    const b = el('button', 'kb-glass-button');
    key(r, b, 'Enter');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });
});

describe('a pointer press on a control', () => {
  test('a primary press on a glass button sets the place and the mark', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    expect(xy(b)).toEqual(['30px', '10px']);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a second press before the end flips the mark to b and a third back to a', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.getAttribute('data-kb-ink')).toBe('b');
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a later press moves the place', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    down(r, b, { clientX: 110, clientY: 80 });
    expect(xy(b)).toEqual(['10px', '30px']);
    expect(b.getAttribute('data-kb-ink')).toBe('b');
  });

  test('a touch press on a glass tab is the same as a mouse press', () => {
    const r = rig();
    held(r);
    const t = el('button', 'kb-glass-tab');
    box(t, 100, 50);
    down(r, t, { clientX: 130, clientY: 60, pointerType: 'touch' });
    expect(xy(t)).toEqual(['30px', '10px']);
    expect(t.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a pen press is the same as a mouse press', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60, pointerType: 'pen' });
    expect(xy(b)).toEqual(['30px', '10px']);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a press on a span inside a lit control marks the control, in its box', () => {
    const r = rig();
    held(r);
    const lit = el('a', 'kb-glass-lit');
    const span = el('span', '', {}, lit);
    box(lit, 100, 50);
    box(span, 500, 500);
    down(r, span, { clientX: 130, clientY: 60 });
    expect(lit.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(lit)).toEqual(['30px', '10px']);
    expect(span.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(span)).toEqual(['', '']);
  });

  test('a press on a cell in a lit host marks the host, in the row\'s box, not the link', () => {
    const r = rig();
    held(r);
    const row = el('div', '', { 'data-kb-lit-host': '' });
    const cell = el('span', '', {}, row);
    const link = el('a', 'kb-glass-lit', {}, row);
    box(row, 100, 50);
    box(cell, 700, 700);
    box(link, 900, 900);
    down(r, cell, { clientX: 130, clientY: 60 });
    expect(row.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(row)).toEqual(['30px', '10px']);
    expect(link.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(link)).toEqual(['', '']);
  });

  test('a press on the link itself inside a lit host still marks the host', () => {
    const r = rig();
    held(r);
    const row = el('div', '', { 'data-kb-lit-host': '' });
    const link = el('a', 'kb-glass-lit', {}, row);
    box(row, 100, 50);
    box(link, 900, 900);
    down(r, link, { clientX: 130, clientY: 60 });
    expect(row.getAttribute('data-kb-ink')).toBe('a');
    expect(link.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a press on a card outside its plate marks the plate and sets no place', () => {
    const r = rig();
    held(r);
    const card = el('div', 'kb-glass-lit-host');
    const plate = el('div', 'kb-glass-lit', {}, card);
    const body = el('p', '', {}, card);
    box(card, 100, 50);
    box(plate, 100, 50);
    down(r, body, { clientX: 130, clientY: 60 });
    expect(plate.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(plate)).toEqual(['', '']);
    expect(card.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a press on a card removes a place the plate already had', () => {
    const r = rig();
    held(r);
    const card = el('div', 'kb-glass-lit-host');
    const plate = el('div', '', {}, card);
    const inner = el('span', 'kb-glass-lit', {}, plate);
    const body = el('p', '', {}, card);
    box(inner, 100, 50);
    inner.style.setProperty('--kb-ink-x', '5px');
    inner.style.setProperty('--kb-ink-y', '6px');
    down(r, body, { clientX: 130, clientY: 60 });
    expect(inner.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(inner)).toEqual(['', '']);
  });

  test('a press that is not the primary button starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    down(r, probe, { button: 2, clientX: 5, clientY: 5 });
    down(r, probe, { button: 1, clientX: 5, clientY: 5 });
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(probe)).toEqual(['', '']);
  });

  test('a press on a plain div with no host starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    const plain = el('div');
    const inner = el('span', '', {}, plain);
    down(r, inner);
    down(r, plain);
    expect(plain.hasAttribute('data-kb-ink')).toBe(false);
    expect(inner.hasAttribute('data-kb-ink')).toBe(false);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a press whose target is not an element starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    down(r, window);
    down(r, document);
    down(r, null);
    down(r, {});
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
    expect(r.root.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a disabled button starts nothing', () => {
    const r = rig();
    live(r);
    const b = el('button', 'kb-glass-button', { disabled: '' });
    box(b, 0, 0);
    down(r, b, { clientX: 5, clientY: 5 });
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('an aria-disabled control starts nothing', () => {
    const r = rig();
    live(r);
    const b = el('div', 'kb-glass-button', { 'aria-disabled': 'true' });
    box(b, 0, 0);
    down(r, b, { clientX: 5, clientY: 5 });
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('an aria-busy control starts nothing', () => {
    const r = rig();
    live(r);
    const b = el('button', 'kb-glass-button', { 'aria-busy': 'true' });
    box(b, 0, 0);
    down(r, b, { clientX: 5, clientY: 5 });
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('aria-disabled false does not stop a press', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button', { 'aria-disabled': 'false', 'aria-busy': 'false' });
    box(b, 0, 0);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a disabled lit host starts nothing', () => {
    const r = rig();
    live(r);
    const row = el('div', '', { 'data-kb-lit-host': '', 'aria-disabled': 'true' });
    const cell = el('span', '', {}, row);
    box(row, 0, 0);
    down(r, cell);
    expect(row.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('only the control is written: not the root, not the target', () => {
    const r = rig();
    held(r);
    const lit = el('a', 'kb-glass-lit');
    const span = el('span', 'inner', {}, lit);
    box(lit, 100, 50);
    r.root.setAttribute('data-kb-motion', 'full');
    down(r, span, { clientX: 130, clientY: 60 });
    expect(lit.getAttribute('data-kb-ink')).toBe('a');
    expect(span.getAttributeNames()).toEqual(['class']);
    expect(r.root.getAttributeNames()).toEqual(['data-kb-motion']);
    expect(r.root.getAttribute('style')).toBeNull();
  });
});

describe('a key press on a control', () => {
  test('Enter on a glass button removes the place and sets the mark', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    b.style.setProperty('--kb-ink-x', '30px');
    b.style.setProperty('--kb-ink-y', '10px');
    key(r, b, 'Enter');
    expect(xy(b)).toEqual(['', '']);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('Space on a glass button marks it', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    key(r, b, ' ');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('a second key press before the end flips the mark to b', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    key(r, b, 'Enter');
    key(r, b, 'Enter');
    expect(b.getAttribute('data-kb-ink')).toBe('b');
  });

  test('Enter with repeat true starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    key(r, probe, 'Enter', true);
    key(r, probe, ' ', true);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('other keys start nothing', () => {
    const r = rig();
    const { probe } = live(r);
    key(r, probe, 'a');
    key(r, probe, 'ArrowRight');
    key(r, probe, 'Tab');
    key(r, probe, 'Escape');
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a key press on a disabled button starts nothing', () => {
    const r = rig();
    live(r);
    const b = el('button', 'kb-glass-button', { disabled: '' });
    key(r, b, 'Enter');
    key(r, b, ' ');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a key press on an aria-busy control starts nothing', () => {
    const r = rig();
    live(r);
    const b = el('div', 'kb-glass-button', { 'aria-busy': 'true' });
    key(r, b, 'Enter');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('Enter on a lit host\'s cell marks the host', () => {
    const r = rig();
    held(r);
    const row = el('div', '', { 'data-kb-lit-host': '' });
    const link = el('a', 'kb-glass-lit', {}, row);
    row.style.setProperty('--kb-ink-x', '3px');
    key(r, link, 'Enter');
    expect(row.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(row)).toEqual(['', '']);
    expect(link.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a key press whose target is not an element starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    key(r, window, 'Enter');
    key(r, document, ' ');
    key(r, null, 'Enter');
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });
});

describe('a key press on an input', () => {
  test('Space on an input marks its next sibling that is a lit tab', () => {
    const r = rig();
    held(r);
    const wrap = el('div');
    const input = el('input', '', { type: 'radio' }, wrap);
    const face = el('span', 'kb-glass-tab kb-glass-lit', {}, wrap);
    face.style.setProperty('--kb-ink-x', '4px');
    key(r, input, ' ');
    expect(face.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(face)).toEqual(['', '']);
    expect(input.hasAttribute('data-kb-ink')).toBe(false);
    expect(wrap.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('Space on an input marks its next sibling that is a glass button', () => {
    const r = rig();
    held(r);
    const wrap = el('div');
    const input = el('input', '', { type: 'checkbox' }, wrap);
    const face = el('span', 'kb-glass-button', {}, wrap);
    key(r, input, ' ');
    expect(face.getAttribute('data-kb-ink')).toBe('a');
  });

  test('Space on an input inside a lit label with no such sibling marks the label', () => {
    const r = rig();
    held(r);
    const label = el('label', 'kb-glass-lit');
    const input = el('input', '', { type: 'radio' }, label);
    key(r, input, ' ');
    expect(label.getAttribute('data-kb-ink')).toBe('a');
    expect(input.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a next sibling that matches wins over a lit label around the input', () => {
    const r = rig();
    held(r);
    const label = el('label', 'kb-glass-lit');
    const input = el('input', '', { type: 'radio' }, label);
    const face = el('span', 'kb-glass-tab', {}, label);
    key(r, input, ' ');
    expect(face.getAttribute('data-kb-ink')).toBe('a');
    expect(label.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a next sibling that does not match falls through to the label around the input', () => {
    const r = rig();
    held(r);
    const label = el('label', 'kb-glass-lit');
    const input = el('input', '', { type: 'radio' }, label);
    const other = el('span', 'plain', {}, label);
    key(r, input, ' ');
    expect(label.getAttribute('data-kb-ink')).toBe('a');
    expect(other.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('Space on an input with neither a sibling nor a lit label starts nothing', () => {
    const r = rig();
    const { probe } = live(r);
    const wrap = el('div');
    const input = el('input', '', {}, wrap);
    const other = el('span', 'plain', {}, wrap);
    key(r, input, ' ');
    expect(input.hasAttribute('data-kb-ink')).toBe(false);
    expect(other.hasAttribute('data-kb-ink')).toBe(false);
    expect(wrap.hasAttribute('data-kb-ink')).toBe(false);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('Enter on an input starts nothing even with a matching sibling', () => {
    const r = rig();
    const { probe } = live(r);
    const wrap = el('div');
    const input = el('input', '', { type: 'radio' }, wrap);
    const face = el('span', 'kb-glass-tab', {}, wrap);
    key(r, input, 'Enter');
    expect(face.hasAttribute('data-kb-ink')).toBe(false);
    expect(probe.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('Enter on an input inside a lit label starts nothing', () => {
    const r = rig();
    live(r);
    const label = el('label', 'kb-glass-lit');
    const input = el('input', '', { type: 'checkbox' }, label);
    key(r, input, 'Enter');
    expect(label.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a repeating Space on an input starts nothing', () => {
    const r = rig();
    live(r);
    const wrap = el('div');
    const input = el('input', '', { type: 'radio' }, wrap);
    const face = el('span', 'kb-glass-tab', {}, wrap);
    key(r, input, ' ', true);
    expect(face.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('rule 1 is not read for an input: a lit host around it is not marked', () => {
    const r = rig();
    live(r);
    const host = el('div', '', { 'data-kb-lit-host': '' });
    const input = el('input', '', { type: 'checkbox' }, host);
    el('a', 'kb-glass-lit', {}, host);
    key(r, input, ' ');
    expect(host.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('rule 3 is not read for an input: a lit-host card around it starts nothing', () => {
    const r = rig();
    live(r);
    const card = el('div', 'kb-glass-lit-host');
    const plate = el('div', 'kb-glass-lit', {}, card);
    const input = el('input', '', {}, card);
    key(r, input, ' ');
    expect(plate.hasAttribute('data-kb-ink')).toBe(false);
    expect(card.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a disabled sibling face starts nothing', () => {
    const r = rig();
    live(r);
    const wrap = el('div');
    const input = el('input', '', { type: 'radio' }, wrap);
    const face = el('button', 'kb-glass-tab', { disabled: '' }, wrap);
    key(r, input, ' ');
    expect(face.hasAttribute('data-kb-ink')).toBe(false);
  });
});

describe('the high key', () => {
  test('a pointer press starts nothing in the high key', () => {
    const r = rig();
    held(r);
    r.root.setAttribute('data-kb-contrast', 'high');
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('a key press starts nothing in the high key', () => {
    const r = rig();
    held(r);
    r.root.setAttribute('data-kb-contrast', 'high');
    const b = el('button', 'kb-glass-button');
    key(r, b, 'Enter');
    key(r, b, ' ');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('the key is read at each press: leaving it inks again', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    r.root.setAttribute('data-kb-contrast', 'high');
    down(r, b);
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    r.root.removeAttribute('data-kb-contrast');
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('another contrast key does not stop the ink', () => {
    const r = rig();
    held(r);
    r.root.setAttribute('data-kb-contrast', 'low');
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });
});

describe('the cancel', () => {
  test('an animationcancel named kb-ink-a removes the mark and both properties', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    cancelled(r, b, 'kb-ink-a');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('an animationcancel named kb-ink-b ends a mark of b', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('b');
    cancelled(r, b, 'kb-ink-b');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('another animation name, an unmarked target or a non-element changes nothing', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    const plain = el('div');
    box(b, 0, 0);
    down(r, b);
    cancelled(r, b, 'kb-motion-in');
    cancelled(r, plain, 'kb-ink-a');
    cancelled(r, window, 'kb-ink-a');
    cancelled(r, null, 'kb-ink-a');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    expect(plain.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a press after the cancel starts at a again', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    down(r, b);
    cancelled(r, b, 'kb-ink-b');
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });
});

describe('the end', () => {
  test('an animationend named kb-ink-a removes the mark and both properties', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(b)).toEqual(['30px', '10px']);
    ended(r, b, 'kb-ink-a');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('an animationend named kb-ink-b ends a mark of b', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    down(r, b, { clientX: 130, clientY: 60 });
    expect(b.getAttribute('data-kb-ink')).toBe('b');
    ended(r, b, 'kb-ink-b');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
    expect(xy(b)).toEqual(['', '']);
  });

  test('any animation name that starts with kb-ink ends the mark', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    key(r, b, 'Enter');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    ended(r, b, 'kb-ink-plate');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('a press after the end starts at a again', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 0, 0);
    down(r, b);
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('b');
    ended(r, b, 'kb-ink-b');
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('another animation name leaves a marked control unchanged', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    ended(r, b, 'kb-motion-in');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(b)).toEqual(['30px', '10px']);
    ended(r, b, 'kb-ink-a');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('an animationend on an element with no mark changes nothing', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    const bare = el('div');
    bare.style.setProperty('--kb-ink-x', '9px');
    ended(r, bare, 'kb-ink-a');
    expect(xy(bare)).toEqual(['9px', '']);
    expect(bare.hasAttribute('data-kb-ink')).toBe(false);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('an animationend on a child of a marked control leaves the control marked', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    const inner = el('span', '', {}, b);
    box(b, 100, 50);
    down(r, b, { clientX: 130, clientY: 60 });
    ended(r, inner, 'kb-ink-a');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(b)).toEqual(['30px', '10px']);
    ended(r, b, 'kb-ink-a');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('the end clears only the element it fired on', () => {
    const r = rig();
    held(r);
    const one = el('button', 'kb-glass-button');
    const two = el('button', 'kb-glass-button');
    box(one, 0, 0);
    box(two, 0, 0);
    down(r, one, { clientX: 3, clientY: 4 });
    down(r, two, { clientX: 5, clientY: 6 });
    ended(r, one, 'kb-ink-a');
    expect(one.hasAttribute('data-kb-ink')).toBe(false);
    expect(two.getAttribute('data-kb-ink')).toBe('a');
    expect(xy(two)).toEqual(['5px', '6px']);
  });

  test('the end ends a plate marked from its card', () => {
    const r = rig();
    held(r);
    const card = el('div', 'kb-glass-lit-host');
    const plate = el('div', 'kb-glass-lit', {}, card);
    const body = el('p', '', {}, card);
    down(r, body);
    expect(plate.getAttribute('data-kb-ink')).toBe('a');
    ended(r, plate, 'kb-ink-a');
    expect(plate.hasAttribute('data-kb-ink')).toBe(false);
  });

  test('an animationend whose target is not an element changes nothing', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    down(r, b);
    ended(r, window, 'kb-ink-a');
    ended(r, document, 'kb-ink-a');
    ended(r, null, 'kb-ink-a');
    expect(b.getAttribute('data-kb-ink')).toBe('a');
  });

  test('the end happens while motion is off', () => {
    const r = rig();
    held(r);
    const b = el('button', 'kb-glass-button');
    down(r, b);
    expect(b.getAttribute('data-kb-ink')).toBe('a');
    r.root.setAttribute('data-kb-motion', 'reduce');
    ended(r, b, 'kb-ink-a');
    expect(b.hasAttribute('data-kb-ink')).toBe(false);
  });
});
