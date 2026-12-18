import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { trophiesUi } from './cosmetics.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'trophies');
type Entry = { art: string; sprite?: { width: number; height: number } };
const entry = (key: string) => (trophiesUi as Record<string, Entry>)[key]!;
const pathOf = (art: string) => new URL(art, 'http://x.test/').pathname;

/** A PNG's size from its IHDR: bytes 16 to 23, big-endian width then height. */
function pngSize(file: string): { width: number; height: number } {
  const b = fs.readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

describe('the season places and the Boss\'s Pet are the owner\'s sprites', () => {
  test.each(['season-champion', 'season-runner-up', 'season-third'])('%s is a 14 by 16 sprite', (key) => {
    expect(entry(key).sprite).toEqual({ width: 14, height: 16 });
    expect(pathOf(entry(key).art).endsWith(`${key}.png`)).toBe(true);
  });

  test('bosss-pet is a 16 by 14 sprite', () => {
    expect(entry('bosss-pet').sprite).toEqual({ width: 16, height: 14 });
    expect(pathOf(entry('bosss-pet').art).endsWith('bosss-pet.png')).toBe(true);
  });

  test.each([
    ['employee-of-the-month', { width: 16, height: 16 }],
    ['met-the-bosss-demand', { width: 16, height: 16 }],
    ['hardcore-belt', { width: 16, height: 13 }],
  ] as const)('%s is the owner\'s sprite too', (key, size) => {
    expect(entry(key).sprite).toEqual(size);
    expect(pathOf(entry(key).art).endsWith(`${key}.png`)).toBe(true);
  });

  test.each(['season-champion', 'season-runner-up', 'season-third', 'bosss-pet', 'employee-of-the-month', 'met-the-bosss-demand', 'hardcore-belt'])('%s: the PNG\'s own size is its entry\'s sprite', (key) => {
    const file = path.join(dir, `${key}.png`);
    expect(fs.existsSync(file), `${key}.png is in the folder`).toBe(true);
    expect(pngSize(file)).toEqual(entry(key).sprite);
  });

  test('the 3D cup is gone: its render and its source folder', () => {
    expect(fs.existsSync(path.join(dir, 'season-champion.webp'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'season'))).toBe(false);
  });
});
