/**
 * The Polaroid's sprite is a chunk of its own (docs/plans/2026-12-20-guide-polaroid-plan.md, Review focus): about 80 KB of shapes that only the
 * Strategy Guide and the welcome page draw. The board's first load is what the app's entry reaches through static imports, and `instances/divided-world/ui/index.ts`
 * is in it, so nothing reachable from there by a static import may be a `?pixel-art` module; the picture comes through a dynamic `import()`
 * (asides.tsx), which a build makes its own chunk. This walks the static imports from the instance's UI entry.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const ENTRY = path.resolve('instances/divided-world/ui/index.ts');

/** Every relative module a source file imports or re-exports statically (not `import()`), as specifiers. */
export function staticImports(source: string): string[] {
  const out: string[] = [];
  const code = source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '');
  for (const m of code.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]/gu)) out.push((m[1] ?? m[2])!);
  return out;
}

function resolve(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const file = path.resolve(path.dirname(from), spec.split('?')[0]!);
  return existsSync(file) ? file : null;
}

/** The specifiers with a query that a static walk from `entry` reaches, whole, as `file -> specifier`. */
export function reachedPixelArt(entry: string): string[] {
  const seen = new Set<string>();
  const hits: string[] = [];
  const walk = (file: string): void => {
    if (seen.has(file) || !/\.(?:tsx?|mjs)$/u.test(file)) return;
    seen.add(file);
    for (const spec of staticImports(readFileSync(file, 'utf8'))) {
      if (spec.includes('?pixel-art')) hits.push(`${path.relative('.', file)} -> ${spec}`);
      const next = resolve(file, spec);
      if (next) walk(next);
    }
  };
  walk(entry);
  return hits;
}

describe('the sprite stays out of the first load', () => {
  test('no `?pixel-art` module is reachable from the instance UI entry by a static import', () => {
    expect(reachedPixelArt(ENTRY)).toEqual([]);
  });

  test('the walk sees a static `?pixel-art` import (poison)', () => {
    expect(staticImports("import art from './x@3x.png?pixel-art';\nconst a = () => import('./y.tsx');")).toEqual(['./x@3x.png?pixel-art']);
  });
});
