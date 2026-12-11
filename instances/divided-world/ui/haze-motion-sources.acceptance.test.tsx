/**
 * Acceptance, Task 3 (instance): the instance's hazeMotion carries one source for each of the record's (docs/plans/2026-12-11-haze-vp9-plan.md).
 */
import { describe, expect, test } from 'vitest';
import { hazeMotion } from './haze-motion.ts';
import manifest from './haze-motion/manifest.json';

describe.each(['wide', 'narrow'] as const)('hazeMotion.%s', (kind) => {
  const recorded = (manifest as any)[kind];
  const loop = (hazeMotion as any)[kind];

  test('has one source for each of the record\'s, in its order', () => {
    expect(Array.isArray(recorded.sources)).toBe(true);
    expect(loop.sources).toHaveLength(recorded.sources.length);
    expect(loop.sources.length).toBeGreaterThan(0);
  });

  test('each source has the record\'s codec and a bitrate of Math.round(bytes * 8 / seconds)', () => {
    expect(loop.sources.map((s: any) => s.codec)).toEqual(recorded.sources.map((s: any) => s.codec));
    expect(loop.sources.map((s: any) => s.bitrate)).toEqual(recorded.sources.map((s: any) => Math.round((s.bytes * 8) / recorded.seconds)));
  });

  test('each source\'s src ends in the record\'s file name\'s stem and .webm', () => {
    recorded.sources.forEach((r: any, i: number) => {
      const stem = r.file.replace(/\.webm$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(loop.sources[i].src).toMatch(new RegExp(`/${stem}[^/]*\\.webm$`));
    });
  });

  test('has no src of its own', () => {
    expect(loop.src).toBeUndefined();
  });
});
