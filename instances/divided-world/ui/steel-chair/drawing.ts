/**
 * Which drawing a post's thrown objects have (the Steel Chair solids design, section 4): `solid` (the meshes, drawn with WebGL), `pieces`
 * (today's flat CSS pieces, the fallback) or `none` (forced colors, where neither can be drawn in system colors). One decision, made again
 * when the context is lost or restored and when the art arrives.
 */

/** The page's WebGL: none made, a software renderer, lost (until it is restored) or ready. */
export type Gpu = 'none' | 'software' | 'lost' | 'ready';
/** The meshes and pictures: still being fetched, failed (not retried on that page), or read. */
export type Art = 'loading' | 'failed' | 'ready';
export type Drawing = 'solid' | 'pieces' | 'none';

/** `software` says whether a software renderer may draw solids: false in play, true only where a story asks (solid.ts `allowSoftware`). */
export function drawingOf(state: { readonly gpu: Gpu; readonly art: Art; readonly forced: boolean; readonly software: boolean }): Drawing {
  if (state.forced) return 'none';
  if (state.art !== 'ready') return 'pieces';
  if (state.gpu === 'ready') return 'solid';
  if (state.gpu === 'software' && state.software) return 'solid';
  return 'pieces';
}
