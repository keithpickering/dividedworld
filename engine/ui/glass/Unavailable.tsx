/**
 * The two error screens the glass draws in place of a page's content (the glass-load plan, Task 4): "Error" when a load
 * fails, times out or drops ("You're offline" when the device says so), and "There's nothing here" when no screen
 * answers to the address. They sit in the glass's head and a pane, in the glass's own voice, and they name no address:
 * the ids an address carries are the reader's, and a screen that says them back says more than the reader asked. The
 * head is bare (no slab): the panel is the title's frame (#1977). The frame's own pair (frame/Unavailable.tsx) stays
 * for the board; Routes draws these when the app gives them (its `failures`).
 */
import { useState, type ReactNode } from 'react';
import { CONTACT_PATH } from '../contact/Contact.tsx';
import { addressOf, LOAD_LIMIT_MS, useNavigation, useRouterInternals } from '../router.tsx';
import type { DisplayFailure } from '../routes.tsx';
import { GlassButton } from './Button.tsx';
import { CalmRegion } from './Calm.tsx';
import { GlassLink } from './Link.tsx';
import { PageHead } from './PageHead.tsx';
import { Pane } from './Pane.tsx';
import { useBackToBoard } from './back.ts';
import { PREPARED_FAILED } from './prepared.ts';
import './unavailable.css';

const LIMIT_SECONDS = LOAD_LIMIT_MS / 1000;

/** The words by cause. `broken` is the page's own code failing; its words are a draft the owner reads in review. */
function words(kind: DisplayFailure): { readonly title: string; readonly lead: ReactNode } {
  const admin = <GlassLink to={CONTACT_PATH}>tell an admin</GlassLink>;
  switch (kind) {
    case 'offline':
      return { title: "You're offline", lead: 'Your device reports no connection, so nothing was sent. Reconnect, then try again.' };
    case 'silent':
      return { title: 'Error', lead: `The server didn't answer within ${LIMIT_SECONDS} seconds, or the connection dropped on the way. Loading a screen changes nothing, so nothing was lost.` };
    case 'server':
      return { title: 'Error', lead: <>The server answered with an error. Your connection is fine, and nothing was lost. Try again in a moment. If it keeps happening, {admin}.</> };
    case 'broken':
      return { title: 'Error', lead: <>Something went wrong while loading this screen. Nothing was lost. Try again, and if it keeps happening, {admin}.</> };
  }
}

/**
 * Whether the address that failed is being read again, and whether the last such read failed too. The screen stays mounted from one failure
 * to the next, so a second one is told by the router's page having been replaced since the read began; one that was stopped (Escape)
 * replaces nothing and says nothing. Another address that fails in this one's place is a first failure of its own.
 */
function useReadAgain(): { readonly busy: boolean; readonly failedAgain: boolean } {
  const { shown } = useRouterInternals();
  const { pending } = useNavigation();
  const { location } = shown;
  const address = addressOf(location) + (location.hash ? `#${location.hash}` : '');
  const busy = pending?.to === address;
  const [began, setBegan] = useState({ shown, address });
  if (began.address !== address || (busy && began.shown !== shown)) setBegan({ shown, address });
  return { busy, failedAgain: !busy && began.shown !== shown };
}

export function GlassCannotDisplay({ kind, onRetry }: { readonly kind: DisplayFailure; readonly onRetry: () => void }) {
  const back = useBackToBoard();
  const { title, lead } = words(kind);
  const { busy, failedAgain } = useReadAgain();
  return (
    <Pane as="section" className="kb-glass-unavailable-panel">
      <PageHead
        inset
        bare
        title={title}
        lead={lead}
        actions={<>
          <GlassButton kind="primary" busy={busy} onClick={onRetry}>Try again</GlassButton>
          <GlassButton kind="secondary" onClick={back}>Back to the board</GlassButton>
        </>}
      />
      {/* refusal-line: the screen's own sentence, never server text */}
      {failedAgain && <CalmRegion as="p" className="kb-glass-unavailable-again" role="alert">{PREPARED_FAILED}</CalmRegion>}
    </Pane>
  );
}

export function GlassCannotFind() {
  const back = useBackToBoard();
  return (
    <Pane as="section" className="kb-glass-unavailable-panel">
      <PageHead
        inset
        bare
        title="There's nothing here"
        lead="Nothing on this address can be shown: it may never have existed, or it has gone."
        actions={<GlassButton kind="primary" onClick={back}>Back to the board</GlassButton>}
      />
    </Pane>
  );
}
