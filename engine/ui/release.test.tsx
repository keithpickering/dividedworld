import { afterEach, describe, expect, test, vi } from 'vitest';
import { asksToLeave, codeFileFailed, openPage, releasedSince, reloadPage } from './release.ts';

describe('a failed import of a code file, by each browser\'s own words', () => {
  test.each([
    ['Chromium', new TypeError('Failed to fetch dynamically imported module: https://x.test/assets/Jobs-abc.js')],
    ['Firefox', new TypeError('error loading dynamically imported module: https://x.test/assets/Jobs-abc.js')],
    ['Safari', new TypeError('Importing a module script failed.')],
    ['Safari, answered with a page', new TypeError("'text/html' is not a valid JavaScript MIME type.")],
    ['the bundler, for the screen\'s stylesheet', new Error('Unable to preload CSS for /assets/Jobs-abc.css')],
  ])('%s', (_, error) => { expect(codeFileFailed(error)).toBe(true); });
  test.each([
    ['a script that throws', new TypeError("Cannot read properties of undefined (reading 'x')")],
    ['a read that failed', new TypeError('Failed to fetch')],
    ['nothing at all', undefined],
    ['a string', 'Importing a module script failed.'],
  ])('not %s', (_, error) => { expect(codeFileFailed(error)).toBe(false); });
});

describe('whether the site has been released since this page opened', () => {
  const page = (src: string) => `<!doctype html><html><head><script src="/assets/splash-1.js"></script><script type="module" crossorigin src="${src}"></script></head></html>`;
  const opened = (src: string) => { document.head.innerHTML = `<script src="/assets/splash-0.js"></script><script type="module" src="${src}"></script>`; };
  const answers = (body: string, init?: ResponseInit) => { const f = vi.fn(async (..._: Parameters<typeof fetch>) => new Response(body, init)); vi.stubGlobal('fetch', f); return f; };
  const ask = () => releasedSince(window, new AbortController().signal);
  afterEach(() => { vi.unstubAllGlobals(); document.head.innerHTML = ''; });

  test('the site\'s page starts from another script: it has, and no cache was asked', async () => {
    opened('/assets/index-old.js');
    const f = answers(page('/assets/index-new.js'));
    expect(await ask()).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]![0]).toBe('/');
    expect(f.mock.calls[0]![1]).toMatchObject({ cache: 'no-store' });
  });
  test('the same script: it has not', async () => {
    opened('/assets/index-old.js');
    answers(page('/assets/index-old.js'));
    expect(await ask()).toBe(false);
  });
  test('offline, a refusal, a page that is not the app, or a page here that names no script: not known, so it has not', async () => {
    opened('/assets/index-old.js');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await ask()).toBe(false);
    answers(page('/assets/index-new.js'), { status: 503 });
    expect(await ask()).toBe(false);
    answers('<p>Password</p>');
    expect(await ask()).toBe(false);
    document.head.innerHTML = '';
    answers(page('/assets/index-new.js'));
    expect(await ask()).toBe(false);
  });
});

test('whether the page holds work the browser would ask about', () => {
  expect(asksToLeave(window)).toBe(false);
  const warn = (e: Event) => { e.preventDefault(); };
  window.addEventListener('beforeunload', warn);
  expect(asksToLeave(window)).toBe(true);
  window.removeEventListener('beforeunload', warn);
  expect(asksToLeave(window)).toBe(false);
});

/* jsdom loads no page, so the window's own three ways to load one are stood in for. */
test('each way to load a page is the window\'s own', () => {
  const did: string[] = [];
  const w = { location: { assign: (to: string) => did.push(`assign ${to}`), replace: (to: string) => did.push(`replace ${to}`), reload: () => did.push('reload') } } as unknown as Window;
  openPage(w, '/jobs', false);
  openPage(w, '/jobs', true);
  reloadPage(w);
  expect(did).toEqual(['assign /jobs', 'replace /jobs', 'reload']);
});
