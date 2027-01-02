/**
 * What is known of the pictures in the bodies a read shows (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 5): the pictures are found as the parser finds them, and asked for all at
 * once, 200 addresses a call. A read never fails for want of a description: where the database refuses or cannot be reached, every picture is one nothing is known of.
 */
import { pictureAddresses, type PictureWords } from '../../../../engine/system/pictures.ts';
import type { Db } from '../rpc.ts';

/** The most addresses `picture_words` reads in one call (0985). */
const MOST = 200;

export async function picturesOf(db: Db, bodies: readonly string[]): Promise<(address: string) => PictureWords | null> {
  const known = new Map<string, PictureWords>();
  try {
    const addresses = [...new Set(bodies.flatMap(pictureAddresses))];
    const calls = Array.from({ length: Math.ceil(addresses.length / MOST) }, (_, n) => db.rpc<readonly (PictureWords & { readonly address: string })[]>('picture_words', { addresses: addresses.slice(n * MOST, (n + 1) * MOST) }));
    for (const row of (await Promise.all(calls)).flat()) known.set(row.address, { description: row.description, motion: row.motion, words: row.words });
  } catch (e) {
    // Neither an address nor a description is logged, and a database's message can carry either: only what kind of failure it was.
    console.warn('picture descriptions were not read', e instanceof Error ? e.constructor.name : 'unknown');
    known.clear();
  }
  return (address) => known.get(address) ?? null;
}
