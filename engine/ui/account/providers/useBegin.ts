/**
 * A press that begins a trip to a provider: asks for the address, keeps the trip (trip.ts) and leaves for it. One at a time, so a
 * double press begins once. The control stays busy while the browser leaves, and is released where nothing else would: when Back brings
 * the same page out of the browser's cache, and when a provider's app took the address and the player comes back to this page.
 */
import { useEffect, useRef, useState } from 'react';
import type { ProviderKey } from '../../../rules/providers.ts';
import { useKayfa } from '../../context.tsx';
import type { Refusal } from '../../data/api.ts';
import { addressOf, useLocation, useNavigate } from '../../router.tsx';
import { deviceStorage } from '../asked.ts';
import { safeNext } from '../next.ts';
import { leave, noteTrip } from './trip.ts';

const NOT_STARTED: Refusal = { ok: false, error: 'That did not start. Try again.' };

export function useBegin(purpose: 'sign-in' | 'connect') {
  const { api } = useKayfa();
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<ProviderKey | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  /* The ask under way, by number: one given up (canceled, or its screen gone) moves nobody when it answers. */
  const asking = useRef(0);
  const out = useRef(false);
  /* Told to leave: from here only the page's own return lets the control go. */
  const left = useRef(false);
  const release = () => { out.current = false; left.current = false; setBusy(null); };
  useEffect(() => {
    const shown = (e: PageTransitionEvent) => { if (e.persisted) release(); };
    const seen = () => { if (left.current && document.visibilityState === 'visible') release(); };
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', seen);
    return () => { window.removeEventListener('pageshow', shown); document.removeEventListener('visibilitychange', seen); asking.current += 1; };
  }, []);

  /** `handle` is what Bluesky's step holds, null from Go to Bluesky, and absent for a provider with no step. */
  const begin = async (provider: ProviderKey, handle?: string | null) => {
    if (out.current) return;
    out.current = true;
    const mine = ++asking.current;
    setBusy(provider);
    setRefusal(null);
    const r = await api.beginProvider(provider, { purpose, ...(handle === undefined ? {} : { handle }) }).catch((): Refusal => NOT_STARTED);
    if (asking.current !== mine) return;
    if (r.ok) {
      /* A sign-in goes on where the page it was begun on would have. */
      const next = purpose === 'sign-in' && location.query.get('next') !== null ? safeNext(location.query.get('next')) : null;
      noteTrip(deviceStorage(), { hold: r.value.hold, provider, purpose, page: addressOf(location), next, at: api.now() });
      if (leave(r.value.url, navigate)) { left.current = true; return; }
    }
    release();
    setRefusal(r.ok ? NOT_STARTED : r);
  };
  const cancel = () => { asking.current += 1; release(); setRefusal(null); };
  const clear = () => setRefusal(null);
  return { busy, refusal, begin, cancel, clear };
}
