/**
 * Acceptance for Task 6 of docs/plans/2027-01-01-connected-accounts-plan.md: the links page's sentence for a connection flag.
 * The signal is not in LinkFlag's union on main, so the flag is read as the function's own parameter.
 */
import { expect, test } from 'vitest';
import { flagSentence } from './Links.tsx';

test('10. a connection flag says both accounts used the same provider account', () => {
  const flag = {
    id: 1, signal: 'connection', at: '2026-10-29T12:00:00.000Z', evidence: { provider: 'discord' },
    a: { account: 'a', characters: ['Wren'] }, b: { account: 'b', characters: ['Yarrow'] },
  } as unknown as Parameters<typeof flagSentence>[0];
  expect(flagSentence(flag)).toBe('Both accounts used the same Discord account to sign in, or tried to.');
});
