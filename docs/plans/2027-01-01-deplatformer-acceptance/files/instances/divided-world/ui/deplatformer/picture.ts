/** Stub for the acceptance tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 5): types and signatures only. */
export interface Picture { readonly canvas: HTMLCanvasElement; /** The row's size in px, and the canvas's px to one of them. */ readonly w: number; readonly h: number; readonly scale: number }

/** The row as SVG source, with everything it shows inside it. */
export function markupOf(row: HTMLElement, how?: { readonly leave?: string }): Promise<string> {
  void row;
  void how;
  throw new Error('not built');
}

/** The row as a canvas, or null where the browser cannot make one. */
export function pictureOf(row: HTMLElement, how?: { readonly leave?: string }): Promise<Picture | null> {
  void row;
  void how;
  throw new Error('not built');
}
