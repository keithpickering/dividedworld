/** A time that passes between the drawing that read it as ahead and the effect that arms its timer (a slow device) still lands by itself on a page left open. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useAhead } from './until.ts';

const clock = vi.hoisted(() => ({ now: vi.fn() }));
const kayfa = vi.hoisted(() => ({ value: { api: { now: () => clock.now() as number } } }));
vi.mock('../context.tsx', () => ({ useKayfa: () => kayfa.value }));
afterEach(() => { cleanup(); clock.now.mockReset(); });

function Probe() { return <p>{useAhead(new Date(1000).toISOString()) ? 'ahead' : 'passed'}</p>; }

test('a time that passes before its timer is armed is drawn as passed', async () => {
  clock.now.mockReturnValueOnce(999).mockReturnValue(1001);
  render(<Probe />);
  expect(await screen.findByText('passed')).toBeInTheDocument();
});
