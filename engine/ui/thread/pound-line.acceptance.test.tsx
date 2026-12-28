/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 14): the line a Pound Act draws in its thread.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { Act } from '../data/api.ts';
import { renderInWorld } from '../test-world.tsx';
import { PoundLine } from './lines.tsx';

afterEach(() => { cleanup(); });

const draw = (kind: string, payload: Record<string, unknown>) => {
  const act = { id: 'act-1', kind, thread: 'thread-1', character: 'c1', seq: 2, createdAt: '2026-11-03T12:00:00.000Z', payload, currentPayload: payload } as unknown as Act;
  return renderInWorld(<PoundLine act={act} name="Spritey" />).container;
};
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').trim();
const line = (c: HTMLElement) => norm(c.querySelector('p.kb-act-line')?.textContent);

describe('PoundLine', () => {
  test.each([
    ['give_up', 'Spritey was given up to the Pound.'],
    ['reclaim', 'Spritey was taken back.'],
  ])('%s', (kind, sentence) => {
    expect(line(draw(kind, {}))).toBe(sentence);
  });

  test.each([
    ['placed', 'Spritey was adopted.'],
    ['nobody', 'Nobody was chosen for Spritey.'],
  ])('a placement, %s, says so and then the agency\'s line', (verdict, sentence) => {
    const c = draw('placement', { verdict, line: 'The paperwork is in order.' });
    expect(line(c).startsWith(sentence), line(c)).toBe(true);
    const all = norm(c.textContent);
    expect(all.indexOf('The paperwork is in order.')).toBeGreaterThanOrEqual(all.indexOf(sentence) + sentence.length);
  });

  test('the agency\'s line is text and never markup', () => {
    const words = '<img src=x onerror=alert(1)> [b]bold[/b] **loud** <b>no</b>';
    const c = draw('placement', { verdict: 'placed', line: words });
    expect(norm(c.textContent)).toContain(words);
    expect(c.querySelector('img, b, strong')).toBeNull();
  });
});
