/** A stub for the acceptance tests of docs/plans/2027-01-02-staff-drawings-plan.md, Task 6: the build writes this module. */
import type { Sprites } from '../../../engine/system/canvas.ts';
import type { Models } from '../../../engine/system/model.ts';
import type { Db } from './rpc.ts';
import type { Storage } from './storage.ts';

export interface Studio { readonly storage: Storage; readonly file: () => string }
export interface DrawingJob {
  readonly db: Db; readonly models: Models; readonly studio: Studio;
  readonly persona: { readonly key: string; readonly name: string; readonly draws: string };
  readonly sprites: Sprites;
  readonly ask: { readonly shows: string; readonly caption: string };
  readonly words: string;
  readonly about?: string;
}
export type Drew =
  | { readonly drew: true; readonly id: string; readonly file: string; readonly tail: string }
  | { readonly drew: false; readonly why: string };
export async function drawPicture(_job: DrawingJob): Promise<Drew> {
  throw new Error('not built');
}
export async function dropDrawing(_job: Pick<DrawingJob, 'db' | 'studio'>, _drew: { readonly id: string; readonly file: string }, _why: string): Promise<void> {
  throw new Error('not built');
}
