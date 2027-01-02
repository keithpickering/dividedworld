/**
 * The ways in with a connected account, on Sign in and over the application (Task 7): a button for each provider the instance lists, and
 * Bluesky's handle step in their place. They stand while nothing waits to be connected (waiting.ts). What a trip back from a provider
 * came to (hand.tsx) is said here once, whether or not the buttons are drawn. While the flag is dark nothing is drawn.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PROVIDERS, type ProviderKey } from '../../../rules/providers.ts';
import { useKayfa } from '../../context.tsx';
import { ButtonRow } from '../../glass/Button.tsx';
import { RefusalLine } from '../../glass/RefusalLine.tsx';
import { useLocation } from '../../router.tsx';
import { useConnectHand } from './hand.tsx';
import { HandleStep } from './HandleStep.tsx';
import { connectsLit } from './lit.ts';
import { ProviderButton } from './ProviderButton.tsx';
import { useBegin } from './useBegin.ts';
import { useWaiting } from './waiting.ts';

export function Providers({ lead, offer, wrap }: {
  /** The sentence over the buttons. */
  readonly lead: string;
  /** Whether the buttons have a place here: the code's step has none. */
  readonly offer: boolean;
  /** What the drawn part stands in, where it needs more than its own box. */
  readonly wrap?: (drawn: ReactNode) => ReactNode;
}) {
  const { api, instance } = useKayfa();
  const { path } = useLocation();
  const hand = useConnectHand();
  const waiting = useWaiting(api);
  const providers = instance.providers ?? [];
  const { busy, refusal, begin, cancel, clear } = useBegin('sign-in');
  const [carried, setCarried] = useState<string | null>(null);
  const [step, setStep] = useState(false);
  const bluesky = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useEffect(() => { const said = hand.takeSaid(null, path); if (said) setCarried(said.words); }, [hand, path]);
  /* The code's step takes the buttons' place: what was said over them goes, and a trip still being begun is given up. */
  const offered = useRef(offer);
  useEffect(() => {
    if (offered.current && !offer) { setCarried(null); cancel(); }
    offered.current = offer;
  }, [offer]); // eslint-disable-line react-hooks/exhaustive-deps -- only the step's change runs it
  useEffect(() => { if (back.current && !step) { back.current = false; bluesky.current?.focus(); } }, [step]);

  if (!connectsLit() || providers.length === 0) return null;
  const drawn = offer && waiting === null;
  const alert = carried ?? (drawn && !step ? refusal?.error ?? null : null);
  if (!drawn && alert === null) return null;
  const press = (provider: ProviderKey) => {
    setCarried(null);
    if (provider === 'atproto') { clear(); setStep(true); return; }
    void begin(provider);
  };
  const box = (
    <div className="kb-providers">
      {drawn && <p className="kb-acct-text">{lead}</p>}
      {drawn && (step && providers.includes('atproto') ? (
        <HandleStep busy={busy === 'atproto'} refusal={refusal} onHandle={(handle) => void begin('atproto', handle)} onType={clear} onCancel={() => { cancel(); back.current = true; setStep(false); }} />
      ) : (
        <ButtonRow>
          {providers.map((p) => (
            <ProviderButton key={p} ref={p === 'atproto' ? bluesky : undefined} provider={p} busy={busy === p} held={busy !== null && busy !== p} onClick={() => press(p)}>
              {`Continue with ${PROVIDERS[p].label}`}
            </ProviderButton>
          ))}
        </ButtonRow>
      ))}
      {alert !== null && <RefusalLine className="kb-acct-refusal">{alert}</RefusalLine>}
    </div>
  );
  return wrap ? wrap(box) : box;
}
