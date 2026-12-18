/* Stub: every behavior is wrong, so that the acceptance cases fail on their assertions. */
export type Where = 'deployed' | 'dev';
export const WHERES: readonly Where[] = Object.freeze([] as Where[]);

export function flags<N extends string>(defs: Record<N, { plan: string }>): { names: readonly N[]; planOf(name: N): string; lit(name: N, where: Where): boolean } {
  void defs;
  return { names: [], planOf: () => '', lit: () => true };
}

export const engineFlags = { names: ['stub'] as readonly string[], planOf: (name: string) => name, lit: (name: string, where: Where) => name === where };
