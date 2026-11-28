/**
 * The banner's right side: the address the board is at, and the loading meter beside it (the forum-load
 * design, section 7; the spike's placement B). A game piece, the 2003 progress bar: a sunken well of
 * blocks that march in while a page opens and run full when it lands.
 *
 * The meter runs while a click's load is out (`useNavigation().pending`) or a screen has handed a read
 * of its own to `track`. Its value climbs `90 - (90 - p) * 0.82` every 120 ms, so it slows toward 90
 * and never reaches it on its own; a landing sets 100, holds it 250 ms, then empties it. A swap
 * answered at once (a prefetch or the cache) never has a pending phase, so a landing is also read from
 * the location changing while nothing is out, and shows only the full flash. Reduced motion (the
 * device's, or the account's override, engine/ui/appearance.ts) is a CSS matter: the fill steps.
 *
 * The text is the host at rest and `Opening {host}{path}…` while a click's load is out. A path segment
 * that is a UUID is cut to its first eight characters and an ellipsis, and the query and the fragment
 * are never shown. The status is read aloud when a load lands and is empty otherwise. The words stand on one line of a fixed width, cut
 * with an ellipsis where they run long, so a click's `Opening …` moves nothing around them (frame.css, .kb-address).
 * After a first-load splash the meter mounts full and lands (the first-load splash design, section 4).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigation } from '../router.tsx';
import { shortenPath } from './address.ts';
import { takeSplashLanding } from './splash/handoff.ts';

const TICK_MS = 120;
const HOLD_MS = 250;

export function Loading({ host = globalThis.location?.host ?? '' }: { readonly host?: string }) {
  const { pending, tracking, outcome } = useNavigation();
  const { path, query } = useLocation();
  const busy = pending !== null || tracking > 0;
  const [value, setValue] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const timers = useRef<{ tick?: ReturnType<typeof setInterval>; hold?: ReturnType<typeof setTimeout> }>({});
  const wasBusy = useRef(false);
  const address = path + String(query);
  const lastAddress = useRef(address);

  const clear = () => { clearInterval(timers.current.tick); clearTimeout(timers.current.hold); timers.current = {}; };
  const land = () => {
    clear();
    setValue(100);
    setLoaded(true);
    timers.current.hold = setTimeout(() => { setValue(0); setLoaded(false); timers.current = {}; }, HOLD_MS);
  };
  /* A load that did not land (stopped, replaced, or failed) empties the meter and says nothing. */
  const drop = () => { clear(); setValue(0); setLoaded(false); };

  /*
   * One effect reads both signals, so a landing is shown once. A load ending is told by `busy` falling and what
   * `outcome` says of it; a swap answered at once has no busy phase and is told by the address changing, unless
   * the last outcome was a failure.
   */
  useEffect(() => {
    const moved = address !== lastAddress.current;
    lastAddress.current = address;
    const was = wasBusy.current;
    wasBusy.current = busy;
    if (busy && !was) {
      clear();
      setLoaded(false);
      setValue(0);
      timers.current.tick = setInterval(() => setValue((p) => 90 - (90 - p) * 0.82), TICK_MS);
    } else if (!busy && was) {
      if (outcome?.kind === 'landed') land(); else drop();
    } else if (!busy && moved && outcome?.kind !== 'failed') {
      land();
    }
  }, [busy, address]);

  useEffect(() => clear, []);

  /*
   * A first-load splash that ended as this page drew means the page has landed: the meter starts full and holds as land() does. This
   * is a layout effect, not the initial state, because the splash is ended by a layout effect of the same commit, which runs after
   * every render of it; it runs before the paint, so the first frame already shows it full.
   */
  useLayoutEffect(() => {
    if (takeSplashLanding()) land();
    /* Strict mode's simulated unmount cancels the hold timer and the remount finds the flag taken, so the cleanup empties the meter rather than leave it full. */
    return drop;
  }, []);

  const opening = pending ? `Opening ${host}${shortenPath(pending.to)}`.replace(/…?$/u, '…') : host;
  return (
    <span className="kb-address">
      <span className="kb-address-text">{opening}</span>
      <span className="kb-meter" role="progressbar" aria-label="Loading the page" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
        <span className="kb-meter-fill" style={{ width: `${value}%` }} />
      </span>
      <span className="kb-visually-hidden" role="status">{loaded ? 'Page loaded' : ''}</span>
    </span>
  );
}
