/**
 * The spray can's sheet (docs/research/2026-12-13-graffiti-paint/can.py): n by n poses, a cell `cell` px at the cursor's size (the pictures
 * are twice that), the nozzle's tip at `tip` (shares of a cell) in every cell. `CAN_UPRIGHT` is the pose with the can held least turned
 * (the pointer at the post's bottom middle), which the toolbar and the Draw tile show.
 */
export const CAN_SHEET = { n: 5, cell: 72, tip: { x: 0.5, y: 0.12 } } as const;
export const CAN_UPRIGHT = { col: 2, row: 4 } as const;

/** The sheet's cell for a point at (u, v), shares of a post's width and height: the nearest, held to the sheet. A cell is its row times n plus its column. */
export function poseAt(u: number, v: number): number {
  const at = (s: number) => Math.round(Math.min(1, Math.max(0, s)) * (CAN_SHEET.n - 1));
  return at(v) * CAN_SHEET.n + at(u);
}

/** `--kb-can-pos` for a cell (graffiti.css, `.kb-graffiti-canart`). */
export function canPosition(cell: number): string {
  const share = (n: number) => `${(n / (CAN_SHEET.n - 1)) * 100}%`;
  return `${share(cell % CAN_SHEET.n)} ${share(Math.floor(cell / CAN_SHEET.n))}`;
}
