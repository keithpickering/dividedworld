/**
 * Divided World's glass sounds: the map from each cue the glass asks for (engine/ui/glass/cues.ts) to the key of its slot in sounds.ts,
 * as docs/plans/2026-12-14-glass-sounds-plan.md (Task 4) lists them. A cue or variant the map leaves out is silent.
 * The glass's own names are `cue:variant`; the bare cues that have a step 0 or all four quadrants are named by their variants only.
 */
const QUADRANTS = ['excitedPositive', 'calmPositive', 'boredNegative', 'excitedNegative'] as const;
const FEELS = ['smooth', 'snappy'] as const;
const SIDES = ['left', 'right'] as const;
const DIALOG_FEELS = ['smooth', 'snappy', 'still'] as const;

const cues: Record<string, string> = {
  ...Object.fromEntries(QUADRANTS.map((q) => [`react.press:${q}`, `glass.press-${q}`])),
  ...Object.fromEntries(QUADRANTS.map((q) => [`react.land:${q}`, `glass.land-${q}`])),
  'react.tick:1': 'glass.tick-1', 'react.tick:2': 'glass.tick-2', 'react.tick:3': 'glass.tick-3',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`tab.major:${i}`, `glass.tab-${i}`])),
  'tab.minor:0': 'glass.subtab-0', 'tab.minor:1': 'glass.subtab-1',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`step:${i}`, `glass.step-${i}`])),
  ...Object.fromEntries(FEELS.flatMap((f) => SIDES.map((s) => [`pane.screen:${f}:${s}`, `glass.screen-${f}-${s}`]))),
  ...Object.fromEntries(FEELS.flatMap((f) => SIDES.map((s) => [`pane.strip:${f}:${s}`, `glass.strip-${f}-${s}`]))),
  ...Object.fromEntries(DIALOG_FEELS.map((f) => [`dialog.open:${f}`, `glass.dialog-open-${f}`])),
  ...Object.fromEntries(DIALOG_FEELS.map((f) => [`dialog.close:${f}`, `glass.dialog-close-${f}`])),
  ...Object.fromEntries(DIALOG_FEELS.map((f) => [`pane.open:${f}`, `glass.pane-open-${f}`])),
  ...Object.fromEntries(DIALOG_FEELS.map((f) => [`pane.close:${f}`, `glass.pane-close-${f}`])),
  ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`fill.text:${i}`, `glass.fill-text-${i}`])),
  ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`fill.set:${i}`, `glass.fill-set-${i}`])),
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`fill.count:${i}`, `glass.fill-count-${i}`])),
  'react.undo': 'glass.undo',
  'card.arm:sweet': 'glass.arm-sweet', 'card.arm:salty': 'glass.arm-salty', 'card.arm:pepperoni': 'glass.arm-pepperoni',
  'card.disarm': 'glass.undo',
  'picker.open': 'glass.picker-open',
  'picker.close': 'glass.picker-close',
  'menu.open': 'glass.menu-open',
  'menu.back': 'glass.menu-back',
  'dialog.confirm': 'glass.confirm',
  'btn.primary': 'glass.primary',
  'btn.secondary': 'glass.secondary',
  'btn.quiet': 'glass.quiet',
  link: 'glass.link',
  dead: 'glass.dead',
  'toggle.on': 'glass.toggle-on',
  'toggle.off': 'glass.toggle-off',
  toast: 'glass.toast',
  refusal: 'glass.refusal',
};

export const glassSounds = Object.freeze({ cues: Object.freeze(cues) });
