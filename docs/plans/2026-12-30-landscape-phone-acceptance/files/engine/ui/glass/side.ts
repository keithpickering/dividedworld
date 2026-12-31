/** Stub for the acceptance tests: every name they read, each answering wrongly. The build writes this module. */
export interface SideWindow { readonly width: number; readonly height: number; readonly textSize: number }

export function sideHud(_w: SideWindow): boolean {
  return false;
}

export function sideHudHere(_textSize: number): boolean {
  return false;
}

export function useSideHud(): boolean {
  return false;
}

export interface SideRoom { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export interface SideLens { readonly at: 'beside' | 'over' | 'low'; readonly left: number; readonly top: number; readonly width: number; readonly height: number }

export function sideLens(_room: SideRoom, _textSize: number, _low: boolean): SideLens {
  return { at: 'over', left: 0, top: 0, width: 0, height: -1 };
}
