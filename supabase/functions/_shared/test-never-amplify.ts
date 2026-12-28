/** What the functions' tests share to hold that a persona asked by the deployed instance is told its never-amplify list (the staff meeting trial's plan, Task 3). */
import assert from 'node:assert/strict';
import { instance as dividedWorld } from './instance.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import type { ChatRequest } from '../../../engine/system/model.ts';

const HEADING = 'The never-amplify list. Leave these subjects alone, in play and out of it:';

/** The fake databases' keys, and the real persona that answers to each. */
const AS: Record<string, string> = { 'placeholder-hype-man': 'fangame', 'placeholder-monitor': 'ontopic', 'placeholder-sighbot': 'quality-control', 'placeholder-clerk': 'coolguy' };

/** The real Divided World, its own personas answering to the fake databases' keys (`as` replaces the pairs), so a test sends the real prompt. */
export function realStaff(as: Record<string, string> = AS): Instance {
  const { system } = dividedWorld;
  const keyOf = (real: string): string => Object.keys(as).find((k) => as[k] === real) ?? real;
  return { ...dividedWorld, system: { ...system, roster: system.roster.map((p) => ({ ...p, key: keyOf(p.key) })), firstBoss: keyOf(system.firstBoss), firstStaff: system.firstStaff.map(keyOf), firstMembers: (system.firstMembers ?? []).map(keyOf) } };
}

/** Some request was sent, and every one of them holds the heading and each entry of the real list exactly once in its system prompt. */
export function assertNeverAmplify(sent: readonly ChatRequest[]): void {
  const list = dividedWorld.system.realWorld;
  assert.ok(list.length > 0, 'the real list is not empty');
  assert.ok(sent.length > 0, 'a persona was asked');
  for (const { system, duty } of sent) {
    for (const needle of [HEADING, ...list]) assert.equal((system ?? '').split(needle).length - 1, 1, `${duty}: the system prompt holds "${needle}" once`);
  }
}
