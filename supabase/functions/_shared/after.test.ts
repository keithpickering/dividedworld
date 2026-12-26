import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterInTheEdge, afterTheAnswer } from './after.ts';
import { deployedDeps } from './handler.ts';

const wait = (ms = 0) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

test('after the answer, the work starts on a later turn, and without EdgeRuntime the answer does not wait for it', async () => {
  // The local runtime has no waitUntil: the answer must not be held by work that is slow any more than by
  // work that is quick.
  for (const takes of [0, 50]) {
    const log: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    afterTheAnswer(async () => { log.push('started'); if (takes) await gate; log.push('finished'); });
    assert.deepEqual(log, [], 'not started in the same turn as the answer');
    await Promise.resolve();
    assert.deepEqual(log, [], 'nor in a microtask after it');
    await wait(5);
    assert.deepEqual(log, takes ? ['started'] : ['started', 'finished'], 'it runs on, with nothing awaiting it');
    release();
    await wait();
  }
});

test('with a runtime that lets work outlive the answer, the work is handed to it whole, and nothing it throws reaches anyone', async () => {
  const handed: Promise<unknown>[] = [];
  const logged: unknown[][] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  try {
    afterTheAnswer(async () => { throw new Error('realtime is down'); }, { waitUntil: (p) => { handed.push(p); } });
    assert.equal(handed.length, 1);
    await handed[0]; // settles, and does not reject
  } finally { console.error = was; }
  assert.equal(logged.length, 1);
  assert.match(String(logged[0]![0]), /after the answer/);
});

test('in the edge, the work is handed to the runtime that keeps it alive, and still runs where there is none', async () => {
  const g = globalThis as { EdgeRuntime?: unknown };
  const handed: Promise<unknown>[] = [];
  let ran = 0;
  try {
    g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { handed.push(p); } };
    afterInTheEdge(async () => { ran += 1; });
    assert.equal(handed.length, 1, 'the runtime was not asked to keep the work alive');
    assert.equal(ran, 0, 'the work ran before the answer');
    await handed[0];
    assert.equal(ran, 1);
    for (const none of [undefined, null]) {
      g.EdgeRuntime = none;
      afterInTheEdge(async () => { ran += 1; });
    }
  } finally { delete g.EdgeRuntime; }
  afterInTheEdge(async () => { ran += 1; });
  await wait(5);
  assert.equal(ran, 4);
});

test('a deployed handler\'s work after the answer goes to the runtime and runs: without it, a function answers "started" and does nothing', async () => {
  const g = globalThis as { EdgeRuntime?: unknown };
  const handed: Promise<unknown>[] = [];
  let ran = 0;
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { handed.push(p); } };
  try {
    deployedDeps(() => undefined).after(async () => { ran += 1; });
    assert.equal(handed.length, 1, 'the work after the answer was dropped');
    assert.ok(deployedDeps(() => undefined).workerAge() > 0, 'and its deadlines are counted from the worker\'s real age');
    await handed[0];
  } finally { delete g.EdgeRuntime; }
  assert.equal(ran, 1);
});
