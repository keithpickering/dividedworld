/** Whether a persona may pass a summons, and what it chose: not built. The plan's Task 7 writes it. */
export function mayPass(_p: { ignores?: string; voice: 'chat' | 'oldVoice'; owed: readonly string[]; ruling: boolean }): boolean {
  throw new Error('not built');
}

export function summonsChoice(_raw: unknown, _offered: boolean): 'reply' | 'pass' {
  throw new Error('not built');
}
