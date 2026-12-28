/**
 * The finder's chips, the same in the card browser (engine/ui/guide/CardBrowser.tsx) and in the hand's strip
 * (engine/ui/cards/Hand.tsx; the hand-finder design, docs/plans/2026-12-18-hand-finder-design.md, section 2.2): a toggle
 * button for each value, gathered in a named group. Each screen gives the group its own class and styles it there.
 */
import type { ReactNode } from 'react';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';

/** A chip: a toggle button, pressed while its value narrows the cards. */
export function Chip({ on, onPress, children }: { readonly on: boolean; readonly onPress: () => void; readonly children: string }) {
  return <GlassButton size="s" kind={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={onPress}>{children}</GlassButton>;
}

/** A group of chips under its name, which a reader hears as the group's and not a second time. The name's class is the group's with `-name`. */
export function Group({ name, className, children }: { readonly name: string; readonly className: string; readonly children: ReactNode }) {
  return (
    <div className={className} role="group" aria-label={name}>
      <span className={`${className}-name`} aria-hidden="true">{name}</span>
      <ButtonRow>{children}</ButtonRow>
    </div>
  );
}
