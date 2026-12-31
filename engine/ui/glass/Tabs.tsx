/**
 * A row or a column of tabs (the glass look plan, Task 7; the glass language design, sections 8 and 9): the one part every screen's tab
 * row is drawn with, as links where an item has `to` and buttons where it has not.
 *
 * `as="tablist"` is a WAI-ARIA tab list: its items are `role="tab"` with `aria-selected`, one tab stop (a roving tabindex, on the current
 * item, or the first where none is current), and the arrow keys along the row's direction (Left and Right across, Up and Down down), Home and
 * End, wrapping, selecting as they move (automatic activation) and moving focus with the selection. A key that selects calls `onSelect(id)`;
 * where the item has `to`, it also goes to `to`, replacing the history entry as a tab change does, so a row of links is a tablist by itself and a
 * key does what a press of the same tab does: it calls `onSelect` and navigates, and the tab it chose waits as a pressed one does (the load a
 * later key begins takes the earlier one's place, so a run of arrow presses leaves one load out). Across, the left and right keys follow the row's
 * own direction: in a right-to-left row Left is forward. A modified key is the browser's. The caller draws the panel (`role="tabpanel"`) and, to tie it to the row,
 * gives the row an `id`: each tab then carries `tabsTabId(id, item.id)` and `aria-controls` of `tabsPanelId(id)`.
 *
 * `as="nav"` is a navigation landmark of links, the current one `aria-current` of the row's `mark` (`page`, the default, or `location` for a link to a
 * section of the page); no key is the row's and every link is a tab stop, as on any list of links.
 *
 * `as="toggles"` is a group of buttons, each with `aria-pressed` (the current one `true`), drawn as every current tab is: the neon text color and a bar. Each is
 * a tab stop and no key is the row's, so the keys are the browser's: it is what a filter of characters is. Its items are buttons, whatever `to` they carry.
 * With `list` the buttons are a list's items (a `ul` of `li` inside the group, which keeps its name): a group whose items a reader counts and moves through as a list, as the wardrobe's Worn now is (the owner's answer on #1554, 2026-12-11). A nav takes it too, its links a list's items, as Settings' rail is (the owner's answer on #1594, 2026-12-11); a tab list does not.
 *
 * An item may be `disabled`, in every form: it says `aria-disabled="true"`, takes no lit state, and a press on it selects nothing. What it does to the tab order: in a tab list the row keeps its one tab stop, on the current tab (even if that is the disabled one, which aria-disabled allows), else on the first tab that is not disabled, else on the first, and the arrow keys, Home and End step over a disabled tab; a toggle that is disabled is no tab stop; a nav link that is disabled has no `href` (and says `role="link"` with `aria-disabled`, so it is read as a link that is disabled), and is no tab stop. `compact` narrows the row's tabs so that two fit a narrow panel.
 *
 * A tab is the `control` pane's face, skewed, its label upright (tabs.css); the current one takes the neon text color and a bar, never a
 * fill. The bar is an element of its own in the tab (`kb-glass-tab-bar`, in the tab's own ink), not a shadow: a shadow is dropped by forced
 * colors and cleared by the lit state, and the current tab, which the row's tab stop lands on first, must keep its mark under focus. Any tab is lit by the lit state parts.css draws on `.kb-glass-lit` (the light writes its place, light.ts reads `.kb-glass-tab`).
 * A link tab carries `data-kb-cue`: it sounds its own note, so the page's link tap (Page.tsx) leaves it alone.
 * A link tab is busy from the press. Its words stay, and once the wait has lasted a moment the wait's line is along its foot (WaitLine.tsx).
 * While the glass-loading flag is dark it waits as a button does: its label gives way to the spinner at its own width.
 * On the phone layout a row that does not fit scrolls sideways with the current tab in view, clear of the fade at the edge where more wait. The
 * row alone scrolls: never the page, which a scroll into view would move to the row's height as well.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { motionReduced } from '../appearance.ts';
import { Link, useNavigate } from '../router.tsx';
import { useShown, waitsLit } from '../wait.ts';
import { usePendingControl } from './claims.tsx';
import { plainClick } from './keys.ts';
import { Spinner } from './Spinner.tsx';
import { useCue } from './useCue.ts';
import { WaitLine } from './WaitLine.tsx';
import './tabs.css';

/** One tab: its id, its words, and where it goes if it is a link. */
export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly to?: string;
  /** Not choosable now (Present For You's wardrobe tab while the wardrobe is read or empty): `aria-disabled`, not lit, a press selects nothing; a tab list's keys step over it, a toggle is no tab stop, a nav link has no `href` (the comment on `Tabs` says it all). */
  readonly disabled?: boolean;
}

export interface TabsProps {
  readonly as: 'tablist' | 'nav' | 'toggles';
  /** The row's accessible name. */
  readonly label: string;
  /** `across` (default) is a row with its bar on each tab's lower edge; `down` is a column with the bar on the left edge. A `down` row that a stylesheet lays across on the phone (Settings' sections) scrolls, fades and keeps its current tab in view as a row across does: the row's computed flex direction says it is one. */
  readonly direction?: 'across' | 'down';
  readonly items: readonly TabItem[];
  /** The id of the current item, or null where none is. */
  readonly current: string | null;
  /** A tab was pressed, or a key chose it (a tab list's keys). */
  readonly onSelect?: (id: string) => void;
  /** `as="toggles"` or `as="nav"`: the buttons or links are the items of a list (`ul` and `li`) inside the group or the nav. A tab list has none. */
  readonly list?: boolean;
  /** A nav's current link says it is `page` (default) or a `location`, a section of the page. */
  readonly mark?: 'page' | 'location';
  /** The base of a tab list's tab and panel ids. */
  readonly id?: string;
  readonly className?: string;
  /** A narrow row: the tabs share the row's width and take less padding and tracking, so two fit a narrow panel (the play form's). */
  readonly compact?: boolean;
}

/** The ids a tab list's tabs and its panel carry, from the `id` the caller gave the row. */
export const tabsTabId = (id: string, key: string) => `${id}-tab-${key}`;
export const tabsPanelId = (id: string) => `${id}-panel`;

type Fade = 'none' | 'start' | 'end' | 'both';

/** How wide the edge fade is where the stylesheet gives none (tabs.css names it once, `--kb-tabs-fade`). */
const FADE_PX = 40;

function Tab({ item, index, form, mark, current, rove, base, onSelect, onKeyDown, activators }: {
  readonly item: TabItem;
  /** Its place in the row, the step of its note. */
  readonly index: number;
  readonly form: 'tablist' | 'nav' | 'toggles';
  readonly mark: 'page' | 'location';
  readonly current: boolean;
  readonly rove: boolean;
  readonly base: string | undefined;
  readonly onSelect: ((id: string) => void) | undefined;
  readonly onKeyDown: ((e: KeyboardEvent<HTMLElement>, id: string) => void) | undefined;
  readonly activators: { readonly current: Map<string, () => void> };
}) {
  /* A tab list's tabs are `role="tab"`; a nav's links and a toggle group's buttons have no role of their own. */
  const tab = form === 'tablist';
  const to = form === 'toggles' ? undefined : item.to;
  const link = to !== undefined;
  const navigate = useNavigate();
  const { source, pending } = usePendingControl(link);
  const lit = waitsLit();
  const shown = useShown(lit && pending);
  /* Its note: a tab's step is its place in the row; a toggle says the state the press gives. A disabled tab sounds nothing. */
  const play = useCue();
  const sound = () => {
    if (item.disabled) return;
    if (form === 'toggles') play(current ? 'toggle.off' : 'toggle.on'); else play('tab.minor', { step: index });
  };
  /* What choosing this tab does, whoever chose it: a key (Tabs) and a press (below) both tell the caller, and a link tab's load waits as a pressed one does. */
  useLayoutEffect(() => {
    /* Only a tab list's keys choose a tab; a nav and a toggle group have none, so they register nothing. */
    if (!tab) return undefined;
    activators.current.set(item.id, () => {
      if (pending || item.disabled) return;
      sound();
      onSelect?.(item.id);
      if (to !== undefined) navigate(to, { replace: true, source });
    });
    return () => { activators.current.delete(item.id); };
  });
  const marks = {
    className: item.disabled ? 'kb-glass-tab kb-glass-skew' : 'kb-glass-tab kb-glass-lit kb-glass-skew',
    ...(item.disabled ? { 'aria-disabled': true as const } : {}),
    'data-kb-tab': item.id,
    ...(tab
      ? { role: 'tab' as const, 'aria-selected': current, tabIndex: rove ? 0 : -1, ...(base !== undefined ? { id: tabsTabId(base, item.id), ...(current ? { 'aria-controls': tabsPanelId(base) } : {}) } : {}) }
      : form === 'toggles' ? { 'aria-pressed': current, ...(item.disabled ? { tabIndex: -1 } : {}) }
      : { 'aria-current': current ? mark : undefined }),
    ...(pending ? { 'aria-busy': true as const, 'data-kb-pending': '' } : {}),
    ...(onKeyDown ? { onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, item.id) } : {}),
  };
  const face = (
    <>
      <span className="kb-glass-upright"><span className="kb-glass-label">{item.label}</span>{lit ? null : <Spinner />}</span>
      {current ? <span className="kb-glass-tab-bar" aria-hidden="true" /> : null}
      <WaitLine on={shown} />
    </>
  );
  /* Read as a link that is disabled (the APG's pattern); in a tab list it stays a tab and keeps the row's roving stop, in a nav it is no tab stop. */
  if (to !== undefined && item.disabled) return <a {...marks} data-kb-cue="" {...(tab ? {} : { role: 'link' as const, tabIndex: -1 })}>{face}</a>;
  if (to !== undefined) {
    const press = (e: MouseEvent<HTMLAnchorElement>) => {
      if (pending) { e.preventDefault(); return; }
      if (plainClick(e)) sound();
      onSelect?.(item.id);
    };
    return <Link {...marks} data-kb-cue="" wait="own" to={to} source={source} replace={tab ? true : undefined} onClick={press}>{face}</Link>;
  }
  return <button type="button" {...marks} onClick={() => { if (!item.disabled) { sound(); onSelect?.(item.id); } }}>{face}</button>;
}

export function Tabs({ as, label, direction = 'across', items, current, onSelect, mark = 'page', list = false, id, className, compact = false }: TabsProps) {
  const row = useRef<HTMLDivElement & HTMLElement>(null);
  const activators = useRef(new Map<string, () => void>());
  const tablist = as === 'tablist';
  const [fade, setFade] = useState<Fade>('none');
  const rovingAt = items.find((i) => i.id === current)?.id ?? items.find((i) => !i.disabled)?.id ?? items[0]?.id;
  /* What the row is made of, as far as its width goes: a change of words changes the row's scroll width without resizing the row. */
  const made = items.map((i) => `${i.id}\u0000${i.label}`).join('\u0001');

  const select = (to: number) => {
    const item = items[to];
    if (!item) return;
    [...(row.current?.querySelectorAll<HTMLElement>('[data-kb-tab]') ?? [])].find((el) => el.dataset['kbTab'] === item.id)?.focus();
    const activate = activators.current.get(item.id);
    if (activate) activate(); else onSelect?.(item.id);
  };
  const keys = (e: KeyboardEvent<HTMLElement>, itemId: string) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || items.length === 0) return;
    const at = Math.max(0, items.findIndex((i) => i.id === itemId));
    /* Across, the row's own direction says which way is forward; a column runs down whatever the words' direction. */
    const rtl = direction === 'across' && row.current !== null && getComputedStyle(row.current).direction === 'rtl';
    const [back, forward] = direction === 'down' ? ['ArrowUp', 'ArrowDown'] : rtl ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
    /* The next tab that is not disabled, walking `way` from `from` and wrapping; none where every tab is. */
    const step = (from: number, way: 1 | -1) => { for (let n = 1; n <= items.length; n++) { const j = (from + way * n + items.length * n) % items.length; if (!items[j]!.disabled) return j; } return -1; };
    const to = e.key === forward ? step(at, 1) : e.key === back ? step(at, -1) : e.key === 'Home' ? step(items.length - 1, 1) : e.key === 'End' ? step(0, -1) : -1;
    if (to < 0) return;
    e.preventDefault();
    select(to);
  };

  /*
   * Where the row does not fit, it scrolls sideways (the phone's: tabs.css) and fades at the edge where more wait. The current tab is brought in by the
   * row alone (`scrollTo` on it; a scroll into view would move every ancestor, the page included) and kept the fade's width clear of each edge, so
   * it never lies under the fade. A row that already holds it clear is left where it is.
   */
  const wasMore = useRef(false);
  /* A row is laid sideways where it says `across` or where the stylesheet has laid it across (Settings' sections: a column on the desk, a row on the phone); the row's own computed direction says which, so no second prop says it twice. A row the sheet lays reversed is not one (its scroll runs from zero down, which the placing below does not reach); a row whose prop says `across` is taken at its word. */
  const sideways = useCallback((el: HTMLElement) => direction === 'across' || getComputedStyle(el).flexDirection === 'row', [direction]);
  const place = useCallback((behavior: ScrollBehavior) => {
    const el = row.current;
    if (!el || !sideways(el)) return;
    const more = el.scrollWidth > el.clientWidth + 1;
    if (!more) return;
    const tab = [...el.querySelectorAll<HTMLElement>('[data-kb-tab]')].find((t) => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-pressed') === 'true' || t.getAttribute('aria-current') === mark);
    if (!tab) return;
    const margin = parseFloat(getComputedStyle(el).getPropertyValue('--kb-tabs-fade')) || FADE_PX;
    const r = el.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    const delta = t.left < r.left + margin ? t.left - (r.left + margin) : t.right > r.right - margin ? t.right - (r.right - margin) : 0;
    if (delta === 0) return;
    /* A row cannot scroll past its ends (a right-to-left one counts from zero down), so a target there is the end itself. */
    const reach = el.scrollWidth - el.clientWidth;
    const rtl = getComputedStyle(el).direction === 'rtl';
    const left = Math.min(rtl ? 0 : reach, Math.max(rtl ? -reach : 0, el.scrollLeft + delta));
    if (left !== el.scrollLeft) el.scrollTo({ left, behavior });
  }, [sideways, mark]);
  const placed = useRef(false);
  useLayoutEffect(() => {
    /* The first placement is at once, however motion is set; a later one eases unless the player has reduced motion. */
    place(!placed.current || motionReduced() ? 'auto' : 'smooth');
    placed.current = true;
    const el = row.current;
    wasMore.current = el !== null && el.scrollWidth > el.clientWidth + 1;
  }, [place, current, made]);
  const read = useCallback(() => {
    const el = row.current;
    if (!el) return;
    /* A row turned back into a column (the phone turned to the desk) fades nowhere. */
    if (!sideways(el)) { wasMore.current = false; setFade('none'); return; }
    const more = el.scrollWidth > el.clientWidth + 1;
    /* A row that comes to overflow after it was drawn (the phone layout, a font, a wider text size) brings its current tab in as it did on mount. */
    if (more && !wasMore.current) place('auto');
    wasMore.current = more;
    const before = more && el.scrollLeft > 1;
    const after = more && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    const next: Fade = before && after ? 'both' : before ? 'start' : after ? 'end' : 'none';
    setFade((was) => (was === next ? was : next));
  }, [sideways, place]);
  /* The layout attribute on the root is what turns a phone's column into a row (the sheets key on it). The first placement can run before the root has it, and a browser may not call the observer below for the change (the box keeps its size), so the root's attribute is watched too and the row read again when it changes (#1612). */
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return undefined;
    /* The board's scale rewrites the attribute with the same value on every resize frame, and a write is a record whether it changed anything or not: the row is placed only when the value differs from what it was, so a row the reader scrolled by hand is not snapped back to its tab by a resize. */
    const watch = new MutationObserver((records) => {
      const now = document.documentElement.getAttribute('data-kb-layout');
      if (!records.some((r) => r.oldValue !== now)) return;
      place('auto'); read();
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-layout'], attributeOldValue: true });
    return () => watch.disconnect();
  }, [place, read]);
  useEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    el.addEventListener('scroll', read, { passive: true });
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    watch?.observe(el);
    return () => { el.removeEventListener('scroll', read); watch?.disconnect(); };
  }, [read]);
  /* Read again when the tabs' words change, and as any tab changes its own width (a font arriving, a label that translates): the row's own size does not change then, so the current tab is brought in again too, where it has been pushed to an edge. */
  useEffect(() => {
    const el = row.current;
    read();
    if (!el || typeof ResizeObserver !== 'function') return undefined;
    const watch = new ResizeObserver(() => { place('auto'); read(); });
    for (const tab of el.querySelectorAll('[data-kb-tab]')) watch.observe(tab);
    return () => watch.disconnect();
  }, [read, place, made]);

  const drawn = items.map((item, index) => (
    <Tab key={item.id} item={item} index={index} form={as} mark={mark} current={item.id === current} rove={item.id === rovingAt} base={id} onSelect={onSelect} onKeyDown={tablist ? keys : undefined} activators={activators} />
  ));
  const compactMark = compact ? { 'data-kb-compact': '' } : {};
  const cls = `kb-tabs${className ? ` ${className}` : ''}`;
  if (tablist) return <div ref={row} role="tablist" aria-label={label} aria-orientation={direction === 'down' ? 'vertical' : 'horizontal'} className={cls} data-kb-direction={direction} data-kb-fade={fade} {...compactMark}>{drawn}</div>;
  const listed = list ? <ul className="kb-tabs-list">{drawn.map((d) => <li key={d.key}>{d}</li>)}</ul> : drawn;
  return as === 'toggles'
    ? <div ref={row} role="group" aria-label={label} className={cls} data-kb-direction={direction} data-kb-fade={fade} {...compactMark}>{listed}</div>
    : <nav ref={row} aria-label={label} className={cls} data-kb-direction={direction} data-kb-fade={fade} {...compactMark}>{listed}</nav>;
}
