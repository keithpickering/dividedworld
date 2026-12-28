import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { PLAYER_HOSTS } from '../engine/bbcode/video.ts';
import { ASSET_CACHE_CONTROL, MAIL_HEADERS, MISSING_ASSET, SECURITY_HEADERS } from './headers.ts';

const toml = readFileSync(join(process.cwd(), 'netlify.toml'), 'utf8');
const block = (path: string): string => {
  const at = toml.indexOf(`for = "${path}"`);
  expect(at, `netlify.toml has no headers block for ${path}`).toBeGreaterThan(-1);
  const next = toml.indexOf('[[', at);
  return toml.slice(at, next < 0 ? undefined : next);
};

describe('netlify.toml and web/headers.ts are one list', () => {
  test.each(Object.entries(SECURITY_HEADERS))('%s is the same value in both', (name, value) => {
    expect(block('/*')).toContain(`${name} = ${JSON.stringify(value)}`);
  });

  test('built assets are cached as immutable', () => {
    expect(block('/assets/*')).toContain(`Cache-Control = ${JSON.stringify(ASSET_CACHE_CONTROL)}`);
  });

  test('a built file that is not there answers 404, by a rule read before the one that answers every address with the app', () => {
    const rules = toml.split('[[redirects]]').slice(1).map((r) => ({ from: /from = "([^"]*)"/u.exec(r)?.[1], to: /to = "([^"]*)"/u.exec(r)?.[1], status: /status = (\d+)/u.exec(r)?.[1], force: /force = true/u.test(r.split('[[')[0]!) }));
    expect(rules).toEqual([
      { from: '/assets/*', to: MISSING_ASSET, status: '404', force: false },
      { from: '/*', to: '/index.html', status: '200', force: false },
    ]);
    /* Netlify answers with a file of the site, so it has to be one. */
    expect(existsSync(join(process.cwd(), 'instances/divided-world/ui/public', MISSING_ASSET))).toBe(true);
  });

  test.each(Object.entries(MAIL_HEADERS))('the mail\'s files under /mail/* carry %s', (name, value) => {
    expect(block('/mail/*')).toContain(`${name} = ${JSON.stringify(value)}`);
  });

  test('the build needs no install step and no environment but the public pair', () => {
    expect(toml).toMatch(/command = "npm run build:web"/u);
    const code = toml.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    expect(code).not.toMatch(/SERVICE_ROLE|SECRET|API_KEY/iu);
  });
});

describe('the owner\'s choice, 2026-10-29: a post may show an image from any https host', () => {
  test('img-src allows https: (a poster\'s host can see who loads it; the owner chose old-forum [img])', () => {
    const img = (SECURITY_HEADERS['Content-Security-Policy'] ?? '').split(';').map((d) => d.trim()).find((d) => d.startsWith('img-src '));
    expect(img?.split(/\s+/u)).toContain('https:');
  });
  test('nothing else is opened: scripts, connections and frames stay as they were', () => {
    const csp = SECURITY_HEADERS['Content-Security-Policy'] ?? '';
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("connect-src 'self' https://*.supabase.co wss://*.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe('video: a post may play from the named providers, and nowhere else', () => {
  const directive = (name: string): string[] | undefined =>
    (SECURITY_HEADERS['Content-Security-Policy'] ?? '').split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `))?.split(/\s+/u).slice(1);
  test('frame-src is exactly the player hosts', () => {
    expect(directive('frame-src')).toEqual(PLAYER_HOSTS.map((h) => `https://${h}`));
    expect(PLAYER_HOSTS.length).toBeGreaterThan(0);
  });
  test('media-src allows https: for a file', () => {
    expect(directive('media-src')).toEqual(["'self'", 'https:']);
  });
  test('img-src still allows YouTube\'s thumbnails (any https host)', () => {
    expect(directive('img-src')).toContain('https:');
  });
});
