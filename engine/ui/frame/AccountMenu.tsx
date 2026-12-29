/**
 * The HUD's avatar as a menu button, and its menu: My characters, Settings and Sign out (docs/plans/2026-12-28-account-menu-design.md,
 * sections 2, 4 and 6). With no character there is nothing to choose between masks, so the menu holds Settings and Sign out.
 *
 * The popover is drawn in the "Game HUD" region and not beside its button: the avatar cuts what overflows it, its plate is skewed (which
 * a fixed box inside it would be placed against) and turns inert, and the bar is cut to the glass's shape. It is taken out of the flow, so
 * the HUD's measured height does not change, and placed from the box the avatar draws, in a layout effect, before it is painted.
 *
 * Esc while it is drawn closes it and does nothing else: heard in the document's capture phase and stopped there, so the HUD's own Esc
 * neither puts an armed card back nor opens the glass. A modal open above (the question) keeps its own Esc. A sign-out that fails is told
 * under the menu, and still told, in the same place, if the player closed the menu while it was out.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useSignOut } from '../account/sign-out.tsx';
import { plainClick } from '../glass/keys.ts';
import { GLASS_NAV } from '../glass/nav.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { Spinner } from '../glass/Spinner.tsx';
import { useBoard } from '../glass/useBoard.ts';
import { modalOpen } from '../modal.tsx';
import { Link } from '../router.tsx';

/** The room kept between the popover and the window's edges, and between it and the avatar, in the window's px. */
const EDGE = 8;

export interface AccountMenuProps {
  /** The face the button shows. */
  readonly children: ReactNode;
  /** The button's accessible name: a banned mask's goes on to say until when. */
  readonly name: string;
  /** The load a chosen page starts: its source, which the links name, and whether it is out. */
  readonly wait: { readonly source: string; readonly pending: boolean };
  /** Whether there is a mask to show: without one the button is the blank avatar, and the menu has no My characters. */
  readonly character: boolean;
  /** What My characters carries along (`useOpenMenu`). */
  readonly toCharacters: { readonly state?: unknown };
  /** The open hand is modal, and the plate is inert under it: the menu closes as it opens. */
  readonly handOpen: boolean;
  /** The "Game HUD" region, which the popover is drawn in. */
  readonly region: RefObject<HTMLElement | null>;
}

export function AccountMenu({ children, name, wait, character, toCharacters, handOpen, region }: AccountMenuProps) {
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const { scale } = useBoard();
  const [opened, setOpened] = useState(false);
  /* The item the Tab order holds (a roving tabindex): the one focus was last on. */
  const [at, setAt] = useState(0);
  const { press, busy, refusal, question, asking, clear } = useSignOut({ returnFocusTo: () => button.current });
  const open = opened && !handOpen;
  const drawn = (open || refusal !== null) && !handOpen;
  const pending = wait.pending || busy;

  const items = () => [...(popover.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  const go = (i: number) => {
    const all = items();
    all[(i + all.length) % all.length]?.focus({ preventScroll: true });
  };
  /* Every close takes the refusal down with it: a press that put the menu away has read it. */
  const close = () => { setOpened(false); clear(); };
  const openMenu = () => { clear(); setAt(0); setOpened(true); };

  /* The question and the hand each take over from the menu. */
  useLayoutEffect(() => { if (asking) setOpened(false); }, [asking]);
  useLayoutEffect(() => { if (handOpen) close(); }, [handOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  /*
   * Placed on every draw: its left edge at the avatar's, its foot above the avatar's top, kept inside the window; where it is taller than
   * the room above, it scrolls. The HUD is drawn at the board's scale (`zoom`, frame.css) and a box measured here is the window's, so what
   * is written is divided by that zoom, as Hud.tsx's measure does.
   */
  const place = () => {
    const box = popover.current;
    const section = region.current;
    const from = button.current;
    if (!box || !section || !from) return;
    const zoom = section.currentCSSZoom ?? scale;
    const s = section.getBoundingClientRect();
    const a = from.getBoundingClientRect();
    box.style.maxHeight = `${Math.max(a.top - 2 * EDGE, 0) / zoom}px`;
    const across = box.getBoundingClientRect().width;
    const window_ = document.documentElement.clientWidth || window.innerWidth;
    const left = Math.max(EDGE, Math.min(a.left, window_ - EDGE - across));
    box.style.left = `${(left - s.left) / zoom}px`;
    box.style.bottom = `${(s.bottom - a.top + EDGE) / zoom}px`;
  };
  const latest = useRef(place);
  latest.current = place;
  useLayoutEffect(() => { if (drawn) latest.current(); });
  /* The avatar moves with the window and with the text's size, and the popover's own size with the refusal. */
  useEffect(() => {
    if (!drawn) return undefined;
    const again = () => latest.current();
    window.addEventListener('resize', again);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(again);
    for (const el of [region.current, popover.current]) if (el) watch?.observe(el);
    return () => { window.removeEventListener('resize', again); watch?.disconnect(); };
  }, [drawn, region]);

  /* Every opening starts on the first item, after it is placed (the effect above), without scrolling the page to it. */
  useLayoutEffect(() => { if (open) go(0); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const closing = useRef(close);
  closing.current = close;
  useEffect(() => {
    if (!drawn) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || modalOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      closing.current();
      button.current?.focus({ preventScroll: true });
    };
    /* The button is left to its own click, or the press that closes it would open it again. */
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popover.current?.contains(t) && !button.current?.contains(t)) closing.current();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', away, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', away, true); };
  }, [drawn]);

  /* Tab closes it from the avatar, so the browser's own move goes on from there and not from the region's end, where the popover is. */
  const tab = () => {
    button.current?.focus({ preventScroll: true });
    close();
  };
  const onButtonKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (open) go(0); else openMenu(); }
    else if (e.key === 'Tab' && drawn) close();
  };
  const onMenuKey = (e: ReactKeyboardEvent) => {
    const i = items().indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? -1 : null;
    if (to !== null) { e.preventDefault(); go(to); }
    else if (e.key === 'Tab') tab();
    /* A link takes Enter and not Space; a menu item takes both. */
    else if (e.key === ' ' && e.target instanceof HTMLAnchorElement) { e.preventDefault(); e.target.click(); }
  };

  const item = (i: number) => ({
    role: 'menuitem',
    tabIndex: i === at ? 0 : -1,
    onFocus: () => setAt(i),
    className: 'kb-account-item kb-glass-display-face kb-glass-lit',
  });
  /* A chosen page: focus is left on the avatar, which shows the wait, and not on an item that is gone. */
  const chose = (e: Parameters<typeof plainClick>[0]) => {
    if (plainClick(e)) button.current?.focus({ preventScroll: true });
    close();
  };
  const settings = character ? 1 : 0;

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`kb-hud-avatar${character ? '' : ' kb-hud-avatar--blank'}`}
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={pending || undefined}
        data-kb-pending={pending ? '' : undefined}
        onClick={() => { if (open) close(); else openMenu(); }}
        onKeyDown={onButtonKey}
      >
        {children}
        {pending && <span className="kb-hud-wait"><Spinner /></span>}
      </button>
      {drawn && region.current && createPortal(
        <div ref={popover} className="kb-glass kb-account-pop" data-kb-parked="">
          {open && (
            <div id={menuId} role="menu" aria-label="Account menu" className="kb-account-menu" onKeyDown={onMenuKey}>
              {character && <Link to={GLASS_NAV.characters} {...toCharacters} source={wait.source} onClick={chose} {...item(0)}>My characters</Link>}
              <Link to={GLASS_NAV.settings} source={wait.source} onClick={chose} {...item(settings)}>Settings</Link>
              <button type="button" aria-busy={busy || undefined} onClick={press} {...item(settings + 1)}>
                Sign out
                {busy && <Spinner />}
              </button>
            </div>
          )}
          {refusal !== null && <RefusalLine className="kb-account-refusal">{refusal}</RefusalLine>}
        </div>,
        region.current,
      )}
      {question}
    </>
  );
}
