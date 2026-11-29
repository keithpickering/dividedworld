// @vitest-environment-options {"url": "https://h.test/"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootSplash, type SplashEnv } from './boot.ts';
import { SPLASH_KEY, SPLASH_TOKENS } from './stored.ts';

const LIMIT = 20_000;
const MARKUP = `<div id="kb-splash" class="kb-splash"><p id="kb-splash-text" class="kb-splash-text"></p>
<span class="kb-splash-meter" role="progressbar" aria-label="Loading the page"><span class="kb-splash-fill"></span></span></div>`;

const COLORS = ['#fffaf0', '#102030', '#eeeeee', '#ff0000', '#00ff00', '#222222', 'rgb(1, 2, 3)'];
function stored(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    v: 1, mode: 'light', fixed: false, motion: null,
    tokens: Object.fromEntries(SPLASH_TOKENS.map((t, i) => [t, COLORS[i]])), ...over,
  });
}

function setUrl(path: string): void {
  window.history.replaceState(null, '', path);
}

function boot(over: Partial<SplashEnv> = {}, text: string | null = null): void {
  bootSplash({
    doc: document,
    storage: { getItem: (k: string) => (k === SPLASH_KEY ? text : null) },
    dark: false,
    now: () => 0,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    limitMs: LIMIT,
    ...over,
  });
}

const root = () => document.documentElement;
const prop = (n: string) => root().style.getPropertyValue(n);

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = MARKUP;
  root().removeAttribute('style');
  root().removeAttribute('class');
  root().removeAttribute('aria-busy');
  root().removeAttribute('data-kb-motion');
  setUrl('/');
});
afterEach(() => vi.useRealTimers());

describe('colors', () => {
  it('adds the kb-splash-js class', () => {
    boot();
    expect(root().classList.contains('kb-splash-js')).toBe(true);
  });

  it('applies stored light colors on a light device', () => {
    boot({ dark: false }, stored());
    expect(prop('--kb-splash-page-bg')).toBe('#fffaf0');
    expect(prop('--kb-splash-meter-fill')).toBe('rgb(1, 2, 3)');
  });

  it('does not apply colors read in light on a dark device when the mode was the device\'s', () => {
    boot({ dark: true }, stored());
    expect(prop('--kb-splash-page-bg')).toBe('');
  });

  it('applies fixed colors on either device and sets the motion override', () => {
    boot({ dark: true }, stored({ fixed: true, motion: 'reduce' }));
    expect(prop('--kb-splash-fg')).toBe('#102030');
    expect(root().getAttribute('data-kb-motion')).toBe('reduce');
  });

  it('leaves data-kb-motion alone when motion is null', () => {
    boot({}, stored());
    expect(root().hasAttribute('data-kb-motion')).toBe(false);
  });

  it('sets nothing for a url() value', () => {
    const tokens = Object.fromEntries(SPLASH_TOKENS.map((t, i) => [t, COLORS[i]]));
    tokens['--kb-fg'] = 'url(x)';
    expect(() => boot({}, stored({ tokens }))).not.toThrow();
    expect(prop('--kb-splash-page-bg')).toBe('');
  });

  it('sets nothing for a missing token', () => {
    const tokens = Object.fromEntries(SPLASH_TOKENS.slice(1).map((t, i) => [t, COLORS[i]]));
    boot({}, stored({ tokens }));
    expect(prop('--kb-splash-fg')).toBe('');
  });

  it('sets nothing for unparseable JSON', () => {
    expect(() => boot({}, '{nope')).not.toThrow();
    expect(prop('--kb-splash-page-bg')).toBe('');
  });

  it('sets nothing and still fills the text when there is no storage', () => {
    setUrl('/a');
    expect(() => boot({ storage: null })).not.toThrow();
    expect(prop('--kb-splash-page-bg')).toBe('');
    expect(document.getElementById('kb-splash-text')!.textContent).toBe('Opening h.test/a…');
  });

  it('does not throw when #kb-splash-text is missing, and still marks the root busy', () => {
    document.getElementById('kb-splash-text')!.remove();
    expect(() => boot()).not.toThrow();
    expect(root().getAttribute('aria-busy')).toBe('true');
  });

  it('sets nothing when getItem throws', () => {
    expect(() => boot({ storage: { getItem: () => { throw new Error('blocked'); } } })).not.toThrow();
    expect(prop('--kb-splash-page-bg')).toBe('');
  });
});

describe('the address', () => {
  it('shows the host and a shortened path, and marks the root busy', () => {
    setUrl('/t/3f2a9c1e-1111-4222-8333-444455556666');
    boot();
    expect(document.getElementById('kb-splash-text')!.textContent).toBe('Opening h.test/t/3f2a9c1e…');
    expect(root().getAttribute('aria-busy')).toBe('true');
  });

  it('waits for DOMContentLoaded while the document is loading', () => {
    setUrl('/a');
    Object.defineProperty(document, 'readyState', { value: 'loading', configurable: true });
    try {
      boot();
      expect(document.getElementById('kb-splash-text')!.textContent).toBe('');
      document.dispatchEvent(new Event('DOMContentLoaded'));
      expect(document.getElementById('kb-splash-text')!.textContent).toBe('Opening h.test/a…');
    } finally {
      delete (document as unknown as Record<string, unknown>).readyState;
    }
  });
});

describe('the limit', () => {
  it('changes nothing one millisecond before the limit', () => {
    boot();
    vi.advanceTimersByTime(LIMIT - 1);
    expect(document.querySelector('.kb-splash-meter')).not.toBeNull();
    expect(document.querySelector('h1')).toBeNull();
  });

  it('shows the failure and a Try again link at the limit', () => {
    setUrl('/t/3f2a9c1e-1111-4222-8333-444455556666?x=1');
    boot();
    vi.advanceTimersByTime(LIMIT);
    expect(document.querySelector('h1')!.textContent).toBe('This page could not be displayed');
    expect(document.querySelector('.kb-splash-meter')).toBeNull();
    expect(document.getElementById('kb-splash')!.textContent).toContain('h.test/t/3f2a9c1e…');
    const a = document.querySelector('a')!;
    expect(a.textContent).toBe('Try again');
    expect(a.getAttribute('href')).toBe('https://h.test/t/3f2a9c1e-1111-4222-8333-444455556666?x=1');
    expect(root().hasAttribute('aria-busy')).toBe(false);
  });

  it('counts from the page\'s start', () => {
    boot({ now: () => 15_000 });
    vi.advanceTimersByTime(4_999);
    expect(document.querySelector('h1')).toBeNull();
    vi.advanceTimersByTime(1);
    expect(document.querySelector('h1')).not.toBeNull();
  });

  it('leaves a claimed splash alone', () => {
    boot();
    document.getElementById('kb-splash')!.setAttribute('data-kb-claimed', '');
    vi.advanceTimersByTime(LIMIT);
    expect(document.querySelector('h1')).toBeNull();
    expect(document.querySelector('.kb-splash-meter')).not.toBeNull();
  });

  it('leaves a removed splash alone', () => {
    boot();
    document.getElementById('kb-splash')!.remove();
    expect(() => vi.advanceTimersByTime(LIMIT)).not.toThrow();
    expect(document.querySelector('h1')).toBeNull();
  });
});
