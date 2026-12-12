import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Captions } from './Captions.tsx';
import { createCaptions, QUIET_MS, SAID_MS, type Captions as Store } from './captions.ts';

let store: Store;
beforeEach(() => { store = createCaptions(); });
afterEach(() => {
  document.documentElement.removeAttribute('data-kb-motion');
  document.documentElement.style.removeProperty('--kb-captions-measured');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const status = () => screen.getByRole('status');
const bar = () => document.querySelector('.kb-captions-bar');
const bars = () => [...document.querySelectorAll<HTMLElement>('.kb-captions-bar')];
const stack = () => document.querySelector<HTMLElement>('.kb-captions');

describe('the caption bar', () => {
  test('is in the page with a polite live region, and draws nothing with nothing to say', () => {
    render(<Captions store={store} />);
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(bar()).toBeNull();
    expect(status().textContent).toBe('');
  });

  test('a say draws its words in sentence case and the live region holds them', () => {
    render(<Captions store={store} />);
    act(() => store.say({ kind: 'important', text: 'Crowd laughs', ink: 'var(--kb-glass-salty)', ms: 5000 }));
    expect(bar()?.textContent).toBe('Crowd laughs');
    expect(status().textContent).toBe('Crowd laughs');
    expect(stack()?.getAttribute('aria-hidden')).toBe('true');
    const dot = bar()?.querySelector<HTMLElement>('.kb-captions-dot');
    expect(dot?.style.background).toContain('--kb-glass-salty');
  });

  test('it goes after ms', async () => {
    render(<Captions store={store} />);
    act(() => store.say({ kind: 'important', text: 'Boo', ms: 40 }));
    expect(bar()).not.toBeNull();
    await waitFor(() => expect(bar()).toBeNull(), { timeout: 2000 });
  });

  test('a hold is drawn in italic and is not announced', () => {
    render(<Captions store={store} />);
    act(() => store.hold('loop', { kind: 'important', text: 'Crowd murmuring' }));
    expect(bar()?.textContent).toBe('Crowd murmuring');
    expect(bar()?.getAttribute('data-held')).toBe('true');
    expect(status().textContent).toBe('');
  });

  test('a say over a hold stands with it, newest last, and the hold is alone once the say ends', async () => {
    render(<Captions store={store} />);
    act(() => store.hold('loop', { kind: 'important', text: 'Crowd murmuring' }));
    act(() => store.say({ kind: 'important', text: 'Boom', ms: 40 }));
    expect(bars().map((b) => b.textContent)).toEqual(['Crowd murmuring', 'Boom']);
    expect(status().textContent).toBe('Boom');
    await waitFor(() => expect(bars().map((b) => b.textContent)).toEqual(['Crowd murmuring']), { timeout: 2000 });
    expect(bar()?.getAttribute('data-held')).toBe('true');
  });

  test('--kb-captions-measured is set while a caption shows (its height and the gap under it) and cleared after', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 30, width: 100, top: 0, left: 0, right: 100, bottom: 30, x: 0, y: 0, toJSON: () => ({}) });
    const root = document.documentElement;
    render(<Captions store={store} />);
    expect(root.style.getPropertyValue('--kb-captions-measured')).toBe('');
    act(() => store.say({ kind: 'important', text: 'Cheers', ms: 40 }));
    expect(root.style.getPropertyValue('--kb-captions-measured')).toBe('40px'); /* the stack's height, 30, and the gap */
    await waitFor(() => expect(root.style.getPropertyValue('--kb-captions-measured')).toBe(''), { timeout: 2000 });
  });

  describe('over a dialog', () => {
    const rect = (r: { left: number; top: number; right: number; bottom: number }) => ({ ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, toJSON: () => ({}) });
    /* A dialog's laid-out box is its offsets in the overlay (an animation's scale and translate move its rect and no offset), so the rect the test gives it is a wrong one, as an entrance's is. */
    const withDialog = (box: { left: number; top: number; right: number; bottom: number }, overlayTop = 0) => {
      const scrim = document.createElement('div');
      scrim.className = 'kb-glass kb-glass-overlay';
      const dialog = document.createElement('div');
      dialog.className = 'kb-glass-dialog';
      dialog.setAttribute('role', 'dialog');
      scrim.append(dialog);
      document.body.append(scrim);
      scrim.getBoundingClientRect = () => rect({ left: 0, top: overlayTop, right: 1280, bottom: 800 });
      const at = { offsetParent: scrim, offsetLeft: box.left, offsetTop: box.top - overlayTop, offsetWidth: box.right - box.left, offsetHeight: box.bottom - box.top };
      for (const [k, value] of Object.entries(at)) Object.defineProperty(dialog, k, { value, configurable: true });
      dialog.getBoundingClientRect = () => rect({ left: box.left + 90, top: box.top + 90, right: box.left + 91, bottom: box.top + 91 });
      return scrim;
    };
    /* The stack rests at 730 to 760, and a lift moves it as the transform would. */
    const measure = (el: HTMLElement) => {
      if (!el.classList.contains('kb-captions')) return rect({ left: 0, top: 0, right: 0, bottom: 0 });
      const lift = parseFloat(el.style.getPropertyValue('--kb-captions-lift') || '0');
      return rect({ left: 540, top: 730 - lift, right: 740, bottom: 760 - lift });
    };

    afterEach(() => { document.querySelectorAll('.kb-glass-overlay').forEach((el) => el.remove()); });

    test('a bar clear of the dialog is raised above its scrim, and keeps its place', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 400, top: 100, right: 880, bottom: 600 });
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      await waitFor(() => expect(stack()?.getAttribute('data-over-scrim')).toBe('true'));
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('0px');
      scrim.remove();
      await waitFor(() => expect(stack()?.getAttribute('data-over-scrim')).toBeNull());
    });

    test('a bar that meets the dialog is lifted to rest above it', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 0, top: 400, right: 1280, bottom: 790 });
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      await waitFor(() => expect(stack()?.getAttribute('data-over-scrim')).toBe('true'));
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('370px');
      scrim.remove();
    });

    test('the lift property is cleared, not only the attribute, when the dialog goes', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 0, top: 400, right: 1280, bottom: 790 });
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      await waitFor(() => expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('370px'));
      scrim.remove();
      await waitFor(() => expect(stack()?.getAttribute('data-over-scrim')).toBeNull());
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('');
    });

    test('once placed, the lift is the same a few frames later: the bar does not oscillate', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 0, top: 400, right: 1280, bottom: 790 });
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      await waitFor(() => expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('370px'));
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('370px');
      }
      scrim.remove();
    });

    test('where no room is left above the box the bar stays under the scrim, with no raise and no lift', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 0, top: 20, right: 1280, bottom: 790 });
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      expect(stack()?.getAttribute('data-over-scrim')).toBeNull();
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('');
      scrim.remove();
    });

    test('a lift that would climb over the chrome above the overlay is no room', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      /* The overlay starts at 60; the box's top, 80, leaves the lifted bar's top at 40. */
      const scrim = withDialog({ left: 0, top: 80, right: 1280, bottom: 790 }, 60);
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      expect(stack()?.getAttribute('data-over-scrim')).toBeNull();
      scrim.remove();
    });

    test('a line that goes while the dialog stays open takes the raise and the lift with it', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 0, top: 400, right: 1280, bottom: 790 });
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 80 }));
      await waitFor(() => expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('370px'));
      await waitFor(() => expect(bar()).toBeNull(), { timeout: 2000 });
      expect(scrim.isConnected).toBe(true);
      expect(stack()?.getAttribute('data-over-scrim')).toBeNull();
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('');
      scrim.remove();
    });

    test('three lines meeting a dialog with no room above stay under the scrim', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return measure(this); });
      const scrim = withDialog({ left: 0, top: 20, right: 1280, bottom: 790 });
      render(<Captions store={store} />);
      act(() => { store.say({ kind: 'important', text: 'One', ms: 60_000 }); store.say({ kind: 'important', text: 'Two', ms: 60_000 }); store.say({ kind: 'important', text: 'Three', ms: 60_000 }); });
      expect(bars()).toHaveLength(3);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      expect(stack()?.getAttribute('data-over-scrim')).toBeNull();
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('');
      scrim.remove();
    });

    test('with no line the stack does no layout work: a dialog opening, closing or a resize reads nothing and asks for no frame', async () => {
      const reads = vi.fn();
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('kb-captions')) reads();
        return measure(this);
      });
      render(<Captions store={store} />);
      const frames = vi.spyOn(window, 'requestAnimationFrame');
      reads.mockClear();
      const scrim = withDialog({ left: 0, top: 400, right: 1280, bottom: 790 });
      window.dispatchEvent(new Event('resize'));
      await new Promise((r) => setTimeout(r, 0));
      scrim.remove();
      await new Promise((r) => setTimeout(r, 0));
      expect(reads).not.toHaveBeenCalled();
      expect(frames).not.toHaveBeenCalled();
    });

    test('with no dialog the bar is not raised and carries no lift', () => {
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Cheers', ms: 60_000 }));
      expect(stack()?.getAttribute('data-over-scrim')).toBeNull();
      expect((stack() as HTMLElement).style.getPropertyValue('--kb-captions-lift')).toBe('');
    });
  });

  const osReduces = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('prefers-reduced-motion'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  const goesAtOnce = () => {
    vi.useFakeTimers();
    try {
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Boo', ms: 100 }));
      expect(bar()).not.toBeNull();
      act(() => { vi.advanceTimersByTime(100); });
      return bar() === null;
    } finally {
      vi.useRealTimers();
    }
  };

  test('under the player\'s reduced motion it goes at once, with no fade to wait for', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    expect(goesAtOnce()).toBe(true);
  });

  test('under the device\'s reduced motion, with no choice made, it goes at once', () => {
    osReduces();
    expect(goesAtOnce()).toBe(true);
  });

  test('the player\'s full motion beats the device\'s reduced motion: the fade is waited for', () => {
    osReduces();
    document.documentElement.setAttribute('data-kb-motion', 'full');
    expect(goesAtOnce()).toBe(false);
  });

  test('a short say leaves the live region after SAID_MS even though the say ended sooner', () => {
    vi.useFakeTimers();
    try {
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Boo', ms: 500 }));
      act(() => { vi.advanceTimersByTime(600); });
      expect(status().textContent).toBe('Boo');
      act(() => { vi.advanceTimersByTime(SAID_MS); });
      expect(status().textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  test('two different says draw two bars, the first said first in the document', () => {
    render(<Captions store={store} />);
    act(() => store.say({ kind: 'important', text: 'A chair clatters', ms: 5000 }));
    act(() => store.say({ kind: 'important', text: 'A steel chair clangs', ms: 5000 }));
    expect(bars().map((b) => b.textContent)).toEqual(['A chair clatters', 'A steel chair clangs']);
    expect(bars().every((b) => b.parentElement === stack())).toBe(true);
  });

  test('a say repeated draws one bar whose text ends x2, and a single say draws no count', () => {
    render(<Captions store={store} />);
    act(() => store.say({ kind: 'important', text: 'A steel chair clangs', ms: 5000 }));
    expect(document.querySelector('.kb-captions-count')).toBeNull();
    expect(bar()?.textContent).toBe('A steel chair clangs');
    act(() => store.say({ kind: 'important', text: 'A steel chair clangs', ms: 5000 }));
    expect(bars()).toHaveLength(1);
    expect(bar()?.textContent).toBe('A steel chair clangs×2');
    expect(bar()?.querySelector('.kb-captions-count')?.textContent).toBe('×2');
  });

  test('a held line\'s bar is data-held, and a said line\'s is not', () => {
    render(<Captions store={store} />);
    act(() => store.hold('loop', { kind: 'important', text: 'Crowd murmuring' }));
    act(() => store.say({ kind: 'important', text: 'Boom', ms: 5000 }));
    const [held, said] = bars();
    expect(held!.getAttribute('data-held')).toBe('true');
    expect(said!.hasAttribute('data-held')).toBe(false);
  });

  test('with full motion a new bar carries a transform while it enters', () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    render(<Captions store={store} />);
    act(() => store.say({ kind: 'important', text: 'Boo', ms: 5000 }));
    expect(bars()[0]?.style.transform).toContain('translateY');
  });

  test('with reduced motion a bar has no transform, and is gone the moment the store drops it', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    vi.useFakeTimers();
    try {
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'Boo', ms: 100 }));
      expect(bar()).not.toBeNull();
      expect(bars()[0]?.style.transform === '' || bars()[0]?.style.transform === 'none').toBe(true);
      act(() => { vi.advanceTimersByTime(100); });
      expect(bar()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test('the live region holds a first say\'s text, and after three repeats and QUIET_MS, the total', () => {
    vi.useFakeTimers();
    try {
      render(<Captions store={store} />);
      act(() => store.say({ kind: 'important', text: 'A steel chair clangs', ms: 10_000 }));
      expect(status().textContent).toBe('A steel chair clangs');
      act(() => store.say({ kind: 'important', text: 'A steel chair clangs', ms: 10_000 }));
      act(() => store.say({ kind: 'important', text: 'A steel chair clangs', ms: 10_000 }));
      expect(status().textContent).toBe('A steel chair clangs');
      act(() => { vi.advanceTimersByTime(QUIET_MS); });
      expect([...status().querySelectorAll('p')].map((p) => p.textContent)).toContain('A steel chair clangs, 3 times');
    } finally {
      vi.useRealTimers();
    }
  });

  test('unmounting removes --kb-captions-measured', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 30, width: 100, top: 0, left: 0, right: 100, bottom: 30, x: 0, y: 0, toJSON: () => ({}) });
    const view = render(<Captions store={store} />);
    act(() => store.say({ kind: 'important', text: 'Cheers', ms: 5000 }));
    expect(document.documentElement.style.getPropertyValue('--kb-captions-measured')).not.toBe('');
    view.unmount();
    expect(document.documentElement.style.getPropertyValue('--kb-captions-measured')).toBe('');
  });
});
