// Stub: the index a persona browses.
import type { Trim } from './validate.ts';

export const OPENS_MOST: number = 0;
export const INDEX_MOST: number = 0;
export interface IndexThread {
  readonly thread: string; readonly title: string; readonly board: string; readonly starter: string | null;
  readonly posts: number; readonly fresh: number; readonly lastBy: string | null; readonly lastAt: number;
  readonly reactions: number; readonly marks: readonly string[]; readonly reactOnly: boolean;
}
/** The one post the persona may write today: why it was given, and the thread it could start instead (null: none). */
export interface PostToSpend { readonly reason: string; readonly mayStart: string | null }
export interface IndexInput { readonly threads: readonly IndexThread[]; readonly post: PostToSpend | null; readonly reacts: boolean; readonly now: number }

export function indexLines(_i: IndexInput): string { return ''; }
export function browseSchema(_i: IndexInput): Record<string, unknown> { return {}; }
export function repairBrowse(_raw: unknown, _i: IndexInput): { readonly ok: true; readonly open: readonly string[]; readonly start: boolean; readonly trims: readonly Trim[] } | { readonly ok: false; readonly why: string } {
  return { ok: false, why: '' };
}
export function keepsReply(_depth: number, _keep: number, _day: string, _staff: string, _thread: string): boolean { return false; }
