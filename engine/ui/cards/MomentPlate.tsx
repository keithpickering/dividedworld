/**
 * The plate a moment wears (docs/plans/2026-12-19-moment-plate-design.md, sections 2.1 and 2.2): a one-line caption on the glass's ground that names the moment ("As it landed",
 * "As it was spun", "The present"), says when it is, and holds the way out: Reset where the moment can be run again, and the way back. It is drawn in the glass's own voice and says plainly
 * what it is; the moment's ink is only its edge. Where `keep` is set the page is what scrolls, so the plate scrolls the page by its own height as it comes and goes, and by the difference as
 * it grows or shrinks, so the post under the reader's eye stays where it is.
 *
 * Chromium's scroll anchoring would move the page as well: where the viewport's top is inside the row, the plate's arrival pushes the row down and the browser scrolls to hold the anchor, and
 * the plate's own correction stacks on that (issue #2048, F1), so the row moves by the plate's height. So a keeping plate switches `overflow-anchor` off on the page's scroller from before it
 * first reads its height until it is gone. The count is module-level, so two plates do not fight over the value, and the scroller's own value comes back two animation frames after the last
 * plate is gone: the plate's removal is laid out in the frame after the first, and restoring earlier would let the browser anchor that removal.
 */
import { useLayoutEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { when } from '../thread/lines.tsx';
import './moment-plate.css';

const NBSP = '\u00a0';

/** The keeping plates mounted, the scroller's own `overflow-anchor` while they hold it off (null when they do not), and which release's restore is the latest. */
let holding = 0;
let anchorWas: string | null = null;
let release = 0;
const scroller = (): HTMLElement => (document.scrollingElement as HTMLElement | null) ?? document.documentElement;

function holdAnchor(): void {
  const el = scroller();
  if (holding++ === 0) {
    anchorWas ??= el.style.overflowAnchor;
    el.style.overflowAnchor = 'none';
  }
}

function releaseAnchor(): void {
  holding -= 1;
  if (holding > 0) return;
  const mine = ++release;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (mine !== release || holding > 0 || anchorWas === null) return;
    scroller().style.overflowAnchor = anchorWas;
    anchorWas = null;
  }));
}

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
    holdAnchor();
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
      releaseAnchor();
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
