/** A stub: the names Task 6's test imports, with wrong values, so the test fails by assertion until the build writes the module. */
export const MUSIC_FADE_MS = 0;
export interface MusicEntry { readonly arrived: number; readonly open: boolean; readonly inView: boolean }
export interface MusicBoard {
  set(id: number, entry: MusicEntry): void;
  remove(id: number): void;
  playing(): number | null;
  subscribe(fn: () => void): () => void;
}
export function createMusicBoard(): MusicBoard {
  const nope = (): never => {
    throw new Error('createMusicBoard is not built yet');
  };
  return { set: nope, remove: nope, playing: nope, subscribe: nope };
}
