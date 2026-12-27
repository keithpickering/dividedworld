export type HintKey = 'arrows' | 'enter' | { readonly key: string; readonly cap: string; readonly name?: string };

export interface ControlHint {
  readonly keys: readonly HintKey[];
  readonly label: string;
}

export function ControlHints(_props: { readonly hints: readonly ControlHint[] }) {
  return null;
}
