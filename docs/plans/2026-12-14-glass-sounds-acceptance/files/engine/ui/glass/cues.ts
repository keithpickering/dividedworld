// A stub the build replaces: the glass's cue table.
export const GLASS_CUES = [] as unknown as readonly [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal',
];
export type GlassCue = (typeof GLASS_CUES)[number];
export type CueVoice = 'hand' | 'pane' | 'event';
export interface CueVariant {
  readonly quadrant?: string;
  readonly step?: number;
  readonly feel?: 'smooth' | 'snappy' | null;
  readonly side?: 'left' | 'right';
}
export interface CuePlay {
  readonly key: string;
  readonly group: string;
  readonly voices: number;
  readonly fadeMs: number;
  readonly lateMs: number;
  readonly captioned: boolean;
}
export const voiceOf = (_cue: GlassCue): CueVoice => {
  throw new Error('not built');
};
export const cueName = (_cue: GlassCue, _variant?: CueVariant): string => {
  throw new Error('not built');
};
export const cuePlay = (_cues: Readonly<Record<string, string>> | undefined, _cue: GlassCue, _variant?: CueVariant): CuePlay | null => {
  throw new Error('not built');
};
export const graceTicks = (_dueInMs: number): readonly { readonly inMs: number; readonly step: number }[] => {
  throw new Error('not built');
};
export const STAMP_MS = {} as unknown as { readonly smooth: 720; readonly snappy: 480 };
export const STAMP_IMPACT = 0 as unknown as 0.32;
export const LAND_LEAD_MS = 0 as unknown as 150;
export const landDelay = (_feel: 'smooth' | 'snappy' | null, _pickerExitMs: number): number => {
  throw new Error('not built');
};
