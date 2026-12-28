/**
 * Stub for The Pound, Task 11: the signature, with an inert body.
 */
import type { Where } from '../../../engine/flags.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import type { Models } from '../../../engine/system/model.ts';
import type { Db } from '../_shared/rpc.ts';

export interface AdoptionFile {
  readonly file: string;
  readonly verdict: 'placed' | 'nobody' | 'failed' | 'off' | 'waits';
  readonly calls: number;
  readonly why?: string;
}
export type AdoptionOutcome =
  | { readonly status: 'dark' }
  | { readonly status: 'off' | 'ok'; readonly refunded: number; readonly files: readonly AdoptionFile[] };

export function runAdoptions(db: Db, models: Models, instance: Instance, slot: string, where?: Where): Promise<AdoptionOutcome> {
  void db;
  void models;
  void instance;
  void slot;
  void where;
  return Promise.resolve({ status: 'ok', refunded: 0, files: [] });
}
