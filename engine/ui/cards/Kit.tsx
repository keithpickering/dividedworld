/**
 * The kit: the controls a card puts on a post, drawn by the engine as glass tiles (marks-and-the-lens design; plan Task 2).
 * A card says only what each control does (`KitControl`); the engine draws them, so every card's controls share one floor
 * of size, focus and labels, at the glass's own face and size tokens (kit.css). At most two are drawn: a card that needs
 * more has more to say than a post has room for, and says it in the Lens instead.
 *
 * `hold` is Whoops!'s "Hold to scrub" handling, moved here with the same behavior (and one addition: it is stopped if it unmounts mid-hold, as Whoops! stops its sweep on unmount): it starts on pointer down or on Space or
 * Enter (never on the key's auto-repeat, which would start it again and again), and stops on pointer up, leave or cancel,
 * on key up and on blur, so a hold that loses its pointer or its focus can never be left running. The context menu is
 * swallowed (a long press on a touch screen would open it and cancel the hold).
 *
 * A click also holds, for one second (HOLD_PULSE_MS): a screen reader in browse mode sends a button a click and never a held
 * key, so without this it could not hold at all, and a click lasts one second so that nothing latches and runs unattended
 * (hot box and fog design, section 4.3). A click while the pulse runs only moves its end, and does not start the hold again.
 * A pointer or key hold in progress owns the control, so the click that comes with it does nothing; the click the browser
 * sends after the release then starts a pulse, which is intended (a quick mouse click is a one-second hold). The pulse ends
 * on blur, on the pointer leaving and on unmount like any hold, and its timer goes with it, so stop is called once. The
 * hidden description is the card's own words and then HOLD_PULSE_HELP, which a hold with no words has alone.
 *
 * A tap of Space or Enter is a pulse too (the owner's decision, 2026-11-17: "a tap becomes a one-second pulse like a click, so
 * the sentence is true for everyone and keyboard users get the same tap-to-keep-going path; holding the key down still holds").
 * The keydown starts the hold and owns the control, as ever, and sets the one timer for HOLD_PULSE_MS. A key released before
 * that timer fires is a tap: the hold goes on and ends when the timer does, a second after the keydown, never more; another
 * tap before then moves the end to a second after its keydown and does not start again. A key still down when the timer
 * fires is a real hold: the timer does nothing and the keyup stops it at once, with no pulse after it. (The pointer differs
 * only in what follows a real hold: the browser's click after its pointerup starts a pulse; a key's release sends no click.)
 * The key's duration is that timer, on the page's own timer, never a clock read.
 *
 * Each press of a control sounds as the glass's buttons do (btn.secondary; the owner, 2026-12-15). A hold sounds as it starts, by its
 * pointer or its key (never the key's auto-repeat); the click a pointer's release sends after its own press is not a second press, and a
 * click with no pointer under it, a screen reader's, is one.
 */
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { plainClick } from '../glass/keys.ts';
import { useCue } from '../glass/useCue.ts';
import { Link } from '../router.tsx';
import type { KitControl } from './types.ts';
import './kit.css';

/** The most controls the kit draws. */
export const KIT_MAX = 2;

/** How long one click holds a hold control, in ms. */
export const HOLD_PULSE_MS = 1000;
/** The words a hold's hidden description ends with. */
export const HOLD_PULSE_HELP = 'Or press it again and again: each press holds for one second.';

const swallow = (e: { preventDefault(): void }) => e.preventDefault();
const isActivation = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';

type TileProps = ButtonHTMLAttributes<HTMLButtonElement> & { readonly 'data-kb-lit'?: ''; readonly 'data-kb-hold'?: '' };

function Tile({ children, ...rest }: TileProps) {
  return <button type="button" className="kb-kit-tile kb-glass-lit" {...rest}><span className="kb-kit-tile-label">{children}</span></button>;
}

/** A tile's press sounds as the glass's buttons do (btn.secondary), then does what the card asked. */
function Pressed({ onPress, children, ...rest }: Omit<TileProps, 'onClick'> & { readonly onPress: () => void }) {
  const cue = useCue();
  return <Tile {...rest} onClick={() => { cue('btn.secondary'); onPress(); }}>{children}</Tile>;
}

function Hold({ control }: { readonly control: Extract<KitControl, { kind: 'hold' }> }) {
  const help = useId();
  const live = useRef(control);
  live.current = control;
  const holding = useRef(false);
  /* A pointer or a key is down: it owns the control, and a click that arrives meanwhile is not its pulse. */
  const owned = useRef(false);
  const pulse = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /* A key is down and has not yet been down for HOLD_PULSE_MS: its release is a tap. */
  const keyDown = useRef(false);
  /* A press sounds once, as it starts (pointer down, a key down, or a click that came with neither, as a screen reader's does): the click a pointer's release sends after its own press is not a second one. */
  const cue = useCue();
  const pointerPressed = useRef(false);
  const clearPulse = () => { clearTimeout(pulse.current); pulse.current = undefined; };
  const start = () => { holding.current = true; control.start(); };
  /* Stops through the latest control: a pulse's timer fires after renders, and the control it was set under may be a new object by then. */
  const stop = () => { clearPulse(); keyDown.current = false; owned.current = false; holding.current = false; live.current.stop(); };
  /* A press that lands during a pulse takes the hold over: the pulse's timer goes, the hold already runs, and the release ends it. */
  const grab = () => { owned.current = true; keyDown.current = false; clearPulse(); if (!holding.current) start(); };
  /* A click holds for one second: it starts the hold if none runs, and sets the one timer that ends it a second from now, so a click while it runs only moves the end. */
  const click = () => {
    if (pointerPressed.current) pointerPressed.current = false; else if (!owned.current) cue('btn.secondary');
    if (owned.current) return;
    if (!holding.current) start();
    clearPulse();
    pulse.current = setTimeout(stop, HOLD_PULSE_MS);
  };
  /* A key goes down: it holds from now, and its timer says whether the release is a tap (the timer still pending) or a real hold (it has fired). */
  const keyPress = () => {
    grab();
    keyDown.current = true;
    pulse.current = setTimeout(() => { pulse.current = undefined; if (!keyDown.current) stop(); }, HOLD_PULSE_MS);
  };
  /* A tap leaves the hold running as a pulse and gives the control back; a real hold, or a release with no press under it, stops. */
  const keyRelease = () => {
    if (keyDown.current && pulse.current !== undefined) { keyDown.current = false; owned.current = false; return; }
    stop();
  };
  /* Gone mid-hold (the post scrolled away, the card taken off): stopped once, as the hold would have been by a release; a pulse's timer goes with it. */
  useEffect(() => () => { clearTimeout(pulse.current); if (holding.current) live.current.stop(); }, []);
  return (
    <>
      <Tile
        data-kb-hold="" data-kb-lit="" aria-describedby={help}
        onPointerDown={(e: PointerEvent) => { swallow(e); cue('btn.secondary'); pointerPressed.current = true; grab(); }} onPointerUp={stop}
        onPointerLeave={() => { pointerPressed.current = false; stop(); }} onPointerCancel={() => { pointerPressed.current = false; stop(); }} onBlur={stop}
        onClick={click}
        onContextMenu={swallow}
        onKeyDown={(e: KeyboardEvent) => { if (!isActivation(e)) return; e.preventDefault(); if (!e.repeat) { cue('btn.secondary'); keyPress(); } }}
        onKeyUp={(e: KeyboardEvent) => { if (isActivation(e)) keyRelease(); }}
      >
        {control.label}
      </Tile>
      <span id={help} className="kb-visually-hidden">{control.describe ? `${control.describe} ${HOLD_PULSE_HELP}` : HOLD_PULSE_HELP}</span>
    </>
  );
}

function One({ control }: { readonly control: KitControl }) {
  switch (control.kind) {
    case 'hold': return <Hold control={control} />;
    case 'press': return <Pressed onPress={control.run}>{control.label}</Pressed>;
    case 'toggle': return <Pressed aria-pressed={control.on} onPress={() => control.set(!control.on)}>{control.label}</Pressed>;
    /* A choice's options stand in the kit's one row with the controls beside them; its label stands over the whole row (Kit). */
    case 'choose': return <>{control.options.map((o) => <Pressed key={o.value} aria-pressed={o.value === control.value} onPress={() => control.choose(o.value)}>{o.label}</Pressed>)}</>;
    case 'go': return <Go control={control} />;
  }
}

function Go({ control }: { readonly control: Extract<KitControl, { kind: 'go' }> }) {
  const cue = useCue();
  return <Link to={control.to} className="kb-kit-tile kb-glass-lit" onClick={(e) => { if (plainClick(e)) cue('btn.secondary'); }}><span className="kb-kit-tile-label">{control.label}</span></Link>;
}

export function Kit({ card, controls, ink }: {
  /** The card's key or name: the development warning names it. */
  readonly card: string;
  readonly controls: readonly KitControl[];
  /** The card's color, which lit tiles take; the glass's own sweet when none. */
  readonly ink?: string;
}) {
  const labelId = useId();
  if (controls.length > KIT_MAX && import.meta.env.DEV) {
    console.warn(`Kit: card "${card}" gave ${controls.length} controls; only the first ${KIT_MAX} are drawn.`);
  }
  const drawn = controls.slice(0, KIT_MAX);
  if (drawn.length === 0) return null;
  const style = ink ? ({ '--kb-tag': ink } as CSSProperties) : undefined;
  const row = drawn.map((c, i) => <One key={`${c.kind}:${i}`} control={c} />);
  const chosen = drawn.find((c): c is Extract<KitControl, { kind: 'choose' }> => c.kind === 'choose');
  /* A choice is named: its label (Whoops!'s "Your tools, as the author") stands over one row of every control the kit draws, the hold and the options together. */
  return chosen
    ? (
      <div className="kb-kit kb-kit-named" style={style} role="group" aria-labelledby={labelId}>
        <p id={labelId} className="kb-kit-label">{chosen.label}</p>
        <div className="kb-kit-row">{row}</div>
      </div>
    )
    : <div className="kb-kit" style={style}>{row}</div>;
}
