/**
 * The `@` list's behavior (docs/plans/2026-12-05-mentions-design.md, section 3): the search combobox's core (querying, debounce, dropping a late reply, rows, the
 * active index and the live line's count) over the characters suggest finds, with the query read from the box's text at its caret instead of from an input of its own.
 * It draws nothing; the Editor spreads `boxProps` on the textarea, calls `onKeyDown` first, and draws MentionList from `list`.
 *
 * The list is open only while the caret sits in a run an `@` may start (mention.ts) the writer has not shut. Escape shuts it and keeps the text; it stays shut until the
 * caret leaves that `@`'s run. A reply that lands after the list was shut does not open it (the run decides, not the reply), and a keystroke the list does not own is the box's.
 * Choosing goes through the Editor's `set`, the browser's own insertion, so one Undo takes the choice back.
 *
 * The textarea is a combobox only while the list is open: a plain text box has no business announcing itself as one, and the role would change what every other
 * place a reader meets this box (the quick reply, an edit, a new thread) is called.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import { charactersSource } from '../search/suggest.ts';
import { useComboboxCore, type ComboboxCore, type ComboOption } from '../search/useSearchCombobox.ts';
import { afterChoosing, characterCount, mentionQueryAt } from './mention.ts';

interface Run { readonly start: number; readonly query: string }

export interface MentionListState {
  readonly id: string;
  readonly core: ComboboxCore<ComboOption>;
  /** The caret's offset in the box, where the list is placed. */
  readonly caret: number;
}

export interface MentionBox {
  readonly open: boolean;
  /** The polite line: how many characters match, or that the list could not be loaded; empty before an answer. */
  readonly liveText: string;
  /** Spread on the textarea. */
  readonly boxProps: {
    readonly role?: 'combobox';
    readonly 'aria-autocomplete'?: 'list';
    readonly 'aria-expanded'?: boolean;
    readonly 'aria-controls'?: string;
    readonly 'aria-activedescendant'?: string | undefined;
    readonly onSelect: () => void;
    readonly onKeyUp: () => void;
    readonly onClick: () => void;
    readonly onBlur: () => void;
  };
  /** Called first by the textarea's keydown: true where the list took the key (and prevented its default). */
  onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): boolean;
  readonly list: MentionListState;
}

export function useMention(boxRef: RefObject<HTMLTextAreaElement | null>, value: string, set: (next: string, at: number) => void): MentionBox {
  /* An editor on its own (a test's, with no board around it) has no characters to list: the list never opens. */
  const api = useKayfaIfAny()?.api;
  const source = useMemo(() => (api ? charactersSource(api) : async () => []), [api]);
  const [run, setRun] = useState<Run | null>(null);
  /** The run as the core was last asked for it (read by the handlers, which may run before a render). */
  const live = useRef<Run | null>(null);
  /** The `@` the writer shut with Escape: the list stays shut for it until the caret leaves its run. */
  const shut = useRef<number | null>(null);
  const setSet = useRef(set);
  setSet.current = set;

  const core = useComboboxCore<ComboOption>({
    source,
    query: run?.query ?? '',
    onChoose: (option) => {
      const el = boxRef.current;
      const at = live.current;
      if (!el || !at) return;
      const done = afterChoosing(el.value, at.start, el.selectionStart, option.label, option.id);
      live.current = null;
      shut.current = null;
      setRun(null);
      core.reset();
      setSet.current(done.next, done.at);
    },
  });
  const { typed, reset } = core;

  /** The writer's caret is in no run, or in one they shut: nothing is asked and nothing is shown. */
  const stop = useCallback(() => {
    if (live.current === null) return;
    live.current = null;
    setRun(null);
    reset();
  }, [reset]);

  const apply = useCallback((found: Run | null) => {
    if (found === null) { shut.current = null; stop(); return; }
    if (shut.current === found.start) { stop(); return; }
    shut.current = null;
    const was = live.current;
    if (was !== null && was.start === found.start && was.query === found.query) return;
    live.current = found;
    setRun(found);
    typed(found.query);
  }, [typed, stop]);

  /** Read the caret now. Only a focused box with a caret (no selected range) is in a run. */
  const sync = useCallback(() => {
    const el = boxRef.current;
    if (!el || el.ownerDocument.activeElement !== el) return;
    apply(el.selectionStart === el.selectionEnd ? mentionQueryAt(el.value, el.selectionStart) : null);
  }, [boxRef, apply]);

  /* Typing, a paste, an undo and a choice all change the text. The text a box mounts with is not a change: a list opens only after a keystroke or a caret move. */
  const seen = useRef(value);
  useEffect(() => {
    if (seen.current === value) return;
    seen.current = value;
    sync();
  }, [value, sync]);

  const open = run !== null && core.open && !(run.query.endsWith(' ') && core.count === 0 && !core.stale && core.answered);
  /* With no row to name, the box is a combobox that is collapsed: aria-controls never points at a list with nothing to choose. */
  const rows = core.count > 0;
  const liveText = core.failed ? core.liveText : core.answered && core.liveText !== '' ? characterCount(core.count) : '';
  const caret = run ? run.start + 1 + run.query.length : 0;

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (e.nativeEvent.isComposing || e.key === 'Process' || e.keyCode === 229) return false;
    /* Escape ends the run even before its reply has opened the list; it is the page's own (a dialog closing) only where there was no run. */
    if (e.key === 'Escape' && live.current !== null) {
      if (open) e.preventDefault();
      shut.current = live.current.start;
      stop();
      return open;
    }
    if (!open) return false;
    const last = core.count - 1;
    switch (e.key) {
      case 'ArrowDown':
        if (core.count === 0) return false;
        e.preventDefault();
        core.setActive(core.active >= last ? 0 : core.active + 1);
        return true;
      case 'ArrowUp':
        if (core.count === 0) return false;
        e.preventDefault();
        core.setActive(core.active <= 0 ? last : core.active - 1);
        return true;
      case 'Enter':
      case 'Tab':
        if (core.count === 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
        e.preventDefault();
        core.choose(core.active >= 0 ? core.active : 0);
        return true;
      default:
        return false;
    }
  };

  const boxProps: MentionBox['boxProps'] = {
    ...(open ? {
      role: 'combobox' as const,
      'aria-autocomplete': 'list' as const,
      'aria-expanded': rows,
      ...(rows ? { 'aria-controls': core.listId, 'aria-activedescendant': core.active >= 0 ? core.rowId(core.active) : undefined } : {}),
    } : {}),
    onSelect: sync,
    onKeyUp: sync,
    onClick: sync,
    onBlur: () => { shut.current = null; apply(null); },
  };
  return { open, liveText, boxProps, onKeyDown, list: { id: core.listId, core, caret } };
}
