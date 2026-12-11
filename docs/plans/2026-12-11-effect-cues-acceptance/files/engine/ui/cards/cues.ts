// STUB (acceptance pack, effect cues, Task 3): the spec's types and constants, and a store that raises. The build replaces this file.
export const CUE_LESSON = 2;
export const CUE_DELAY_MS = 1500;
export type CueMemory =
  | { readonly kind: 'account'; readonly closed: readonly string[]; readonly followed: readonly string[] }
  | { readonly kind: 'page' };
export interface CueHandlers {
  readonly close: (card: string) => Promise<unknown>;
  readonly follow: (card: string) => Promise<unknown>;
  readonly shown?: () => void;
}
export interface CueStore {
  setMemory(memory: CueMemory | null): void;
  setOpen(open: boolean): void;
  register(id: string, card: string, el: Element): () => void;
  setInView(id: string, inView: boolean): void;
  showing(): string | null;
  subscribe(listener: () => void): () => void;
  close(card: string): void;
  followed(card: string): void;
  hide(card: string): void;
  due(card: string): boolean;
}
export function createCueStore(_handlers: CueHandlers): CueStore {
  throw new Error('not built');
}
