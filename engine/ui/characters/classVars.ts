/**
 * A class's colors as the custom properties a card or a part reads, the class's fill and its ink and its large-text color, as the Roster and
 * Turn boards draw them (`Tag`'s `{ class }` tone draws a class's chip; the class cards and the Strategy Guide's markers read these). It is
 * drawn only from the player's own rows (`MyCharacter.class`), on the player's own screens, so a class's color never says anything about a
 * character the viewer does not play ("A response never proves a private fact"). The colors are the instance's
 * (`--kb-glass-class-<key>-fill`, `-ink` and `-large`, engine/ui/glass/apply.ts); the engine names none.
 */
import type { CSSProperties } from 'react';

export function classVars(cls: string): CSSProperties {
  return {
    '--kb-class-fill': `var(--kb-glass-class-${cls}-fill)`,
    '--kb-class-ink': `var(--kb-glass-class-${cls}-ink)`,
    '--kb-class-large': `var(--kb-glass-class-${cls}-large)`,
  } as CSSProperties;
}
