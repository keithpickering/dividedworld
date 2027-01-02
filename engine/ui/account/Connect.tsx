/**
 * `/connect`, where a provider sends the browser back (the connected accounts plan, Task 6). What it sent is taken out of the address
 * at once, so no history entry or copied link holds it, and is finished once, with the secret this browser kept when it began
 * (providers/trip.ts). A browser that began nothing asks nothing and says so. Nothing the provider sent is shown or logged.
 */
import { useEffect, useState } from 'react';
import { CONNECT_PATH, PROVIDERS } from '../../rules/providers.ts';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, type KayfaApi } from '../data/api.ts';
import { CalmRegion } from '../glass/Calm.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { deviceStorage } from './asked.ts';
import { useConnectHand, type Arrival, type Word } from './providers/hand.tsx';
import { forgetTrip, tripKept } from './providers/trip.ts';
import { useSession } from './session.ts';
import './account.css';

const NOT_FINISHED = 'That did not finish. Start again.';
const SETTINGS = '/settings?section=account';
const LOST: Word = { kind: 'alert', words: LOST_ANSWER };

/** What the trip came to, as the sentence Settings says; null where it did not finish. A sign-in's trip is not this page's yet (Task 7). */
async function finish(api: KayfaApi, params: Arrival['params'], account: string | null): Promise<Word | null> {
  const storage = deviceStorage();
  const trip = tripKept(storage, api.now());
  if (trip?.purpose !== 'connect' || !account) return null;
  forgetTrip(storage);
  let late: ReturnType<typeof setTimeout> | undefined;
  try {
    /* A request that never settles ends as a lost one, so the page never waits for good. */
    const r = await Promise.race([api.finishProvider(trip.hold, params), new Promise<null>((resolve) => { late = setTimeout(() => resolve(null), LOAD_LIMIT_MS); })]);
    if (r === null) return LOST;
    if (!r.ok) return { kind: 'alert', words: r.error };
    return 'connected' in r.value ? { kind: 'status', words: `${PROVIDERS[r.value.connected].name} is connected.` } : null;
  } catch {
    return LOST;
  } finally {
    clearTimeout(late);
  }
}

export function ConnectScreen() {
  const { api } = useKayfa();
  const session = useSession();
  const { query } = useLocation();
  const navigate = useNavigate();
  const hand = useConnectHand();
  const [arrival] = useState<Arrival | null>(() => {
    const held = hand.held();
    if (query.size === 0) return held;
    const params = Object.fromEntries(query);
    if (held && JSON.stringify(held.params) === JSON.stringify(params)) return held;
    const fresh: Arrival = { params, provider: tripKept(deviceStorage(), api.now())?.provider ?? null, account: null, outcome: null };
    hand.hold(fresh);
    return fresh;
  });
  const [unfinished, setUnfinished] = useState(arrival === null);
  useEffect(() => { if (query.size > 0) navigate(CONNECT_PATH, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the screen stands
  const known = session !== null;
  const account = session?.account ?? null;
  useEffect(() => {
    if (!known || !arrival) return;
    /* Asked for another account, which another tab has since signed out of. */
    if (arrival.outcome && arrival.account !== account) { setUnfinished(true); return; }
    let live = true;
    arrival.account = account;
    arrival.outcome ??= finish(api, arrival.params, account);
    void arrival.outcome.then((word) => {
      if (!live) return;
      if (word === null) { setUnfinished(true); return; }
      hand.say(word, account);
      /* In place of this page, so Back does not return here. */
      navigate(SETTINGS, { replace: true });
    });
    return () => { live = false; };
  }, [known, account, arrival]); // eslint-disable-line react-hooks/exhaustive-deps -- finished once, as soon as the session is known

  const waiting = arrival?.provider ? `Finishing with ${PROVIDERS[arrival.provider].name}…` : '';
  return (
    <div className="kb-acct">
      <PageHead title="Connected accounts" />
      <CalmRegion className="kb-acct-panel">
        <p role="status" className="kb-acct-lead">{unfinished ? NOT_FINISHED : waiting}</p>
        {unfinished && session && (
          <ButtonRow>
            <GlassButton to={session.signedIn ? SETTINGS : '/sign-in'}>{session.signedIn ? 'Back to Settings' : 'Sign in'}</GlassButton>
          </ButtonRow>
        )}
      </CalmRegion>
    </div>
  );
}
