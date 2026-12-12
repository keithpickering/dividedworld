/**
 * Acceptance tests for Task 4 (the limit: 90 minutes, and the job's 125): the constants, `runTimeoutMs` and
 * `parseArgs` on literals, and the workflow's timeout read from .github/workflows/mutation.yml. Boundary:
 * tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COUNT_TIMEOUT_MINUTES, DRY_RUN_TIMEOUT_MINUTES, ESTIMATE_LIMIT_MINUTES, parseArgs, runTimeoutMs } from './check-mutants.mjs';

test('the limit is 90 minutes, a dry run 12 and the count pass 3', () => {
  assert.equal(ESTIMATE_LIMIT_MINUTES, 90);
  assert.equal(DRY_RUN_TIMEOUT_MINUTES, 12);
  assert.equal(COUNT_TIMEOUT_MINUTES, 3);
});

test('mutation.yml\'s timeout-minutes covers the count pass, two dry runs, the limit and 8 minutes of checkout and install', () => {
  const yml = fs.readFileSync(new URL('../.github/workflows/mutation.yml', import.meta.url), 'utf8');
  const m = /^\s*timeout-minutes:\s*(\d+)\s*(?:#.*)?$/m.exec(yml);
  assert.ok(m, 'no timeout-minutes in mutation.yml');
  assert.ok(Number(m[1]) >= COUNT_TIMEOUT_MINUTES + 2 * DRY_RUN_TIMEOUT_MINUTES + ESTIMATE_LIMIT_MINUTES + 8, `timeout-minutes is ${m[1]}`);
  assert.ok(Number(m[1]) >= 3 + 2 * 12 + 90 + 8);
});

test('runTimeoutMs is the limit in milliseconds', () => {
  assert.equal(runTimeoutMs(90), 5_400_000);
  assert.equal(runTimeoutMs(2.5), 150_000);
});

test('parseArgs: the default limit is 90 minutes', () => {
  assert.equal(parseArgs(['--base', 'x']).limitMinutes, 90);
});
