/**
 * A row or a column of tabs (the glass look plan, Task 7; the glass language design, sections 8 and 9): the one part every screen's tab
 * row is drawn with, as links where an item has `to` and buttons where it has not.
 *
 * `as="tablist"` is a WAI-ARIA tab list: its items are `role="tab"` with `aria-selected`, one tab stop (a roving tabindex, on the current
 * item, or the first where none is current), and the arrow keys along the row's direction (Left and Right across, Up and Down down), Home and
 * End, wrapping, selecting as they move (automatic activation) and moving focus with the selection. A key that selects calls `onSelect(id)`;
 * where the caller gave none and the item has `to`, it goes to `to`, replacing the history entry as a tab change does, so a row of
 * links is a tablist by itself. A modified key is the browser's. The caller draws the panel (`role="tabpanel"`) and, to tie it to the row,
 * gives the row an `id`: each tab then carries `tabsTabId(id, item.id)` and `aria-controls` of `tabsPanelId(id)`.
 *
 * `as="nav"` is a navigation landmark of links, the current one `aria-current="page"`; no key is the row's and every link is a tab stop, as on
 * any list of links.
 *
 * A tab is the `control` pane's face, skewed, its label upright (tabs.css); the current one takes the neon text color and a bar, never a
 * fill, and any tab is lit by the lit state parts.css draws on `.kb-glass-lit` (the light writes its place, light.ts reads `.kb-glass-tab`).
 * A link tab waits as a button does: its label gives way to the spinner at its own width while the load it started is out.
 * On the phone layout a row that does not fit scrolls sideways with the current tab in view, fading at the edge where more wait.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { motionReduced } from '../appearance.ts';
import { Link, useNavigate } from '../router.tsx';
import { usePendingControl } from './claims.tsx';
import { Spinner } from './Spinner.tsx';
import './tabs.css';

/** One tab: its id, its words, and where it goes if it is a link. */
export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly to?: string;
}

export interface TabsProps {
  readonly as: 'tablist' | 'nav';
  /** The row's accessible name. */
  readonly label: string;
  /** `across` (default) is a row with its bar on each tab's lower edge; `down` is a column with the bar on the left edge. */
  readonly direction?: 'across' | 'down';
  readonly items: readonly TabItem[];
  /** The id of the current item, or null where none is. */
  readonly current: string | null;
  /** A tab was pressed, or a key chose it (a tab list's keys). */
  readonly onSelect?: (id: string) => void;
  /** The base of a tab list's tab and panel ids. */
  readonly id?: string;
  readonly className?: string;
}

/** The ids a tab list's tabs and its panel carry, from the `id` the caller gave the row. */
export const tabsTabId = (id: string, key: string) => `${id}-tab-${key}`;
export const tabsPanelId = (id: string) => `${id}-panel`;

type Fade = 'none' | 'start' | 'end' | 'both';

function Tab({ item, role, current, rove, base, onSelect, onKeyDown }: {
  readonly item: TabItem;
  readonly role: 'tab' | undefined;
  readonly current: boolean;
  readonly rove: boolean;
  readonly base: string | undefined;
  readonly onSelect: ((id: string) => void) | undefined;
  readonly onKeyDown: ((e: KeyboardEvent<HTMLElement>, id: string) => void) | undefined;
}) {
  const link = item.to !== undefined;
  const { source, pending } = usePendingControl(link);
  const marks = {
    className: 'kb-glass-tab kb-glass-lit kb-glass-skew',
    'data-kb-tab': item.id,
    ...(role === 'tab'
      ? { role, 'aria-selected': current, tabIndex: rove ? 0 : -1, ...(base !== undefined ? { id: tabsTabId(base, item.id), 'aria-controls': tabsPanelId(base) } : {}) }
      : { 'aria-current': current ? ('page' as const) : undefined }),
    ...(pending ? { 'aria-busy': true as const, 'data-kb-pending': '' } : {}),
    ...(onKeyDown ? { onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, item.id) } : {}),
  };
  const face = <span className="kb-glass-upright"><span className="kb-glass-label">{item.label}</span><Spinner /></span>;
  if (item.to !== undefined) {
    const press = (e: MouseEvent<HTMLAnchorElement>) => {
      if (pending) { e.preventDefault(); return; }
      onSelect?.(item.id);
    };
    return <Link {...marks} to={item.to} source={source} replace={role === 'tab' ? true : undefined} onClick={press}>{face}</Link>;
  }
  return <button type="button" {...marks} onClick={() => onSelect?.(item.id)}>{face}</button>;
}

export function Tabs({ as, label, direction = 'across', items, current, onSelect, id, className }: TabsProps) {
  const row = useRef<HTMLDivElement & HTMLElement>(null);
  const navigate = useNavigate();
  const tablist = as === 'tablist';
  const [fade, setFade] = useState<Fade>('none');
  const rovingAt = items.some((i) => i.id === current) ? current : items[0]?.id;

  const select = (to: number) => {
    const item = items[to];
    if (!item) return;
    if (onSelect) onSelect(item.id);
    else if (item.to !== undefined) navigate(item.to, { replace: true });
    [...(row.current?.querySelectorAll<HTMLElement>('[data-kb-tab]') ?? [])].find((el) => el.dataset['kbTab'] === item.id)?.focus();
  };
  const keys = (e: KeyboardEvent<HTMLElement>, itemId: string) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || items.length === 0) return;
    const at = Math.max(0, items.findIndex((i) => i.id === itemId));
    const [back, forward] = direction === 'down' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    const to = e.key === forward ? (at + 1) % items.length : e.key === back ? (at + items.length - 1) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    select(to);
  };

  /* Where the row does not fit, it scrolls sideways (the phone's: tabs.css) and fades at the edge where more wait. */
  const read = useCallback(() => {
    const el = row.current;
    if (!el || direction !== 'across') return;
    const more = el.scrollWidth > el.clientWidth + 1;
    const before = more && el.scrollLeft > 1;
    const after = more && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    const next: Fade = before && after ? 'both' : before ? 'start' : after ? 'end' : 'none';
    setFade((was) => (was === next ? was : next));
  }, [direction]);
  useEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    read();
    el.addEventListener('scroll', read, { passive: true });
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    watch?.observe(el);
    return () => { el.removeEventListener('scroll', read); watch?.disconnect(); };
  }, [read, items.length]);
  /* The current tab is in view where the row scrolls: at once under reduced motion. */
  useLayoutEffect(() => {
    const el = row.current;
    if (!el || direction !== 'across' || el.scrollWidth <= el.clientWidth + 1) return;
    [...el.querySelectorAll<HTMLElement>('[data-kb-tab]')]
      .find((t) => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-current') === 'page')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest', behavior: motionReduced() ? 'auto' : 'smooth' });
  }, [current, direction, items.length]);

  const drawn = items.map((item) => (
    <Tab key={item.id} item={item} role={tablist ? 'tab' : undefined} current={item.id === current} rove={item.id === rovingAt} base={id} onSelect={onSelect} onKeyDown={tablist ? keys : undefined} />
  ));
  const cls = `kb-tabs${className ? ` ${className}` : ''}`;
  return tablist
    ? <div ref={row} role="tablist" aria-label={label} aria-orientation={direction === 'down' ? 'vertical' : 'horizontal'} className={cls} data-kb-direction={direction} data-kb-fade={fade}>{drawn}</div>
    : <nav ref={row} aria-label={label} className={cls} data-kb-direction={direction} data-kb-fade={fade}>{drawn}</nav>;
}
