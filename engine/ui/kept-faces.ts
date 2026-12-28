/**
 * The public faces of the player's characters learned since boot, as the PlayerProvider holds them (player.tsx): saved here, or read because boot held
 * none. `useOwnFaces` (own-faces.ts) reads them over boot's.
 *
 * They are held for the account they were learned for, like the provider's rows. They go when it signs out or another signs in, so the next sign-in
 * starts from the boot read then; signed in with no account for a moment (a token refresh, a whoami that failed) keeps them, since boot is not read
 * again after it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Character, Id, Session } from './data/api.ts';

export interface KeptFaces {
  /** The faces learned since boot, by the character's id. */
  readonly keptFaces: ReadonlyMap<Id, Character>;
  /** Hold the face a save of the player's answered: it stands for the one held, boot's included. */
  readonly keepFace: (face: Character) => void;
  /** Hold faces a read brought, each only where none is held: a read out while a picture was saved may carry the old one. */
  readonly holdReadFaces: (faces: readonly Character[]) => void;
}

const NO_FACES: ReadonlyMap<Id, Character> = new Map();

export function useKeptFaces({ signedIn, account }: Session): KeptFaces {
  const [faces, setFaces] = useState<{ readonly for: Id | null; readonly kept: ReadonlyMap<Id, Character> }>({ for: null, kept: NO_FACES });
  /* The account the screen is on now, for an answer that lands after it changed. */
  const current = useRef<Id | null>(null);
  current.current = account;
  useEffect(() => {
    if (!signedIn || account !== null) setFaces((was) => (was.for === null || (signedIn && was.for === account) ? was : { for: null, kept: NO_FACES }));
  }, [signedIn, account]);
  const hold = useCallback((next: readonly Character[], saved: boolean) => {
    /* An answer for the account before the one signed in now is dropped; with none signed in it is held for its own, and shown to no other. */
    if (!account || (current.current !== null && current.current !== account)) return;
    setFaces((was) => {
      const held = was.for === account ? was.kept : NO_FACES;
      return { for: account, kept: new Map([...held, ...next.filter((f) => saved || !held.has(f.id)).map((f) => [f.id, f] as const)]) };
    });
  }, [account]);
  const keepFace = useCallback((face: Character) => hold([face], true), [hold]);
  const holdReadFaces = useCallback((read: readonly Character[]) => hold(read, false), [hold]);
  return { keptFaces: faces.for === account ? faces.kept : NO_FACES, keepFace, holdReadFaces };
}
