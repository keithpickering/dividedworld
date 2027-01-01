/**
 * Profile edit, for the player's own characters only: title (up to 40 characters), signature
 * (BBCode, up to 500, with a preview drawn by the board's own renderer), pip style (the instance's
 * styles; the default alone in the slice) and the avatar. The page has one address; the character
 * is chosen in the page, from a select of the player's own, opening on the one the My characters link
 * carried in history.state, else on the HUD's. No address names a character the player plays. A
 * character still waiting to debut has no profile to edit until it has, nor one waiting in the Pound until it is back.
 *
 * The page is two columns at a wide window (the Edit profile board): the fields and the avatar on
 * the left, and on the right "What everyone will see", the postbit as the board draws it (ProfilePreview.tsx),
 * given the form's own values and following what is typed, never saved or sent. One column below that.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { Character, Id, MyCharactersPage } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { FieldCount } from '../glass/FieldCount.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { SignInPrompt } from '../mini.tsx';
import { usePlayer } from '../player.tsx';
import { useLocation, useRouterInternals } from '../router.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { useFaces } from '../characters/faces.ts';
import { waits } from '../characters/pound.ts';
import { GlassLink } from '../glass/Link.tsx';
import { PronounPicker } from '../characters/PronounPicker.tsx';
import { draftOf, setOfDraft, type PronounDraft } from '../characters/pronoun-draft.ts';
import { words as pronounWords } from '../../rules/pronouns.ts';
import { AvatarEditor } from './Cropper.tsx';
import { factsOf, ProfilePreview } from './ProfilePreview.tsx';
import type { PictureIo } from './crops.ts';
import '../characters/characters.css';
import './profile-edit.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { PageTitle } from '../title.ts';

const TITLE_MAX = 40;
const SIGNATURE_MAX = 500;

/** The character a navigation carried in history.state, if it is a string; whether it is the player's own is checked by the page. */
const carriedBy = (state: unknown): unknown => (typeof state === 'object' && state !== null ? (state as { character?: unknown }).character : undefined);

/** The set the form starts from: null for a face whose read carried none (its it/its is for display only), so no picker shows and nothing is saved. */
const draftFrom = (c: Character | null): PronounDraft | null => (c === null || c.pronounsUnread ? null : draftOf(c.pronouns));

/** The page draws the document My characters loaded (one document for both): whole on the first frame. Signed out, the marker is the sign-in line. */
export function ProfileEdit({ doc, io }: { readonly doc: ScreenDoc<MyCharactersPage>; readonly io?: PictureIo }) {
  if (isSignedOutDoc(doc)) return <div className="kb-profile-edit"><PageTitle page="Edit profile" /><SignInPrompt /></div>;
  return <Editor page={doc} io={io} />;
}

function Editor({ page, io }: { readonly page: MyCharactersPage; readonly io?: PictureIo }) {
  const { api, instance } = useKayfa();
  const { characters } = page;
  const { hudCharacter, keepFace } = usePlayer();
  const location = useLocation();
  const { retry: reload } = useRouterInternals();
  const { faces, setFace } = useFaces(page);
  const [picked, setPicked] = useState<Id | null>(null);
  /* Coming to the page again with another character carried in history.state starts from that one; a read of the same page does not. */
  const carriedId = carriedBy(location.state);
  useEffect(() => { setPicked(null); }, [carriedId]);
  const isLive = (c: MyCharactersPage['characters'][number]) => c.debutedAt !== null && c.retiredAt === null && !waits(c);
  const own = (x: unknown): x is Id => typeof x === 'string' && characters.some((c) => c.id === x);
  const id: Id | null = [picked, carriedId, hudCharacter?.id].find(own)
    ?? characters.find(isLive)?.id ?? characters[0]?.id ?? null;
  const mine = characters.find((c) => c.id === id) ?? null;
  /* The profile of the character chosen, from the document: the saved one, and the form's values (a character chosen starts the form afresh). One that is not live is shown no form, below. */
  const profile: Character | null = id !== null ? faces.get(id) ?? null : null;
  const [title, setTitle] = useState(profile?.title ?? '');
  const [signature, setSignature] = useState(profile?.signature ?? '');
  const [pip, setPip] = useState(profile?.pipStyle ?? 'default');
  const [pronouns, setPronouns] = useState<PronounDraft | null>(draftFrom(profile));
  /* The characters whose save is out: each holds its own Save alone. */
  const [saving, setSaving] = useState<readonly Id[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [formFor, setFormFor] = useState<Id | null>(id);
  /* A character chosen starts the form afresh. And a set that no read had carried may arrive with a later document (an avatar saved, the page read again): the form
     takes it then, since there is none of the player's to keep. */
  if (formFor !== id) {
    setFormFor(id);
    setTitle(profile?.title ?? '');
    setSignature(profile?.signature ?? '');
    setPip(profile?.pipStyle ?? 'default');
    setPronouns(draftFrom(profile));
    setSaved('');
    setRefusal(null);
  }
  else if (pronouns === null && draftFrom(profile) !== null) setPronouns(draftFrom(profile));

  /* The character on the screen now, for a save that answers after another was chosen: what it says is about the one it was sent for, so it is never said under another. */
  const shown = useRef(id);
  shown.current = id;

  const back = <CalmRegion><ButtonRow><GlassButton to="/characters" state={id === null ? undefined : { character: id }}>Back to your characters</GlassButton></ButtonRow></CalmRegion>;
  if (!mine || id === null) {
    return (
      <div className="kb-profile-edit">
        <PageHead title="Edit profile" />
        <CalmRegion as="p" className="kb-notice">You have no characters yet, so there is no profile here for you to edit. <GlassLink to="/characters/new">Make a character</GlassLink> first.</CalmRegion>
        {back}
      </div>
    );
  }
  /*
   * The same frame in every state, so the select keeps its place in the tree (and its open list) while a profile loads, and a screen reader
   * that is on it is not moved: a state changes what stands under the select, never the select's own place. The preview, in the full
   * form's state alone, stands beside the fields as a second column.
   */
  const shell = (content: ReactNode, o: { readonly lead?: boolean; readonly preview?: ReactNode } = {}) => (
    <div className="kb-profile-edit">
      <PageHead title={`Edit ${mine.name}`} lead={o.lead ? `What you set here is public: it shows beside ${mine.name}'s posts.` : undefined} leadUnder />
      <div className="kb-profile-columns">
        <div className="kb-profile-fields">
          <CalmRegion>
            <label className="kb-glass-field">
              <span>Character</span>
              <select className="kb-glass-select" value={id} onChange={(e) => setPicked(e.target.value)}>
                {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </CalmRegion>
          {content}
        </div>
        {o.preview}
      </div>
    </div>
  );
  if (mine.retiredAt !== null) {
    return shell(<><CalmRegion as="p" className="kb-notice">{mine.name} is retired. An admin can restore {pronounWords(mine.pronouns).them}; until then {pronounWords(mine.pronouns).their} profile cannot be edited.</CalmRegion>{back}</>);
  }
  if (waits(mine)) {
    return shell(<><CalmRegion as="p" className="kb-notice">{mine.name} is in the Pound, so its profile can&apos;t be edited now. My characters says when you can take it back.</CalmRegion>{back}</>);
  }
  if (mine.debutedAt === null) {
    return shell(<><CalmRegion as="p" className="kb-notice">{mine.name} is waiting to debut at the next settlement. {pronounWords(mine.pronouns).They} {pronounWords(mine.pronouns).has} no profile to edit until {pronounWords(mine.pronouns).they} {pronounWords(mine.pronouns).has} debuted.</CalmRegion>{back}</>);
  }
  /* A debuted character whose face the document did not hold: nothing to edit, and said plainly. */
  if (profile === null) return shell(<CalmRegion as="p" className="kb-notice" data-kb-tone="refusal">The profile could not be loaded. Reload the page to try again.</CalmRegion>);

  /* Null while there is no draft, or it cannot be saved yet. */
  const set = pronouns && setOfDraft(pronouns);
  const busy = saving.includes(id);
  const save = async () => {
    if (busy || set === null) return;
    const say = (tell: (line: string) => void, line: string) => { if (shown.current === id) tell(line); };
    setSaving((out) => [...out, id]);
    setRefusal(null);
    setSaved('');
    try {
      const answer = await api.setProfile(id, title, signature, pip, set);
      if (!answer.ok) { say(setRefusal, answer.error); return; }
      setFace(answer.value);
      reload();
      say(setSaved, 'Profile saved.');
    } catch {
      say(setRefusal, 'The profile could not be saved. Check your connection and try again.');
    } finally {
      setSaving((out) => out.filter((x) => x !== id));
    }
  };

  return shell(
    <>
      <CalmRegion as="form" aria-label="Profile" className="kb-profile-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="kb-profile-field">
          <label className="kb-glass-field">
            <span>Title</span>
            <input className="kb-glass-input" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} aria-describedby="pe-title-count" />
          </label>
          <FieldCount id="pe-title-count" hint="Under the name on every post." text={title} max={TITLE_MAX} />
        </div>
        <div className="kb-profile-field">
          <label className="kb-glass-field">
            <span>Signature</span>
            <textarea className="kb-glass-input kb-glass-textarea" rows={4} value={signature} maxLength={SIGNATURE_MAX} onChange={(e) => setSignature(e.target.value)} aria-describedby="pe-signature-count" />
          </label>
          <FieldCount id="pe-signature-count" hint="BBCode, as in a post." text={signature} max={SIGNATURE_MAX} />
        </div>
        <label className="kb-glass-field">
          <span>Pip style</span>
          <select className="kb-glass-select" value={pip} onChange={(e) => setPip(e.target.value)}>
            {instance.pipStyles.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
          </select>
        </label>
        {pronouns && <PronounPicker key={profile.id} name={mine.name} value={pronouns} onChange={setPronouns} />}
        {pronouns === null && <CalmRegion as="p" className="kb-notice" data-kb-tone="refusal">{mine.name}'s pronouns could not be loaded, so this profile cannot be saved right now. Nothing has been changed. Reload the page to try again.</CalmRegion>}
        {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
        <ButtonRow><GlassButton type="submit" kind="primary" busy={busy} disabled={set === null}>Save the profile</GlassButton></ButtonRow>
        <div role="status">{saved && <p className="kb-notice">{saved}</p>}</div>
      </CalmRegion>
      {/* Keyed, so a picture, a line or a save still out stays with the character it was for. */}
      <CalmRegion><AvatarEditor key={profile.id} character={profile} onSaved={(c) => { setFace(c); keepFace(c); reload(); }} io={io} /></CalmRegion>
    </>,
    { lead: true, preview: <ProfilePreview character={profile} title={title} signature={signature} pipStyle={pip} facts={factsOf(page, profile.id)} /> },
  );
}
