import { flags } from '../../engine/flags.ts';

/**
 * Divided World's build-time flags. See engine/flags.ts for what a flag is and how it is lifted.
 *
 * None are held now: `adflock-toys` (docs/plans/2026-12-19-adflock-toys-plan.md) was lifted, and the toy ads, the sounds,
 * the music and the staggered arrival are always on. The next plan that lands in several PRs adds its flag here.
 */
export const dividedWorldFlags = flags({});
