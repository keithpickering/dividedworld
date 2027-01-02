/**
 * Register as an application (docs/plans/2026-12-30-short-application-plan.md, Task 4): the glass holds the title, the step, the lede, the
 * invite and, under a sheet drawn in the board's look, the two boxes and Submit. Four answers place a class, and the placement opens in the
 * Turn's frame, where the player keeps it or appeals.
 *
 * The answers never leave this page: what is sent is the address, the invite, the conduct version and the name, class and pronouns
 * ("A response never proves a private fact"). The door's wait and the code's step are shared with Sign in (CodeStep.tsx).
 *
 * `AccountDoor` draws both /sign-in and /register. At /register it draws the application, except while an emailed link is in hand or a
 * session is signed in with no account: those, and Sign in, are `SignInScreen`, which stays the same one across the two paths, so a
 * refusal said on the way from one to the other is still there.
 */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { place, type ApplicationForm, type Question } from '../../rules/application.ts';
import type { PronounSet } from '../../rules/pronouns.ts';
import { BoardButton } from '../button/BoardButton.tsx';
import { ClassCards } from '../characters/ClassCards.tsx';
import { PronounPicker } from '../characters/PronounPicker.tsx';
import { EMPTY_DRAFT, setOfDraft, type PronounDraft } from '../characters/pronoun-draft.ts';
import { useKayfa } from '../context.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Reading } from '../glass/Reading.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { Link, match, useLocation } from '../router.tsx';
import { deviceStorage, askedOn, forgetAsked, noteAsked } from './asked.ts';
import { Barred } from './Barred.tsx';
import { CodeStep, NO_ANSWER, sentence, Stuck, waitForDoor, type Bar, type Sent } from './CodeStep.tsx';
import { useLanding } from './landing.ts';
import { useMoveOn } from './move-on.ts';
import { Providers } from './providers/Providers.tsx';
import { Waiting } from './providers/Waiting.tsx';
import { useLinkHand } from './LinkHand.tsx';
import { tokenHashOf } from './link.ts';
import { safeNext } from './next.ts';
import { useSession } from './session.ts';
import { SignInScreen } from './SignIn.tsx';
import '../characters/characters.css';
import './account.css';
import './application.css';

const PROVIDERS_LEAD = 'You can connect an account to sign in with. Your application still needs an email address.';
/** The first analysis, and the ones after it. */
const FIRST_MS = 2500;
const AGAIN_MS = 1000;
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const article = (word: string) => (/^[aeiou]/iu.test(word) ? 'an' : 'a');

export function AccountDoor({ mode }: { readonly mode: 'sign-in' | 'register' }) {
  const session = useSession();
  const { hash, path, query } = useLocation();
  const hand = useLinkHand();
  /* Whether an emailed link is in hand, decided as a page opens (the screen takes the fragment out of the address), and until the link is set aside. */
  const read = () => (hand ? hand.read(hash, path).tokenHash : tokenHashOf(hash)) !== null;
  const [link, setLink] = useState(() => ({ path, held: read() }));
  if (link.path !== path) setLink({ path, held: read() });
  const forms = mode === 'register' && !link.held;
  /* An open account moves on: one that arrives sees no form, and one a code just opened keeps the step until the page has gone. */
  const open = forms && !!session?.account;
  const drawn = useRef(false);
  const asked = safeNext(query.get('next'));
  /* Register itself is nowhere to go on to: an open account would stand on this page for good. */
  const next = match('/register', asked.split(/[?#]/u)[0]!) ? '/' : asked;
  /* The first `next` is the one gone to: the address moved to carries none. */
  const goingTo = useRef<string | null>(null);
  goingTo.current = open ? goingTo.current ?? next : null;
  useMoveOn(open ? session.account : null, goingTo.current ?? next);
  if (mode === 'register' && (session === null || (open && !drawn.current))) {
    /* The words are Sign in's own for the same two waits (SignIn.tsx), so they do not change from one screen to the next. */
    return <div className="kb-acct"><Reading what={session === null ? 'the registration page' : 'the next page'} busy failed={null} lines={8} /></div>;
  }
  drawn.current = forms && (open || !session!.signedIn);
  if (drawn.current) return <Application />;
  return <SignInScreen mode={mode} onLinkLeft={() => setLink({ path, held: false })} />;
}

/** Register's form. The routes reach it through `AccountDoor`; its stories draw it alone. */
export function Application() {
  const { ui } = useKayfa();
  return <ApplicationSheet form={ui.application} />;
}

interface Payload {
  readonly email: string;
  readonly invite: string | null;
  readonly next: string | null;
  readonly application: { readonly name: string; readonly class: string; readonly pronouns: PronounSet };
}
type Refusal = { readonly text: string; readonly field: string | null };
type Choice = Extract<Question, { kind: 'choice' }>;

function ApplicationSheet({ form }: { readonly form: ApplicationForm }) {
  const { api, instance, settings, ui } = useKayfa();
  const { query } = useLocation();
  const uid = useId();
  const next = safeNext(query.get('next'));
  const signInTo = query.get('next') ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in';
  const closed = settings.registrationMode === 'closed';
  const asksInvite = settings.registrationMode === 'invite';
  const nameOf = (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
  const questions = form.sections.flatMap((s) => s.questions);
  const choices = form.sections.filter((s) => s.title === form.placement.section).flatMap((s) => s.questions).filter((q): q is Choice => q.kind === 'choice');
  const keyOf = (kind: Question['kind']) => questions.find((q) => q.kind === kind)?.key ?? kind;

  /* The code this browser asked for here within the hour is still awaited: the page opens at it. The answers of that visit are gone, and the address is never shown. */
  const [awaited] = useState(() => askedOn(deviceStorage(), api.now(), 'register'));
  const [step, setStep] = useState<'sheet' | 'code'>(awaited === null ? 'sheet' : 'code');
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({});
  const [pronouns, setPronouns] = useState<PronounDraft>(EMPTY_DRAFT);
  const [picks, setPicks] = useState<Readonly<Record<string, number>>>({});
  const [waiver, setWaiver] = useState(false);
  const [invite, setInvite] = useState(query.get('invite') ?? '');
  const [ack, setAck] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [barred, setBarred] = useState<Bar | null>(null);
  const root = useRef<HTMLFormElement>(null);
  /* A code that signed in keeps the step as it was until the board is ready, the form behind it included. */
  const landing = useLanding();

  /* What the door reads: when the form was first drawn. */
  const shownAt = useRef<number | null>(null);
  shownAt.current ??= Date.now();
  /* The ask under way, by number: going back to the form gives it up. */
  const asking = useRef(0);
  const sending = useRef(false);
  const last = useRef<Payload | null>(null);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  /* The placement: the answers place a class, and the analysis is the wait before it is shown. */
  const answered = choices.every((q) => picks[q.key] !== undefined);
  const target = answered ? place(form, instance.classes.map((c) => c.key), picks) : null;
  const inputKey = answered ? JSON.stringify(choices.map((q) => picks[q.key])) : null;
  const [placed, setPlaced] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [line, setLine] = useState(-1);
  const [running, setRunning] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  /* The dialog opens by itself once, with focus first put on Review placement so that closing it comes back there. */
  const [opening, setOpening] = useState(false);
  /* Another card than the placement's is an appeal, and stays theirs through every re-run. */
  const appealed = useRef(false);
  const analyzed = useRef(false);
  const review = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (inputKey === null || target === null) return;
    const total = analyzed.current ? AGAIN_MS : FIRST_MS;
    const n = form.placement.lines.length;
    const timers: ReturnType<typeof setTimeout>[] = [];
    setRunning(true);
    setLine(n === 1 ? -1 : 0);
    for (let i = 1; i < n - 1; i++) timers.push(setTimeout(() => setLine(i), (i * total) / (n - 1)));
    timers.push(setTimeout(() => {
      setLine(n - 1);
      setPlaced(target);
      if (!appealed.current) setChosen(target);
      setRunning(false);
      setRefusal((r) => (r?.field === 'placement' ? null : r));
      if (!analyzed.current) { analyzed.current = true; setOpening(true); }
    }, total));
    return () => { for (const t of timers) clearTimeout(t); };
  }, [inputKey]); // eslint-disable-line react-hooks/exhaustive-deps -- the answers' key starts an analysis; the target and the form's lines are functions of it

  /* The dialog has its own history entry, so the browser's Back closes it and not the form with its answers. */
  const openDialog = () => {
    window.history.pushState({ ...(window.history.state as object | null), kbPlacement: true }, '');
    setDialogOpen(true);
  };
  const closeDialog = () => {
    setDialogOpen(false);
    if ((window.history.state as { kbPlacement?: boolean } | null)?.kbPlacement) window.history.back();
  };
  useEffect(() => {
    if (!dialogOpen) return;
    const back = () => { if (!(window.history.state as { kbPlacement?: boolean } | null)?.kbPlacement) setDialogOpen(false); };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [dialogOpen]);

  useLayoutEffect(() => {
    if (!opening) return;
    review.current?.focus();
    setOpening(false);
    openDialog();
  }, [opening]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the first analysis completes

  /* A refusal that named a field goes when that field changes. */
  const settle = (field: string) => setRefusal((r) => (r?.field === field ? null : r));
  const choose = (key: string) => { settle('class'); setChosen(key); appealed.current = key !== placed; };

  const errId = `${uid}-error`;
  const bad = (field: string, also?: string) => {
    const ids = [also, refusal?.field === field ? errId : undefined].filter(Boolean).join(' ');
    return { 'aria-invalid': refusal?.field === field ? true : undefined, 'aria-describedby': ids || undefined } as const;
  };
  useEffect(() => {
    if (refusal?.field == null) return;
    const at = root.current?.querySelector<HTMLElement>(`[data-kb-field="${refusal.field}"]`);
    /* The pronouns are a group of fields: focus goes to the one at fault, else the first word still empty, else the first box. */
    (refusal.field === 'pronouns'
      ? at?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? [...at?.querySelectorAll<HTMLInputElement>('.kb-pronoun-field input') ?? []].find((i) => i.value.trim() === '') ?? at?.querySelector('input')
      : at)?.focus();
  }, [refusal]);

  /* Going back takes the pressed button away, so the keyboard goes to the address and not to the top of the page. */
  const pressedBack = useRef(false);
  const emailKey = keyOf('email');
  useEffect(() => {
    if (step === 'sheet' && pressedBack.current) root.current?.querySelector<HTMLElement>(`[data-kb-field="${emailKey}"]`)?.focus();
    pressedBack.current = false;
  }, [step, emailKey]);

  /* Submit is at the foot of a long form, and the page keeps its scroll as the shorter code's step takes the form's place: the step opens at its top, before it is painted. */
  const submitted = useRef(false);
  useLayoutEffect(() => {
    if (step === 'code' && submitted.current) window.scrollTo(0, 0);
    submitted.current = false;
  }, [step]);

  const refuse = (text: string, field: string | null) => setRefusal({ text, field });
  /* The form's own field for the one a refusal of the server's names; null where the form holds none. */
  const fieldOf = (field: string | null | undefined): string | null =>
    field === 'email' ? keyOf('email') : field === 'name' ? keyOf('name') : field === 'invite' || field === 'class' || field === 'pronouns' ? field : null;

  /* Null where the player left, or gave the ask up, while it waited for the door. */
  const send = async (payload: Payload) => {
    const mine = ++asking.current;
    const shownFor = await waitForDoor(shownAt.current!, true);
    if (asking.current !== mine || !here.current) return null;
    const r = await api.requestCode(payload.email, payload.invite, payload.next, ui.conduct.version, { shownFor }, payload.application);
    if (asking.current !== mine) return null;
    if (r.ok) { last.current = payload; noteAsked(deviceStorage(), payload.email, api.now(), 'register'); }
    return r;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current || landing.busy) return;
    const email = (texts[keyOf('email')] ?? '').trim();
    const name = (texts[keyOf('name')] ?? '').trim();
    const unanswered = choices.find((q) => picks[q.key] === undefined);
    if (email === '') return refuse('Enter the email address your code is sent to.', keyOf('email'));
    if (name === '') return refuse('Enter a name for your main character.', keyOf('name'));
    const set = setOfDraft(pronouns);
    if (pronouns.picks.length === 0) return refuse('Check at least one set of pronouns.', 'pronouns');
    if (set === null) return refuse('Fix the pronouns.', 'pronouns');
    if (unanswered !== undefined) return refuse(`Answer the ${COUNTS[choices.length] ?? choices.length} placement question${choices.length === 1 ? '' : 's'}.`, `choice-${unanswered.key}`);
    const sendClass = appealed.current ? chosen : target;
    if (placed === null || sendClass === null) return refuse('Your placement is not ready yet. Review it, then submit.', 'placement');
    if (questions.some((q) => q.kind === 'waiver') && !waiver) return refuse('Check the waiver.', 'waiver');
    if (!ack) return refuse('Check the box to say you are 18 or older.', 'ack');
    if (!agreed) return refuse('Check the box to agree to the code of conduct.', 'conduct');
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const r = await send({
        email, invite: asksInvite && invite.trim() !== '' ? invite.trim() : null, next: next === '/' ? null : next,
        application: { name, class: sendClass, pronouns: set },
      });
      if (r === null) return;
      if (!r.ok) {
        refuse(sentence(r.field, r.error), fieldOf(r.field));
        return;
      }
      setSent(r.value);
      submitted.current = true;
      setStep('code');
    } catch {
      refuse(NO_ANSWER, null);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const back = () => { asking.current += 1; pressedBack.current = true; setRefusal(null); setStep('sheet'); };

  /* The answers are this visit's alone: with them gone, a new code starts from an empty form. */
  const resend = async () => {
    const payload = last.current;
    if (payload === null) { back(); return null; }
    try {
      const r = await send(payload);
      if (r === null) return null;
      if (r.ok) return r.value;
      const refused = sentence(r.field, r.error);
      const field = fieldOf(r.field);
      if (field === null) return { refusal: refused };
      /* Only the form can put it right: it comes back with its answers and the refusal on the field. The first code still works, so the note stays. */
      refuse(refused, field);
      setStep('sheet');
      return null;
    } catch {
      return { refusal: NO_ANSWER };
    }
  };

  const title = (eyebrow?: string, lead?: string) => <PageHead title="Register" {...(eyebrow === undefined ? {} : { eyebrow })} {...(lead === undefined ? {} : { lead, leadUnder: true })} />;

  if (closed) {
    return (
      <div className="kb-acct kb-app">
        {title()}
        <CalmRegion className="kb-acct-panel">
          <p className="kb-acct-lead">Registration is closed right now.</p>
          <ButtonRow><GlassButton to={signInTo} kind="primary">Sign in</GlassButton></ButtonRow>
        </CalmRegion>
      </div>
    );
  }

  if (barred) return <Barred until={barred.until} signedIn={false} onLeave={() => { forgetAsked(deviceStorage()); setBarred(null); back(); }} />;

  if (step === 'code') {
    return (
      <div className="kb-acct kb-sign-in">
        {title('Step 2 of 2: your code')}
        <div className="kb-door">
          <CalmRegion className="kb-door-form">
            <Waiting until="code" />
            <CodeStep landing={landing} email={last.current?.email ?? awaited ?? ''} sent={sent} onResend={resend} onBack={back} onBarred={setBarred} />
            <Providers lead={PROVIDERS_LEAD} offer={false} />
          </CalmRegion>
          <CalmRegion as="aside" aria-label="Other ways in" className="kb-door-aside">
            <Stuck />
          </CalmRegion>
        </div>
      </div>
    );
  }

  const setText = (key: string, value: string) => { settle(key); setTexts((t) => ({ ...t, [key]: value })); };
  const hint = (q: Question) => ('hint' in q && q.hint ? <span id={`${uid}-${q.key}-hint`} className="kb-app-hint">{q.hint}</span> : null);
  const hintId = (q: Question) => ('hint' in q && q.hint ? `${uid}-${q.key}-hint` : undefined);

  const row = (q: Question): ReactNode => {
    const id = `${uid}-${q.key}`;
    switch (q.kind) {
      case 'email':
      case 'name':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><label htmlFor={id}>{q.label}</label>{hint(q)}</td>
            <td className="kb-app-a">
              <input id={id} className="kb-input kb-app-text" type={q.kind === 'email' ? 'email' : 'text'} data-kb-field={q.key} autoComplete={q.kind === 'email' ? 'email' : 'off'} spellCheck={false}
                readOnly={busy} value={texts[q.key] ?? ''} onChange={(e) => setText(q.key, e.target.value)} {...bad(q.key, hintId(q))} />
            </td>
          </tr>
        );
      case 'pronouns':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><span id={id}>{q.label}</span>{hint(q)}</td>
            <td className="kb-app-a">
              <div data-kb-field="pronouns">
                <PronounPicker name={texts[keyOf('name')] ?? ''} value={pronouns} onChange={(p) => { settle('pronouns'); setPronouns(p); }} look="board" labelledBy={id} />
              </div>
            </td>
          </tr>
        );
      case 'choice': {
        const field = `choice-${q.key}`;
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><span id={id}>{q.label}</span></td>
            <td className="kb-app-a">
              <div role="radiogroup" aria-labelledby={id} className="kb-app-options" {...bad(field)}>
                {q.options.map((o, i) => (
                  <label key={i}>
                    <input type="radio" name={id} checked={picks[q.key] === i} data-kb-field={i === 0 ? field : undefined}
                      onChange={() => { settle(field); settle('class'); setPicks((p) => ({ ...p, [q.key]: i })); }} />
                    <span>{String.fromCharCode(65 + i)}) {o.label}</span>
                  </label>
                ))}
              </div>
            </td>
          </tr>
        );
      }
      case 'waiver':
        return (
          <tr key={q.key}>
            <td className="kb-app-a kb-app-waiver" colSpan={2}>
              <label><input type="checkbox" data-kb-field="waiver" checked={waiver} onChange={(e) => { settle('waiver'); setWaiver(e.target.checked); }} {...bad('waiver', hintId(q))} /> {q.label}</label>
              {hint(q)}
            </td>
          </tr>
        );
    }
  };

  const summary = (
    <tr key="placement-result">
      <td className="kb-app-q"><span>Placement result</span><span className="kb-app-hint">You may appeal your placement.</span></td>
      <td className="kb-app-a">
        <p className="kb-app-line" role="status">{line >= 0 ? form.placement.lines[line] : 'Awaiting your answers.'}</p>
        <div className="kb-app-bar" aria-hidden="true"><i style={{ width: `${((line + 1) / form.placement.lines.length) * 100}%` }} /></div>
        {placed !== null && chosen !== null && (
          <>
            <p className="kb-app-summary"><span><b>Placed:</b> {nameOf(placed)}</span> <span><b>Your class:</b> {nameOf(chosen)}</span></p>
            <BoardButton type="button" ref={review} data-kb-field="class" aria-disabled={running || undefined} {...bad('class')} onClick={() => { if (!running) openDialog(); }}>Review placement</BoardButton>
          </>
        )}
      </td>
    </tr>
  );

  return (
    <div className="kb-acct kb-app">
      {title('Step 1 of 2: your application', 'Complete every section. Your main character is created from this form when you first sign in.')}
      {/* Over the sheet, so nothing typed in it is left behind. */}
      <Waiting until="code" className="kb-door kb-app-ways" />
      <Providers lead={PROVIDERS_LEAD} offer wrap={(drawn) => <div className="kb-door kb-app-ways"><CalmRegion className="kb-door-form">{drawn}</CalmRegion></div>} />
      <form ref={root} aria-label="Application form" aria-busy={busy} onSubmit={(e) => void submit(e)} noValidate>
        {asksInvite && (
          <div className="kb-door">
            <CalmRegion className="kb-door-form kb-app-invite">
              <label className="kb-acct-row kb-acct-field">
                <span className="kb-acct-row-label">Invite</span>
                <input className="kb-acct-input kb-door-invite" name="invite" autoComplete="off" spellCheck={false} readOnly={busy} data-kb-field="invite" value={invite}
                  onChange={(e) => { settle('invite'); setInvite(e.target.value); }} {...bad('invite', `${uid}-invite-help`)} />
              </label>
              <p id={`${uid}-invite-help`} className="kb-acct-row-sentence">
                {query.get('invite') ? 'Registration is by invite for now. Your invite link filled this in.' : 'Registration is by invite for now. A player gives you a link; its code is filled in for you.'}
              </p>
            </CalmRegion>
          </div>
        )}
        <div className="kb-app-paper" data-kb-enter="pane">
          <div className="kb-app-sheet">
            <div className="kb-app-banner"><p className="kb-app-logo">{form.title}</p><span className="kb-app-logo-sub">{form.subtitle}</span></div>
            <table className="kb-table kb-app-table">
              <tbody>
                {form.sections.map((s) => (
                  <Fragment key={s.title}>
                    <tr><th colSpan={2} scope="colgroup"><h2 className="kb-app-section">{s.title}</h2></th></tr>
                    {s.questions.map(row)}
                    {s.title === form.placement.section && summary}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="kb-door">
          <CalmRegion className="kb-door-form kb-app-fine">
            <label className="kb-acct-ack">
              <input type="checkbox" checked={ack} onChange={(e) => { settle('ack'); setAck(e.target.checked); }} data-kb-field="ack" {...bad('ack')} /> I am 18 or older.
            </label>
            <label className="kb-acct-ack">
              <input type="checkbox" checked={agreed} onChange={(e) => { settle('conduct'); setAgreed(e.target.checked); }} data-kb-field="conduct" {...bad('conduct')} />
              <span>I&apos;ve read and agree to the <Link to="/conduct" target="_blank" rel="noopener">code of conduct</Link>.</span>
            </label>
            <p className="kb-acct-row-sentence">We email a code to the address above.</p>
            <RefusalLine id={errId} className="kb-acct-refusal">{refusal?.text ?? null}</RefusalLine>
            <ButtonRow><GlassButton type="submit" kind="primary" busy={busy || landing.busy}>Submit application</GlassButton></ButtonRow>
            <p className="kb-acct-row-sentence">Already playing? <Link to={signInTo}>Sign in</Link></p>
          </CalmRegion>
        </div>
      </form>
      {dialogOpen && chosen !== null && placed !== null && (
        <Overlay title="Your placement" surface="turn" className="kb-app-dialog" onClose={closeDialog} returnFocusTo={() => review.current}
          focusFirst="close" describedBy={`${uid}-placement`}
          foot={<ButtonRow><GlassButton kind="primary" onClick={closeDialog}>{`${chosen === placed ? 'Keep' : 'Choose'} ${nameOf(chosen)}`}</GlassButton></ButtonRow>}>
          <div className="kb-app-dialog-body">
            <p id={`${uid}-placement`} className="kb-turn-line">Your answers place your main character as {article(nameOf(placed))} {nameOf(placed)}. Keep this class, or appeal by choosing another.</p>
            <ClassCards legend="Your class" value={chosen} onChange={choose} placed={placed} large />
            <p className="kb-turn-line">No other player can see your class unless you reveal it. Your character can Turn to another class later.</p>
          </div>
        </Overlay>
      )}
    </div>
  );
}
