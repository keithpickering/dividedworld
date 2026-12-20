/**
 * The toolbar's Address (browser-toolbar design, section 3): a form holding the page icon, an input showing the page's
 * full address, and the ▾ that lists the last ten pages opened on this device.
 *
 * The field selects its address on focus, is not overwritten by a navigation while it has focus, and shows the page's
 * address again on blur. A submit opens what was typed only if it is on this origin: the value is parsed with
 * `new URL(value, origin)` and its origin compared, so `//evil.example/x`, `https://other.example/` and `javascript:`
 * or `data:` addresses (whose origin is not this one) are never followed; the page's address is put back and `onRefuse`
 * gets the host for the status pane. Only the parsed path and query are handed to the router, and nothing typed is ever
 * written as HTML.
 *
 * The ▾ follows the ARIA listbox popup pattern: a button (`aria-haspopup="listbox"`, `aria-expanded`, `aria-controls`)
 * opens a `role="listbox"` that takes focus and names its current option with `aria-activedescendant`, so one tab stop
 * holds the list and the options need not each be focusable. Up and Down move, Home and End jump, Enter opens the
 * option, Esc closes and returns focus to the button, and a press outside closes it. The ▾ is a real button, so the
 * list is reachable by keyboard without the field (Down on the button opens it too).
 */
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from '../router.tsx';
import { readRecent, safeStorage } from './recent.ts';

const originOf = () => {
  const { protocol = '', host = '' } = globalThis.location ?? {};
  return `${protocol}//${host}`;
};

/** The path and query of a typed value if it is on this origin, else null. */
export function onThisHost(value: string): string | null {
  const origin = originOf();
  let url: URL;
  try { url = new URL(value.trim(), origin); } catch { return null; }
  /* A path such as `/.//host/a` parses onto this origin but leaves `//host/a`, which reads as another origin later. */
  if (url.origin !== origin || url.pathname.startsWith('//') || url.pathname.includes('\\')) return null;
  return `${url.pathname}${url.search}`;
}

/* The ▼: a solid triangle, Windows Classic's 7 by 4 combo-box arrow, drawn so it is one size on every device, where a
 * character's size is the font's. The first-load splash draws the same (splash/markup.ts). */
const DROP = <svg className="kb-tb-drop-arrow" viewBox="0 0 7 4" aria-hidden="true" focusable="false"><path d="M0 0h7L3.5 4z" fill="currentColor" /></svg>;

export function AddressField({ icon, dropIcon, onRefuse }: {
  readonly icon?: ReactNode;
  readonly dropIcon?: ReactNode;
  readonly onRefuse: (host: string) => void;
}) {
  const { path, query } = useLocation();
  const navigate = useNavigate();
  const q = String(query);
  const page = `${originOf()}${path}${q ? `?${q}` : ''}`;
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLFormElement>(null);
  const drop = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const byChoice = useRef(false);
  const id = useId();

  const show = (at: boolean) => {
    if (at) { setRecent(readRecent(safeStorage())); setActive(0); }
    setOpen(at);
  };
  useEffect(() => { if (open) list.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const to = onThisHost(typed ?? page);
    setTyped(null);
    if (to === null) { onRefuse(globalThis.location?.host ?? ''); return; }
    navigate(to);
  };
  /* The focus a choice gives is not the reader's typing: it must not pin the old address, or the opened page's would never show. */
  /* Choosing unmounts the focused list, so focus goes to the Address, where the opened page's address now shows. */
  const choose = (to: string) => { setOpen(false); byChoice.current = true; field.current?.focus(); byChoice.current = false; navigate(to); };

  const onListKey = (e: KeyboardEvent) => {
    const last = recent.length - 1;
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); drop.current?.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, last)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(Math.max(last, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); const to = recent[active]; if (to !== undefined) choose(to); }
    else if (e.key === 'Tab') setOpen(false); // Tab moves on naturally from the list's place after the ▾
  };

  return (
    <form ref={root} id="kb-tb-address-form" className="kb-tb-addr kb-tb-well" onSubmit={submit}>
      {icon}
      <input
        ref={field} id="kb-tb-url" aria-label="Address" spellCheck={false} autoComplete="off"
        value={typed ?? page}
        onFocus={(e) => { if (!byChoice.current) setTyped((t) => t ?? page); e.currentTarget.select(); }}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={() => setTyped(null)}
      />
      <button
        ref={drop} className="kb-tb-drop" type="button" aria-label="Recent pages" aria-haspopup="listbox"
        aria-expanded={open} aria-controls={`${id}-list`}
        onClick={() => show(!open)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); show(true); } }}
      ><span aria-hidden="true">{dropIcon ?? DROP}</span></button>
      {open ? (
        <ul ref={list} id={`${id}-list`} className="kb-tb-recent" role="listbox" aria-label="Recent pages" tabIndex={-1}
          aria-activedescendant={recent.length > 0 ? `${id}-o${active}` : undefined} onKeyDown={onListKey}>
          {recent.length === 0 ? (
            <li className="kb-tb-recent-empty" role="option" aria-disabled="true" aria-selected="false">No pages yet</li>
          ) : recent.map((p, i) => (
            <li key={p} id={`${id}-o${i}`} role="option" aria-selected={i === active} className="kb-tb-recent-opt"
              onPointerEnter={() => setActive(i)} onClick={() => choose(p)}>{originOf()}{p}</li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
