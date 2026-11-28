import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { GroundLayer, useGround } from './ground.tsx';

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
    render(<GroundLayer inks={['#111111']}><GroundLayer inks={['#222222', '#333333']}><Probe /></GroundLayer></GroundLayer>);
    expect(read().inks).toEqual(['#222222', '#333333']);
  });
  test('an inner layer without inks keeps the outer inks', () => {
    render(<GroundLayer inks={['#111111']}><GroundLayer sparkle={sp(2)}><Probe /></GroundLayer></GroundLayer>);
    expect(read().inks).toEqual(['#111111']);
  });
  test('every sparkle is kept, outer first', () => {
    render(<GroundLayer sparkle={sp(1)}><GroundLayer sparkle={sp(2)}><Probe /></GroundLayer></GroundLayer>);
    expect(read().sparkles.map((s: { seed: number }) => s.seed)).toEqual([1, 2]);
  });
  test('inks and a sparkle combine in a single layer', () => {
    render(<GroundLayer inks={['#111111']} sparkle={sp(7)}><Probe /></GroundLayer>);
    expect(read().inks).toEqual(['#111111']);
    expect(read().sparkles.map((s: { seed: number }) => s.seed)).toEqual([7]);
  });
  test('the value is the same object across a re-render with the same props', () => {
    const seen: unknown[] = [];
    const Spy = () => { seen.push(useGround()); return null; };
    const inks = ['#111111'];
    const sparkle = sp(3);
    const tree = <GroundLayer inks={inks} sparkle={sparkle}><Spy /></GroundLayer>;
    const { rerender } = render(tree);
    rerender(<GroundLayer inks={inks} sparkle={sparkle}><Spy /></GroundLayer>);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen[seen.length - 1]).toBe(seen[0]);
  });
});
