/**
 * New character: a name, a class from the class cards and pronouns. The character is on the board
 * as soon as it is made, and nothing announces it (0436). A full roster says so, and that an admin
 * can retire a character on request.
 *
 * It is a glass page in the Roster board's look (My characters' own), and the menu bar's Back and
 * Cancel are its ways out. Its surface draws no class's large text (engine/ui/glass/apply.ts), so
 * the class cards name each class in the glass's text, the class's color on the card.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { useClaim } from '../glass/claims.tsx';
import { FieldCount } from '../glass/FieldCount.tsx';
import { FormFoot } from '../glass/FormFoot.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { SignInPrompt, useSignedIn } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { usePendingFrom, useNavigate } from '../router.tsx';
import { defaultPip } from '../profile-edit/pip.ts';
import { ClassCards } from './ClassCards.tsx';
import { PronounPicker, pronounsHold } from './PronounPicker.tsx';
import { words, type PronounSet } from '../../rules/pronouns.ts';
import { newCharacterFooter } from './footers.ts';
import './characters.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';

/** Said over the form when it was filled from a held application: true whatever kept the application waiting. The name's own refusal, if it is taken now, comes from making the character. */
export const FILLED_FROM_APPLICATION = 'Your application is filled in below.';
export const BIO_NOT_SAVED = 'Your character was made, but its bio did not save. Add it in Edit profile.';

/** The most characters of a name, as the server holds it. */
const NAME_MAX = 40;

export function NewCharacter() {
  const { api, instance, settings } = useKayfa();
  const { characters, loaded, refresh } = usePlayer();
  const navigate = useNavigate();
  const signedIn = useSignedIn(api);
  const [name, setName] = useState('');
  const [cls, setCls] = useState<string | null>(null);
  /* The instance's default (`Settings.pronouns`), which the screen settings carry. */
  const [pronouns, setPronouns] = useState<PronounSet>(settings.pronouns);
  /* The profile fields the instance declares (a bio), as typed. */
  const [fields, setFields] = useState<Readonly<Record<string, string>>>({});
  /* Whether the form was filled from a held application: its name was taken, so the name field is the one to change. */
  const [fromApplication, setFromApplication] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  /* The character was made but its bio was not saved: the form is done (making it again would make a second), and the way on is Edit profile. */
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* The create's move names this button as its source: the button stays busy through the move, and the menu bar draws no second wait. */
  const source = useId();
  useClaim(source);
  const pendingFromMe = usePendingFrom(source);

  /* The application this account's address held, where the name was taken by the time the account opened: its class, pronouns and fields fill the form, and only the name needs changing. A read that fails leaves the form empty, as it is for any account. */
  const asked = useRef(false);
  const ready = signedIn === true && loaded;
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    void api.myApplication().then((a) => {
      if (!a.ok || a.value === null) return;
      const held = a.value;
      if (held.name !== null) setName(held.name);
      if (held.class !== null && instance.classes.some((k) => k.key === held.class)) setCls(held.class);
      if (held.pronouns !== null) setPronouns(held.pronouns);
      setFields(held.fields);
      setFromApplication(true);
    }, () => { /* nothing is filled in */ });
  }, [api, instance, ready]);
  useEffect(() => { if (fromApplication) nameInput.current?.focus(); }, [fromApplication]);

  if (signedIn === null || (signedIn && !loaded)) return <div className="kb-new-character" aria-busy="true" />;
  if (!signedIn) return <div className="kb-new-character"><SignInPrompt /></div>;

  const active = characters.filter((c) => c.retiredAt === null).length;
  if (active >= settings.charactersPerPlayer) {
    return (
      <div className="kb-new-character">
        <PageHead title="New character" />
        <CalmRegion as="p" className="kb-notice">
          You play {active} of {settings.charactersPerPlayer} characters, the most there are. There is no way to free a slot yet; an admin can retire a character on request, and keeps every Act it made.
        </CalmRegion>
        <CalmRegion><ButtonRow><GlassButton to="/characters">Back to your characters</GlassButton></ButtonRow></CalmRegion>
      </div>
    );
  }

  if (made !== null) {
    return (
      <div className="kb-new-character">
        <PageHead title="New character" />
        <CalmRegion><RefusalLine className="kb-notice">{BIO_NOT_SAVED}</RefusalLine></CalmRegion>
        <CalmRegion><ButtonRow><GlassButton to="/characters/edit" state={{ character: made }} kind="primary">Edit profile</GlassButton><GlassButton to="/characters">Back to your characters</GlassButton></ButtonRow></CalmRegion>
      </div>
    );
  }

  const submit = async () => {
    if (!cls || name.trim() === '' || [...name].length > NAME_MAX || !pronounsHold(pronouns) || busy) return;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await api.createCharacter(name, cls, pronouns);
      if (!answer.ok) { setRefusal(answer.error); return; }
      /* The profile fields are the profile's, set on the character once it is made. A refused or failed save keeps the application (the words are still there) and says so; the character stands. */
      const filled = Object.fromEntries(settings.profileFields.map((f) => [f.key, fields[f.key] ?? ''] as const).filter(([, v]) => v.trim() !== ''));
      let kept = true;
      if (Object.keys(filled).length > 0) {
        const saved = await api.setProfile(answer.value.id, '', '', defaultPip(instance), undefined, filled).catch(() => null);
        kept = saved !== null && saved.ok;
      }
      if (!kept) {
        await refresh();
        setMade(answer.value.id);
        return;
      }
      /* The application has done its work: the character is made from it. */
      if (fromApplication) await api.dismissApplication().catch(() => undefined);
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
      <PageHead title="New character" lead="This page is out of character, and no other player can see it. No other player can tell who plays a character." leadUnder />
      <CalmRegion as="form" className="kb-new-form" aria-label="New character" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="kb-new-name">
          <label className="kb-glass-field">
            <span>Name</span>
            <input ref={nameInput} className="kb-glass-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" aria-describedby={fromApplication ? 'new-name-taken new-name-hint' : 'new-name-hint'} />
          </label>
          {fromApplication && <p id="new-name-taken" className="kb-notice">{FILLED_FROM_APPLICATION}</p>}
          <FieldCount id="new-name-hint" hint="Letters, marks, digits and single spaces. Names are unique, look-alikes included." text={name} max={NAME_MAX} />
        </div>
        <div className="kb-new-classes">
          <ClassCards legend="Class" value={cls} onChange={setCls} />
          <p className="kb-roster-line">No other player will know {words(pronouns).their} class, unless you choose to reveal it.</p>
        </div>
        <PronounPicker name={name} value={pronouns} onChange={setPronouns} />
        {settings.profileFields.map((f) => (
          <div key={f.key} className="kb-new-name">
            <label className="kb-glass-field">
              <span>{f.label}</span>
              <textarea className="kb-glass-input kb-glass-textarea" rows={4} value={fields[f.key] ?? ''} maxLength={f.max} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} aria-describedby={`new-field-${f.key}-count`} />
            </label>
            <FieldCount id={`new-field-${f.key}-count`} hint="Shown on this character's profile." text={fields[f.key] ?? ''} max={f.max} />
          </div>
        ))}
        {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
        {/* In a calm, since "Make the character" waits drawn as text on a dashed edge until a name and a class are chosen. */}
        <FormFoot line={newCharacterFooter({ name, pronouns })}>
          <GlassButton to="/characters">Cancel</GlassButton>
          <GlassButton type="submit" kind="primary" busy={busy || pendingFromMe} disabled={!cls || name.trim() === '' || [...name].length > NAME_MAX || !pronounsHold(pronouns)}>Make the character</GlassButton>
        </FormFoot>
      </CalmRegion>
    </div>
  );
}
