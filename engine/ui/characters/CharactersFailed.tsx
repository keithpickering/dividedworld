/**
 * What a screen says in place of "none of your characters can post yet" when the player's own rows could not be read
 * (`charactersFailed`): the list is empty for want of a read, not because there are none, so nothing here tells the
 * player to make a character. Try again reads the rows once more, and is off while that read is out. It is drawn on the
 * board skin's pages (Composer, NewThread, SpinForm) and on the log, a glass page, all with the board's `kb-button`; the HUD
 * draws its own with the glass button. The board's click is not a glass screen's sound, so the log says `glass`.
 */
import { useState } from 'react';
import { usePlayer } from '../player.tsx';
import { readBack } from './readBack.ts';
import { BoardButton } from '../button/BoardButton.tsx';

export function CharactersFailed({ className, glass = false }: { readonly className?: string; readonly glass?: boolean }) {
  const { refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const again = () => { setBusy(true); void readBack(refresh).finally(() => setBusy(false)); };
  return (
    <p className={className} role="status">
      Your characters couldn't be loaded. <BoardButton glyph="refresh" type="button" press={glass ? 'quiet' : 'loads'} disabled={busy} onClick={again}>Try again</BoardButton>
    </p>
  );
}
