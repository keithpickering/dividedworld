/**
 * The throbber: the corner box of the toolbar (docs/plans/2026-12-06-browser-toolbar-design.md, section 5), a 2003 browser's busy mark.
 * At rest it shows still; while a page opens (`busy`) it turns. The instance may give a strip (`InstanceUi.throbber`: `frames` square
 * frames side by side, frame 0 at rest), which steps round once a second; without one the engine draws its own globe and ring, the ring
 * turned in eight steps. Reduced motion (the device's, and the account's `data-kb-motion`, as the meter's fill) holds frame 0 and
 * brightens it while busy, so the corner still says a page is opening. The box is decoration, hidden from assistive technology: the
 * meter and the status pane say what is happening in words.
 */
import type { CSSProperties } from 'react';
import { useKayfa } from '../context.tsx';
import './throbber.css';

export function Throbber({ busy }: { readonly busy: boolean }) {
  const { throbber } = useKayfa().ui;
  const cls = busy ? 'kb-throbber kb-throbber-busy' : 'kb-throbber';
  return (
    <span className={cls} aria-hidden="true">
      {throbber ? (
        /* Set through the CSSOM by React's style prop, never a style string in markup, which the page's policy refuses. */
        <span
          className="kb-throbber-strip"
          style={{ backgroundImage: `url("${throbber.strip}")`, '--kb-throbber-frames': throbber.frames } as CSSProperties}
        />
      ) : (
        <svg className="kb-throbber-globe" viewBox="0 0 24 24" focusable="false">
          <circle cx="12" cy="12" r="7" fill="#1f5fae" />
          <g className="kb-throbber-meridian">
            <ellipse cx="12" cy="12" rx="3.2" ry="7" fill="none" stroke="#8fd0ff" strokeWidth="1.2" />
          </g>
          <path d="M5 12h14M6.2 8.5h11.6M6.2 15.5h11.6" stroke="#8fd0ff" strokeWidth="1" />
          <g className="kb-throbber-ring">
            <ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="#ffcc33" strokeWidth="1.6" transform="rotate(-25 12 12)" />
            <circle cx="2.6" cy="15.5" r="1.6" fill="#fff" />
          </g>
        </svg>
      )}
    </span>
  );
}
