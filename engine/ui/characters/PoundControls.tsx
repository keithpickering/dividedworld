/**
 * The Pound's part of a panel on My characters: Give up on a live character, and a waiting one's lines and take-back. Each wait ends, and the file's close lands, by itself on a page
 * left open (`useAhead`). A button still inside its wait is drawn and described as the Turn's is inside its cooldown.
 */
import { useKayfa } from '../context.tsx';
import type { MyCharacter } from '../data/api.ts';
import { useAhead } from '../composer/until.ts';
import { GlassButton } from '../glass/Button.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { shortDate } from '../postbit/dates.ts';
import { dayAndTime, inDays, spanWords } from './format.ts';

export function GiveUpControl({ c, onOpen }: { readonly c: MyCharacter; readonly onOpen: () => void }) {
  const { api, settings } = useKayfa();
  const held = useAhead(c.giveUpOpensAt);
  if (!held || !c.giveUpOpensAt) return <GlassButton aria-label={`Give up… ${c.name}`} data-kb-giveup="" onClick={onOpen}>Give up…</GlassButton>;
  const span = settings.poundWaits?.giveUp;
  return (
    <>
      <GlassButton kind="primary" disabled aria-label={`Give up ${c.name}`} aria-describedby={`giveup-soon-${c.id} giveup-when-${c.id}`}>Give up · opens {shortDate(c.giveUpOpensAt)}</GlassButton>
      <span id={`giveup-soon-${c.id}`} className="kb-visually-hidden">Opens {inDays(c.giveUpOpensAt, api.now())}.</span>
      <p id={`giveup-when-${c.id}`} className="kb-roster-line kb-turn-when">
        {span && `${c.name} came out of the Pound less than ${spanWords(span)} ago. `}You can give it up from {dayAndTime(c.giveUpOpensAt)}.
      </p>
    </>
  );
}

export function PoundCell({ c, busy, refusal, onTakeBack }: { readonly c: MyCharacter; readonly busy: boolean; readonly refusal: string | null; readonly onTakeBack: () => void }) {
  const { api, settings } = useKayfa();
  const open = useAhead(c.fileClosesAt);
  const held = useAhead(c.takeBackOpensAt);
  const file = c.fileClosesAt;
  const again = settings.poundWaits?.giveUp;
  return (
    <div className="kb-roster-pending">
      <p className="kb-roster-line">In the Pound since {shortDate(c.inPoundSince!)}. Another player can adopt it.</p>
      {file && (
        <p className="kb-roster-line">
          {open ? `Somebody wrote a letter for it, so a file is open. The file closes ${dayAndTime(file)}.` : `The file closed ${dayAndTime(file)}. The ruling is on its way.`}
        </p>
      )}
      {c.reclaimWaits ? (
        <p className="kb-roster-line">
          {open && file
            ? `You get it back if nobody is chosen when the file closes, ${dayAndTime(file)}. Keep a slot free until then, or it stays in the Pound.`
            : 'You get it back if nobody is chosen. Keep a slot free until the ruling, or it stays in the Pound.'}
        </p>
      ) : held && c.takeBackOpensAt ? (
        <>
          <GlassButton key="held" kind="primary" disabled aria-describedby={`back-soon-${c.id} back-when-${c.id}`}>Take it back · opens {shortDate(c.takeBackOpensAt)}</GlassButton>
          <span id={`back-soon-${c.id}`} className="kb-visually-hidden">Opens {inDays(c.takeBackOpensAt, api.now())}.</span>
          <p id={`back-when-${c.id}`} className="kb-roster-line kb-turn-when">You can take {c.name} back from {dayAndTime(c.takeBackOpensAt)}, unless somebody adopts it first.</p>
        </>
      ) : (
        <>
          <GlassButton key="open" kind="primary" data-kb-return="" busy={busy} onClick={onTakeBack}>{file ? 'Take it back if nobody is chosen' : 'Take it back'}</GlassButton>
          {again && <p className="kb-roster-line">Once it&apos;s back, you can&apos;t give it up again for {spanWords(again)}.</p>}
        </>
      )}
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
    </div>
  );
}
