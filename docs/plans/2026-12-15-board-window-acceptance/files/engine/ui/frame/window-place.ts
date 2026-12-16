// A stub the build replaces: the board window's place (names and types only, none of the behavior).
export const WINDOW_MAX = 0;
export const DOCK_GAP = 0;
export interface WindowPlace {
  readonly windowed: boolean;
  readonly left: number;
  readonly width: number;
  readonly dockLeft: number | null;
  readonly room: number;
}
export function windowPlace(_viewport: number, _dock: number | null): WindowPlace {
  return { windowed: false, left: -1, width: -1, dockLeft: -1, room: -1 };
}
