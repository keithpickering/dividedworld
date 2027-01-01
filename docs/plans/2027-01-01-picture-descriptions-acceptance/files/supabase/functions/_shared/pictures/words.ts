/** Stub (Task 5): what is known of the pictures in the bodies a read shows. */
import type { PictureWords } from '../../../../engine/system/pictures.ts';
import type { Db } from '../rpc.ts';

export function picturesOf(_db: Db, _bodies: readonly string[]): Promise<(address: string) => PictureWords | null> {
  return Promise.resolve(() => null);
}
