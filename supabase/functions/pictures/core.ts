/**
 * The picture job, as a pure module (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 3): read the posts that asked, keep their pictures' addresses, then claim the pictures due one at a
 * time, open each (_shared/pictures/), ask the model what it shows and keep the answer. supabase/functions/pictures/handler.ts is the edge around it.
 *
 * A try is counted by the claim, before any work, so a file that ends the worker is given up after three. A failure of the database or the ledger ends the run and the claim lapses by itself; anything
 * else is a fact about the one picture, which is recorded, and the run goes on. No address and no description is ever logged.
 */
import { Buffer } from 'node:buffer';
import { parse, type BbNode, type TextSpan } from '../../../engine/bbcode/parse.ts';
import { describedOf, describeRequest } from '../../../engine/system/describe.ts';
import type { Models } from '../../../engine/system/model.ts';
import type { Settings } from '../../../engine/rules/types.ts';
import { LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { openPicture } from '../_shared/pictures/open.ts';
import { LOOK, lookAt, SENT } from '../_shared/pictures/look.ts';
import { DatabaseError, TransportError } from '../_shared/rpc.ts';
import type { Db } from '../_shared/rpc.ts';

/**
 * What one run takes on: asks read, pictures claimed, the work of looking at them (`Look.work`) past which no other is claimed, and the time. Looking is bounded by the 2 seconds of processor time a
 * run has, and a picture left over only waits a minute.
 */
export const RUN = { asks: 50, pictures: 5, work: 10_000_000, ms: 90_000 } as const;

export interface PicturesDeps {
  readonly db: Db;
  readonly models: Models;
  readonly fetch: typeof fetch;
  readonly now: () => number;
  readonly settings: Settings;
  readonly about: string | undefined;
  /** Whether there is time left to open a picture and ask about it; there always is where the run has no deadline. */
  readonly room?: () => boolean;
}

export interface PicturesOutcome {
  readonly status: 'done' | 'off';
  readonly read: number;
  readonly described: number;
  readonly same: number;
  readonly failed: number;
}

interface Ask { readonly n: number; readonly post: string; readonly by: string | null; readonly body: string | null }

/** The https pictures a body shows, each once, in order: the parser's own answer, so a picture in a quote is one and a tag in code is not. */
function picturesOf(body: string): string[] {
  const spans = new Map<BbNode, TextSpan>();
  parse(body, undefined, undefined, undefined, undefined, spans);
  const addresses = [...spans].sort((a, b) => a[1].from - b[1].from).flatMap(([node]) => (node.type === 'img' && node.src.startsWith('https://') ? [node.src] : []));
  return [...new Set(addresses)];
}

export async function runPictures(deps: PicturesDeps): Promise<PicturesOutcome> {
  const { db, models, now } = deps;
  if (!deps.settings.systemEnabled) return { status: 'off', read: 0, described: 0, same: 0, failed: 0 };
  const started = now();
  const asks = await db.rpc<Ask[]>('pictures_asked', { most: RUN.asks });
  for (const ask of asks) {
    await db.rpc('pictures_read', { n: ask.n, post: ask.post, by_character: ask.by, addresses: ask.body === null ? [] : picturesOf(ask.body) });
  }

  let claimed = 0;
  let work = 0;
  let described = 0;
  let same = 0;
  let failed = 0;
  while (claimed < RUN.pictures && work < RUN.work && now() - started < RUN.ms && (deps.room?.() ?? true)) {
    const due = await db.rpc<{ address: string } | null>('picture_claim', {});
    if (due === null) break;
    claimed++;
    const { address } = due;
    const fail = async (why: string, again: boolean): Promise<void> => {
      await db.rpc('picture_failed', { address, why, again });
      failed++;
    };

    const opened = await openPicture(address, { fetch: deps.fetch, now });
    if (!opened.ok) {
      await fail(opened.why, opened.again);
      continue;
    }
    if (await db.rpc<boolean>('picture_same', { address, hash: opened.hash })) {
      same++;
      continue;
    }
    // What the run has left of the most one picture may take, so a run never decodes more than that in all.
    const look = await lookAt(opened.bytes, opened.type, LOOK.decoded - work);
    const sent = look.pictures.reduce((sum, p) => sum + p.bytes.length, 0);
    // What is opened or sent is counted as well: reading a file costs its bytes, and a worker's memory is bounded too.
    work += look.work + Math.max(opened.bytes.length, sent);
    // The provider refuses a message this large, or a side too long (no pictures then), so trying again would be three calls refused.
    if (sent > SENT || look.pictures.length === 0) {
      await fail('size', false);
      continue;
    }
    const images = look.pictures.map((p) => ({ type: p.type, base64: Buffer.from(p.bytes.buffer, p.bytes.byteOffset, p.bytes.byteLength).toString('base64') }));
    let value: unknown;
    try {
      ({ value } = await models.chat(describeRequest({ images, moving: look.moving, about: deps.about })));
    } catch (e) {
      // Nothing was asked: the picture waits for its claim to lapse, and there is no time for another.
      if (e instanceof NotSent) break;
      if (e instanceof LedgerWriteFailed || e instanceof DatabaseError || e instanceof TransportError) throw e;
      await fail('model', true);
      continue;
    }
    const answer = describedOf(value);
    if (answer === null) {
      await fail('answer', true);
      continue;
    }
    await db.rpc('picture_described', { address, hash: opened.hash, frames: look.moving?.frames ?? 1, ...answer });
    described++;
  }
  return { status: 'done', read: asks.length, described, same, failed };
}
