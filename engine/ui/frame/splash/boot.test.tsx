// @vitest-environment-options {"url": "https://h.test/"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootSplash, type SplashEnv } from './boot.ts';
import { SPLASH_BOARD_KEY, SPLASH_KEY, SPLASH_TOKENS } from './stored.ts';

const LIMIT = 20_000;
const GLASS_PATHS = ['/settings', '/sign-in'];
const MARKUP = `<div id="kb-splash" class="kb-splash"><p id="kb-splash-text" class="kb-splash-text"></p>
<span class="kb-splash-meter" role="progressbar" aria-label="Loading the page"><span class="kb-splash-fill"></span></span></div>`;

const COLORS = ['#fffaf0', '#102030', '#eeeeee', '#ff0000', '#00ff00', '#222222', 'rgb(1, 2, 3)', '#07050d'];
function stored(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    v: 2, mode: 'light', fixed: false, motion: null, titlebarFrom: '#112233', titlebarTo: '#445566',
    tokens: Object.fromEntries(SPLASH_TOKENS.map((t, i) => [t, COLORS[i]])), ...over,
  });
}

function setUrl(path: string): void {
  window.history.replaceState(null, '', path);
}

function boot(over: Partial<SplashEnv> = {}, text: string | null = null, board: string | null = null): void {
  bootSplash({
    doc: document,
    storage: { getItem: (k: string) => (k === SPLASH_KEY ? text : k === SPLASH_BOARD_KEY ? board : null) },
    glassPaths: GLASS_PATHS,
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

  it('sets the glass ground as --kb-splash-glass-ground, the desktop the window stands on', () => {
    boot({ dark: false }, stored());
    expect(prop('--kb-splash-glass-ground')).toBe('#07050d');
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

  it('sets the saved root font size as --kb-splash-rem, with the colors', () => {
    boot({}, stored({ rem: 24 }));
    expect(prop('--kb-splash-rem')).toBe('24px');
  });

  it('sets 16px for a record saved before the size was, and the size and motion even when the colors do not apply', () => {
    boot({}, stored());
    expect(prop('--kb-splash-rem')).toBe('16px');
    root().removeAttribute('style');
    boot({ dark: true }, stored({ rem: 24, motion: 'reduce' }));
    expect(prop('--kb-splash-page-bg')).toBe('');
    expect(prop('--kb-splash-rem')).toBe('24px');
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

describe('the zone pane', () => {
  const zone = () => document.getElementById('kb-splash-tb-zone-text')!.textContent;
  const online = (value: boolean) => vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
  beforeEach(() => {
    document.body.innerHTML = `${MARKUP}<span class="kb-splash-tb-zone"><svg></svg><span id="kb-splash-tb-zone-text">Internet zone</span></span>`;
  });
  afterEach(() => vi.restoreAllMocks());

  it('says Working Offline when the browser is offline, the words the real toolbar uses', () => {
    online(false);
    boot();
    expect(zone()).toBe('Working Offline');
  });

  it('says Internet zone when the browser is online', () => {
    online(true);
    boot();
    expect(zone()).toBe('Internet zone');
  });

  it('waits for the document: the pane is not parsed yet when the script runs, and is told once DOMContentLoaded fires', () => {
    online(false);
    document.body.innerHTML = MARKUP;
    Object.defineProperty(document, 'readyState', { value: 'loading', configurable: true });
    try {
      boot();
      document.body.insertAdjacentHTML('beforeend', '<span class="kb-splash-tb-zone"><span id="kb-splash-tb-zone-text">Internet zone</span></span>');
      expect(zone()).toBe('Internet zone');
      document.dispatchEvent(new Event('DOMContentLoaded'));
      expect(zone()).toBe('Working Offline');
    } finally {
      delete (document as unknown as Record<string, unknown>).readyState;
    }
  });

  it('does not throw when the page has no zone pane (the centered meter)', () => {
    online(false);
    document.body.innerHTML = MARKUP;
    expect(() => boot()).not.toThrow();
  });
});

describe('the toolbar layout', () => {
  const marked = () => root().classList.contains('kb-splash-board');

  it('is chosen on a board path when this device last drew the board signed in', () => {
    setUrl('/t/3f2a9c1e-1111-4222-8333-444455556666');
    boot({}, null, '1');
    expect(marked()).toBe(true);
  });

  it('is chosen at / when the flag is there (the signed-in index is a board page)', () => {
    boot({}, null, '1');
    expect(marked()).toBe(true);
  });

  it('is not chosen on a glass path, even with the flag', () => {
    setUrl('/settings');
    boot({}, null, '1');
    expect(marked()).toBe(false);
  });

  it('is not chosen on a glass path with a query', () => {
    setUrl('/sign-in?next=%2F');
    boot({}, null, '1');
    expect(marked()).toBe(false);
  });

  it('is not chosen without the flag, on a board path or at / (the front door, a first visit)', () => {
    setUrl('/b/general');
    boot();
    expect(marked()).toBe(false);
    setUrl('/');
    boot();
    expect(marked()).toBe(false);
  });

  it('is not chosen for a flag that is not 1', () => {
    setUrl('/b/general');
    boot({}, null, 'true');
    expect(marked()).toBe(false);
  });

  it('is not chosen, and nothing throws, when storage throws', () => {
    setUrl('/b/general');
    expect(() => boot({ storage: { getItem: () => { throw new Error('blocked'); } } })).not.toThrow();
    expect(marked()).toBe(false);
  });

  it('shows the full address in the Address well', () => {
    document.body.innerHTML = MARKUP.replace('</div>', '<span id="kb-splash-tb-addr"></span></div>');
    setUrl('/b/general?x=1');
    boot({}, null, '1');
    expect(document.getElementById('kb-splash-tb-addr')!.textContent).toBe('https://h.test/b/general?x=1');
  });

  it('marks the root when the browser can go full screen, so the Full Screen button is drawn', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
    try {
      boot();
      expect(root().classList.contains('kb-splash-fs')).toBe(true);
    } finally {
      delete (document as unknown as Record<string, unknown>).fullscreenEnabled;
    }
    root().removeAttribute('class');
    boot();
    expect(root().classList.contains('kb-splash-fs')).toBe(false);
  });
});

describe('the title bar', () => {
  it('takes the player\'s two colors from the record', () => {
    boot({}, stored());
    expect(prop('--kb-splash-titlebar-from')).toBe('#112233');
    expect(prop('--kb-splash-titlebar-to')).toBe('#445566');
  });

  it('takes them whichever mode the colors were read in: they are the player\'s own', () => {
    boot({ dark: true }, stored());
    expect(prop('--kb-splash-titlebar-from')).toBe('#112233');
  });

  it('says the document\'s title as it stands, once the document is parsed', () => {
    document.title = 'Divided World';
    document.body.innerHTML = MARKUP.replace('</div>', '<span id="kb-splash-titlebar-title"></span></div>');
    boot();
    expect(document.getElementById('kb-splash-titlebar-title')!.textContent).toBe('Divided World');
  });

  it('shows the site\'s icon where the document has one, as the bar does, and leaves it hidden where not', () => {
    document.body.innerHTML = MARKUP.replace('</div>', '<img id="kb-splash-titlebar-icon" hidden></div>');
    boot();
    expect(document.getElementById('kb-splash-titlebar-icon')!.hasAttribute('hidden')).toBe(true);
    document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/icon.png">');
    boot();
    const icon = document.getElementById('kb-splash-titlebar-icon') as HTMLImageElement;
    expect(icon.getAttribute('src')).toBe('/icon.png');
    expect(icon.hasAttribute('hidden')).toBe(false);
    document.head.querySelector('link[rel~="icon"]')!.remove();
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
