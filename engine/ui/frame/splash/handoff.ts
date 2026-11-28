/**
 * The first-load splash's hand-off to the app (the first-load splash design, sections 4 and 5). The app claims the splash before
 * it starts its backend, so the script's 20 s limit stands down and a slow but live load ends in the app's own CannotDisplay. Whatever
 * draws in place of the wait ends the splash in the same commit it draws, and the banner's meter reads that a splash was showing, so it
 * lands full instead of starting empty under a page that has been open for seconds.
 */
import { useLayoutEffect } from 'react';

const SPLASH_ID = 'kb-splash';
/*
 * True from an end that removed a splash until the meter takes it, within that same commit. One page, one splash, so one flag.
 * The banner's meter takes it in its layout effect, which runs in the commit that ends the splash; a first page with no banner
 * (a glass page) leaves it untaken, and a microtask after the commit drops it, so a banner mounted later never lands full over
 * no load.
 */
let ended = false;

export function claimSplash(doc: Document = document): void {
  doc.getElementById(SPLASH_ID)?.setAttribute('data-kb-claimed', '');
}

/** Removes the splash and its marks on the root. A second call finds nothing and changes nothing. */
function endSplash(doc: Document): void {
  const splash = doc.getElementById(SPLASH_ID);
  if (splash === null) return;
  splash.remove();
  doc.documentElement.removeAttribute('aria-busy');
  doc.documentElement.classList.remove('kb-splash-js');
  ended = true;
  queueMicrotask(() => { ended = false; });
}

/** A layout effect, so the splash goes in the same commit the page draws in. Strict mode's second run finds it gone. */
export function useEndSplash(): void {
  useLayoutEffect(() => { endSplash(document); }, []);
}

/** What draws in place of the wait puts this first, so the splash ends in the commit that draws it. */
export function EndSplash(): null {
  useEndSplash();
  return null;
}

/** True once if a splash was ended, then false: the meter's first value is read from it. */
export function takeSplashLanding(): boolean {
  const was = ended;
  ended = false;
  return was;
}
