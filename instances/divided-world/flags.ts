import { flags } from '../../engine/flags.ts';

/**
 * Divided World's build-time flags. See engine/flags.ts for what a flag is and how it is lifted.
 *
 * `adflock-toys` (docs/plans/2026-12-19-adflock-toys-plan.md) covers AdFlock's toys, sounds and music: the new pool of
 * fourteen ads (`dealt` in ui/adflock/ads.ts), the large window, the toys, the staggered arrival and everything it plays.
 * Dark, AdFlock deals its eleven ads at once and plays nothing.
 */
export const dividedWorldFlags = flags({ 'adflock-toys': { plan: 'docs/plans/2026-12-19-adflock-toys-plan.md' } });
