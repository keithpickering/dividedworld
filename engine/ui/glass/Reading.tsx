/**
 * A part of a screen that reads by itself (docs/plans/2026-12-30-glass-loading-design.md, section 2.6): the meter stands in the middle of a
 * space held at about the height the words will take, their name is said to a screen reader alone, and a failed read puts the screen's own
 * sentence and Try again in that space. It is not behind the plan's flag: the wait shows at WAIT_SHOW_MS wherever it runs.
 *
 * `busy` means there is nothing yet to show, so a re-read of what is on show is not passed to it; `failed` wins over the children, and a
 * caller that reads again clears it. Try again is then the one meter, the same button with the same focus, and where the read lands while it
 * has focus the part takes it, so a keyboard is not sent back to the top of the page. At rest the part is a plain block round its children:
 * a parent that spaces them itself (a flex column with a gap) hands that spacing to `.kb-reading` (wardrobe.css).
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useShown } from '../wait.ts';
import { GlassButton } from './Button.tsx';
import { waitAttrs } from './press.tsx';
import { RefusalLine } from './RefusalLine.tsx';
import { Spinner } from './Spinner.tsx';
import './wait.css';

export function Reading({ what, busy, failed, onRetry, lines = 3, children }: {
  /** What is read, as it falls in a sentence: "the trophies". */
  readonly what: string;
  readonly busy: boolean;
  /** The screen's own sentence when the read failed, else null. */
  readonly failed: string | null;
  readonly onRetry?: () => void;
  /** About how many lines the words will take, which the space is held at. Default 3. */
  readonly lines?: number;
  readonly children?: ReactNode;
}): ReactNode {
  const shown = useShown(busy);
  /* Whether Try again was offered and its read is still out: the button stays as that wait's meter. */
  const [retrying, setRetrying] = useState(false);
  const offered = failed !== null && onRetry !== undefined;
  const again = offered || (retrying && busy && failed === null);
  if (again !== retrying) setRetrying(again);
  const part = useRef<HTMLDivElement>(null);
  /* Set by the button as it goes with focus on it, and read once the commit has drawn what took its place. */
  const handOn = useRef(false);
  useLayoutEffect(() => {
    if (!handOn.current) return;
    handOn.current = false;
    part.current?.focus({ preventScroll: true });
  });
  return (
    <div ref={part} className="kb-reading" tabIndex={-1} {...waitAttrs(busy)} data-kb-held={busy || failed !== null ? '' : undefined} style={{ '--kb-reading-lines': lines } as CSSProperties}>
      {failed !== null && <RefusalLine className="kb-notice" data-kb-tone="refusal">{failed}</RefusalLine>}
      {again && <TryAgain busy={busy} onRetry={onRetry} handOn={handOn} />}
      {busy && !again && shown && <div className="kb-reading-meter"><Spinner /></div>}
      {!busy && failed === null && children}
      <div role="status" className="kb-visually-hidden">{shown ? `Loading ${what}.` : ''}</div>
    </div>
  );
}

/** A component of its own for its cleanup, which React runs while the button is still in the document: the last point that can tell it had focus. */
function TryAgain({ busy, onRetry, handOn }: { readonly busy: boolean; readonly onRetry: (() => void) | undefined; readonly handOn: { current: boolean } }): ReactNode {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = button.current;
    return () => { if (el !== null && el === el.ownerDocument.activeElement) handOn.current = true; };
  }, [handOn]);
  return <GlassButton ref={button} busy={busy} onClick={() => onRetry?.()}>Try again</GlassButton>;
}
