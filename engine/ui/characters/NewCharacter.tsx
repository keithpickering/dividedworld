/**
 * New character: a name, a class from the class cards and pronouns, none checked until the player says. The character is on the board
 * as soon as it is made, and nothing announces it (0436). A full roster says so, and how a slot is
 * freed (pound.ts).
 *
 * A player with no character whose applied name was taken finds the application's class and pronouns filled in (takenName.ts). Only what
 * they have chosen is held; the rest is read from the application at each draw, so a late answer replaces no choice.
 *
 * It is a glass page in the Roster board's look (My characters' own), and the menu bar's Back and
 * Cancel are its ways out. Its surface draws no class's large text (engine/ui/glass/apply.ts), so
 * the class cards name each class in the glass's text, the class's color on the card.
 */
import { useId, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { useClaim } from '../glass/claims.tsx';
import { FieldCount } from '../glass/FieldCount.tsx';
import { FormFoot } from '../glass/FormFoot.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { SignInPrompt, useSignedIn } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { usePendingFrom, useNavigate } from '../router.tsx';
import { ClassCards } from './ClassCards.tsx';
import { PronounPicker } from './PronounPicker.tsx';
import { EMPTY_DRAFT, draftOf, leadOfDraft, setOfDraft, type PronounDraft } from './pronoun-draft.ts';
import { words } from '../../rules/pronouns.ts';
import { newCharacterFooter } from './footers.ts';
import { fullRosterWords, waits } from './pound.ts';
import { useTakenName } from './takenName.ts';
import './characters.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { Reading } from '../glass/Reading.tsx';
import { PageTitle } from '../title.ts';

/** The most characters of a name, as the server holds it. */
const NAME_MAX = 40;

export function NewCharacter() {
  const { api, settings } = useKayfa();
  const { characters, loaded, refresh } = usePlayer();
  const navigate = useNavigate();
  const signedIn = useSignedIn(api);
  const [name, setName] = useState('');
  const taken = useTakenName();
  const takenId = useId();
  const [chosenCls, setCls] = useState<string | null>(null);
  const cls = chosenCls ?? taken?.class ?? null;
  const [chosenDraft, setDraft] = useState<PronounDraft | null>(null);
  const draft = chosenDraft ?? (taken ? draftOf(taken.pronouns) : EMPTY_DRAFT);
  /* Null until the pronouns can be saved; the page's sentences are written with `lead` meanwhile. */
  const pronouns = setOfDraft(draft);
  const lead = leadOfDraft(draft);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* The create's move names this button as its source: the button stays busy through the move, and the menu bar draws no second wait. */
  const source = useId();
  useClaim(source);
  const pendingFromMe = usePendingFrom(source);

  if (signedIn === null || (signedIn && !loaded)) return <div className="kb-new-character"><Reading what="your characters" busy failed={null} lines={12} /></div>;
  if (!signedIn) return <div className="kb-new-character"><PageTitle page="New character" /><SignInPrompt /></div>;

  const active = characters.filter((c) => c.retiredAt === null && !waits(c)).length;
  if (active >= settings.charactersPerPlayer) {
    return (
      <div className="kb-new-character">
        <PageHead title="New character" />
        <CalmRegion as="p" className="kb-notice">
          {fullRosterWords(active, settings.charactersPerPlayer)}
        </CalmRegion>
        <CalmRegion><ButtonRow><GlassButton to="/characters">Back to your characters</GlassButton></ButtonRow></CalmRegion>
      </div>
    );
  }

  const unfinished = !cls || name.trim() === '' || [...name].length > NAME_MAX || pronouns === null;
  const submit = async () => {
    if (!cls || pronouns === null || unfinished || busy) return;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await api.createCharacter(name, cls, pronouns);
      if (!answer.ok) { setRefusal(answer.error); return; }
      await refresh();
      /* My characters opens on the new one, carried in history.state, never in the address. Its roster is read afresh: one read ahead
         (a rest on Cancel, which links there) was read before the character was made and would show the roster without it. */
      navigate('/characters', { state: { character: answer.value.id }, source, fresh: true });
    } catch {
      setRefusal('The character could not be made. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="kb-new-character">
      <PageHead title="New character" lead="No other player can tell who plays a character." leadUnder />
      <CalmRegion as="form" className="kb-new-form" aria-label="New character" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {taken && <p id={takenId} className="kb-notice kb-new-taken">{taken.name} was taken. Choose another name; the rest is filled in from your application.</p>}
        <div className="kb-new-name">
          <label className="kb-glass-field">
            <span>Name</span>
            <input className="kb-glass-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" aria-describedby={taken ? `${takenId} new-name-hint` : 'new-name-hint'} />
          </label>
          <FieldCount id="new-name-hint" hint="Letters, marks, digits and single spaces. Names are unique, look-alikes included." text={name} max={NAME_MAX} />
        </div>
        <div className="kb-new-classes">
          <ClassCards legend="Class" value={cls} onChange={setCls} />
          <p className="kb-roster-line">No other player will know {words(lead).their} class, unless you choose to reveal it.</p>
        </div>
        <PronounPicker name={name} value={draft} onChange={setDraft} />
        {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
        {/* In a calm, since "Make the character" waits drawn as text on a dashed edge until a name, a class and pronouns are chosen. */}
        <FormFoot line={newCharacterFooter({ name, pronouns: lead })}>
          <GlassButton to="/characters">Cancel</GlassButton>
          <GlassButton type="submit" kind="primary" busy={busy || pendingFromMe} disabled={unfinished}>Make the character</GlassButton>
        </FormFoot>
      </CalmRegion>
    </div>
  );
}
