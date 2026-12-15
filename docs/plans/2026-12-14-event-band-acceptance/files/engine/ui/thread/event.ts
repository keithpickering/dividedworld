// A stub the build replaces: the real eventCard reads a reveal or an announced Turn into what its band shows.
export type EventStory = 'unseal' | 'cut-slam' | 'cut-mount' | 'slam' | 'scan';
export type EventEffect = { readonly state: 'ahead' } | { readonly state: 'landed'; readonly at: string };
export interface EventCard {
  readonly kind: 'reveal' | 'turn';
  readonly story: EventStory;
  readonly from: string | null;
  readonly to: string | null;
  readonly line: string;
  readonly effect: EventEffect | null;
  readonly sentence: string;
}
export interface EventAct { readonly id: string; readonly kind: string; readonly payload: Readonly<Record<string, unknown>> }
export function eventCard(
  _act: EventAct,
  _name: string,
  _className: (key: string) => string,
  _turns: readonly { readonly act: string; readonly at: string }[],
): EventCard | null {
  throw new Error('not built');
}
