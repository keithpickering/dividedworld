/**
 * Acceptance: the control hints part (docs/plans/2026-12-26-control-hints-plan.md, Task 1). Written from the plan's Spec
 * before the code; laid in unchanged by the build.
 *
 * That an arrow key was pressed is remembered for the life of the page, so each test takes a fresh module (`vi.resetModules`
 * and a dynamic import), which stands for a fresh page. jsdom has no `matchMedia`; a test that needs a touch device stubs one.
 */
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ControlHint } from './ControlHints.tsx';

type Part = typeof import('./ControlHints.tsx')['ControlHints'];
let ControlHints: Part;

beforeEach(async () => {
  vi.resetModules();
  ({ ControlHints } = await import('./ControlHints.tsx'));
});
afterEach(() => { vi.unstubAllGlobals(); });

const MOVE_REACT: readonly ControlHint[] = [{ keys: ['arrows'], label: 'Move' }, { keys: ['enter'], label: 'React' }];
const EVERY_KEY: readonly ControlHint[] = [
  ...MOVE_REACT,
  { keys: [{ key: '+', cap: '+', name: 'Plus' }, { key: '-', cap: '\u2212', name: 'Minus' }], label: 'Resize' },
  { keys: [{ key: ' ', cap: 'Space' }], label: 'Flip' },
  { keys: [{ key: 'Escape', cap: 'Esc' }], label: 'Back' },
];
const ARROWS = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
const ALL_KEYS = [...ARROWS, 'Enter', '+', '-', ' ', 'Escape'];

/** A device whose `(pointer: coarse)` answers `coarse`, and can change its answer. Every other query does not match. */
function device(coarse: boolean) {
  let value = coarse;
  const listeners = new Set<(e: { matches: boolean; media: string }) => void>();
  vi.stubGlobal('matchMedia', (media: string) => {
    const isPointer = /\(\s*pointer\s*:\s*coarse\s*\)/.test(media);
    const add = (l: (e: { matches: boolean; media: string }) => void) => { if (isPointer) listeners.add(l); };
    const remove = (l: (e: { matches: boolean; media: string }) => void) => { listeners.delete(l); };
    return {
      media,
      get matches() { return isPointer && value; },
      onchange: null,
      addEventListener: (_type: string, l: (e: { matches: boolean; media: string }) => void) => add(l),
      removeEventListener: (_type: string, l: (e: { matches: boolean; media: string }) => void) => remove(l),
      addListener: add,
      removeListener: remove,
    };
  });
  return {
    change(next: boolean) {
      value = next;
      act(() => { for (const l of [...listeners]) l({ matches: next, media: '(pointer: coarse)' }); });
    },
  };
}

const roots = (el: HTMLElement) => el.querySelectorAll('.kb-control-hints');
/** The one root, which is all the part draws. */
function rootOf(container: HTMLElement): HTMLElement {
  expect(container.children).toHaveLength(1);
  expect(roots(container)).toHaveLength(1);
  expect(container.firstElementChild).toHaveClass('kb-control-hints');
  return container.firstElementChild as HTMLElement;
}
/** What a screen reader is given: the text outside every `aria-hidden="true"` element. */
function readOut(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
  return copy.textContent ?? '';
}
const hiddenText = (root: HTMLElement) => [...root.querySelectorAll('[aria-hidden="true"]')]
  .filter((el) => !el.parentElement?.closest('[aria-hidden="true"]'))
  .map((el) => el.textContent ?? '').join(' ');
const keysDrawn = (root: HTMLElement) => [...root.querySelectorAll('[data-kb-key]')];
const lit = (el: HTMLElement) => [...el.querySelectorAll('[data-kb-down]')].map((k) => k.getAttribute('data-kb-key')).sort();

const down = (key: string, more: object = {}) => fireEvent.keyDown(document.body, { key, ...more });
const up = (key: string) => fireEvent.keyUp(document.body, { key });

describe('when it shows', () => {
  test('with no matchMedia it is drawn at once, as one root element', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(container);
  });

  test('where (pointer: coarse) does not match it is drawn at once', () => {
    device(false);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(container);
  });

  for (const arrow of ARROWS) {
    test(`where (pointer: coarse) matches, nothing is drawn until ${arrow} is pressed, and it stays after the key is let go`, () => {
      device(true);
      const { container } = render(<ControlHints hints={MOVE_REACT} />);
      expect(container.childNodes).toHaveLength(0);
      down(arrow);
      rootOf(container);
      up(arrow);
      rootOf(container);
    });
  }

  test('an arrow pressed anywhere on the page, far from the part, makes it appear', () => {
    device(true);
    const { container } = render(<><section><input aria-label="elsewhere" /></section><div data-testid="here"><ControlHints hints={MOVE_REACT} /></div></>);
    const here = container.querySelector<HTMLElement>('[data-testid="here"]')!;
    expect(here.childNodes).toHaveLength(0);
    fireEvent.keyDown(container.querySelector('input')!, { key: 'ArrowDown' });
    rootOf(here);
  });

  test('no other key makes it appear; an arrow after them does', () => {
    device(true);
    const { container } = render(<ControlHints hints={EVERY_KEY} />);
    for (const key of ['Enter', 'Tab', 'Escape', 'a', ' ', '+', '-', 'Home', 'End', 'Shift']) {
      down(key);
      up(key);
      expect(container.childNodes, key).toHaveLength(0);
    }
    down('ArrowRight');
    rootOf(container);
  });

  test('every part mounted when the first arrow is pressed appears', () => {
    device(true);
    const one = render(<ControlHints hints={MOVE_REACT} />);
    const two = render(<ControlHints hints={EVERY_KEY} />);
    expect(one.container.childNodes).toHaveLength(0);
    expect(two.container.childNodes).toHaveLength(0);
    down('ArrowUp');
    rootOf(one.container);
    rootOf(two.container);
  });

  test('a part mounted later on the same page, after an arrow, is drawn at once', () => {
    device(true);
    const first = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowLeft');
    up('ArrowLeft');
    first.unmount();
    const later = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(later.container);
  });

  test('an arrow pressed while no part is mounted, before the first or after one is gone, is not heard', () => {
    device(true);
    down('ArrowDown');
    up('ArrowDown');
    const first = render(<ControlHints hints={MOVE_REACT} />);
    expect(first.container.childNodes).toHaveLength(0);
    first.unmount();
    down('ArrowDown');
    up('ArrowDown');
    const second = render(<ControlHints hints={MOVE_REACT} />);
    expect(second.container.childNodes).toHaveLength(0);
    down('ArrowDown');
    rootOf(second.container);
  });

  test('when (pointer: coarse) stops matching while it is mounted, it is drawn', () => {
    const pointer = device(true);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    expect(container.childNodes).toHaveLength(0);
    pointer.change(false);
    rootOf(container);
  });
});

describe('what is read out', () => {
  const cases: readonly (readonly [string, readonly ControlHint[], string])[] = [
    ['the arrows and Enter', MOVE_REACT, 'Arrow keys: Move. Enter: React.'],
    ['two keys by their names, joined by "and"', [{ keys: [{ key: '+', cap: '+', name: 'Plus' }, { key: '-', cap: '\u2212', name: 'Minus' }], label: 'Resize' }], 'Plus and Minus: Resize.'],
    ['the cap where a key has no name', [{ keys: [{ key: ' ', cap: 'Space' }], label: 'Flip' }, { keys: [{ key: 'Escape', cap: 'Esc' }], label: 'Back' }], 'Space: Flip. Esc: Back.'],
    ['three keys in one hint, and the label as given', [{ keys: ['arrows', 'enter', { key: 'q', cap: 'Q' }], label: 'do THE thing' }], 'Arrow keys and Enter and Q: do THE thing.'],
    ['every hint in order, one space apart', EVERY_KEY, 'Arrow keys: Move. Enter: React. Plus and Minus: Resize. Space: Flip. Esc: Back.'],
  ];
  for (const [what, hints, line] of cases) {
    test(`reads ${what}`, () => {
      const { container } = render(<ControlHints hints={hints} />);
      const root = rootOf(container);
      expect(readOut(root)).toBe(line);
      const holders = [...root.querySelectorAll('*')].filter((el) => el.textContent === line && !el.closest('[aria-hidden="true"]'));
      expect(holders.length).toBeGreaterThan(0);
      /* Nothing outside the hidden part names itself by an attribute either. */
      const spoken = [root, ...root.querySelectorAll('[aria-label], [aria-labelledby], [title], [alt]')]
        .filter((el) => !el.closest('[aria-hidden="true"]') && ['aria-label', 'aria-labelledby', 'title', 'alt'].some((a) => el.getAttribute(a)));
      expect(spoken).toEqual([]);
    });
  }
});

describe('what is drawn', () => {
  test('the arrows are four keys, up, left, down and right in that order, and Enter is one that holds the word', () => {
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    const keys = keysDrawn(rootOf(container));
    expect(keys.map((k) => k.getAttribute('data-kb-key'))).toEqual([...ARROWS, 'Enter']);
    expect(keys[4]!.textContent).toContain('Enter');
    for (const k of keys) expect(k.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  test('any other key is one element carrying its KeyboardEvent.key and holding its cap', () => {
    const { container } = render(<ControlHints hints={EVERY_KEY} />);
    const keys = keysDrawn(rootOf(container));
    expect(keys.map((k) => k.getAttribute('data-kb-key'))).toEqual(ALL_KEYS);
    for (const [key, cap] of [['+', '+'], ['-', '\u2212'], [' ', 'Space'], ['Escape', 'Esc']] as const) {
      const el = keys.find((k) => k.getAttribute('data-kb-key') === key)!;
      expect(el.textContent).toContain(cap);
      expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  test('each label is drawn once in the hidden part', () => {
    const { container } = render(<ControlHints hints={EVERY_KEY} />);
    const drawn = hiddenText(rootOf(container));
    for (const { label } of EVERY_KEY) expect(drawn.split(label), label).toHaveLength(2);
  });

  test('there is no button, link or tab stop', () => {
    const { container } = render(<ControlHints hints={EVERY_KEY} />);
    const root = rootOf(container);
    expect(root.querySelectorAll('a[href], area[href], button, input, select, textarea, summary, iframe, [contenteditable], [role="button"], [role="link"]')).toHaveLength(0);
    expect([root, ...root.querySelectorAll<HTMLElement>('[tabindex]')].filter((el) => el.hasAttribute('tabindex') && el.tabIndex >= 0)).toEqual([]);
  });
});

describe('lit', () => {
  for (const key of ALL_KEYS) {
    test(`${JSON.stringify(key)} is lit, and only it, from its keydown until its keyup`, () => {
      const { container } = render(<ControlHints hints={EVERY_KEY} />);
      rootOf(container);
      expect(lit(container)).toEqual([]);
      down(key);
      expect(lit(container)).toEqual([key]);
      up(key === 'Enter' ? 'Tab' : 'Enter');
      expect(lit(container)).toEqual([key]);
      up(key);
      expect(lit(container)).toEqual([]);
    });
  }

  test('a key pressed anywhere on the page lights', () => {
    const { container } = render(<><input aria-label="elsewhere" /><ControlHints hints={MOVE_REACT} /></>);
    const input = container.querySelector('input')!;
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(lit(container)).toEqual(['Enter']);
    fireEvent.keyUp(input, { key: 'Enter' });
    expect(lit(container)).toEqual([]);
  });

  test('a repeated keydown changes nothing, and one keyup clears it', () => {
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowDown');
    down('ArrowDown', { repeat: true });
    down('ArrowDown', { repeat: true });
    expect(lit(container)).toEqual(['ArrowDown']);
    up('ArrowDown');
    expect(lit(container)).toEqual([]);
  });

  test('two keys held are both lit, and each goes out with its own keyup', () => {
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowUp');
    down('ArrowRight');
    expect(lit(container)).toEqual(['ArrowRight', 'ArrowUp']);
    up('ArrowUp');
    expect(lit(container)).toEqual(['ArrowRight']);
    up('ArrowRight');
    expect(lit(container)).toEqual([]);
  });

  test('a blur of the window clears every lit key', () => {
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowUp');
    down('Enter');
    expect(lit(container)).toEqual(['ArrowUp', 'Enter']);
    fireEvent.blur(window);
    expect(lit(container)).toEqual([]);
  });

  test('focus moving from one element to another leaves a held key lit', () => {
    const { container } = render(<><button type="button">one</button><button type="button">two</button><ControlHints hints={MOVE_REACT} /></>);
    const [one, two] = [...container.querySelectorAll('button')];
    act(() => one!.focus());
    fireEvent.keyDown(one!, { key: 'ArrowRight' });
    act(() => two!.focus());
    expect(lit(container)).toEqual(['ArrowRight']);
    fireEvent.keyUp(two!, { key: 'ArrowRight' });
    expect(lit(container)).toEqual([]);
  });

  test('the arrow that makes a hidden part appear is lit in it, until it is let go', () => {
    device(true);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowLeft');
    rootOf(container);
    expect(lit(container)).toEqual(['ArrowLeft']);
    up('ArrowLeft');
    expect(lit(container)).toEqual([]);
  });

  test('a key that no hint names lights nothing', () => {
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(container);
    for (const key of ['a', 'Escape', 'Tab', ' ', 'Home']) {
      down(key);
      expect(lit(container), key).toEqual([]);
      up(key);
    }
    down('Enter');
    expect(lit(container)).toEqual(['Enter']);
  });

  test('lighting a key never prevents its default, on keydown or keyup', () => {
    const { container } = render(<><button type="button">elsewhere</button><ControlHints hints={EVERY_KEY} /></>);
    const button = container.querySelector('button')!;
    for (const key of ALL_KEYS) {
      expect(fireEvent.keyDown(button, { key }), `${key} down`).toBe(true);
      expect(lit(container), key).toEqual([key]);
      expect(fireEvent.keyUp(button, { key }), `${key} up`).toBe(true);
    }
    expect(fireEvent.keyDown(button, { key: 'Tab' })).toBe(true);
  });

  test('the first arrow on a touch device is not prevented either', () => {
    device(true);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    expect(fireEvent.keyDown(document.body, { key: 'ArrowDown' })).toBe(true);
    rootOf(container);
  });
});

describe('propagation', () => {
  test('the part never stops it: the page hears every keydown and keyup the part lights', () => {
    const { container } = render(<><button type="button">elsewhere</button><ControlHints hints={EVERY_KEY} /></>);
    const button = container.querySelector('button')!;
    const heard: string[] = [];
    const places = [['target', button, false], ['document', document, false], ['window', window, false], ['window, capture', window, true]] as const;
    const listeners = places.map(([where, at, capture]) => {
      const listener = (e: Event) => { heard.push(`${where} ${e.type}`); };
      at.addEventListener('keydown', listener, capture);
      at.addEventListener('keyup', listener, capture);
      return () => { at.removeEventListener('keydown', listener, capture); at.removeEventListener('keyup', listener, capture); };
    });
    try {
      for (const key of ALL_KEYS) {
        heard.length = 0;
        fireEvent.keyDown(button, { key });
        expect(lit(container), key).toEqual([key]);
        fireEvent.keyUp(button, { key });
        expect([...heard].sort(), key).toEqual(places.flatMap(([where]) => [`${where} keydown`, `${where} keyup`]).sort());
      }
    } finally {
      for (const remove of listeners) remove();
    }
  });

  const STOPPERS = [['the element the key is pressed on', 'target', false], ['the document, in the capture phase', 'document', true]] as const;
  for (const [who, where, capture] of STOPPERS) {
    test(`a key whose propagation is stopped by ${who} is still heard: it shows the part, lights and goes out`, () => {
      device(true);
      const { container } = render(<><button type="button">elsewhere</button><div data-testid="here"><ControlHints hints={MOVE_REACT} /></div></>);
      const button = container.querySelector('button')!;
      const here = container.querySelector<HTMLElement>('[data-testid="here"]')!;
      const at = where === 'target' ? button : document;
      const stop = (e: Event) => { e.stopPropagation(); };
      at.addEventListener('keydown', stop, capture);
      at.addEventListener('keyup', stop, capture);
      try {
        fireEvent.keyDown(button, { key: 'ArrowDown' });
        rootOf(here);
        expect(lit(here)).toEqual(['ArrowDown']);
        fireEvent.keyUp(button, { key: 'ArrowDown' });
        expect(lit(here)).toEqual([]);
      } finally {
        at.removeEventListener('keydown', stop, capture);
        at.removeEventListener('keyup', stop, capture);
      }
    });
  }
});

describe('the edges', () => {
  test('with no hints nothing is drawn, and it is drawn once there are some', () => {
    const { container, rerender } = render(<ControlHints hints={[]} />);
    expect(container.childNodes).toHaveLength(0);
    rerender(<ControlHints hints={MOVE_REACT} />);
    rootOf(container);
    rerender(<ControlHints hints={[]} />);
    expect(container.childNodes).toHaveLength(0);
  });

  test('when (pointer: coarse) starts matching while it is mounted, it is hidden, until an arrow is pressed', () => {
    const pointer = device(false);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(container);
    pointer.change(true);
    expect(container.childNodes).toHaveLength(0);
    down('ArrowUp');
    rootOf(container);
  });

  test('an arrow pressed on a device that was not coarse is remembered: it stays when (pointer: coarse) starts matching', () => {
    const pointer = device(false);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowRight');
    up('ArrowRight');
    pointer.change(true);
    rootOf(container);
  });

  test('an arrow pressed with no matchMedia is remembered for a part mounted later on a coarse device', () => {
    vi.stubGlobal('matchMedia', undefined);
    const first = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(first.container);
    down('ArrowLeft');
    up('ArrowLeft');
    first.unmount();
    device(true);
    const later = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(later.container);
  });

  test('a non-arrow key already held when an arrow makes it appear is lit too, and one let go before is not', () => {
    device(true);
    const { container } = render(<ControlHints hints={EVERY_KEY} />);
    down(' ');
    up(' ');
    down('Enter');
    expect(container.childNodes).toHaveLength(0);
    down('ArrowUp');
    rootOf(container);
    expect(lit(container)).toEqual(['ArrowUp', 'Enter']);
    up('Enter');
    expect(lit(container)).toEqual(['ArrowUp']);
  });

  test('a key held since before it was mounted is not lit, a repeat included; pressed again it is', () => {
    const first = render(<ControlHints hints={MOVE_REACT} />);
    down('Enter');
    down('ArrowUp');
    expect(lit(first.container)).toEqual(['ArrowUp', 'Enter']);
    const later = render(<ControlHints hints={MOVE_REACT} />);
    rootOf(later.container);
    expect(lit(later.container)).toEqual([]);
    down('Enter', { repeat: true });
    down('ArrowUp', { repeat: true });
    expect(lit(later.container)).toEqual([]);
    expect(lit(first.container)).toEqual(['ArrowUp', 'Enter']);
    up('Enter');
    up('ArrowUp');
    down('Enter');
    expect(lit(later.container)).toEqual(['Enter']);
  });

  for (const modifier of ['altKey', 'ctrlKey', 'metaKey'] as const) {
    test(`a keydown with ${modifier} held lights no key`, () => {
      const { container } = render(<ControlHints hints={EVERY_KEY} />);
      rootOf(container);
      for (const key of ALL_KEYS) {
        down(key, { [modifier]: true });
        expect(lit(container), key).toEqual([]);
        up(key);
      }
      down('Enter');
      expect(lit(container)).toEqual(['Enter']);
    });

    test(`an arrow with ${modifier} held neither shows it nor is remembered`, () => {
      device(true);
      const first = render(<ControlHints hints={MOVE_REACT} />);
      for (const arrow of ARROWS) {
        down(arrow, { [modifier]: true });
        expect(first.container.childNodes, arrow).toHaveLength(0);
        up(arrow);
      }
      const later = render(<ControlHints hints={MOVE_REACT} />);
      expect(later.container.childNodes).toHaveLength(0);
      down('ArrowUp');
      rootOf(first.container);
      rootOf(later.container);
    });
  }

  test('Shift does not matter: an arrow with it held shows the part and lights', () => {
    device(true);
    const { container } = render(<ControlHints hints={MOVE_REACT} />);
    down('ArrowDown', { shiftKey: true });
    rootOf(container);
    expect(lit(container)).toEqual(['ArrowDown']);
    up('ArrowDown');
    expect(lit(container)).toEqual([]);
  });

  test('a key is compared exactly, case included', () => {
    const { container } = render(<ControlHints hints={[{ keys: [{ key: 'q', cap: 'Q' }], label: 'Quote' }]} />);
    rootOf(container);
    down('Q', { shiftKey: true });
    expect(lit(container)).toEqual([]);
    up('Q');
    down('q', { shiftKey: true });
    expect(lit(container)).toEqual(['q']);
  });
});
