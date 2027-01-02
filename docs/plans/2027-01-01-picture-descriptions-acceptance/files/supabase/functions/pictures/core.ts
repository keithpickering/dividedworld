/** A stub for the acceptance tests of docs/plans/2027-01-01-picture-descriptions-plan.md, Task 3: the build writes this module. */
import type { Models } from '../../../engine/system/model.ts';
import type { Settings } from '../../../engine/rules/types.ts';
import type { Db } from '../_shared/rpc.ts';

export interface PicturesDeps {
  readonly db: Db;
  readonly models: Models;
  readonly fetch: typeof fetch;
  readonly now: () => number;
  readonly settings: Settings;
  readonly about: string | undefined;
}

export interface PicturesOutcome {
  readonly status: string;
  readonly read: number;
  readonly described: number;
  readonly same: number;
  readonly failed: number;
}

export async function runPictures(_deps: PicturesDeps): Promise<PicturesOutcome> {
  return { status: 'done', read: 0, described: 0, same: 0, failed: 0 };
}
