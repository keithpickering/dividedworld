import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Ground, useGround } from './ground.tsx';

afterEach(cleanup);
const Probe = () => <i data-testid="p">{JSON.stringify(useGround())}</i>;
const read = () => JSON.parse(screen.getByTestId('p').textContent!);
const sp = (seed: number) => ({ glyphs: '*', density: 0.05, seed, still: false });

describe('ground layers', () => {
  test('with no layer there is nothing', () => {
    render(<Probe />);
    expect(read()).toEqual({ sparkles: [] });
  });
  test('the innermost layer with inks wins', () => {
    render(<Ground layer={{ inks: ['#111111'] }}><Ground layer={{ inks: ['#222222', '#333333'] }}><Probe /></Ground></Ground>);
    expect(read().inks).toEqual(['#222222', '#333333']);
  });
  test('an inner layer without inks keeps the outer inks', () => {
    render(<Ground layer={{ inks: ['#111111'] }}><Ground layer={{ sparkle: sp(2) }}><Probe /></Ground></Ground>);
    expect(read().inks).toEqual(['#111111']);
  });
  test('every sparkle is kept, outer first', () => {
    render(<Ground layer={{ sparkle: sp(1) }}><Ground layer={{ sparkle: sp(2) }}><Probe /></Ground></Ground>);
    expect(read().sparkles.map((s: { seed: number }) => s.seed)).toEqual([1, 2]);
  });
});
