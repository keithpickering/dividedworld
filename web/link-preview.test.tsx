import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { defaults } from '../instances/divided-world/settings.ts';

/** What another site reads when a link to this one is shared: it fetches the page and runs none of it, so the tags are in the file itself. */
const head = new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'web/index.html'), 'utf8'), 'text/html').head;
const all = (key: string) => [...head.querySelectorAll(`meta[property="${key}"], meta[name="${key}"]`)].map((m) => m.getAttribute('content') ?? '');
const one = (key: string): string => {
  const found = all(key);
  expect(found, `the page has one ${key}`).toHaveLength(1);
  expect(found[0]!.trim(), `${key} says something`).not.toBe('');
  return found[0]!;
};

/** The size of a JPEG, from its start-of-frame marker. */
function sizeOf(jpeg: Buffer): { width: number; height: number } {
  expect(jpeg.readUInt16BE(0), 'the picture is a JPEG').toBe(0xffd8);
  for (let at = 2; at < jpeg.length; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const marker = jpeg.readUInt16BE(at);
    if (marker >= 0xffc0 && marker <= 0xffc2) return { height: jpeg.readUInt16BE(at + 5), width: jpeg.readUInt16BE(at + 7) };
  }
  throw new Error('the picture names no size');
}

describe('a shared link shows what the site is', () => {
  test('it has the site\'s title and one description, said the same way to a search and to a preview', () => {
    expect(one('og:title')).toBe(head.querySelector('title')!.textContent);
    expect(one('og:site_name')).toBe(one('og:title'));
    expect(one('og:type')).toBe('website');
    expect(one('og:description')).toBe(one('description'));
  });

  /* The file is static, so its number is typed: the front door's copy fills the same one from the setting. */
  test('the characters it promises are as many as the setting gives a player', () => {
    expect(/up to (\d+) secret characters/u.exec(one('description'))?.[1]).toBe(String(defaults.charactersPerPlayer));
  });

  test('its picture is a file this site serves, by its whole address, of the size the page says, and small enough for every site to take', () => {
    const url = new URL(one('og:image'));
    expect(url.origin).toBe('https://dw.gripe');
    const file = join(process.cwd(), 'instances/divided-world/ui/public', url.pathname);
    expect(sizeOf(readFileSync(file))).toEqual({ width: Number(one('og:image:width')), height: Number(one('og:image:height')) });
    expect(one('og:image:type')).toBe('image/jpeg');
    /* Bluesky keeps no preview picture over a million bytes. */
    expect(statSync(file).size).toBeLessThan(1_000_000);
    one('og:image:alt');
  });

  test('X shows the picture large', () => {
    expect(one('twitter:card')).toBe('summary_large_image');
  });

  /* Every path is served this one file, so an address here would name one page as all of them, and a shared guide link would be read as the front door. */
  test('it names no address of its own', () => {
    expect(all('og:url')).toEqual([]);
    expect(head.querySelector('link[rel="canonical"]')).toBeNull();
  });
});
