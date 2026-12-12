/**
 * The resting hairline, a button's and a tab's, on the control pane's worst pixel, in each instance's own keys. The engine's test
 * (engine/ui/glass/parts.test.tsx) holds the tokens' defaults to 3:1; an instance's glass.json sets
 * the real colors and strengths, and the engine may not read it, so the composition side does. The disabled edge is not held; the hairline is, by the owner's
 * answer of 2026-12-12 (engine/ui/glass/border-contrast.ts). A primary's ink on its fill is held by tools/check-glass-contrast.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BORDER_RULES, borderContrast, resolveColor, tokenDefaults } from '../../engine/ui/glass/border-contrast.ts';
import { contrastRatio } from '../../tools/check-glass-contrast.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...p: string[]) => fs.readFileSync(path.join(root, ...p), 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const ceilings = JSON.parse(read('e2e', 'glass-ceilings.json')) as Record<string, { surfaces: Record<string, { worst: number; narrowWorst?: number; panes?: Record<string, { worst: number; solidWorst: number }> }> }>;
const smoke = Math.max(...Object.values(ceilings).flatMap((i) => Object.values(i.surfaces).flatMap((x) => [x.panes?.['control']?.worst ?? 0, x.panes?.['control']?.solidWorst ?? 0])));
const parts = strip(read('engine', 'ui', 'glass', 'parts.css'));
const tabs = strip(read('engine', 'ui', 'glass', 'tabs.css'));
const defaults = tokenDefaults(strip(read('engine', 'ui', 'glass', 'tokens.css')));

/** An instance key's tokens over the defaults: its colors, and the strengths its glass.json sets for every key. */
const varsOf = (glass: { strengths?: Record<string, number> }, tokens: Record<string, { value: string }>): Record<string, string> => ({
  ...defaults,
  ...Object.fromEntries(Object.entries(glass.strengths ?? {}).map(([step, pct]) => [`--kb-glass-strength-${step}`, `${pct}%`])),
  ...Object.fromEntries(Object.entries(tokens).map(([a, b]) => [a, b.value])),
});

const instances = fs.readdirSync(path.join(root, 'instances')).filter((n) => fs.existsSync(path.join(root, 'instances', n, 'ui', 'glass.json')));

describe("a resting control's hairline in each instance's keys", () => {
  test('finds an instance', () => expect(instances.length).toBeGreaterThan(0));
  for (const name of instances) {
    const glass = JSON.parse(read('instances', name, 'ui', 'glass.json')) as { keys: Record<string, Record<string, { value: string }>>; strengths?: Record<string, number> };
    for (const [key, tokens] of Object.entries(glass.keys)) {
      const vars = varsOf(glass, tokens);
      /* The primary's ring and fill mix at the glass's strengths, which the instance sets beside its keys (apply.ts). */
      test(`${name}'s ${key} key: the hairline mixes at ${name}'s own strengths, not the defaults`, () => {
        for (const [step, pct] of Object.entries(glass.strengths ?? {})) expect(vars[`--kb-glass-strength-${step}`]).toBe(`${pct}%`);
        const odd = { ...glass, strengths: { ...glass.strengths, dense: 1 } };
        expect(varsOf(odd, tokens)['--kb-glass-strength-dense']).toBe('1%');
      });
      for (const [kind, sel] of BORDER_RULES) {
        test(`${name}'s ${key} key: the ${kind} hairline reaches 3:1 on the control pane's worst pixel`, () => {
          expect(borderContrast(kind === 'tab' ? tabs : parts, sel, vars, smoke)).toBeGreaterThanOrEqual(3);
        });
        test(`${name}'s ${key} key: the ${kind} check fails on a hairline no brighter than the pane (the poison)`, () => {
          expect(borderContrast(kind === 'tab' ? tabs : parts, sel, { ...vars, '--kb-glass-text': '#202020' }, smoke)).toBeLessThan(3);
        });
      }
    }
  }
});

/*
 * A spent mark (engine/ui/cards/marks.css; spent-marks design, section 2) is still a button, so its gray border, the glass text mixed toward
 * transparent and drawn over the ground it sits on, is held to 3:1 against that ground in each instance's keys.
 */
const marksCss = strip(read('engine', 'ui', 'cards', 'marks.css'));
const spentLine = /\.kb-mark\.kb-meta-tile\[data-kb-spent='true'\]\s*\{[^}]*--kb-meta-line:\s*([^;]+);/.exec(marksCss)?.[1]?.trim();

describe("a spent mark's border in each instance's keys", () => {
  test('finds the spent mark\'s border', () => expect(spentLine).toBeDefined());
  for (const name of instances) {
    const glass = JSON.parse(read('instances', name, 'ui', 'glass.json')) as { keys: Record<string, Record<string, { value: string }>>; strengths?: Record<string, number> };
    for (const [key, tokens] of Object.entries(glass.keys)) {
      const vars = varsOf(glass, tokens);
      /* The primary's ring and fill mix at the glass's strengths, which the instance sets beside its keys (apply.ts). */
      test(`${name}'s ${key} key: the ring and fill mix at ${name}'s own strengths, not the defaults`, () => {
        for (const [step, pct] of Object.entries(glass.strengths ?? {})) expect(vars[`--kb-glass-strength-${step}`]).toBe(`${pct}%`);
        const odd = { ...glass, strengths: { ...glass.strengths, dense: 1 } };
        expect(varsOf(odd, tokens)['--kb-glass-strength-dense']).toBe('1%');
      });
      test(`${name}'s ${key} key: the spent border reaches 3:1 on the ground`, () => {
        const line = resolveColor(spentLine!, vars);
        const ground = resolveColor(vars['--kb-glass-ground']!, vars);
        const under = [ground.r, ground.g, ground.b];
        const mixed = [line.r, line.g, line.b].map((x, i) => x * line.a + under[i]! * (1 - line.a));
        expect(contrastRatio(mixed as never, under as never)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
