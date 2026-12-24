/**
 * The letter a player writes for a character waiting in the Pound (the Pound plan, Task 13), in a dialog on the glass, plain and out of character. The Pound page passes the row
 * it already read (`mask`); opened without one, the dialog reads the name and pages the Pound until it finds the character. In place of the form it says why there is none: not
 * in the Pound, the file full or closed, no free slot. A reason that arrives over typed words never wipes them: the box stays, read only, to copy from.
 *
 * "A response never proves a private fact": what is read is the Pound's own list, the same for every account, and the reader's own characters.
 */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { engineFlags } from '../../flags.ts';
import { LETTER_MAX } from '../../rules/actions.ts';
import { ClassCards } from '../characters/ClassCards.tsx';
import { dayAndTime, figure, spanWords } from '../characters/format.ts';
import { readBack } from '../characters/readBack.ts';
import { useAhead } from '../composer/until.ts';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, type Id, type PoundCursor, type PoundMask } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { FieldCount } from '../glass/FieldCount.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePlayer } from '../player.tsx';
import { Link } from '../router.tsx';
import { WHERE } from '../where.ts';
import '../cards/forms.css';
import '../characters/characters.css';
import './pound.css';

const PUBLIC = 'One letter is chosen, or none. The ruling is public and may touch on what the letters said, so leave out anything you want kept private.';
const UNREAD = 'That did not load. Check your connection and try again.';

export interface LetterProps {
  readonly character: Id;
  readonly onClose: () => void;
  /** The character's row on the Pound page, so that nothing is read twice. */
  readonly mask?: PoundMask;
  /** Told once a letter is taken, with when its file closes, so the page under the dialog can say so whatever its next read finds. */
  readonly onSent?: (closesAt: string) => void;
  /** Where focus goes on close when the control that opened the dialog has left the page. */
  readonly returnFocusTo?: () => HTMLElement | null;
}

export function Letter(props: LetterProps) {
  return engineFlags.lit('the-pound', WHERE) ? <LetterDialog {...props} /> : null;
}

/** What was read of the character: its name, and its row in the Pound, or null where it is not in it. */
interface Found { readonly name: string; readonly mask: PoundMask | null }

function useFound(character: Id, mask: PoundMask | undefined) {
  const { api } = useKayfa();
  const [read, setRead] = useState<Found | 'failed' | null>(null);
  const [tries, setTries] = useState(0);
  const given = mask !== undefined;
  useEffect(() => {
    if (given) return;
    let live = true;
    setRead(null);
    const find = async (): Promise<PoundMask | null> => {
      let before: PoundCursor | null = null;
      do {
        const page = await api.poundPage(before);
        const found = page.masks.find((m) => m.id === character);
        if (found) return found;
        before = page.next;
      } while (before !== null && live);
      return null;
    };
    Promise.all([api.characters([character]), find()]).then(
      ([[of], row]) => { if (live) setRead({ name: row?.name ?? of?.name ?? 'That character', mask: row }); },
      () => { if (live) setRead('failed'); },
    );
    return () => { live = false; };
  }, [api, character, given, tries]);
  return { found: given ? { name: mask.name, mask } : read, retry: useCallback(() => setTries((n) => n + 1), []) };
}

function LetterDialog({ character, onClose, mask, onSent, returnFocusTo }: LetterProps) {
  const { found, retry } = useFound(character, mask);
  const name = found === null || found === 'failed' ? null : found.name;
  return (
    <Overlay title={name === null ? 'A letter' : `A letter for ${name}`} kicker="The Pound" surface="characters" onClose={onClose} returnFocusTo={returnFocusTo}>
      <LetterBody character={character} found={found} retry={retry} onClose={onClose} onSent={onSent} />
    </Overlay>
  );
}

type Missing = 'class' | 'blank' | 'long';
const MISSING: Readonly<Record<Missing, string>> = { class: 'Pick a class.', blank: 'Write your letter first.', long: `A letter is at most ${LETTER_MAX} characters.` };

function LetterBody({ character, found, retry, onClose, onSent }: { readonly character: Id; readonly found: Found | 'failed' | null; readonly retry: () => void; readonly onClose: () => void; readonly onSent?: (closesAt: string) => void }) {
  const { api, instance, settings } = useKayfa();
  const { characters, loaded, refresh, session, sessionKnown } = usePlayer();
  /* The reader's own characters, which say whether a slot is free: unread until the session is. */
  const mineRead = sessionKnown && (loaded || !session.signedIn);
  const ids = useId();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const classes = useRef<HTMLDivElement>(null);
  const [cls, setCls] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<Missing | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const row = found === null || found === 'failed' ? null : found.mask;
  const file = row?.file ?? null;
  const open = useAhead(file?.closesAt);
  const closes = file === null ? '' : dayAndTime(file.closesAt);
  const slots = characters.filter((c) => c.retiredAt === null && c.inPoundSince === undefined).length;

  /* Why there is no letter to write, once both reads have landed. */
  let blocked: ReactNode = null;
  if (found !== null && found !== 'failed' && mineRead) {
    if (row === null) blocked = `${found.name} is not in the Pound.`;
    else if (!settings.systemEnabled) blocked = 'The Pound is closed right now.';
    else if (file !== null && !open) blocked = 'This file has closed. The ruling is on its way.';
    else if (file?.full) blocked = `This file is full. It closes ${closes}.`;
    else if (slots >= settings.charactersPerPlayer) blocked = <>You have no free slot. Give up a character on <Link to="/characters">My characters</Link> to free one.</>;
  }

  const view = sent !== null ? 'sent' : found === 'failed' ? 'failed' : found === null || !mineRead ? 'loading' : blocked !== null ? 'blocked' : 'form';
  const kept = view === 'blocked' && body.trim() !== '';

  /* Sent is said with focus on its own words, and any other change that took the focused control away puts focus on what is said in its place, or on the dialog's heading, never on the page. */
  useEffect(() => {
    const dialog = root.current?.closest<HTMLElement>("[role='dialog']");
    if (!dialog || (view !== 'sent' && dialog.contains(document.activeElement))) return;
    const said = root.current?.querySelector<HTMLElement>('.kb-letter-said') ?? dialog.querySelector<HTMLElement>('.kb-glass-dialog-head');
    said?.setAttribute('tabindex', '-1');
    said?.focus();
  }, [view]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || view !== 'form') return;
    const words = [...body.trim()].length;
    const lacks: Missing | null = cls === null ? 'class' : words === 0 ? 'blank' : words > LETTER_MAX ? 'long' : null;
    setMissing(lacks);
    setRefusal(null);
    if (lacks !== null) {
      if (lacks === 'class') classes.current?.querySelector<HTMLInputElement>('input')?.focus();
      else box.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const answer = await api.writeLetter(character, cls!, body);
      if (answer.ok) {
        setSent(answer.value.closesAt);
        onSent?.(answer.value.closesAt);
      } else setRefusal(answer.error);
      /* The price has left the wallet, or may have. */
      if (answer.ok || answer.uncertain) await readBack(refresh);
    } catch {
      setRefusal(LOST_ANSWER);
    } finally {
      setBusy(false);
    }
  };

  const close = <div className="kb-glass-form-foot"><ButtonRow align="end"><GlassButton kind="secondary" onClick={onClose}>Close</GlassButton></ButtonRow></div>;
  const giveUp = settings.poundWaits?.giveUp;
  const problem = missing === null ? refusal : MISSING[missing];

  return (
    <div ref={root} className="kb-letter">
      {/* Mounted before it holds anything, so what lands in it is read out. */}
      <div role="status">{view === 'blocked' && <p className="kb-letter-said">{blocked}{kept && ' What you wrote is still here, to copy.'}</p>}</div>
      {view === 'loading' && <div className="kb-letter-loading" aria-busy="true" />}
      {view === 'failed' && (
        <>
          <RefusalLine className="kb-letter-said">{UNREAD}</RefusalLine>
          <div className="kb-glass-form-foot"><ButtonRow align="end"><GlassButton kind="secondary" onClick={retry}>Try again</GlassButton></ButtonRow></div>
        </>
      )}
      {view === 'sent' && (
        <>
          <p className="kb-letter-said">Sent. The file closes {dayAndTime(sent!)}. An alert and your log will say what became of your letter.</p>
          {close}
        </>
      )}
      {view === 'blocked' && !kept && close}
      {(view === 'form' || kept) && (
        <form onSubmit={(e) => void submit(e)} noValidate>
          {!kept && (
            <div ref={classes} className="kb-letter-class">
              <ClassCards legend="Its class, if you're chosen" value={cls} onChange={(c) => { setCls(c); if (missing === 'class') setMissing(null); }} />
              <p className="kb-letter-line">No other player is told which class you pick.</p>
            </div>
          )}
          <div className="kb-letter-field">
            <label className="kb-letter-label" htmlFor={`${ids}-body`}>Your letter</label>
            <textarea
              ref={box} id={`${ids}-body`} className="kb-mod-textarea" rows={5} value={body} readOnly={kept}
              aria-describedby={`${ids}-count`} aria-invalid={missing === 'blank' || missing === 'long' ? 'true' : undefined}
              onChange={(e) => { setBody(e.target.value); if (missing !== 'class') setMissing(null); }}
            />
            <FieldCount id={`${ids}-count`} text={body} max={LETTER_MAX} />
          </div>
          {kept ? close : (
            <>
              <div className="kb-letter-terms">
                <p>A letter costs {figure(instance.settings.pound.letterPrice)} Aura.</p>
                <p>Nobody sees who wrote it. You pay whether or not you're chosen.</p>
                {giveUp && <p>If you're chosen, you can't give it up for {spanWords(giveUp)}.</p>}
                <p>{PUBLIC}</p>
                <p>{file === null ? `Your letter opens a file, which takes letters for ${spanWords({ unit: 'hour', count: instance.settings.pound.fileHours })}.` : `A file is open. It closes ${closes}.`}</p>
              </div>
              {problem !== null && <RefusalLine className="kb-letter-said">{problem}</RefusalLine>}
              <div className="kb-glass-form-foot">
                <ButtonRow align="end">
                  <GlassButton kind="quiet" onClick={onClose}>Cancel</GlassButton>
                  <GlassButton type="submit" kind="primary" busy={busy}>Send the letter</GlassButton>
                </ButtonRow>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
