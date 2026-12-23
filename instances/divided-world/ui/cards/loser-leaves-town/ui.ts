/** Loser Leaves Town's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { utcWhen } from '../../../../../engine/ui/log/lines.ts';
import { loserLeavesTown } from '../../../cards/loser-leaves-town.ts';
import loserLeavesTownCanvas from './art.webp?url';
import loserLeavesTownCanvas324 from './art-324.webp?url';
import loserLeavesTownCanvas648 from './art-648.webp?url';
import loserLeavesTownMark from './mark.svg?url';
import loserLeavesTownArt from './art.json';

/** A number of days in figures, "7 days" and never "a week" (`spanWords`), so the ban and the rest are said the same way. */
const days = (n: number) => (n === 1 ? '1 day' : `${n} days`);
const banned = () => days(loserLeavesTown.duel!.banDays);

export const ui: CardUi = {
  key: 'loser-leaves-town',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: loserLeavesTownCanvas, canvasSet: [{ src: loserLeavesTownCanvas324, width: 324 }, { src: loserLeavesTownCanvas648, width: 648 }], mark: loserLeavesTownMark, credit: loserLeavesTownArt.credit, tagline: 'One of you is leaving.' },
  summary: () => `Two characters face each other for one settlement window. Whichever earns less Aura is banned for ${banned()}.`,
  /* A play is checked with no record, so a missing start never reads as an open window. */
  status: (plays) => (plays.some((p) => p.starts !== undefined && Date.parse(p.starts) <= Date.now()) ? 'Matched now' : 'Matched next window'),
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Matches your character with another, from the next settlement to the one after. Whichever earns less Aura in that window is banned for ${banned()}, and a tie bans both. The ban doesn't touch the warn bar or make a later ban longer, and it can be appealed. After a match, a character can't be in another for ${days(loserLeavesTown.duel!.restDays)}.`,
  lasts: () => 'One settlement window',
  max: '1 at a time per character',
  /* The window is the one the server recorded with the play, in UTC, as the log says its times. */
  logPlay: (_config, { starts, ends }) => (starts === undefined || ends === undefined ? undefined
    : `From the settlement of ${utcWhen(starts)} UTC to the settlement of ${utcWhen(ends)} UTC, the two characters are matched. Whichever earns less Aura in that window is banned for ${banned()}; a tie bans both.`),
};
