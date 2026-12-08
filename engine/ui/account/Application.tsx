/**
 * The application page (docs/plans/2026-12-05-fighter-application-design.md, sections 1, 3, 5 and 7; plan Task 10): Register where the
 * instance declares an application form (`ui.application`). The glass frames it (the page's title and step, the lede, the invite in
 * `invite` mode, and under the sheet the plain fine print and Submit) around a sheet drawn in the board's look: a table form, each
 * multi-choice question a fieldset with its legend, its section bars, and in the placement section a summary row that analyzes the four
 * answers (about two and a half seconds the first time, one after, each line announced politely) and opens the placement in the Turn's frame,
 * once, when the first analysis completes.
 *
 * The placement is computed here and shown only here ("A response never proves a private fact"): what leaves the page is the email, the
 * invite, the boxes' versions, the name, the chosen class, the pronouns, the profile fields and the theme key the form's checked options name;
 * the forums, the scales and the placement answers stay in the browser. Where the player has not appealed, the class follows the placement;
 * once they pick another card it stays theirs through any re-run. Closing the dialog keeps the selection, and focus returns to Review placement.
 *
 * Out of the page's own words: the sheet's questions, the analysis lines, the dialog's sentence and the lede are the instance's, in the
 * persona's voice; everything else is plain and true, and every refusal names its field. A session already signed in, or a link in the address,
 * is Register's own business (`SignInScreen`), so this page hands over to it, and the code step is the one Register shows (`CodeStep`).
 */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formTheme, place, type ApplicationForm, type Question } from '../../rules/application.ts';
import { PRONOUN_PRESETS, type PronounSet } from '../../rules/pronouns.ts';
import { BoardButton } from '../button/BoardButton.tsx';
import { ClassCards } from '../characters/ClassCards.tsx';
import { PronounPicker, pronounsHold } from '../characters/PronounPicker.tsx';
import { spanWords } from '../characters/format.ts';
import { useKayfa } from '../context.tsx';
import type { ApplicationSubmission } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { FormFoot } from '../glass/FormFoot.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { Link, useLocation } from '../router.tsx';
import { Barred } from './Barred.tsx';
import { CodeStep, type Barring, type Sent } from './CodeStep.tsx';
import { useLinkHand } from './LinkHand.tsx';
import { tokenHashOf } from './link.ts';
import { safeNext } from './next.ts';
import { useSession } from './session.ts';
import { SignInScreen } from './SignIn.tsx';
import '../characters/characters.css';
import './account.css';
import './application.css';

/** The first analysis, and the ones after it. */
const FIRST_MS = 2500;
const AGAIN_MS = 1000;
/** An unanswered scale counts as the middle of its 0 to 5, so a tie it breaks is not decided by a question the player skipped. */
const SCALE_MIDDLE = 2.5;
const SCALE_STEPS = [0, 1, 2, 3, 4, 5] as const;
const NO_ANSWER = 'No answer came back; ask again in a moment.';

type Refusal = { readonly text: string; readonly field: string | null };

export function Application() {
  const { ui } = useKayfa();
  const session = useSession();
  const { hash, path } = useLocation();
  const hand = useLinkHand();
  /* Whether the page was opened with an emailed link (or holds one across a fresh start): decided once, since Register's own screen takes the fragment out of the address as it stands. */
  const [linked] = useState(() => (hand ? hand.read(hash, path).tokenHash : tokenHashOf(hash)) !== null);
  if (ui.application === undefined) return <SignInScreen mode="register" />;
  if (session === null) return <div className="kb-acct" aria-busy="true" />;
  /* A signed-in session (an account to open, or already open) and an emailed link are what Register's own screen handles. */
  if (session.signedIn || linked) return <SignInScreen mode="register" />;
  return <ApplicationSheet form={ui.application} />;
}

function ApplicationSheet({ form }: { readonly form: ApplicationForm }) {
  const { api, instance, settings, ui } = useKayfa();
  const { query } = useLocation();
  const uid = useId();
  const next = safeNext(query.get('next'));
  const closed = settings.registrationMode === 'closed';
  const asksInvite = settings.registrationMode === 'invite';
  const classOrder = instance.classes.map((c) => c.key);
  const nameOf = (key: string) => instance.classes.find((c) => c.key === key)?.name ?? key;
  const questions = form.sections.flatMap((s) => s.questions);
  const choices = form.sections.filter((s) => s.title === form.placement.section).flatMap((s) => s.questions).filter((q): q is Extract<Question, { kind: 'choice' }> => q.kind === 'choice');
  const scaleQuestions = questions.filter((q): q is Extract<Question, { kind: 'scale' }> => q.kind === 'scale');
  const keyOf = (kind: Question['kind']) => questions.find((q) => q.kind === kind)?.key ?? kind;

  /* What the page was opened at, so the bot check measures how long this form has been up and not how long the tab has. */
  const openedAt = useRef(performance.now());
  const [step, setStep] = useState<'sheet' | 'code'>('sheet');
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({});
  const [pronouns, setPronouns] = useState<PronounSet>(settings.pronouns ?? PRONOUN_PRESETS.they);
  const [checked, setChecked] = useState<Readonly<Record<string, readonly number[]>>>({});
  const [scales, setScales] = useState<Readonly<Record<string, number>>>({});
  const [picks, setPicks] = useState<Readonly<Record<string, number>>>({});
  const [waiver, setWaiver] = useState(false);
  const [invite, setInvite] = useState(query.get('invite') ?? '');
  const [ack, setAck] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [trap, setTrap] = useState('');
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [barred, setBarred] = useState<Barring | null>(null);
  const root = useRef<HTMLFormElement>(null);

  /* The placement: the answers place a class, and the analysis is the wait before it is shown. */
  const target = place(form, classOrder, picks, Object.fromEntries(scaleQuestions.map((q) => [q.key, scales[q.key] ?? SCALE_MIDDLE])));
  const inputKey = target === null ? null : JSON.stringify([picks, scales]);
  const [placed, setPlaced] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [line, setLine] = useState(-1);
  const [running, setRunning] = useState(false);
  const [again, setAgain] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  /* The first analysis is complete: the dialog opens by itself, once, with focus first put on Review placement so closing it comes back there. */
  const [opening, setOpening] = useState(false);
  /* A player who picks another card than the placement has appealed, and their class stays theirs through every re-run. */
  const appealed = useRef(false);
  const analyzedOnce = useRef(false);
  const review = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (inputKey === null || target === null) return;
    const total = analyzedOnce.current ? AGAIN_MS : FIRST_MS;
    const n = form.placement.lines.length;
    const timers: ReturnType<typeof setTimeout>[] = [];
    setRunning(true);
    setLine(n === 1 ? -1 : 0);
    for (let i = 1; i < n; i++) timers.push(setTimeout(() => setLine(i), (i * total) / (n - 1)));
    timers.push(setTimeout(() => {
      setLine(n - 1);
      setPlaced(target);
      if (!appealed.current) setChosen(target);
      setRunning(false);
      if (!analyzedOnce.current) { analyzedOnce.current = true; setOpening(true); }
    }, total));
    return () => { for (const t of timers) clearTimeout(t); };
  }, [inputKey, again]); // eslint-disable-line react-hooks/exhaustive-deps -- the answers' key and a re-run start an analysis; the target and the form's lines are functions of them

  useLayoutEffect(() => {
    if (!opening) return;
    review.current?.focus();
    setOpening(false);
    setDialogOpen(true);
  }, [opening]);

  const choose = (key: string) => { setChosen(key); appealed.current = key !== placed; };
  const closeDialog = () => setDialogOpen(false);

  const theme = formTheme(form, checked);
  const themeName = theme === null ? null : (ui.themes.find((t) => t.key === theme)?.name ?? theme);

  const errId = `${uid}-error`;
  const bad = (field: string, ...also: (string | undefined)[]) => {
    const ids = [...also, refusal?.field === field ? errId : undefined].filter(Boolean).join(' ');
    return { 'aria-invalid': refusal?.field === field ? true : undefined, 'aria-describedby': ids || undefined } as const;
  };
  useEffect(() => {
    if (refusal?.field == null) return;
    root.current?.querySelector<HTMLElement>(`[data-kb-field="${refusal.field}"]`)?.focus();
  }, [refusal]);

  const fieldsOf = () => {
    const out: Record<string, string> = {};
    for (const q of questions) if (q.kind === 'profileField' && (texts[q.key] ?? '').trim() !== '') out[q.field] = (texts[q.key] ?? '').trim();
    return out;
  };
  const submission = (): ApplicationSubmission => ({
    name: (texts[keyOf('name')] ?? '').trim(), class: chosen!, pronouns, fields: fieldsOf(),
    ...(theme === null ? {} : { theme }), trap, shownFor: Math.round(performance.now() - openedAt.current),
  });
  const email = (texts[keyOf('email')] ?? '').trim();
  const send = () => api.requestCode(email, asksInvite && invite.trim() !== '' ? invite.trim() : null, next === '/' ? null : next, ui.conduct.version, submission());

  const refuse = (text: string, field: string | null) => setRefusal({ text, field });
  /* The server's words for a field, as Register says them: a fragment that starts with "is" is the field's. */
  const said = (error: string, field: string | null | undefined) => {
    const lead = field === 'email' ? 'The address ' : field === 'name' ? 'The name ' : field === 'class' ? 'The class ' : '';
    return /^(?:is|are|has|have)\b/u.test(error) ? `${lead}${error}` : error;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const unanswered = choices.find((q) => picks[q.key] === undefined);
    if (email === '') return refuse('Enter the email address your code is sent to.', keyOf('email'));
    if ((texts[keyOf('name')] ?? '').trim() === '') return refuse('Enter a name for your main character.', keyOf('name'));
    if (!pronounsHold(pronouns)) return refuse('Fix the pronouns; then send your application.', 'pronouns');
    if (chosen === null || unanswered !== undefined) return refuse('Answer the placement questions to get a class; then send your application.', unanswered === undefined ? null : `choice-${unanswered.key}`);
    if (questions.some((q) => q.kind === 'waiver') && !waiver) return refuse('Check the waiver box; then send your application.', 'waiver');
    if (!ack) return refuse('Check the box to say you are 18 or older; then send your application.', 'ack');
    if (!agreed) return refuse('Check the box to agree to the code of conduct; then send your application.', 'conduct');
    setBusy(true);
    setRefusal(null);
    try {
      const r = await send();
      if (!r.ok) {
        const field = r.field === 'email' ? keyOf('email') : r.field === 'name' ? keyOf('name') : r.field === 'fields' ? (questions.find((q) => q.kind === 'profileField')?.key ?? null) : r.field === 'class' ? `choice-${choices[0]?.key}` : (r.field ?? null);
        refuse(said(r.error, r.field), field);
        return;
      }
      setSent(r.value);
      setStep('code');
    } catch {
      refuse(NO_ANSWER, null);
    } finally {
      setBusy(false);
    }
  };

  const title = (eyebrow?: string, lead?: string) => <PageHead title="Register" {...(eyebrow === undefined ? {} : { eyebrow })} {...(lead === undefined ? {} : { lead, leadUnder: true })} />;

  if (closed) {
    return (
      <div className="kb-acct kb-app">
        {title()}
        <CalmRegion className="kb-acct-panel">
          <p className="kb-acct-lead">Registration is closed right now, so no applications are taken. If you already play, sign in with the email you registered.</p>
          <ButtonRow><GlassButton to="/sign-in" kind="primary">Sign in</GlassButton></ButtonRow>
        </CalmRegion>
      </div>
    );
  }

  if (barred) return <Barred until={barred.until} signedIn={false} onLeave={() => { setBarred(null); setStep('sheet'); }} />;

  if (step === 'code') {
    return (
      <div className="kb-acct kb-sign-in">
        {title('Step 2 of 2 · your code')}
        <div className="kb-door kb-app-door">
          <CalmRegion className="kb-door-form">
            <CodeStep
              email={email} sent={sent}
              onResend={async () => {
                try {
                  const r = await send();
                  if (!r.ok) return { ok: false as const, text: said(r.error, r.field) };
                  setSent(r.value);
                  return { ok: true as const, sent: r.value };
                } catch {
                  return { ok: false as const, text: NO_ANSWER };
                }
              }}
              onBack={() => { setStep('sheet'); setRefusal(null); }}
              onBarred={setBarred}
            />
          </CalmRegion>
        </div>
      </div>
    );
  }

  /* A refusal that named a field goes when that field changes: the line must not outlive what it said. */
  const settle = (field: string) => setRefusal((r) => (r?.field === field ? null : r));
  const setText = (key: string, value: string) => { settle(key); setTexts((t) => ({ ...t, [key]: value })); };
  const toggle = (key: string, i: number, on: boolean) => setChecked((c) => ({ ...c, [key]: on ? [...(c[key] ?? []), i] : (c[key] ?? []).filter((x) => x !== i) }));
  const idOf = (q: Question) => `${uid}-${q.key}`;
  const hintOf = (q: Question) => ('hint' in q && q.hint ? <span id={`${idOf(q)}-hint`} className="kb-app-hint">{q.hint}</span> : null);
  const hintId = (q: Question) => ('hint' in q && q.hint ? `${idOf(q)}-hint` : undefined);

  /* A question's two cells. The question's words stand in the left cell; where the answer is several controls, they are a fieldset whose legend is the same words (hidden, so they are read once). */
  const row = (q: Question): ReactNode => {
    const id = idOf(q);
    switch (q.kind) {
      case 'email':
      case 'name':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><label htmlFor={id}>{q.text}</label>{hintOf(q)}</td>
            <td className="kb-app-a">
              <input id={id} className="kb-input kb-app-text" type={q.kind === 'email' ? 'email' : 'text'} data-kb-field={q.key} autoComplete={q.kind === 'email' ? 'email' : 'off'} spellCheck={false}
                value={texts[q.key] ?? ''} onChange={(e) => setText(q.key, e.target.value)} {...bad(q.key, hintId(q))} />
            </td>
          </tr>
        );
      case 'profileField': {
        const max = settings.profileFields.find((f) => f.key === q.field)?.max;
        const text = texts[q.key] ?? '';
        const count = [...text].length;
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><label htmlFor={id}>{q.text}</label>{hintOf(q)}</td>
            <td className="kb-app-a">
              <textarea id={id} className="kb-textarea kb-app-area" data-kb-field={q.key} value={text} onChange={(e) => setText(q.key, e.target.value)} {...bad(q.key, hintId(q), max === undefined ? undefined : `${id}-count`)} />
              {max !== undefined && <span id={`${id}-count`} className="kb-app-count" data-kb-over={count > max ? '' : undefined}>{count} of {max}</span>}
            </td>
          </tr>
        );
      }
      case 'pronouns':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><span id={`${id}-q`}>{q.text}</span></td>
            <td className="kb-app-a">
              <div role="group" aria-labelledby={`${id}-q`} data-kb-field="pronouns" tabIndex={-1} className="kb-app-group">
                <PronounPicker name={texts[keyOf('name')] ?? ''} value={pronouns} onChange={(p) => { settle('pronouns'); setPronouns(p); }} look="board" />
              </div>
            </td>
          </tr>
        );
      case 'checks':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><span aria-hidden="true">{q.text}</span></td>
            <td className="kb-app-a">
              <fieldset className="kb-app-options">
                <legend className="kb-visually-hidden">{q.text}</legend>
                {q.options.map((o, i) => (
                  <label key={i}>
                    <input type="checkbox" checked={(checked[q.key] ?? []).includes(i)} onChange={(e) => toggle(q.key, i, e.target.checked)} /> {typeof o === 'string' ? o : o.text}
                  </label>
                ))}
                {q.other !== undefined && (
                  /* Kept nowhere: the box and its words are this page's alone. */
                  <span className="kb-app-other"><label><input type="checkbox" /> {q.other}</label> <input className="kb-input" type="text" aria-label={`${q.other}: name it`} autoComplete="off" /></span>
                )}
              </fieldset>
            </td>
          </tr>
        );
      case 'scale':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><span aria-hidden="true">{q.text}</span></td>
            <td className="kb-app-a">
              <fieldset className="kb-app-scale" aria-describedby={`${id}-low ${id}-high`}>
                <legend className="kb-visually-hidden">{q.text}</legend>
                <span id={`${id}-low`} className="kb-app-end">{q.low}</span>
                {SCALE_STEPS.map((n) => (
                  <label key={n}><input type="radio" name={id} checked={scales[q.key] === n} onChange={() => setScales((s) => ({ ...s, [q.key]: n }))} />{n}</label>
                ))}
                <span id={`${id}-high`} className="kb-app-end">{q.high}</span>
              </fieldset>
            </td>
          </tr>
        );
      case 'choice':
        return (
          <tr key={q.key}>
            <td className="kb-app-q"><span aria-hidden="true">{q.text}</span></td>
            <td className="kb-app-a">
              <fieldset className="kb-app-options">
                <legend className="kb-visually-hidden">{q.text}</legend>
                {q.options.map((o, i) => (
                  <label key={i}>
                    <input type="radio" name={id} checked={picks[q.key] === i} data-kb-field={i === 0 ? `choice-${q.key}` : undefined} {...(i === 0 ? bad(`choice-${q.key}`) : {})}
                      onChange={() => { settle(`choice-${q.key}`); setPicks((p) => ({ ...p, [q.key]: i })); }} />
                    {String.fromCharCode(65 + i)}) {o.text}
                  </label>
                ))}
              </fieldset>
            </td>
          </tr>
        );
      case 'waiver':
        return (
          <tr key={q.key}>
            <td className="kb-app-a kb-app-waiver" colSpan={2}>
              <label><input type="checkbox" data-kb-field="waiver" checked={waiver} onChange={(e) => { settle('waiver'); setWaiver(e.target.checked); }} {...bad('waiver')} /> {q.text}</label>
            </td>
          </tr>
        );
    }
  };

  const summary = (
    <tr key="placement-result">
      <td className="kb-app-q"><span id={`${uid}-result`}>Placement result</span><span className="kb-app-hint">You may appeal your placement.</span></td>
      <td className="kb-app-a">
        <div className="kb-app-analysis" aria-labelledby={`${uid}-result`} role="group">
          {inputKey === null && <p className="kb-app-sealed">Answer the placement questions above and your placement is analyzed here.</p>}
          <p className="kb-app-line" role="status" aria-live="polite" aria-label="Placement analysis">{line >= 0 ? form.placement.lines[line] : ''}</p>
          {inputKey !== null && (
            <div className="kb-app-bar" aria-hidden="true" data-kb-progress=""><i style={{ width: `${running || placed !== null ? ((line + 1) / form.placement.lines.length) * 100 : 0}%` }} /></div>
          )}
          {placed !== null && chosen !== null && (
            <p className="kb-app-summary"><b>Placed:</b> {nameOf(placed)} · <b>Your class:</b> {nameOf(chosen)}</p>
          )}
          {placed !== null && (
            <div className="kb-app-buttons">
              <BoardButton type="button" ref={review} aria-disabled={running || undefined} onClick={() => { if (!running) setDialogOpen(true); }}>Review placement</BoardButton>
              <BoardButton type="button" aria-disabled={running || undefined} onClick={() => { if (!running) setAgain((n) => n + 1); }}>Re-run analysis</BoardButton>
            </div>
          )}
        </div>
      </td>
    </tr>
  );

  const kept = ['name', 'pronouns', 'class', ...(questions.some((q) => q.kind === 'profileField') ? ['description'] : [])];
  const keptWords = `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1]!}`;
  const themeKept = theme === null ? '' : ', and the theme';

  return (
    <div className="kb-acct kb-app">
      {title('Step 1 of 2 · then your code', form.lede)}
      <form ref={root} aria-label="Application form" aria-busy={busy} onSubmit={(e) => void submit(e)} noValidate>
        {asksInvite && (
          <div className="kb-door kb-app-door">
            <CalmRegion className="kb-door-form kb-app-invite">
              <label className="kb-acct-row kb-acct-field">
                <span className="kb-acct-row-label">Invite</span>
                <input className="kb-acct-input kb-door-invite" name="invite" autoComplete="off" spellCheck={false} value={invite} onChange={(e) => { settle('invite'); setInvite(e.target.value); }} data-kb-field="invite" aria-describedby="kb-invite-help" {...(refusal?.field === 'invite' ? { 'aria-invalid': true as const } : {})} />
              </label>
              <p id="kb-invite-help" className="kb-acct-row-sentence">
                {query.get('invite') ? 'Registration is by invite for now. Your invite link filled this in.' : 'Registration is by invite for now. A player gives you a link; its code is filled in for you.'}
              </p>
            </CalmRegion>
          </div>
        )}
        <div className="kb-app-paper">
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
            {/* The honeypot: no person sees it or reaches it, and a program that fills every field fills it. */}
            <div className="kb-app-trap" aria-hidden="true"><input type="text" name="contact-ref" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></div>
          </div>
        </div>
        <div className="kb-door kb-app-door">
          <CalmRegion className="kb-door-form kb-app-fine">
            <h2 className="kb-app-fine-title">Before you send it</h2>
            <label className="kb-acct-ack">
              <input type="checkbox" checked={ack} onChange={(e) => { settle('ack'); setAck(e.target.checked); }} data-kb-field="ack" {...bad('ack', `${uid}-ack-note`)} /> I am 18 or older.
            </label>
            <p id={`${uid}-ack-note`} className="kb-acct-row-sentence kb-door-ack-note">An acknowledgement, nothing legally binding.</p>
            <label className="kb-acct-ack">
              <input type="checkbox" checked={agreed} onChange={(e) => { settle('conduct'); setAgreed(e.target.checked); }} data-kb-field="conduct" {...bad('conduct')} />
              <span>I&apos;ve read and agree to the <Link to="/conduct" target="_blank" rel="noopener">code of conduct</Link>.</span>
            </label>
            <p className="kb-acct-row-sentence">
              We email a code to the address on the sheet. It opens your account and makes your main character from it. Of the sheet&apos;s answers, only your character&apos;s {keptWords}{themeKept} are kept, with your email, for up to {spanWords(settings.applicationLifetime)} until your code is used. The forums, the scales and the placement answers never leave this page.
            </p>
            {themeName !== null && <p className="kb-acct-row-sentence">Your board will start on the {themeName} theme. You can change it on the welcome page.</p>}
            <RefusalLine id={errId} className="kb-acct-refusal">{refusal?.text ?? null}</RefusalLine>
            <ButtonRow><GlassButton type="submit" kind="primary" busy={busy}>Submit application</GlassButton></ButtonRow>
          </CalmRegion>
        </div>
      </form>
      {dialogOpen && chosen !== null && placed !== null && (
        <Overlay title={form.placement.dialog.title} kicker="From your answers" surface="turn" className="kb-app-dialog" onClose={closeDialog} returnFocusTo={() => review.current}>
          <div className="kb-app-dialog-body">
            <p className="kb-turn-line">{form.placement.dialog.sentence(nameOf(placed))}</p>
            <ClassCards legend="Your class" value={chosen} onChange={choose} placed={placed} large />
            <FormFoot line={form.placement.dialog.turnLater}>
              <GlassButton kind="primary" onClick={closeDialog}>{chosen === placed ? form.placement.dialog.keep(nameOf(chosen)) : form.placement.dialog.choose(nameOf(chosen))}</GlassButton>
            </FormFoot>
          </div>
        </Overlay>
      )}
    </div>
  );
}
