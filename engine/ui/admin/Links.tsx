/**
 * The account links page, a glass page at /admin/links (the one-account plan, Task 8; its design, the links page and the signals). Open flags come from
 * three signals that two logins may be one player: a different spelling of an address asked for a code (the door), logins from the same network, and one
 * login's votes going to another's characters. Each flag says which signal in a plain sentence, shows its accounts by their characters' names, and
 * offers four things: Dismiss, Mark as known link (a pair that is allowed: no later flag is raised for it), and Act on first account / Act on second
 * account, which open an outcome form for that account (nudge, suspend, ban or lift, through `decide`); deciding there closes the flag as acted, and
 * opening the form closes nothing. A door flag has one account, so it has no second one to mark or act on. Known links are listed below with a Remove.
 *
 * A door flag also holds the way out for a second person whose address folds into this account's (#2007): the variant email tells them to reply,
 * and the admin types the address they asked with. That one address may then have a login of its own, and the flag closes; the address waits under
 * Allowed addresses, with a Remove, until its account opens and the two accounts become a known link.
 *
 * A door flag may name a login that has not opened its account yet (#2014; `opened: false`): it reads so, shows no characters, and offers Dismiss and
 * Allow; marking as known and acting need an account, so those buttons are left out with a line saying why.
 *
 * Glass, plain and out of character ("The fiction may lie; the log never does"). An admin's alone: a caller who has no page is told so.
 */
import { PROVIDERS, type ProviderKey } from '../../rules/providers.ts';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useKayfa } from '../context.tsx';
import type { AllowedAddress, DecideOutcome, Id, KnownLink, LinkAccount, LinkFlag, LinksPage } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Reading } from '../glass/Reading.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { AdminPages } from './AdminPages.tsx';
import './queue.css';
import './write-update.css';
import './reports.css';
import './links.css';

/** The outcomes `decide` takes for an account, in the order the form lists them. */
const ACCOUNT_OUTCOMES = [
  ['nudge', 'Nudge'],
  ['suspend', 'Suspend'],
  ['ban', 'Ban'],
  ['lift', 'Lift a bar'],
] as const satisfies readonly (readonly [DecideOutcome, string])[];

/** A flag's one sentence, from its signal and evidence. */
export function flagSentence(flag: LinkFlag): string {
  const e = flag.evidence;
  if (flag.signal === 'connection') {
    const provider = String(e['provider']);
    const name = Object.hasOwn(PROVIDERS, provider) ? PROVIDERS[provider as ProviderKey].name : 'outside';
    return `Both accounts used the same ${name} account to sign in, or tried to.`;
  }
  if (flag.signal === 'door' && flag.opened === false) return 'A login that has not opened its account yet asked, in a different spelling of its address, for a code.';
  if (flag.signal === 'door') return 'A different spelling of this account\'s address asked for a code.';
  if (flag.signal === 'network') return `Signed in from the same network ${e['sign_ins'] ?? 0} times in ${e['days'] ?? 0} days.`;
  return `${e['votes'] ?? 0} of ${e['of'] ?? 0} votes in ${e['days'] ?? 0} days went to the second account's characters.`;
}

/** What allowing an address on a door flag does, said beside its field and read as its button's description. */
export const ALLOW_WORDS = 'If someone else asked with this spelling and replied to the email from it, type the address they asked with. That one address may then have a login of its own: make their login in Auth, or tell them to ask for a code again. When their account opens, the two accounts become a known link. Allowing it closes this flag.';

type Changed = (words: string, to?: 'open' | 'known' | 'allowed') => Promise<void>;

const names = (a: LinkAccount): string => (a.characters.length === 0 ? 'No characters' : a.characters.join(', '));

function AccountLine({ label, account }: { readonly label?: string; readonly account: LinkAccount }) {
  return <p className="kb-links-account">{label !== undefined && <span className="kb-links-label">{label}: </span>}{names(account)}</p>;
}

export function LinksScreen() {
  const { api } = useKayfa();
  /* undefined while the read is out; null is the server's answer for a caller who is not an admin. */
  const [page, setPage] = useState<LinksPage | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState('');
  /* A Try again has been pressed: what stood round the failure stays through the read it starts. */
  const [retried, setRetried] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const knownHead = useRef<HTMLHeadingElement>(null);
  const allowedHead = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      setPage(await api.linksPage());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  /* A close or a removal reads the page again; focus goes to the heading of the list, which the row that held the button has left. */
  const changed = useCallback(async (words: string, to: 'open' | 'known' | 'allowed' = 'open') => {
    setSaid(words);
    await load();
    ({ open: head, known: knownHead, allowed: allowedHead })[to].current?.focus();
  }, [load]);

  if (page === null) {
    return (
      <div className="kb-queue">
        <PageHead title="Account links" />
        <CalmRegion as="p" className="kb-queue-lead">This page is for admins.</CalmRegion>
      </div>
    );
  }
  /* The read is the admin check too: until it answers, nothing says the reader is an admin. */
  const unread = page === undefined;
  const known = !unread || failed || retried;
  return (
    <div className="kb-queue">
      <PageHead title="Account links" />
      {known && (
        <CalmRegion as="p" className="kb-queue-lead">
          Logins that may belong to one player. Each flag says what was seen, which is a reason to look and not a finding. Dismiss it, mark the pair as a known link so it is not flagged again, or act on an account. On a door flag, you can also let the address of someone else who replied to the email have a login of its own.
        </CalmRegion>
      )}
      {known && <AdminPages current="links" />}
      {/* A read again after a close that fails leaves the lists on show, with the sentence beside them. */}
      {/* refusal-line: the screen's own sentence, never server text */}
      {failed && !unread && <CalmRegion as="p" className="kb-queue-note" role="alert">The page could not be read. Reload it to try again.</CalmRegion>}
      <div role="status" className="kb-write-update-status">{said}</div>
      <CalmRegion calm={unread}>
      <Reading what="the account links" busy={unread && !failed} failed={failed && unread ? 'The page could not be read.' : null} onRetry={() => { setRetried(true); setFailed(false); void load(); }} lines={12}>
      {page !== undefined && (
        <>
          <CalmRegion as="section" className="kb-queue-group" aria-labelledby="links-open">
            <h2 id="links-open" ref={head} tabIndex={-1} className="kb-queue-group-head kb-glass-display">Open flags</h2>
            {page.flags.length === 0 && <p className="kb-queue-note">No open flags.</p>}
            {page.more && <p className="kb-queue-note">More flags are waiting than are listed here. Close these and the next ones will appear.</p>}
            {page.flags.length > 0 && (
              <ul className="kb-links-list" aria-labelledby="links-open">
                {page.flags.map((f) => <FlagItem key={f.id} flag={f} onChanged={changed} />)}
              </ul>
            )}
          </CalmRegion>
          <CalmRegion as="section" className="kb-queue-group" aria-labelledby="links-allowed">
            <h2 id="links-allowed" ref={allowedHead} tabIndex={-1} className="kb-queue-group-head kb-glass-display">Allowed addresses</h2>
            {(page.allowed ?? []).length === 0 && <p className="kb-queue-note">No allowed addresses are waiting.</p>}
            {(page.allowed ?? []).length > 0 && (
              <>
                <p className="kb-queue-note">Each address here may have a login of its own. When its account opens, the two accounts become a known link and the address leaves this list.</p>
                <ul className="kb-links-list" aria-labelledby="links-allowed">
                  {(page.allowed ?? []).map((w) => <AllowedItem key={w.id} allowed={w} onChanged={changed} />)}
                </ul>
              </>
            )}
          </CalmRegion>
          <CalmRegion as="section" className="kb-queue-group" aria-labelledby="links-known">
            <h2 id="links-known" ref={knownHead} tabIndex={-1} className="kb-queue-group-head kb-glass-display">Known links</h2>
            {page.known.length === 0 && <p className="kb-queue-note">No known links.</p>}
            {page.known.length > 0 && (
              <ul className="kb-links-list" aria-labelledby="links-known">
                {page.known.map((k) => <KnownItem key={`${k.a.account}:${k.b.account}`} link={k} onChanged={changed} />)}
              </ul>
            )}
          </CalmRegion>
        </>
      )}
      </Reading>
      </CalmRegion>
    </div>
  );
}

/** A close or removal: held against a second press, its refusal said where it was pressed. */
function useAct(run: () => Promise<{ readonly ok: boolean; readonly error?: string }>, done: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const sending = useRef(false);
  const go = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await run();
      if (!answer.ok) { setRefusal(answer.error ?? 'It was not done.'); return; }
      await done();
    } catch {
      setRefusal('No answer came back. It may have gone through: reload the page and look before you try again.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return { busy, refusal, go: () => void go() };
}

function FlagItem({ flag, onChanged }: { readonly flag: LinkFlag; readonly onChanged: Changed }) {
  const { api } = useKayfa();
  const [open, setOpen] = useState<'a' | 'b' | null>(null);
  const sentenceId = useId();
  const aButton = useRef<HTMLButtonElement>(null);
  const bButton = useRef<HTMLButtonElement>(null);
  const dismiss = useAct(() => api.closeLinkFlag(flag.id, 'dismissed'), () => onChanged('Dismissed the flag.'));
  const known = useAct(() => api.closeLinkFlag(flag.id, 'known'), () => onChanged('Marked the pair as a known link.'));
  const unopened = flag.opened === false;
  const toggle = (which: 'a' | 'b') => setOpen(open === which ? null : which);
  const refusal = dismiss.refusal ?? known.refusal;
  return (
    <li className="kb-links-item">
      <Pane as="div" solid cut="none" className="kb-reports-item">
        <p id={sentenceId} className="kb-links-sentence">{flagSentence(flag)}</p>
        {unopened ? <p className="kb-links-account">No account and no characters yet.</p> : <AccountLine label="First account" account={flag.a} />}
        {flag.b !== null && <AccountLine label="Second account" account={flag.b} />}
        <ButtonRow>
          <GlassButton aria-describedby={sentenceId} busy={dismiss.busy} onClick={dismiss.go}>Dismiss</GlassButton>
          {flag.b !== null && !unopened && <GlassButton aria-describedby={sentenceId} busy={known.busy} onClick={known.go}>Mark as known link</GlassButton>}
          {!unopened && <GlassButton ref={aButton} aria-describedby={sentenceId} aria-expanded={open === 'a'} onClick={() => toggle('a')}>Act on first account</GlassButton>}
          {flag.b !== null && <GlassButton ref={bButton} aria-describedby={sentenceId} aria-expanded={open === 'b'} onClick={() => toggle('b')}>Act on second account</GlassButton>}
        </ButtonRow>
        {unopened && <p className="kb-queue-note">Marking as known and acting need an account, and this login has not opened one yet. Dismiss the flag, or allow the address.</p>}
        {refusal !== null && <RefusalLine className="kb-write-update-refusal">{refusal}</RefusalLine>}
        {flag.signal === 'door' && <AllowForm flag={flag} onChanged={onChanged} />}
        {open === 'a' && <OutcomeForm key="a" flag={flag} which="first" account={flag.a} onChanged={onChanged} onCancel={() => { setOpen(null); aButton.current?.focus(); }} />}
        {open === 'b' && flag.b !== null && <OutcomeForm key="b" flag={flag} which="second" account={flag.b} onChanged={onChanged} onCancel={() => { setOpen(null); bButton.current?.focus(); }} />}
      </Pane>
    </li>
  );
}

/** The account outcome form: one outcome for one account, a suspension's end date (UTC), a note for the player. Deciding closes the flag as acted. */
function OutcomeForm({ flag, which, account, onChanged, onCancel }: {
  readonly flag: LinkFlag; readonly which: 'first' | 'second'; readonly account: LinkAccount;
  readonly onChanged: Changed; readonly onCancel: () => void;
}) {
  const { api } = useKayfa();
  const id = useId();
  const [picked, setPicked] = useState<DecideOutcome | null>(null);
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* Once decide has gone through, a second press only retries the close: the outcome is never given twice. */
  const decidedAlready = useRef(false);
  /* The same fact for the draw: the fields lock, so no other outcome is picked and silently not applied. */
  const [locked, setLocked] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const noteUsed = picked === null || picked !== 'lift';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    if (picked === null) { setRefusal('Pick an outcome.'); return; }
    const ends = until === '' ? NaN : Date.parse(`${until}:00Z`);
    if (picked === 'suspend' && !Number.isFinite(ends)) { setRefusal('A suspension needs an end date.'); return; }
    const words = note.trim();
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      if (!decidedAlready.current) {
        const decided = await api.decide({ account: account.account as Id }, picked, picked === 'suspend' ? new Date(ends).toISOString() : undefined, noteUsed && words !== '' ? words : undefined);
        if (!decided.ok) { setRefusal(decided.error); return; }
        decidedAlready.current = true;
        setLocked(true);
      }
      const closed = await api.closeLinkFlag(flag.id, 'acted');
      if (!closed.ok) { setRefusal(`The outcome was recorded, but the flag did not close: ${closed.error.replace(/[.]?$/u, ".")} Press Decide again to close the flag without deciding twice, or Dismiss it.`); return; }
      await onChanged(`Decided on the ${which} account and closed the flag.`);
    } catch {
      setRefusal('No answer came back. It may have gone through: reload the page and look before you decide again.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="kb-reports-form" aria-label={`Outcome for the ${which} account (${names(account)})`} onSubmit={(e) => void submit(e)} noValidate>
      <fieldset className="kb-reports-outcomes">
        <legend>Outcome for the {which} account ({names(account)})</legend>
        {ACCOUNT_OUTCOMES.map(([k, label]) => (
          <label key={k} className="kb-reports-outcome">
            <input ref={k === ACCOUNT_OUTCOMES[0][0] ? first : undefined} type="radio" name={`${id}-outcome`} checked={picked === k} disabled={locked} onChange={() => { setRefusal(null); setPicked(k); }} />
            {label}
          </label>
        ))}
      </fieldset>
      {picked === 'suspend' && (
        <div className="kb-reports-field">
          <label htmlFor={`${id}-until`}>Suspended until (UTC)</label>
          <input id={`${id}-until`} className="kb-write-update-input" type="datetime-local" value={until} disabled={locked} onChange={(e) => { setRefusal(null); setUntil(e.target.value); }} />
        </div>
      )}
      <div className="kb-reports-field">
        <label htmlFor={`${id}-note`}>A note for the player</label>
        <textarea id={`${id}-note`} className="kb-write-update-input" value={note} maxLength={1000} disabled={!noteUsed || locked} aria-describedby={noteUsed ? undefined : `${id}-nonote`} onChange={(e) => setNote(e.target.value)} />
        {!noteUsed && <p id={`${id}-nonote`} className="kb-queue-note">No word goes to the player with this outcome.</p>}
      </div>
      <p>A suspension ends on its date by itself; a ban ends when an admin lifts it. The note goes into the player&apos;s mail. Deciding closes this flag.</p>
      <ButtonRow>
        <GlassButton type="submit" kind="primary" busy={busy}>Decide</GlassButton>
        <GlassButton onClick={onCancel}>Cancel</GlassButton>
      </ButtonRow>
      {refusal !== null && <RefusalLine className="kb-write-update-refusal">{refusal}</RefusalLine>}
    </form>
  );
}

/** On a door flag: the address someone else asked with, typed by the admin from their reply, and the button that lets it have a login of its own. */
function AllowForm({ flag, onChanged }: { readonly flag: LinkFlag; readonly onChanged: Changed }) {
  const { api } = useKayfa();
  const id = useId();
  const [address, setAddress] = useState('');
  const typed = address.trim();
  const allow = useAct(
    async () => (typed === '' ? { ok: false, error: 'type the address the newcomer asked with' } : api.allowDoorAddress(flag.id, typed)),
    () => onChanged(`Allowed ${typed.toLowerCase()}. Make their login in Auth, or tell them to ask for a code again.`, 'allowed'),
  );
  return (
    <form className="kb-links-allow" aria-label="Allow an address" onSubmit={(e) => { e.preventDefault(); allow.go(); }} noValidate>
      <div className="kb-reports-field">
        <label htmlFor={`${id}-address`}>The address the newcomer asked with</label>
        <input id={`${id}-address`} className="kb-write-update-input" type="email" autoComplete="off" spellCheck={false} value={address}
          aria-describedby={`${id}-what`} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <p id={`${id}-what`} className="kb-queue-note">{ALLOW_WORDS}</p>
      <ButtonRow><GlassButton type="submit" aria-describedby={`${id}-what`} busy={allow.busy}>Allow this address</GlassButton></ButtonRow>
      {allow.refusal !== null && <RefusalLine className="kb-write-update-refusal">{allow.refusal}</RefusalLine>}
    </form>
  );
}

function AllowedItem({ allowed, onChanged }: { readonly allowed: AllowedAddress; readonly onChanged: Changed }) {
  const { api } = useKayfa();
  const whatId = useId();
  const remove = useAct(() => api.removeAllowedAddress(allowed.id), () => onChanged('Removed the allowed address. It is held at the door again, as any other spelling is.', 'allowed'));
  return (
    <li className="kb-links-item">
      <Pane as="div" solid cut="none" className="kb-reports-item">
        <div id={whatId}>
          <p className="kb-links-sentence">{allowed.address}</p>
          <AccountLine label="Will be a known link with" account={allowed.holder} />
        </div>
        <ButtonRow><GlassButton aria-describedby={whatId} busy={remove.busy} onClick={remove.go}>Remove</GlassButton></ButtonRow>
        {remove.refusal !== null && <RefusalLine className="kb-write-update-refusal">{remove.refusal}</RefusalLine>}
      </Pane>
    </li>
  );
}

function KnownItem({ link, onChanged }: { readonly link: KnownLink; readonly onChanged: Changed }) {
  const { api } = useKayfa();
  const accountsId = useId();
  const remove = useAct(() => api.removeKnownLink(link.a.account, link.b.account), () => onChanged('Removed the known link.', 'known'));
  return (
    <li className="kb-links-item">
      <Pane as="div" solid cut="none" className="kb-reports-item">
        <div id={accountsId}>
          <AccountLine account={link.a} />
          <AccountLine account={link.b} />
        </div>
        <ButtonRow><GlassButton aria-describedby={accountsId} busy={remove.busy} onClick={remove.go}>Remove</GlassButton></ButtonRow>
        {remove.refusal !== null && <RefusalLine className="kb-write-update-refusal">{remove.refusal}</RefusalLine>}
      </Pane>
    </li>
  );
}
