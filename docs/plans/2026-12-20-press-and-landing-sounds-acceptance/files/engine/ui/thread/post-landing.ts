/**
 * The landing rule of a post's stamp (docs/plans/2026-12-20-press-and-landing-sounds-plan.md, Task 5). A stub: it lands every post wrongly, and expects nothing.
 */
export interface LandingState { readonly stampAt: number | null }
export const NO_LANDING: LandingState = { stampAt: null };
export type LandingPlay = 'full' | 'still' | null;
export interface Landed { readonly state: LandingState; readonly play: LandingPlay; readonly showAt: number }
export function land(state: LandingState, now: number, _leadMs: number, _motion: boolean): Landed {
  return { state, play: 'full', showAt: -1 };
}
export const LANDING_EXPECT_MS = 15000 as const;
export interface LandingExpectations {
  expect(thread: string, now: number): void;
  take(thread: string, now: number): boolean;
}
export function createLandingExpectations(): LandingExpectations {
  return { expect: () => undefined, take: () => false };
}
export const postLandings: LandingExpectations = createLandingExpectations();
