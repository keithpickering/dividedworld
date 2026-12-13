/** Stub for the acceptance tests (Task 3): the build replaces this file. */
export type Gpu = 'none' | 'software' | 'lost' | 'ready';
export type Art = 'loading' | 'failed' | 'ready';
export type Drawing = 'solid' | 'pieces' | 'none';
export function drawingOf(_state: { readonly gpu: Gpu; readonly art: Art; readonly forced: boolean; readonly software: boolean }): Drawing {
  throw new Error('not built');
}
