// Acceptance tests for Task 1 of the move announcement voice plan: the names Divided World's packs go into the seed by. Written from the Spec before the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { instanceSeed } from '../../supabase/functions/_shared/seed.ts';

test('the seed\'s setting packNames names Divided World\'s Booster and Starter Pack', () => {
  const { settings } = instanceSeed(instance, { version: 1, sections: [] });
  assert.deepEqual((settings as Record<string, unknown>)['packNames'], { booster: 'Booster', starter: 'Starter Pack' });
});
