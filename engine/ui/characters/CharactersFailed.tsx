/**
 * What a screen says in place of "none of your characters can post yet" when the player's own rows could not be read
 * (`charactersFailed`): the list is empty for want of a read, not because there are none, so nothing here tells the
 * player to make a character. Try again reads the rows once more. On the glass (My log, and a spin written there or on Updates),
 * with the flag lit, it is the glass button, busy while that read is out and keeping focus; on the board (the composer, a new
 * thread, a spin in a thread) it is the board's `kb-button`, off while the read is out. The HUD draws its own.
 */
import { useContext, useState } from 'react';
import { usePlayer } from '../player.tsx';
import { readBack } from './readBack.ts';
import { BoardButton } from '../button/BoardButton.tsx';
import { GlassButton } from '../glass/Button.tsx';
import { GlassWaits, waitsLit } from '../wait.ts';

export function CharactersFailed({ className }: { readonly className?: string }) {
  const { refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const glass = useContext(GlassWaits) && waitsLit();
  const again = () => { setBusy(true); void readBack(refresh).finally(() => setBusy(false)); };
  return (
    <p className={className} role="status">
      Your characters couldn't be loaded. {glass
        ? <GlassButton size="s" busy={busy} onClick={again}>Try again</GlassButton>
        : <BoardButton glyph="refresh" type="button" disabled={busy} onClick={again}>Try again</BoardButton>}
    </p>
  );
}
