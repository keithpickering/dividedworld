/**
 * useWindowed's first render: the board is already windowed on first paint under a windowed browser, before any effect runs, so there is no
 * maximized flash. Rendered to a string, which runs no effects, so only the initial read can answer.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useWindowed } from './windowed.ts';

function Probe() { return <span>{useWindowed() ? 'windowed' : 'maximized'}</span>; }

afterEach(() => { vi.unstubAllGlobals(); });

describe('useWindowed', () => {
  test('the first render, before any effect, is already windowed when the browser is wide', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    expect(renderToString(<Probe />)).toContain('windowed');
  });

  test('the first render is maximized when the browser is narrow', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    expect(renderToString(<Probe />)).toContain('maximized');
  });
});
