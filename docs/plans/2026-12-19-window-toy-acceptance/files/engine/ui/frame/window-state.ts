// Stub for the acceptance pack (docs/plans/2026-12-19-window-toy-plan.md, Task 2): the right signatures and a wrong body, so every case fails by its assertion until the build writes the module.
export type WindowState = 'open' | 'minimized' | 'closed';
export type WindowEvent =
  | { readonly type: 'minimize' }
  | { readonly type: 'open' }
  | { readonly type: 'armed' }
  | { readonly type: 'moved'; readonly closes: boolean };

export function nextWindow(_state: WindowState, _event: WindowEvent): WindowState {
  return 'stub' as WindowState;
}

export function isAway(state: WindowState): boolean {
  return state === 'open';
}
