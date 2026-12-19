/**
 * The plate a moment wears (docs/plans/2026-12-19-moment-plate-design.md, sections 2.1 and 2.2): a one-line caption on the glass's ground that names the moment ("As it landed",
 * "As it was spun", "The present"), says when it is, and holds the way out: Reset where the moment can be run again, and the way back. It is drawn in the glass's own voice and says plainly
 * what it is; the moment's ink is only its edge. Where `keep` is set the page is what scrolls, so the plate scrolls the page by its own height as it comes and goes, and by the difference as
 * it grows or shrinks, so the post under the reader's eye stays where it is.
 */
import { useLayoutEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { when } from '../thread/lines.tsx';
import './moment-plate.css';

const NBSP = '\u00a0';

export function MomentPlate({ label, at, status = null, reset, back, backLabel = 'Back to now', note = false, run = 0, ink, keep = false }: {
  /** "As it landed", "As it was spun" or "The present". */
  readonly label: string;
  /** The moment's time, ISO; left out where it is not known or the frame names none. */
  readonly at?: string | undefined;
  /** Said after the label where the moment is not read: "Loading the moment…", "The moment did not load." */
  readonly status?: string | null;
  readonly reset?: (() => void) | undefined;
  /** Given the pressed button, so the caller can keep focus. */
  readonly back?: ((from: HTMLElement) => void) | undefined;
  /** Default "Back to now". */
  readonly backLabel?: string;
  /** Whether it says "Nothing you do here is saved." Default false. */
  readonly note?: boolean;
  /** How many times the moment has been reset while shown. Default 0. */
  readonly run?: number;
  /** The play's ink, set as `--kb-moment-ink` on the plate. */
  readonly ink?: string | undefined;
  /** Scroll the page by the plate's height as it comes and goes. Default false. */
  readonly keep?: boolean;
}): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!keep || !el) return undefined;
    /* The height the page has been scrolled for. */
    let kept = 0;
    const follow = () => {
      const h = el.offsetHeight;
      if (h !== kept) {
        window.scrollBy({ top: h - kept, behavior: 'instant' });
        kept = h;
      }
    };
    follow();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(follow) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      if (kept > 0) window.scrollBy({ top: -kept, behavior: 'instant' });
    };
  }, [keep]);

  /* The same words twice in a row are not read again, so an even run ends in one no-break space: the text changes, and says the same. */
  const said = run <= 0 ? '' : run % 2 === 1 ? 'As it landed again.' : `As it landed again.${NBSP}`;
  const style = ink === undefined ? undefined : ({ '--kb-moment-ink': ink } as CSSProperties);

  return (
    <div ref={root} className="kb-moment-plate" role="group" aria-label={at === undefined ? label : `${label}, ${when(at)}`} style={style}>
      <span className="kb-moment-plate-label">{label}</span>
      {at === undefined ? null : <time className="kb-moment-plate-time" dateTime={at}>{when(at)}</time>}
      {status === null ? null : <span className="kb-moment-plate-status">{status}</span>}
      {reset === undefined ? null : (
        <button ref={resetButton} type="button" className="kb-moment-plate-link" onClick={() => { resetButton.current?.focus(); reset(); }}>Reset</button>
      )}
      {back === undefined ? null : <button type="button" className="kb-moment-plate-link" onClick={(e) => back(e.currentTarget)}>{backLabel}</button>}
      {note ? <p className="kb-moment-plate-note">Nothing you do here is saved.</p> : null}
      <span role="status" className="kb-visually-hidden">{said}</span>
    </div>
  );
}
