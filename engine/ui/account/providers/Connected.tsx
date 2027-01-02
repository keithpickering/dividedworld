/**
 * Connected accounts, a row of Settings › Account (Settings.tsx): each connected account with its date and Disconnect, then a button
 * for each provider the instance lists that is not connected. Disconnect is one press with no question: the email still signs in.
 * `connections` is the page's document, null where it could not be read, and is read again through the router after a disconnect.
 */
import { useEffect, useRef, useState } from 'react';
import { PROVIDERS, type ProviderKey } from '../../../rules/providers.ts';
import { useKayfa } from '../../context.tsx';
import { LOST_ANSWER, type Connection, type Refusal } from '../../data/api.ts';
import { ButtonRow, GlassButton } from '../../glass/Button.tsx';
import { RefusalLine } from '../../glass/RefusalLine.tsx';
import { useRouterInternals } from '../../router.tsx';
import { useSession } from '../session.ts';
import { useConnectHand, type Word } from './hand.tsx';
import { HandleStep } from './HandleStep.tsx';
import { ProviderButton } from './ProviderButton.tsx';
import { useBegin } from './useBegin.ts';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

export function Connected({ connections, providers }: { readonly connections: readonly Connection[] | null; readonly providers: readonly ProviderKey[] }) {
  const { api } = useKayfa();
  const { retry: reload } = useRouterInternals();
  const hand = useConnectHand();
  const account = useSession()?.account ?? null;
  const { busy, refusal, begin, cancel, clear } = useBegin('connect');
  const [word, setWord] = useState<Word | null>(null);
  const [step, setStep] = useState(false);
  const [leaving, setLeaving] = useState<ProviderKey | null>(null);
  /* Disconnected here and not yet read again, so its Connect button is there to take the keyboard. */
  const [gone, setGone] = useState<ProviderKey | null>(null);
  const [read, setRead] = useState(connections);
  if (read !== connections) { setRead(connections); setGone(null); }
  const buttons = useRef(new Map<ProviderKey, HTMLButtonElement>());
  const box = useRef<HTMLDivElement>(null);
  /* Where the keyboard goes once the control that had it is gone. */
  const focusNext = useRef<ProviderKey | null>(null);
  /* What a trip back from a provider came to, said once. */
  useEffect(() => { const said = hand.takeSaid(account); if (said) setWord(said); }, [hand, account]);
  /* After every render: the page's own reading may bring the new button in the same render as the word. */
  useEffect(() => {
    const provider = focusNext.current;
    if (provider === null) return;
    focusNext.current = null;
    (buttons.current.get(provider) ?? box.current)?.focus();
  });

  const alert = word?.kind === 'alert' ? word.words : step ? null : refusal?.error ?? null;
  const told = (
    <>
      <p role="status" className="kb-acct-note" data-kb-enter="none">{word?.kind === 'status' ? word.words : ''}</p>
      {alert !== null && <RefusalLine className="kb-acct-refusal">{alert}</RefusalLine>}
    </>
  );
  if (connections === null) {
    return (
      <div className="kb-connected">
        <p className="kb-acct-value">Your connected accounts could not be read right now. Reload the page to try again.</p>
        {told}
      </div>
    );
  }
  /* A provider this build does not know has no words to show it by. */
  const held = connections.filter((c) => c.provider !== gone && Object.hasOwn(PROVIDERS, c.provider));
  const offered = providers.filter((p) => !held.some((c) => c.provider === p));

  const disconnect = async (provider: ProviderKey) => {
    if (leaving !== null) return;
    setLeaving(provider);
    setWord(null);
    clear();
    const r = await api.disconnectProvider(provider).catch((): Refusal => ({ ok: false, error: LOST_ANSWER }));
    setLeaving(null);
    if (r.ok) {
      focusNext.current = provider;
      setGone(provider);
      setWord({ kind: 'status', words: `${PROVIDERS[provider].name} is disconnected.` });
    } else {
      setWord({ kind: 'alert', words: r.error });
    }
    /* Read again either way: a lost answer may have gone through. */
    reload();
  };
  const connect = (provider: ProviderKey) => {
    setWord(null);
    if (provider === 'atproto') { clear(); setStep(true); return; }
    void begin(provider);
  };
  const back = () => { cancel(); focusNext.current = 'atproto'; setStep(false); };

  return (
    <div ref={box} className="kb-connected" tabIndex={-1}>
      {held.map((c) => (
        <div key={c.provider} className="kb-connected-one">
          <p className="kb-acct-value">{PROVIDERS[c.provider].label}</p>
          <p className="kb-acct-text">Connected {day(c.at)}</p>
          <ButtonRow><GlassButton busy={leaving === c.provider} held={leaving !== null && leaving !== c.provider} onClick={() => void disconnect(c.provider)}>Disconnect {PROVIDERS[c.provider].label}</GlassButton></ButtonRow>
        </div>
      ))}
      {step && offered.includes('atproto') ? (
        <HandleStep busy={busy === 'atproto'} refusal={refusal} onHandle={(handle) => void begin('atproto', handle)} onType={clear} onCancel={back} />
      ) : (
        <ButtonRow>
          {offered.map((p) => (
            <ProviderButton key={p} ref={(el) => { if (el) buttons.current.set(p, el); else buttons.current.delete(p); }} provider={p} busy={busy === p} held={busy !== null && busy !== p} onClick={() => connect(p)}>
              {`Connect ${PROVIDERS[p].label}`}
            </ProviderButton>
          ))}
        </ButtonRow>
      )}
      {told}
    </div>
  );
}
