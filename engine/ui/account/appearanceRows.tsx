/**
 * The rows of Settings › Accessibility that the welcome page's Before you start draws as well (motion, text size and Brighter effects; its theme row is
 * ThemePicker.tsx's tiles), so both draw one control and one sentence each, and a choice made on either is the same choice. Each row is a
 * fieldset of skewed radios whose legend is the row's label; what to do with a choice is the screen's (preferences.ts saves it).
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from 'react';
import { useKayfa } from '../context.tsx';
import type { Preferences } from '../data/api.ts';
import { useSound, useWarmSounds } from '../audio/sound.ts';
import { useCue } from '../glass/useCue.ts';
import type { SoundBus } from '../audio/types.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Choice as GlassChoice } from '../glass/Choice.tsx';
import { TitleBar } from '../frame/TitleBar.tsx';
import { titlebarDefaults } from '../frame/titlebar-colors.ts';
import { useShownTitle } from '../title.ts';
import { allowTilt, subscribeTilt, tiltAskFailed, tiltState, tiltSupported, watchTilt, type TiltState } from '../shine/tilt.ts';
import './account.css';

export interface Option<V extends string | number> {
  readonly value: V;
  readonly label: string;
  /** Greyed and not chosen (a mode a one-mode theme does not hold); the checked one of a held row stays at full strength. */
  readonly disabled?: boolean;
}

export const MOTION: readonly Option<Preferences['motion']>[] = [
  { value: 'system', label: 'Follow my device' },
  { value: 'reduce', label: 'Off' },
  { value: 'full', label: 'Smooth' },
  { value: 'snappy', label: 'Snappy' },
];
export const TEXT_SIZE: readonly Option<Preferences['textSize']>[] = [100, 125, 150, 200].map((n) => ({ value: n as Preferences['textSize'], label: `${n}%` }));
export const SOUND: readonly Option<Preferences['gameSound']>[] = [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }];
export const CAPTIONS: readonly Option<Preferences['captions']>[] = [
  { value: 'off', label: 'Off' }, { value: 'important', label: 'Important sounds' }, { value: 'all', label: 'All sounds' },
];
export const EFFECTS: readonly Option<Preferences['effects']>[] = [{ value: 'standard', label: 'Off' }, { value: 'bright', label: 'On' }];

/**
 * A row of choices, drawn by the glass's `Choice` (the glass screens plan, Task 4): a fieldset named by its legend, one native radio and one tab face for each, the chosen
 * one the current tab's drawing. The row is a label column and the choices, a stat row (parts.css) laid in the account's own columns (account.css); the sentence and what
 * `children` hold stand under the choices, inside the fieldset.
 */
export function ChoiceRow<V extends string | number>({ legend, options, value, onChange, sentence, level = 3, stack = false, children }: {
  readonly legend: string; readonly options: readonly Option<V>[]; readonly value: V; readonly onChange: (v: V) => void; readonly sentence: ReactNode;
  /** The row label's heading level: 3 under Settings' sections, 4 where the row sits under an h3 (the welcome page's Before you start), as the Choice that stood here drew it. */
  readonly level?: 3 | 4;
  /** The choices stack on the phone, each the row's full width (Mode's, whose names are long). */
  readonly stack?: boolean;
  /** What stands under the choices and their sentence, inside the row (the sound rows' volume). */
  readonly children?: ReactNode;
}) {
  return (
    <GlassChoice
      label={legend} legendLevel={level} value={String(value)} className={`kb-acct-row kb-glass-stat-row kb-acct-choice${stack ? ' kb-acct-choice-stack' : ''}`}
      options={options.map((o) => ({ value: String(o.value), label: o.label, disabled: o.disabled }))}
      onChange={(v) => { const chosen = options.find((o) => String(o.value) === v); if (chosen) onChange(chosen.value); }}
    >
      <p className="kb-acct-row-sentence">{sentence}</p>
      {children}
    </GlassChoice>
  );
}

/**
 * A checkbox read as a switch, drawn as a tab face: the words say what it is now, and the current state is the current tab's drawing (the neon ink and a bar). The checkbox is the
 * browser's and keeps its role, so the keys and the announcement are its own; the face is decoration and the caller names the switch (`aria-labelledby`). It wears the Choice's class
 * for the lit state's key focus and ring, which are written for `.kb-glass-choice input:focus-visible + .kb-glass-lit`.
 */
export function Switch({ on, onChange, words, describedBy, labelledBy, inputRef }: {
  readonly inputRef?: Ref<HTMLInputElement>; readonly on: boolean; readonly onChange: (on: boolean) => void; readonly words: readonly [on: string, off: string]; readonly labelledBy: string; readonly describedBy: string;
}) {
  return (
    <label className="kb-acct-switch kb-glass-choice">
      <input ref={inputRef} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} aria-labelledby={labelledBy} aria-describedby={describedBy} />
      <span className="kb-glass-tab kb-glass-lit kb-glass-skew" aria-hidden="true">
        <span className="kb-glass-upright"><span className="kb-glass-label">{on ? words[0] : words[1]}</span></span>
        {on ? <span className="kb-glass-tab-bar" aria-hidden="true" /> : null}
      </span>
    </label>
  );
}

type Level = { readonly level?: 3 | 4 };

export function MotionRow({ value, onChange, level }: { readonly value: Preferences['motion']; readonly onChange: (v: Preferences['motion']) => void } & Level) {
  const { ui } = useKayfa();
  return (
    <ChoiceRow legend="Motion" options={MOTION} value={value} onChange={onChange} level={level}
      sentence={`Off stops every animation. A card's effect still happens: ${ui.copy.reducedMotionCard} Smooth and Snappy are two speeds of the same animations.`} />
  );
}

export function TextSizeRow({ value, onChange, level }: { readonly value: Preferences['textSize']; readonly onChange: (v: Preferences['textSize']) => void } & Level) {
  return (
    <ChoiceRow legend="Text size" options={TEXT_SIZE} value={value} onChange={onChange} level={level}
      sentence="Applies to the board and the glass together, and nothing is cut off at any size." />
  );
}

export function EffectsRow({ value, onChange, level }: { readonly value: Preferences['effects']; readonly onChange: (v: Preferences['effects']) => void } & Level) {
  return (
    <ChoiceRow legend="Brighter effects" options={EFFECTS} value={value} onChange={onChange} level={level}
      sentence="Let card effects on posts use their full colors, even below the usual contrast standard. Some posts may be harder to read." />
  );
}

/** The Captions row: how many of the board's sounds are put into words, whether or not sound is on. */
export function CaptionsRow({ value, onChange, level }: { readonly value: Preferences['captions']; readonly onChange: (v: Preferences['captions']) => void } & Level) {
  return (
    <ChoiceRow legend="Captions" options={CAPTIONS} value={value} onChange={onChange} level={level}
      sentence="Words for the sounds the board plays, shown whether or not sound is on. Important sounds are the ones the screen doesn't already show you." />
  );
}

/** How long a volume release waits for another before it is saved, in milliseconds. */
const SAVE_QUIET_MS = 250;

const SOUND_ROW: Readonly<Record<SoundBus, { readonly legend: string; readonly volume: string; readonly says: string }>> = {
  game: { legend: 'Game sounds', volume: 'Game volume', says: 'Sounds that cards and other game effects make on the board. An iPhone set to silent keeps them silent.' },
  interface: { legend: 'Interface sounds', volume: 'Interface volume', says: 'Sounds the board itself makes, apart from the game.' },
};

/**
 * One of the two sound rows: Off or On, and while on a volume (0 to 100 in steps of 5, its value said beside it). The volume is saved on release
 * (the range's native `change`, which a drag does not fire until it lets go, and a key press or a tap fires at once), never while it moves; then
 * the bus's preview, where the instance names one, plays at the new volume. React's `onChange` is the `input` event, so the release is
 * listened for on the element itself, and the number beside it follows the drag.
 */
export function SoundRow({ bus, value, volume, onChange, onVolume, level }: {
  readonly bus: SoundBus; readonly value: Preferences['gameSound']; readonly volume: number;
  readonly onChange: (v: Preferences['gameSound']) => void; readonly onVolume: (v: number) => void;
} & Level) {
  const { ui } = useKayfa();
  const { play } = useSound();
  const cue = useCue();
  const id = useId();
  const words = SOUND_ROW[bus];
  const none = bus === 'interface' && !(ui.sounds?.slots ?? []).some((s) => s.bus === 'interface');
  const preview = ui.sounds?.preview?.[bus];
  /* The preview is fetched when the row is drawn, so the first release is heard on time. */
  useWarmSounds(preview === undefined ? undefined : [preview]);
  /* The number follows the drag; the account's volume is what a release saves. */
  const [shown, setShown] = useState(volume);
  useEffect(() => { setShown(volume); }, [volume]);
  const range = useRef<HTMLInputElement>(null);
  /* A release is kept for SAVE_QUIET_MS and saved once if no other follows (a key held on the range releases at every step); leaving the
     range, turning the sound Off and leaving the screen save what waits at once, so nothing is lost. A preview replaces the last. */
  const waiting = useRef<{ readonly v: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /* The range has 21 values and the cue 12 steps, so a step already sounded is not sounded again (a repeat would restart the one-voice hand). */
  const sounded = useRef<number | null>(null);
  const latest = useRef({ onVolume, play, preview, volume });
  latest.current = { onVolume, play, preview, volume };
  const flush = useRef((): boolean => {
    clearTimeout(timer.current);
    const w = waiting.current;
    waiting.current = null;
    if (!w) return false;
    latest.current.onVolume(w.v);
    return true;
  });
  const open = value === 'on';
  useEffect(() => {
    const el = range.current;
    if (!el) return undefined;
    const release = () => {
      const v = Number(el.value);
      waiting.current = { v };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { flush.current(); }, SAVE_QUIET_MS);
      if (latest.current.preview !== undefined) void latest.current.play(latest.current.preview, { group: 'settings-preview', fadeMs: 80 });
    };
    el.addEventListener('change', release);
    return () => { el.removeEventListener('change', release); flush.current(); };
  }, [open]);
  const left = () => { if (!flush.current()) setShown(latest.current.volume); };
  return (
    <ChoiceRow legend={words.legend} options={SOUND} value={value} onChange={onChange} level={level}
      sentence={none ? `${words.says} This forum has none yet.` : words.says}>
      {open && (
        <div className="kb-acct-volume">
          <label htmlFor={`${id}-volume`} className="kb-acct-volume-label">{words.volume}</label>
          <input ref={range} id={`${id}-volume`} className="kb-acct-volume-range" type="range" min={0} max={100} step={5} value={shown}
            onChange={(e) => { const v = Number(e.target.value); setShown(v);
              const step = Math.round(v / 100 * 11);
              if (step !== sounded.current) { sounded.current = step; cue('step', { step }); } }} onBlur={left} aria-valuetext={`${shown}%`} />
          <span className="kb-acct-volume-value" aria-hidden="true">{shown}%</span>
        </div>
      )}
    </ChoiceRow>
  );
}

/** What the Tilt row says in each state: the glass's own plain voice, out of character and true. */
const TILT_SAYS: Readonly<Record<TiltState, string>> = {
  on: 'On. Tilting your phone moves the light across shiny cards.',
  off: 'Off.',
  'needs-allow': 'On for your account, but this phone has not allowed it yet. Your browser asks first.',
  denied: 'Your browser said no. To change that, allow motion and orientation access for this site in your browser\'s settings, then turn this on again.',
  unsupported: 'This device doesn\'t report tilt.',
  held: 'Off while motion is reduced.',
};

/* DRAFT for owner review, like the sentences above: shown on a phone that still needs the grant after a tap whose request to the browser threw. */
const TILT_NO_ANSWER = 'Your browser didn\'t answer. Tap Allow on this phone to ask again.';

/** Whether this device can use tilt at all: a coarse pointer, or an orientation API. The account's choice saves from any device either way. */
export const tiltRowShown = (): boolean => tiltSupported() || (window.matchMedia?.('(pointer: coarse)').matches ?? false);

/**
 * Whether shiny cards follow the phone's tilt: a switch for the account, and where this phone has not yet allowed it, the button that asks
 * the browser. The browser is asked only from a tap on this row (the switch turned on, or the button), never on its own.
 */
export function TiltRow({ value, onChange }: { readonly value: Preferences['tilt']; readonly onChange: (v: Preferences['tilt']) => void }) {
  const id = useId();
  const switchRef = useRef<HTMLInputElement>(null);
  const state = useSyncExternalStore(subscribeTilt, () => tiltState(value), () => tiltState('off'));
  const noAnswer = useSyncExternalStore(subscribeTilt, tiltAskFailed, () => false);
  /* The device is listened to only while the choice is on and this row is drawn. */
  useEffect(() => (value === 'on' ? watchTilt() : undefined), [value]);
  if (!tiltRowShown()) return null;
  /* The ask is made synchronously inside the tap (iOS refuses it elsewhere); only the focus waits for the answer. When the Allow button
     went away with the answer, focus fell to the page, so it goes to the switch the button belonged to. */
  const allow = () => {
    void allowTilt().then(() => {
      const a = document.activeElement;
      if (!a || a === document.body) switchRef.current?.focus();
    });
  };
  const turn = (on: boolean) => {
    onChange(on ? 'on' : 'off');
    /* Turning it on after a refusal is the tap that asks again. */
    const asked = tiltState('on');
    if (on && (asked === 'denied' || asked === 'needs-allow')) allow();
  };
  return (
    <div className="kb-acct-row kb-glass-stat-row">
      <h3 id={`${id}-name`} className="kb-acct-row-label">Tilt shiny cards with your phone</h3>
      <div className="kb-acct-row-body">
        <Switch inputRef={switchRef} on={value === 'on'} onChange={turn} words={['On', 'Off']} labelledBy={`${id}-name`} describedBy={`${id}-says`} />
        <p id={`${id}-says`} className="kb-acct-row-sentence" role="status">{TILT_SAYS[state]}{state === 'needs-allow' && noAnswer ? ` ${TILT_NO_ANSWER}` : ''}</p>
        {state === 'needs-allow' && <ButtonRow><GlassButton onClick={allow}>Allow on this phone</GlassButton></ButtonRow>}
      </div>
    </div>
  );
}

/**
 * Settings › The board's Title bar row: the two colors of the bar across the top of the board, a preview that draws the bar as it will look, and the
 * button that puts both back. The two fields follow the picker as it moves (the preview with them), and a color is saved when the picker lets go (the
 * native `change`, as the volume is), so a drag is one save and not hundreds. The preview is the bar itself with the page's title and no actions; it is
 * `aria-hidden` and `inert` so its Minimize button is neither announced nor a tab stop, and it takes the two colors from its own wrapper's custom
 * properties, so the page's bar stays as it is until a save is answered.
 */
export function TitleBarRow({ start, end, onFrom, onTo, onDefault }: {
  readonly start: string | null; readonly end: string | null;
  readonly onFrom: (v: string) => void; readonly onTo: (v: string) => void; readonly onDefault: () => void;
}) {
  const id = useId();
  const title = useShownTitle();
  const colors = () => { const d = titlebarDefaults(); return { start: start ?? d.start, end: end ?? d.end }; };
  const [shown, setShown] = useState(colors);
  useEffect(() => { setShown(colors()); }, [start, end]);
  const left = useRef<HTMLInputElement>(null);
  const right = useRef<HTMLInputElement>(null);
  const latest = useRef({ onFrom, onTo });
  latest.current = { onFrom, onTo };
  useEffect(() => {
    const a = left.current;
    const b = right.current;
    if (!a || !b) return undefined;
    const saveA = () => latest.current.onFrom(a.value);
    const saveB = () => latest.current.onTo(b.value);
    a.addEventListener('change', saveA);
    b.addEventListener('change', saveB);
    return () => { a.removeEventListener('change', saveA); b.removeEventListener('change', saveB); };
  }, []);
  const spent = start === null && end === null;
  return (
    <fieldset className="kb-acct-row kb-glass-stat-row">
      <legend className="kb-acct-row-legend"><h3 className="kb-acct-row-label">Title bar</h3></legend>
      <div className="kb-acct-row-body">
        <p className="kb-acct-row-sentence kb-acct-titlebar-sentence">The colors of the bar across the top of the board.</p>
        <div className="kb-acct-titlebar-fields">
          <label htmlFor={`${id}-from`} className="kb-acct-titlebar-label">Left</label>
          <input ref={left} id={`${id}-from`} className="kb-acct-titlebar-color" type="color" value={shown.start} onChange={(e) => setShown((s) => ({ ...s, start: e.target.value }))} />
          <label htmlFor={`${id}-to`} className="kb-acct-titlebar-label">Right</label>
          <input ref={right} id={`${id}-to`} className="kb-acct-titlebar-color" type="color" value={shown.end} onChange={(e) => setShown((s) => ({ ...s, end: e.target.value }))} />
        </div>
        <div className="kb-acct-titlebar-preview" aria-hidden="true" inert style={{ '--kb-titlebar-from': shown.start, '--kb-titlebar-to': shown.end } as CSSProperties}>
          <TitleBar title={title} active />
        </div>
        <ButtonRow><GlassButton aria-disabled={spent} onClick={() => { if (!spent) onDefault(); }}>Use the default colors</GlassButton></ButtonRow>
      </div>
    </fieldset>
  );
}
