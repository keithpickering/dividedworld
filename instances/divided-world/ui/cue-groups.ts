/**
 * The Cues story's lists (Cues.stories.tsx): the design's table of cues as groups, and the variants Divided World's map names for each cue.
 * Kept out of the story file, whose every export is a story.
 */
import { type CueVariant, type GlassCue } from '../../../engine/ui/glass/cues.ts';
import { glassSounds } from './glass-sounds.ts';

/** The design's table, as sections of the story: the cues in each, in the table's order. */
export const GROUPS: readonly { readonly title: string; readonly cues: readonly GlassCue[] }[] = [
  { title: 'Reactions', cues: ['react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close'] },
  { title: 'The menu', cues: ['menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip'] },
  { title: 'Dialogs', cues: ['dialog.open', 'dialog.close', 'dialog.confirm'] },
  { title: 'Panes', cues: ['pane.open', 'pane.close'] },
  { title: 'Cards', cues: ['card.arm', 'card.disarm'] },
  { title: 'Controls', cues: ['btn.primary', 'btn.secondary', 'btn.quiet', 'dead', 'toggle.on', 'toggle.off', 'step', 'link'] },
  { title: 'Alerts', cues: ['toast', 'refusal'] },
];

const FEELS = ['smooth', 'snappy', 'still'] as const;
const FLAVORS = ['sweet', 'salty', 'pepperoni'] as const;

/** The variant a map name stands for after its cue (`tab.major:3`, `dialog.open:still`, `pane.screen:snappy:left`, `react.press:calmPositive`, `card.arm:sweet`); `{}` for the bare name. */
function variantOf(tail: string): CueVariant {
  if (tail === '') return {};
  const parts = tail.split(':');
  const first = parts[0]!;
  if (/^(0|[1-9][0-9]*)$/.test(first)) return { step: Number(first) };
  if ((FEELS as readonly string[]).includes(first)) {
    const side = parts[1];
    return { feel: first === 'still' ? null : (first as 'smooth' | 'snappy'), ...(side === 'left' || side === 'right' ? { side } : {}) };
  }
  if ((FLAVORS as readonly string[]).includes(first)) return { flavor: first };
  return { quadrant: first };
}

/** Every variant the instance's map names for a cue, in the map's order: the bare cue first where the map names it. */
export function variantsOf(cue: GlassCue): readonly CueVariant[] {
  const out: CueVariant[] = [];
  for (const name of Object.keys(glassSounds.cues)) {
    if (name === cue) out.push({});
    else if (name.startsWith(`${cue}:`)) out.push(variantOf(name.slice(cue.length + 1)));
  }
  return out;
}
