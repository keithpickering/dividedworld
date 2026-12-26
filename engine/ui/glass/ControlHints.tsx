/**
 * The control hints (docs/plans/2026-12-26-control-hints-design.md): a screen's keys drawn as a game draws them, each beside the word for
 * what it does, so a player learns the controls without a line of prose. A drawn key is lit while the real one is held. It mirrors the
 * keyboard and does nothing else: it is no button, it answers no press, and it never prevents or stops a key.
 *
 * **When it shows**: unless the device's main pointer is a finger, since such a device usually has no keyboard. There it appears at the first
 * arrow key pressed while a hint is mounted, and stays for the rest of the visit, on every screen: no browser says whether a keyboard is
 * attached, so a tablet with one is found by its use. Only an arrow counts, since a phone's on-screen keyboard sends Enter and has no arrows.
 *
 * **What is read out**: the drawing is hidden from a screen reader, which is given one plain line built from the same list.
 *
 * The listeners are on the window in the capture phase, since a screen's own handler may stop a key, and they are there while the part is
 * mounted, shown or not: a hidden one has to hear the first arrow. A lit key goes out on its keyup, on the window's blur (a key let go
 * elsewhere is never heard) and on Meta (a Mac sends no keyup for a key let go under Command).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useCoarse } from '../media.ts';
import './control-hints.css';

/** A key a hint draws: the arrows, Enter, or one by its `KeyboardEvent.key` with the word on its cap, and its `name` for a cap that is not a word. */
export type HintKey = 'arrows' | 'enter' | { readonly key: string; readonly cap: string; readonly name?: string };

export interface ControlHint {
  readonly keys: readonly HintKey[];
  readonly label: string;
}

const ARROWS = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
/** How far each arrow's glyph, drawn pointing up, is turned. */
const TURNS: Readonly<Record<string, number>> = { ArrowUp: 0, ArrowLeft: 270, ArrowDown: 180, ArrowRight: 90 };

/* That an arrow was pressed is one fact for the page, so every hint appears together and a later one is drawn at once. */
let arrowPressed = false;
const watchers = new Set<() => void>();
const watchArrow = (changed: () => void) => {
  watchers.add(changed);
  return () => { watchers.delete(changed); };
};
const sawArrow = () => {
  if (arrowPressed) return;
  arrowPressed = true;
  for (const w of [...watchers]) w();
};

/* The keys held down, each `key` with its `code`. */
type Held = ReadonlyMap<string, string>;
const NONE: Held = new Map();

function useHeld(): Held {
  const [held, setHeld] = useState<Held>(NONE);
  useEffect(() => {
    const clear = () => { setHeld(NONE); };
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Meta') { clear(); return; }
      if (e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      if (ARROWS.includes(e.key)) sawArrow();
      setHeld((was) => new Map(was).set(e.key, e.code));
    };
    /* By its code too: with Shift let go first, a '+' comes up as '='. */
    const up = (e: KeyboardEvent) => {
      setHeld((was) => {
        const left = [...was].filter(([key, code]) => key !== e.key && !(code && code === e.code));
        return left.length === was.size ? was : new Map(left);
      });
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    /* Not in the capture phase, which would hear every element's blur too: this is the window's own. */
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', clear);
    };
  }, []);
  return held;
}

const nameOf = (key: HintKey): string => (key === 'arrows' ? 'Arrow keys' : key === 'enter' ? 'Enter' : key.name ?? key.cap);
const lineOf = (hints: readonly ControlHint[]): string => hints.map((h) => `${h.keys.map(nameOf).join(' and ')}: ${h.label}.`).join(' ');

/* A square key's line. It is drawn in SVG, as Enter's is: a browser snaps a CSS border of 1.5px down to 1px. */
const SQUARE = (
  <svg className="kb-key-outline">
    <rect x="0.75" y="0.75" />
  </svg>
);

function Key({ drawn, held }: { readonly drawn: HintKey; readonly held: Held }) {
  if (drawn === 'arrows') {
    return (
      <span className="kb-key-arrows">
        {ARROWS.map((key) => (
          <span key={key} className="kb-key kb-key-arrow" data-kb-key={key} data-kb-down={held.has(key) || undefined}>
            {SQUARE}
            <svg className="kb-key-glyph" viewBox="0 0 14 14">
              <path d="M7 .75 12 6.5H8.25v6.75h-2.5V6.5H2Z" transform={`rotate(${TURNS[key]} 7 7)`} />
            </svg>
          </span>
        ))}
      </span>
    );
  }
  if (drawn === 'enter') {
    return (
      <span className="kb-key kb-key-enter" data-kb-key="Enter" data-kb-down={held.has('Enter') || undefined}>
        {/* The notched shape, inset by half its line; the line keeps its width however large the key is drawn. */}
        <svg className="kb-key-outline" viewBox="0 0 64 55">
          <path d="M.75.75H63.25V54.25H13.55V24.55H.75Z" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="kb-key-enter-word"><span className="kb-key-word">Enter</span></span>
        <svg className="kb-key-return" viewBox="0 0 30 12">
          <path d="M0 7 8 2v3.5h19.25V0H30v8.5H8V12Z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="kb-key kb-key-cap" data-kb-key={drawn.key} data-kb-down={held.has(drawn.key) || undefined}>
      {SQUARE}
      <span className="kb-key-word">{drawn.cap}</span>
    </span>
  );
}

export function ControlHints({ hints }: { readonly hints: readonly ControlHint[] }) {
  const coarse = useCoarse();
  const pressed = useSyncExternalStore(watchArrow, () => arrowPressed, () => false);
  const held = useHeld();
  if (hints.length === 0 || (coarse && !pressed)) return null;
  return (
    <div className="kb-control-hints">
      <p className="kb-visually-hidden">{lineOf(hints)}</p>
      <div className="kb-control-hints-row" aria-hidden="true">
        {hints.map((hint, i) => (
          <span key={i} className="kb-control-hint">
            <span className="kb-control-hint-keys">
              {hint.keys.map((drawn, j) => <Key key={j} drawn={drawn} held={held} />)}
            </span>
            <span className="kb-control-hint-label">{hint.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
