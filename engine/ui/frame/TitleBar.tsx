/**
 * The title bar (docs/plans/2026-12-10-window-titlebar-design.md, sections 2, 3, 4, 9 and 12): Windows 98's caption row,
 * drawn from props alone, so the frame and plan 2's windows draw the same component. At the left the document's own icon
 * (read once, on mount, from `link[rel~="icon"]`), then the title in an `aria-hidden` span (the browser's tab and a screen
 * reader already say it), then the caption buttons: Minimize (drawn, and `aria-disabled` while there is no `onMinimize`),
 * Maximize or Restore (always drawn, and `aria-disabled` while `canMaximize` is false, as Minimize is) and Close (not drawn
 * without `onClose`). The three buttons touch. A double click on the bar outside the buttons does what Maximize does, when
 * it is usable.
 *
 * The buttons are one `role="group"` named Window with one tab stop, moved by Left, Right, Home and End over the buttons
 * that are not disabled, as Toolbar.tsx's group is.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import './titlebar.css';

export type TitleBarProps = {
  title: string;
  /** False while this window is not the one in front: the bar draws in Windows' inactive gray. */
  active: boolean;
  onMaximize?: () => void;
  /** True while the window is maximized: the Maximize button becomes Restore. */
  maximized?: boolean;
  canMaximize?: boolean;
  onClose?: () => void;
  onMinimize?: () => void;
};

const svg = (children: ReactNode) => <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">{children}</svg>;

/* Black glyphs on a 16-unit grid: a bar on the floor, one box, two outlined windows (the back one showing above and right of the front), a cross. */
const GLYPH = {
  minimize: svg(<path d="M4 11h6v2H4z" fill="currentColor" />),
  maximize: svg(<path d="M3 2h10v10H3zm1 2v7h8V4z" fill="currentColor" fillRule="evenodd" />),
  restore: svg(<path d="M5 1h8v7h-2V7h1V3H6v2H5zM2 5h8v7H2zm1 2v4h6V7z" fill="currentColor" fillRule="evenodd" />),
  close: svg(<path d="M3 3h2l3 3 3-3h2v1l-3 3 3 3v1h-2L8 8l-3 3H3v-1l3-3-3-3z" fill="currentColor" />),
};

const usable = (b: HTMLButtonElement) => b.getAttribute('aria-disabled') !== 'true' && !b.disabled;

/* The site's icon as the document gives it: read once, on mount. */
function useFavicon(): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    setHref(document.querySelector<HTMLLinkElement>('link[rel~="icon"]')?.getAttribute('href') ?? null);
  }, []);
  return href;
}

export function TitleBar({ title, active, onMaximize, maximized = false, canMaximize = false, onClose, onMinimize }: TitleBarProps) {
  const icon = useFavicon();
  const group = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const buttons = useCallback(() => Array.from(group.current?.querySelectorAll<HTMLButtonElement>('button') ?? []), []);
  /* The one tab stop is the remembered button, or the first usable one while it cannot take focus. */
  useLayoutEffect(() => {
    const all = buttons();
    const found = all[at] && usable(all[at]!) ? at : all.findIndex(usable);
    const stop = found < 0 ? 0 : found;
    all.forEach((b, i) => { b.tabIndex = i === stop ? 0 : -1; });
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = buttons().filter(usable);
    const here = list.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === 'ArrowRight') next = (here + 1) % list.length;
    else if (e.key === 'ArrowLeft') next = (here - 1 + list.length) % list.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    if (next < 0 || list.length === 0) return;
    e.preventDefault();
    list[next]!.focus();
  };

  const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (canMaximize && !(e.target as Element).closest('button')) onMaximize?.();
  };

  return (
    <div className="kb-titlebar" data-kb-active={active ? 'true' : 'false'} onDoubleClick={onDoubleClick}>
      {icon !== null && <img className="kb-titlebar-icon" src={icon} alt="" width={16} height={16} />}
      <span className="kb-titlebar-title" aria-hidden="true">{title}</span>
      <div className="kb-titlebar-buttons" role="group" aria-label="Window" ref={group} onKeyDown={onKeyDown}
        onFocus={(e) => { const i = buttons().indexOf(e.target as unknown as HTMLButtonElement); if (i >= 0) setAt(i); }}>
        <button className="kb-titlebar-btn" type="button" aria-label="Minimize" aria-disabled={onMinimize ? undefined : 'true'} onClick={() => onMinimize?.()}>
          {GLYPH.minimize}
        </button>
        <button className="kb-titlebar-btn" type="button" aria-label={maximized ? 'Restore' : 'Maximize'} aria-disabled={canMaximize ? undefined : 'true'}
          onClick={() => { if (canMaximize) onMaximize?.(); }}>
          {maximized ? GLYPH.restore : GLYPH.maximize}
        </button>
        {onClose && (
          <button className="kb-titlebar-btn kb-titlebar-close" type="button" aria-label="Close" onClick={onClose}>
            {GLYPH.close}
          </button>
        )}
      </div>
    </div>
  );
}
