// STUB (acceptance pack, framed start, Task 1): the spec's types and constant, and functions that throw. The build replaces this file.
/** The share of the content area, or of the clear view, that frames it. */
export const FRAMED_SHARE = 0.85;
/** A vertical span in the window's px, measured from the window's top. */
export interface Span { readonly top: number; readonly bottom: number }
/** The part of the window nothing fixed covers. */
export function clearView(): Span {
  throw new Error('not built');
}
/** Whether `area` is framed in `view`, and, when `spot` is given, `spot` is in `view` as well. */
export function framedNow(_area: Span, _view: Span, _spot?: Span | null): boolean {
  throw new Error('not built');
}
/** Watches `area` (and `options.spot`) and calls `onChange` with whether it is framed; the returned function stops. */
export function watchFramed(_area: Element, _onChange: (framed: boolean) => void, _options?: { readonly spot?: Element | null }): () => void {
  throw new Error('not built');
}
