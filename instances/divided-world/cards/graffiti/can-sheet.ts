/**
 * The spray can's sheet (docs/research/2026-12-13-graffiti-paint/can.py): n by n poses, a cell `cell` px at the cursor's size (the pictures
 * are twice that), the nozzle's tip at `tip` (shares of a cell) in every cell. `CAN_UPRIGHT` is the pose with the can held least turned
 * (the pointer at the post's bottom middle), which the toolbar and the Draw tile show.
 */
export const CAN_SHEET = { n: 5, cell: 72, tip: { x: 0.5, y: 0.12 } } as const;
export const CAN_UPRIGHT = { col: 2, row: 4 } as const;
