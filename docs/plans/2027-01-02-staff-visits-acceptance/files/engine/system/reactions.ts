// Stub: reactions in a persona's answer.
import type { ReactionKind } from '../rules/types.ts';
import type { Trim } from './validate.ts';

export const VISIT_REACTIONS_MOST: number = 0;
export const LINGER_MINUTES: number = 0;
export interface Feeling { readonly key: string; readonly emoji: string }
/** `name` is what the prompt calls it: '12' for a post, '12a' for a play on it. `about` describes a play. */
export interface Reactable { readonly act: string; readonly name: string; readonly about?: string }
export interface Chosen { readonly act: string; readonly kind: string }
export interface OfferedReactions { readonly on: readonly Reactable[]; readonly feelings: readonly Feeling[]; readonly cap: number; readonly left: readonly Chosen[]; readonly line?: string }

export function feelingsOf(_kinds: readonly ReactionKind[]): Feeling[] { return []; }
export function reactionsSchema(_o: OfferedReactions): Record<string, unknown> { return {}; }
export function reactionWords(_o: OfferedReactions): string { return ''; }
export function repairReactions(_raw: unknown, _o: OfferedReactions): { readonly reactions: readonly Chosen[]; readonly trims: readonly Trim[] } { return { reactions: [], trims: [] }; }
export function scatter(_n: number, _from: number, _endsAt: number, _rng: () => number): number[] { return []; }
