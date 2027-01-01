/** A stub for the acceptance tests of docs/plans/2027-01-01-picture-descriptions-plan.md, Task 3: the build writes this module. */
import type { ChatRequest } from './model.ts';

export interface DescribeInput {
  readonly images: readonly { readonly type: string; readonly base64: string }[];
  readonly moving: null | { readonly frames: number; readonly ms: number };
  readonly about: string | undefined;
}

export interface Described {
  readonly description: string;
  readonly motion: string;
  readonly words: string;
}

export function describeRequest(_input: DescribeInput): ChatRequest {
  return { duty: 'picture' as ChatRequest['duty'], tier: 'light', system: '', messages: [], schema: {}, maxTokens: 0 };
}

export function describedOf(_value: unknown): Described | null {
  return null;
}
