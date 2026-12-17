import { expect, test, vi } from 'vitest';
vi.mock('fake-wasm/enc.wasm?url', () => ({ default: 'mocked-url' }));
import { pick } from './enc.ts';
test('the repository\'s setup file ran, in jsdom', () => {
  expect((globalThis as any).FIXTURE_FLAG).toBe('from-setup');
  expect(typeof document).toBe('object');
});
test('returns the url when flagged', async () => { expect(await pick(true)).toBe('mocked-url'); });
test('returns none when not flagged', async () => { expect(await pick(false)).toBe('none'); });
