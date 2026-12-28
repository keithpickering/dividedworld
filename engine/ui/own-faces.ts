/**
 * The public faces of the player's own characters, for what draws one beside a control or a row of the player's (the HUD's plate, Alerts' tags).
 *
 * Boot's are in the first render, and boot is read once, so a face may be newer than boot's: a picture saved since (`keepFace` holds what the save
 * answered, and the avatar function has deleted the file boot named), or a character made since, which boot does not hold. The faces neither boot nor
 * the player's provider holds are read in one read for all of them and held in the provider, so what one caller read the next one draws.
 */
import { useCallback, useEffect } from 'react';
import { useBoot } from './boot.tsx';
import { useKayfa } from './context.tsx';
import type { Character, Id } from './data/api.ts';
import { usePlayer } from './player.tsx';

/** The face of each of `ids`, the player's own characters: null while it is not read. */
export function useOwnFaces(ids: readonly Id[]): (id: Id) => Character | null {
  const { api } = useKayfa();
  const boot = useBoot();
  const { session: { account }, keptFaces, holdReadFaces } = usePlayer();
  const faceOf = useCallback((id: Id) => keptFaces.get(id) ?? boot?.faces.find((f) => f.id === id) ?? null, [keptFaces, boot]);
  const unread = ids.filter((id) => faceOf(id) === null);
  const unreadKey = unread.join(',');
  useEffect(() => {
    /* What is read is held for the account, so with none signed in, or not known yet, there is nothing to ask for. */
    if (account === null || unread.length === 0) return;
    /* A read that fails leaves the letter in the picture's place; the next page that draws a face asks again. */
    void api.characters(unread).then(holdReadFaces, () => {});
    // The read is of the ids, not of the array that carries them: a new array with the same characters reads nothing again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, account, unreadKey]);
  return faceOf;
}
