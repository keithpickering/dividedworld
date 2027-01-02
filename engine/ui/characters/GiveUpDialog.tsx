/**
 * Giving a character up to the Pound, asked before it is done: a glass overlay on the characters' smoke. It says what happens and, with the instance's take-back wait, how long
 * the player cannot undo it. Out of character and plain.
 */
import { useState } from 'react';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, type MyCharacter } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { waitOf } from '../glass/press.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePlayer } from '../player.tsx';
import { spanWords } from './format.ts';
import { readBack, STALE_PAGE } from './readBack.ts';
import './characters.css';
import '../pound/pound.css';

export function GiveUpDialog({ character, onClose, onDone, onRefused, returnFocusTo }: {
  readonly character: MyCharacter;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
  /** Refused, or its answer lost: the page may show the character as it no longer is, so it is read again. The dialog goes with a character that has gone, so the page takes the words too. */
  readonly onRefused: (text: string) => void;
  readonly returnFocusTo?: () => HTMLElement | null;
}) {
  const { api, settings } = useKayfa();
  const { refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const wait = settings.poundWaits?.takeBack;
  /* An announced Turn is public already and still lands (`give_up`, 0550), and the panel goes on saying when. */
  const silent = character.pendingTurn !== null && !character.pendingTurn.announced;

  const give = async () => {
    setBusy(true);
    setRefusal(null);
    let answer;
    try {
      answer = await api.giveUp(character.id);
    } catch {
      answer = { ok: false, error: LOST_ANSWER, uncertain: true } as const;
    }
    if (!answer.ok) {
      setRefusal(answer.error);
      setBusy(false);
      onRefused(answer.error);
      void refresh();
      return;
    }
    /* Written: the dialog ends, so the button stays busy. */
    const fresh = await readBack(refresh);
    onDone(`${character.name} is in the Pound.${fresh ? '' : STALE_PAGE}`);
  };

  return (
    <Overlay title={`Give up ${character.name}?`} kicker="My characters › Give up" surface="characters" onClose={busy ? () => {} : onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-give-up">
        <p className="kb-turn-line">Its slot frees now. Another player can adopt it, with a class of their own choosing.</p>
        <p className="kb-turn-line">
          {silent ? 'Its waiting Turn is withdrawn, and anything it wears goes back to your wardrobe.' : 'Anything it wears goes back to your wardrobe.'}
        </p>
        <p className="kb-turn-line">
          {wait ? `You can't take it back for ${spanWords(wait)}. After that you can, unless somebody has adopted it.` : 'You can take it back while nobody has a letter in for it.'}
        </p>
        {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
        <div className="kb-glass-form-foot">
          <ButtonRow align="end">
            <GlassButton {...waitOf(busy ? 'give' : null, 'keep', 'others')} onClick={onClose}>Keep it</GlassButton>
            <GlassButton kind="primary" busy={busy} onClick={() => void give()}>Give it up</GlassButton>
          </ButtonRow>
        </div>
      </div>
    </Overlay>
  );
}
