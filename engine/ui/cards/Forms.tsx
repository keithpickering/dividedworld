/**
 * The report form and the appeal form (the Mod Bots design, section 9; docs/research/2026-11-06-mod-bots/03-report.png): each the one view of the Lens's glass panel (its name the bar's heading, no tabs), opened from
 * "Report" in a post's foot links and from "Appeal" in a filed visit's tab (Post.tsx, Visit.tsx's `AppealCtx`).
 *
 * The words are the glass's own, plain and true, out of character: who judges, what the verdicts are, what it costs and what comes back. What the Mod says in answer is quoted as
 * its words (it may bluff); what the screen says about what was done is not. The answer lands in a status region, and a refusal in the server's words as an alert, with what was
 * typed kept.
 *
 * "A response never proves a private fact": nothing here is computed from who owns a character. The report goes through the HUD's mask, which the reader's own screen knows;
 * "N reports left today" is asked for that mask alone, in the player's own session, and shown only to them; an appeal goes through the infraction's own character, which the tab
 * offered Appeal to only where it is the HUD's mask.
 */
import { useContext, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useKayfa } from '../context.tsx';
import type { Act, Id, MyBan, Visit } from '../data/api.ts';
import { dayAndTime } from '../characters/format.ts';
import { GlassButton } from '../glass/Button.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { PREPARED_FAILED, usePrepared, useRest, type Prepared } from '../glass/prepared.ts';
import { FieldCount } from '../glass/FieldCount.tsx';
import { usePlayer } from '../player.tsx';
import { ThreadCtx } from '../thread/context.ts';
import type { PronounSet } from '../../rules/pronouns.ts';
import { auraWords, appealTerms, modRole, pointsPlain, rulingWords, shortDate, topCharge, markedAs } from './visit.ts';
import { Layers } from '../glass/layer.tsx';
import { lowerFirst } from '../copy-words.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import './visit.css';
import './forms.css';
import { BoardButton } from '../button/BoardButton.tsx';

/** The Lens tab kinds the forms take: pseudo-kinds like a visit's, which no card key can be. */
export const REPORT_KIND = 'report';
export const APPEAL_KIND = 'appeal';

/** What a form is open for: a post's report, or an appeal of an infraction (with the post's visit, for the rule's words and the Mod that hears it). */
export type LensForm =
  | { readonly kind: typeof REPORT_KIND; readonly post: Id; readonly seq: number }
  | { readonly kind: typeof APPEAL_KIND; readonly infraction: Id; readonly visit: Visit | undefined };

/** The form's name: the heading the panel's bar holds while it is open on the form. */
export const formName = (f: LensForm): string => (f.kind === REPORT_KIND ? `Report post #${f.seq}` : 'Appeal');

const REASON_MAX = 280;
const PLEA_MAX = 1000;

/** A ban's ruling in a plain clause (open_appeal's, close_appeal's rules: overturned ends it, reduced halves it, increased runs it half again). */
export function banRulingWords(verdict: string): string {
  switch (verdict) {
    case 'overturned': return 'overturned it, so the ban has ended';
    case 'upheld': return 'upheld it, so nothing changed';
    case 'reduced': return 'reduced it to half its length';
    case 'increased': return 'increased it, so it runs half its length longer';
    default: return 'ruled on it';
  }
}

/** The terms of an appeal of a ban, in the glass's plain words: the Boss hears it. */
export const banAppealTerms = (days: number): string =>
  `The Boss hears it. It is refunded if overturned. It may be upheld, cut to half of its ${days === 1 ? '1 day' : `${days} days`}, or lengthened by half. One appeal per ban, and your plea is public.`;

/** A group move's ruling in a plain clause: overturned ends it, reduced halves its length from its start, increased adds half again (never past the phase's most days). */
export function moveRulingWords(verdict: string): string {
  switch (verdict) {
    case 'overturned': return 'overturned it, so the move has ended';
    case 'upheld': return 'upheld it, so nothing changed';
    case 'reduced': return 'cut the move to half its length';
    case 'increased': return 'increased it, so the move runs half its length longer';
    default: return 'ruled on it';
  }
}

/** The terms of an appeal of a group move, in the glass's plain words: the staff member who made the move hears it while on staff, else the Boss (`hearer` is "The Boss" or "A Mod"). */
export const moveAppealTerms = (hearer: string, hasEnd: boolean): string =>
  `The one who made the move (${lowerFirst(hearer)}) hears it, or the Boss if they have left the staff. If it is overturned the move ends at once and your Aura is refunded. If it is upheld nothing changes. ${
    hasEnd
      ? 'If it is reduced the move is cut to half its length, counted from when it began, and ends at once if that time has passed. If it is increased the move runs half its length longer, though never past the longest a move may run. '
      : 'It has no end date, so a reduction or an increase changes nothing and is recorded as upheld. '
  }One judged appeal per move, your plea is public, and an apology can still end the move: whichever comes first does.`;

/** What an appeal of a group move is told: the move (its Act), the character it put in the group, the group and board by name, when it began and ends (null: no end date), and who hears it. */
export interface MoveAppealFacts {
  readonly move: Id;
  readonly character: Id;
  readonly name: string;
  readonly group: string;
  readonly board: string | null;
  readonly began: string | null;
  readonly until: string | null;
  /** "The Boss" or "A Mod": the office the move landed under, which is who hears the appeal. */
  readonly hearer: string;
}

/** The Mod's own words, quoted. */
const quoted = (line: string) => (line.trim() === '' ? null : <span className="kb-visit-said">“{line}”</span>);

/** What a form's answer offers: spin a thread from the Mod's verdict or ruling, as the Lens's own "Spin thread" tile does; named by what it spins. */
export type SpinAnswer = (answer: Id, label: string, opener: HTMLElement) => void;
function SpinAnswerButton({ answer, label, onSpin }: { readonly answer: Id; readonly label: string; readonly onSpin: SpinAnswer }) {
  return (
    <div className="kb-lens-actions">
      <button type="button" className="kb-kit-tile kb-lens-action kb-glass-lit" aria-label={`Spin thread from ${label}`} onClick={(e) => onSpin(answer, label, e.currentTarget)}>
        <span className="kb-kit-tile-label" aria-hidden="true">Spin thread</span>
      </button>
    </div>
  );
}

/** What the report tab reads before it shows: the mask's reports left today and who judges on this board's beat. Neither read can stop the tab; a failed one is left out. */
export interface ReportRead {
  readonly left: number | null;
  readonly judge: { readonly mod: string; readonly board: string } | null;
}

/** The report tab's read, asked of the HUD's mask in this player's own session. */
export function useReportRead(): Prepared<ReportRead> {
  const { api } = useKayfa();
  const maskId = usePlayer().hudCharacter?.id ?? null;
  const board = useContext(ThreadCtx)?.summary.board ?? null;
  return usePrepared<ReportRead>(async () => {
    const [left, judge] = await Promise.all([
      maskId === null ? null : Promise.resolve(api.reportsLeft(maskId)).catch(() => null),
      board === null ? null : Promise.resolve(api.beatMod(board)).catch(() => null),
    ]);
    return { left, judge };
  }, () => `${maskId ?? ''}:${board ?? ''}`);
}

export function ReportForm({ post, seq, ready, onSpin }: { readonly post: Id; readonly seq: number; readonly ready: ReportRead; readonly onSpin?: SpinAnswer }) {
  const { api, instance, ui } = useKayfa();
  const player = usePlayer();
  const mask = player.hudCharacter;
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [result, setResult] = useState<{ readonly verdict: string; readonly visit: Id | null; readonly line: string; readonly refund: { readonly why: string; readonly amount: number } | null; readonly answer: Id | null } | null>(null);
  const [left, setLeft] = useState<number | null>(ready.left);
  const judge = ready.judge;
  const ids = useId();
  const price = instance.settings.modBots.reportPrice;
  const role = modRole(ui.copy);

  if (!mask) {
    return <div className="kb-visit"><p className="kb-visit-terms">None of your characters can report yet.</p></div>;
  }
  const over = [...reason].length > REASON_MAX;
  const blank = reason.trim() === '';
  const spent = left !== null && left <= 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || blank || over || spent) return;
    setBusy(true);
    setRefusal(null);
    try {
      const a = await api.fileReport(mask.id, post, reason);
      if (!a.ok) { setRefusal(a.error); return; }
      setResult({ verdict: a.value.verdict ?? 'heard', visit: a.value.visit, line: a.value.line, refund: a.value.refund, answer: a.value.answer });
      setReason('');
      void player.refresh();
      const again = await Promise.resolve(api.reportsLeft(mask.id)).catch(() => null);
      setLeft(again);
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the thread before you report again.');
    } finally {
      setBusy(false);
    }
  };

  const said = result === null ? null : result.verdict === 'visit' && result.refund?.why === 'veiled' ? (
    <>Your report was judged a visit, but no visit opened: post #{seq}&apos;s author is hidden right now. Your {auraWords(result.refund.amount)} came back. It still counts toward {mask.name}&apos;s reports today.</>
  ) : result.verdict === 'visit' && result.refund?.why === 'visited' ? (
    <>Your report was judged a visit, but no visit opened: post #{seq} was already visited after a report on that charge. Your {auraWords(result.refund.amount)} came back. It still counts toward {mask.name}&apos;s reports today.</>
  ) : result.verdict === 'backfire' && result.visit === null ? (
    <>Your report backfired, but no visit opened. Your {auraWords(price)} is spent.</>
  ) : {
    visit: <>Your report was heard: a visit is on its way to post #{seq}. Your {auraWords(price)} is spent.</>,
    dismissed: <>Your report was heard and dismissed. Your {auraWords(price)} is spent.</>,
    backfire: <>Your report backfired: a visit is on its way to {mask.name}&apos;s latest post, for wasting the staff&apos;s time. Your {auraWords(price)} is spent.</>,
    heard: <>Your report was made, and it is public. Its answer will be in the thread.</>,
  }[result.verdict] ?? null;

  return (
    <form className="kb-visit kb-mod-form" onSubmit={(e) => void submit(e)} aria-label={`Report post #${seq}`}>
      <div className="kb-lens-section kb-visit-state">
        <p className="kb-visit-facts">
          Your report is public: it names {mask.name}, and anyone can react to it. {judge ? <>{judge.mod}, on {judge.board}&apos;s beat, judges it now:</> : <>{role} on this board&apos;s beat judges it now:</>} a visit, dismissed, or it backfires onto {mask.name}&apos;s latest post.
          If the Mod cannot judge it, or judges it a visit and none can open, your Aura comes back.
        </p>
      </div>
      <div className="kb-lens-section kb-mod-field">
        <h3 className="kb-visit-heading kb-glass-display-face"><label htmlFor={`${ids}-reason`}>Why (shown with your report)</label></h3>
        <textarea
          id={`${ids}-reason`} className="kb-mod-textarea" rows={3} value={reason} aria-describedby={`${ids}-count`} aria-invalid={over ? 'true' : undefined}
          onChange={(e) => { setReason(e.target.value); if (refusal) setRefusal(null); }}
        />
        <FieldCount id={`${ids}-count`} text={reason} max={REASON_MAX} />
        {/* refusal-line: the screen's own sentence, never server text */}
        {over && <p role="alert" className="kb-notice" data-kb-tone="refusal">A reason is at most {REASON_MAX} characters.</p>}
      </div>
      <div className="kb-lens-section kb-visit-appeal-section">
        <GlassButton type="submit" kind="secondary" className="kb-visit-appeal" busy={busy} aria-disabled={blank || over || spent ? 'true' : undefined}>Report · {auraWords(price)}</GlassButton>
        {left !== null && (
          <p className="kb-visit-terms">{mask.name} has {left} {left === 1 ? 'report' : 'reports'} left today.{spent ? ' Reports open again after midnight UTC.' : ''}</p>
        )}
      </div>
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
      <p role="status" className="kb-visit-result">
        {said}
        {result !== null && result.line.trim() !== '' && <> {role} said: {quoted(result.line)}</>}
      </p>
      {onSpin && result !== null && result.answer !== null && <SpinAnswerButton answer={result.answer} label={judge ? `${judge.mod}'s verdict` : 'the verdict'} onSpin={onSpin} />}
    </form>
  );
}

/** The infraction's own facts, as its Act carries them. */
export interface Said {
  readonly character: Id;
  readonly band: string;
  readonly points: number;
  readonly expiresAt: string;
  readonly ruleNumber: number | null;
}
function said(act: Act): Said | null {
  const p = act.payload;
  if (act.kind !== 'infraction' || typeof p['character'] !== 'string' || typeof p['points'] !== 'number') return null;
  return {
    character: p['character'], band: String(p['band'] ?? 'minor'), points: p['points'], expiresAt: String(p['expires_at'] ?? ''), ruleNumber: typeof p['rule_number'] === 'number' ? p['rule_number'] : null,
  };
}

/** The appeal tab's read: the infraction's own Act, before the tab shows. An Act that is not an infraction cannot be appealed, so it is a failed read. */
export function useAppealRead(infraction: Id): Prepared<Said> {
  const { api } = useKayfa();
  return usePrepared<Said>(async () => {
    const a = await Promise.resolve(api.act(infraction));
    const facts = a ? said(a) : null;
    if (facts === null) throw new Error('not an infraction');
    return facts;
  }, () => infraction);
}

export function AppealForm({ infraction, visit, nameOf, modPronouns = null, ban, move, onFiled, facts, onSpin }: {
  readonly infraction: Id; readonly visit: Visit | undefined; readonly nameOf: (c: Id | null) => string; readonly modPronouns?: PronounSet | null; readonly ban?: MyBan;
  /** Set for a group move: the form then appeals the move, with its facts and terms, and reads nothing of its own. */
  readonly move?: MoveAppealFacts;
  /** Called once an appeal was taken (paid and public), so the screen that opened the form can stop offering it. */
  readonly onFiled?: () => void;
  /** The infraction's facts, read before the tab showed; none for a ban or a move. */
  readonly facts?: Said;
  /** Where given, a ruling that carries its Act offers "Spin thread" after the hearer's words. */
  readonly onSpin?: SpinAnswer;
}) {
  const { api, instance, ui } = useKayfa();
  const player = usePlayer();
  const [plea, setPlea] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [result, setResult] = useState<{ readonly verdict: string | null; readonly line: string; readonly answer: Id | null } | null>(null);
  const ids = useId();
  const price = instance.settings.modBots.appealPrice;
  const role = modRole(ui.copy);

  const f: Said | null = facts ?? null;
  const known = ban !== undefined || move !== undefined;
  const mod = ban ? 'The Boss' : move ? move.hearer : visit ? nameOf(visit.mod) : role;
  const top = visit ? topCharge(visit.charges) : null;
  const rule = top ? top.rule ?? markedAs(top) : f !== null && f.ruleNumber !== null ? `Rule ${f.ruleNumber}` : 'a rule';
  const over = [...plea].length > PLEA_MAX;
  const blank = plea.trim() === '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || blank || over || (f === null && !known)) return;
    setBusy(true);
    setRefusal(null);
    try {
      const a = await api.fileAppeal(ban ? ban.character : move ? move.character : f!.character, ban ? ban.ban : move ? move.move : infraction, plea);
      if (!a.ok) { setRefusal(a.error); return; }
      setResult({ verdict: a.value.verdict, line: a.value.line, answer: a.value.answer });
      setPlea('');
      void player.refresh();
      onFiled?.();
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the thread before you appeal again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="kb-visit kb-mod-form" onSubmit={(e) => void submit(e)} aria-label="Appeal">
      <div className="kb-lens-section kb-visit-state">
        {move ? (
          <>
            <p className="kb-visit-facts">
              The punishment: {move.name} is in {move.group}{move.board !== null ? `, which can't post on ${move.board}` : ''}.
              {move.began !== null && move.until !== null ? ` It began ${shortDate(move.began)} and ends by itself ${dayAndTime(move.until)}.` : move.began !== null ? ` It began ${shortDate(move.began)}.` : ''}
            </p>
            <p className="kb-visit-terms">{moveAppealTerms(move.hearer, move.until !== null)}</p>
          </>
        ) : ban ? (
          <>
            <p className="kb-visit-facts">The punishment: a ban of {ban.days === 1 ? '1 day' : `${ban.days} days`}{ban.rule ? `, after ${ban.rule}` : ''}. It ends by itself {dayAndTime(ban.until)}.</p>
            <p className="kb-visit-terms">{banAppealTerms(ban.days)}</p>
          </>
        ) : (
          <>
            <p className="kb-visit-facts">
              {f !== null && <>The punishment: {rule}, a {f.band} breach, {pointsPlain(f.points)} on {nameOf(f.character)}&apos;s warn bar
                  {f.expiresAt !== '' ? (Date.parse(f.expiresAt) > api.now() ? `, dropping off ${shortDate(f.expiresAt)}` : `, dropped off ${shortDate(f.expiresAt)}`) : ''}.</>}
            </p>
            <p className="kb-visit-terms">{appealTerms(mod, visit ? modPronouns : null, { points: f === null ? 0 : f.points })}</p>
          </>
        )}
      </div>
      <div className="kb-lens-section kb-mod-field">
        <h3 className="kb-visit-heading kb-glass-display-face"><label htmlFor={`${ids}-plea`}>Your plea (public)</label></h3>
        <textarea
          id={`${ids}-plea`} className="kb-mod-textarea" rows={4} value={plea} aria-describedby={`${ids}-count`} aria-invalid={over ? 'true' : undefined}
          onChange={(e) => { setPlea(e.target.value); if (refusal) setRefusal(null); }}
        />
        <FieldCount id={`${ids}-count`} text={plea} max={PLEA_MAX} />
        {/* refusal-line: the screen's own sentence, never server text */}
        {over && <p role="alert" className="kb-notice" data-kb-tone="refusal">A plea is at most {PLEA_MAX} characters.</p>}
      </div>
      <div className="kb-lens-section kb-visit-appeal-section">
        <GlassButton type="submit" kind="secondary" className="kb-visit-appeal" busy={busy} aria-disabled={blank || over || (f === null && !known) ? 'true' : undefined}>Appeal · {auraWords(price)}</GlassButton>
      </div>
      {refusal && <RefusalLine className="kb-notice" data-kb-tone="refusal">{refusal}</RefusalLine>}
      <p role="status" className="kb-visit-result">
        {result !== null && (result.verdict === null
          ? <>Your appeal was made, and it is public. Its ruling will be in the thread.</>
          : <>{mod} heard it and {ban ? banRulingWords(result.verdict) : move ? moveRulingWords(result.verdict) : rulingWords(result.verdict)}.{result.line.trim() !== '' && <> {mod} said: {quoted(result.line)}</>}</>)}
      </p>
      {onSpin && result !== null && result.answer !== null && <SpinAnswerButton answer={result.answer} label={move ? `${lowerFirst(mod)}'s ruling` : !ban && visit ? `${mod}'s ruling` : 'the ruling'} onSpin={onSpin} />}
    </form>
  );
}

/**
 * "Appeal to the Boss · 0.50 Aura" for a banned character: the way out of a ban beside "it ends by itself" (the composer's note, the ban's line in the log). It opens the appeal form
 * in a ban mode over the page: the Boss hears it, with the ban's end and the terms. The ban's Act is what an appeal names (`my_bans`): `ban` where the caller already holds it (the log's
 * line), else read for `character` when the form opens. Shown only where the screen is the banned character's own player's (the composer, the player's own log).
 */
export function BanAppeal({ character, ban, onSpin, glass }: { readonly character: Id; readonly ban?: MyBan; /** Drawn on a glass screen: the glass's own small button, where the board's page keeps the board's. */ readonly glass?: boolean; /** The host's spin: the form closes, then it opens its spin form from the ruling. */ readonly onSpin?: SpinAnswer }) {
  const { api, instance } = useKayfa();
  const opener = useRef<HTMLButtonElement>(null);
  /* The ban is read before the overlay opens (the glass-load design, section 4); a ban the caller holds opens at once. A ban that has ended answers nothing, which is a read that failed. */
  const prepared = usePrepared<MyBan>(async () => {
    if (ban) return ban;
    const b = await Promise.resolve(api.myBan(character));
    if (!b) throw new Error('no ban');
    return b;
  }, () => `${character}:${ban?.ban ?? ''}`);
  const rest = useRest(() => (ban ? undefined : prepared.early()));
  const { data: shown, busy, failed, open, cancel } = prepared;
  /* What was read is this character's ban: the HUD's next mask starts from its own. */
  useEffect(() => cancel, [character, cancel]);
  /* The read says the ban's one appeal is used: no form, and the sentence stands where the button was, focused since the button is gone (BarredNote's way). The ban's end is said beside it by the screen. */
  const appealed = shown?.appealed === true;
  const said = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (appealed) said.current?.focus(); }, [appealed]);
  if (appealed) return <span ref={said} tabIndex={-1}>This ban has been appealed. Each ban gets one judged appeal.</span>;
  return (
    <>
      {glass ? (
        <GlassButton ref={opener} size="s" className="kb-ban-appeal" aria-haspopup="dialog" busy={busy} onClick={() => { if (!busy) void open(); }} {...rest}>
          Appeal to the Boss · {auraWords(instance.settings.modBots.appealPrice)}
        </GlassButton>
      ) : (
        <BoardButton
          glyph="appeal" ref={opener} type="button" className="kb-ban-appeal" aria-haspopup="dialog" aria-busy={busy ? 'true' : undefined}
          onClick={() => { if (!busy) void open(); }} {...rest}
        >
          Appeal to the Boss · {auraWords(instance.settings.modBots.appealPrice)}
        </BoardButton>
      )}
      {/* refusal-line: the screen's own sentence, never server text */}
      {failed && <span role="alert" className="kb-visit-terms"> {PREPARED_FAILED}</span>}
      <Layers>
      {shown !== null && (
        <Overlay title="Appeal the ban" surface="log" kicker="Appeal to the Boss" onClose={cancel} returnFocusTo={() => opener.current}>
          <AppealForm infraction={shown.ban} visit={undefined} nameOf={() => ''} ban={shown} {...(onSpin ? { onSpin: (a: Id, label: string, o: HTMLElement) => { cancel(); onSpin(a, label, opener.current ?? o); } } : {})} />
        </Overlay>
      )}
      </Layers>
    </>
  );
}

/**
 * "Appeal to the Boss · 0.50 Aura" for a barred character: the barred box's way out beside the apology (BarredNote.tsx). It opens the appeal form over the page on the move, the
 * facts of which the box already holds; the staff member who made the move hears it. `onUsed` is called when the form is closed after an appeal was taken, so the box can say the move
 * has been appealed (one appeal per move) instead of offering it again. `onOpen` tells the box when the form opens and closes, so the box keeps it up while it is read.
 */
export function MoveAppeal({ move, onUsed, onOpen }: { readonly move: MoveAppealFacts; readonly onUsed: () => void; readonly onOpen?: (open: boolean) => void }) {
  const { instance } = useKayfa();
  const [open, setOpen] = useState(false);
  const made = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const show = (next: boolean) => { setOpen(next); onOpen?.(next); };
  const close = () => { show(false); if (made.current) onUsed(); };
  return (
    <>
      <BoardButton glyph="appeal" ref={opener} type="button" size="small" aria-haspopup="dialog" onClick={() => show(true)}>
        Appeal to {lowerFirst(move.hearer)} · {auraWords(instance.settings.modBots.appealPrice)}
      </BoardButton>
      <Layers>
      {open && (
        <Overlay title="Appeal the move" surface="log" kicker={`Appeal to ${lowerFirst(move.hearer)}`} onClose={close} returnFocusTo={() => opener.current}>
          <AppealForm infraction={move.move} visit={undefined} nameOf={() => ''} move={move} onFiled={() => { made.current = true; }} />
        </Overlay>
      )}
      </Layers>
    </>
  );
}
