/**
 * `/connect`, where a provider sends the browser back (the connected accounts plan, Tasks 6 and 7). What it sent is taken out of the
 * address at once, so no history entry or copied link holds it, and is finished once, with the secret this browser kept when it began
 * (providers/trip.ts). A browser that began nothing asks nothing and says so. Nothing the provider sent is shown or logged.
 *
 * A trip to connect ends on Settings. A trip to sign in, which only a signed-out page finishes, ends signed in and on its way to `next`;
 * on the locked screen; on the page it began on, with a sentence; or, for a provider's account nobody here holds, with the claim written
 * (providers/waiting.ts) and the ways on. That last is drawn again by a reload or Back while the claim waits; come back to signed in, the
 * page goes on to `next`.
 */
import { useEffect, useRef, useState } from 'react';
import { CONNECT_PATH, PROVIDERS, type ProviderKey } from '../../rules/providers.ts';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { useKayfa } from '../context.tsx';
import { LOST_ANSWER, type KayfaApi } from '../data/api.ts';
import { CalmRegion } from '../glass/Calm.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { usePlayer } from '../player.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { deviceStorage, forgetAsked } from './asked.ts';
import { Barred } from './Barred.tsx';
import { useMoveOn } from './move-on.ts';
import { safeNext } from './next.ts';
import { useConnectHand, type Arrival, type Outcome } from './providers/hand.tsx';
import { forgetTrip, tripKept, type Trip } from './providers/trip.ts';
import { useWaiting, writeWaiting } from './providers/waiting.ts';
import { clearUnchecked, setWhy, useSession } from './session.ts';
import './account.css';

const NOT_FINISHED = 'That did not finish. Start again.';
const SETTINGS = '/settings?section=account';
const NOWHERE_NEXT = new Set(['/sign-in', '/register', CONNECT_PATH]);
const pathOf = (address: string) => address.split(/[?#]/u)[0]!;

/** `next` as a sign-in follows it: a page of this site that is no way in, else the index. */
function onward(next: string | null): string {
  const safe = safeNext(next);
  return NOWHERE_NEXT.has(pathOf(safe)) ? '/' : safe;
}
/** What a sign-in's entry in the history carries, so a later visit to it knows the trip was one. */
const SIGN_IN_ENTRY = 'kb-connect-sign-in';
const carrying = (path: string, next: string) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`);

/** Asks `finish`, once. A request that never settles ends as a lost one, so the page never waits for good. */
async function ask(api: KayfaApi, trip: Trip, params: Arrival['params']) {
  let late: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([api.finishProvider(trip.hold, params), new Promise<null>((resolve) => { late = setTimeout(() => resolve(null), LOAD_LIMIT_MS); })]);
  } catch {
    return null;
  } finally {
    clearTimeout(late);
  }
}

/** What the trip came to; null where it did not finish. `signedIn` answers for the session as this page heard it last. */
async function finish(api: KayfaApi, { trip, params }: Arrival, account: string | null, signedIn: () => boolean): Promise<Outcome | null> {
  if (!trip || (trip.purpose === 'connect' ? !account : signedIn())) return null;
  const storage = deviceStorage();
  forgetTrip(storage);
  const r = await ask(api, trip, params);
  if (r === null || !r.ok) {
    const words = r === null ? LOST_ANSWER : r.error;
    return trip.purpose === 'connect' ? { did: 'connect', word: { kind: 'alert', words } } : { did: 'refused', words };
  }
  const value = r.value;
  if (trip.purpose === 'connect') return 'connected' in value ? { did: 'connect', word: { kind: 'status', words: `${PROVIDERS[value.connected].name} is connected.` } } : null;
  if ('unknown' in value) {
    /* Asked afresh: a session that came meanwhile never claims. Written as it is answered, though the page has gone. */
    if (await api.session().then((s) => s.signedIn, signedIn)) return null;
    writeWaiting(api, value.unknown.claim, value.unknown.provider);
    return { did: 'unknown' };
  }
  if ('connected' in value) return null;
  if (value.barred) return { did: 'barred', until: value.barred.until };
  forgetAsked(storage);
  clearUnchecked();
  if (!value.account) setWhy(value.why ?? null);
  return { did: 'signed-in' };
}

/** A provider's account that nobody here holds: the ways on, each with `next`. The heading takes the keyboard, so it is read out. */
function Unknown({ provider, next }: { readonly provider: ProviderKey; readonly next: string }) {
  const { settings } = useKayfa();
  const closed = settings.registrationMode === 'closed';
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const name = PROVIDERS[provider].name;
  return (
    <>
      <h2 ref={heading} tabIndex={-1} className="kb-acct-section-title kb-glass-display kb-unknown">No account here uses this {name} account yet</h2>
      <p className="kb-acct-lead">
        {closed ? 'Registration is closed right now. If you have an account, sign in with your email.' : 'Register, or sign in with your email.'} {name} is connected once you enter the code.
      </p>
      <ButtonRow>
        {!closed && <GlassButton kind="primary" to={carrying('/register', next)}>Register</GlassButton>}
        <GlassButton to={carrying('/sign-in', next)}>I already have an account</GlassButton>
      </ButtonRow>
    </>
  );
}

export function ConnectScreen() {
  const { api } = useKayfa();
  const session = useSession();
  const player = usePlayer();
  const { query, state } = useLocation();
  const navigate = useNavigate();
  const hand = useConnectHand();
  const waitingFor = useWaiting(api);
  /* By its text: URLSearchParams.size is missing before Safari 17. */
  const [arrival] = useState<Arrival | null>(() => {
    const held = hand.held();
    const params = Object.fromEntries(query);
    if (Object.keys(params).every((k) => k === 'next')) return held;
    if (held && JSON.stringify(held.params) === JSON.stringify(params)) return held;
    const fresh: Arrival = { params, trip: tripKept(deviceStorage(), api.now()), account: null, outcome: null };
    hand.hold(fresh);
    return fresh;
  });
  const signIn = arrival?.trip?.purpose === 'sign-in';
  const next = onward(signIn ? arrival!.trip!.next : query.get('next'));
  const [done, setDone] = useState<Outcome | null | undefined>(arrival === null ? null : undefined);
  useEffect(() => {
    const clean = signIn ? carrying(CONNECT_PATH, next) : CONNECT_PATH;
    if (query.toString() !== '' && Object.keys(Object.fromEntries(query)).some((k) => k !== 'next')) navigate(clean, { replace: true, ...(signIn ? { state: SIGN_IN_ENTRY } : {}) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the screen stands
  const known = session !== null;
  const account = session?.account ?? null;
  /* The session as it is when `finish` answers. */
  const heard = useRef(false);
  heard.current = player.heard?.signedIn ?? player.session.signedIn;
  useEffect(() => {
    if (!known || !arrival) return;
    /* Asked for another account, which another tab has since signed out of. A sign-in's own account is no other. */
    if (arrival.outcome && arrival.account !== account && !(signIn && arrival.account === null)) { setDone(null); return; }
    let live = true;
    if (!arrival.outcome) {
      arrival.account = account;
      const already = session!.signedIn;
      arrival.outcome = finish(api, arrival, account, () => already || heard.current);
    }
    void arrival.outcome.then((outcome) => {
      if (!live) return;
      if (outcome?.did === 'connect') {
        hand.say(outcome.word, account);
        /* In place of this page, so Back does not return here. */
        navigate(SETTINGS, { replace: true });
        return;
      }
      if (outcome?.did === 'refused' || (outcome?.did === 'unknown' && pathOf(arrival.trip!.page) === '/register')) {
        if (account !== null) { setDone(null); return; }
        if (outcome.did === 'refused') hand.say({ kind: 'alert', words: outcome.words }, null, arrival.trip!.page);
        navigate(arrival.trip!.page, { replace: true });
        return;
      }
      setDone(outcome);
    });
    return () => { live = false; };
  }, [api, known, account, arrival]); // eslint-disable-line react-hooks/exhaustive-deps -- finished once, as soon as the session is known

  const signedInNow = done?.did === 'signed-in';
  /* Back to a sign-in that is over: whoever is signed in has nothing to finish here. */
  const over = arrival === null && state === SIGN_IN_ENTRY && account !== null;
  useMoveOn(signedInNow || over ? account : null, next);
  /* A session that never comes does not leave the page waiting for good. */
  const [lapsed, setLapsed] = useState(false);
  useEffect(() => {
    if (!signedInNow || session?.signedIn) return;
    const limit = setTimeout(() => setLapsed(true), LOAD_LIMIT_MS);
    return () => clearTimeout(limit);
  }, [signedInNow, session?.signedIn]);

  if (done?.did === 'barred') return <Barred until={done.until} signedIn={false} onLeave={() => navigate('/sign-in', { replace: true })} />;

  /* The ways on for an unknown account stand while its claim waits and nobody is signed in. */
  const unknown = (done?.did === 'unknown' || arrival === null) && session !== null && !session.signedIn ? waitingFor : null;
  const unfinished = unknown === null && !over && (done === null || done?.did === 'unknown' || lapsed);
  const provider = arrival?.trip?.provider;
  return (
    <div className="kb-acct">
      <PageHead title={signIn || unknown ? 'Sign in' : 'Connected accounts'} />
      <CalmRegion className="kb-acct-panel">
        {unknown ? <Unknown provider={unknown} next={next} /> : (
          <>
            <p role="status" className="kb-acct-lead">{unfinished ? NOT_FINISHED : provider ? `Finishing with ${PROVIDERS[provider].name}…` : ''}</p>
            {unfinished && session && (
              <ButtonRow>
                <GlassButton to={session.signedIn ? SETTINGS : '/sign-in'}>{session.signedIn ? 'Back to Settings' : 'Sign in'}</GlassButton>
              </ButtonRow>
            )}
          </>
        )}
      </CalmRegion>
    </div>
  );
}
