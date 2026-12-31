/**
 * The icon of an alert, as its look says (icons.ts): a drawing in the text's color, or the mark of the card played, in a square frame. The caller sets
 * the size and the ink (`data-kb-alert-ink`, alert-icon.css): Alerts' rows and the toasts draw it, and the toasts' notices about the player's own press.
 *
 * The drawings are Phosphor's Bold weight (engine/ui/button/phosphor/), the board buttons' own; four are drawn here in Bold's 24-unit line, since
 * Phosphor has no true picture of a card going off, a title belt, a lost belt or a trophy taken back (docs/plans/2026-12-30-alert-icons-design.md,
 * section 3). Decorative: the words beside it say what happened and how it went, so it is hidden from a screen reader.
 */
import type { ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import { PHOSPHOR_BOLD_ALERTS } from '../button/phosphor/alerts.ts';
import { PHOSPHOR_BOLD } from '../button/phosphor/paths.ts';
import type { AlertGlyph, AlertLook } from './icons.ts';
import './alert-icon.css';

const PATHS = { ...PHOSPHOR_BOLD, ...PHOSPHOR_BOLD_ALERTS };
const drawn = (name: keyof typeof PATHS): ReactNode => <path d={PATHS[name]} />;

const strokes = (children: ReactNode): ReactNode => <g fill="none" stroke="currentColor" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round">{children}</g>;
const SLASH = strokes(<path d="M48 40 208 216" />);
const STRAP = <><circle cx="128" cy="128" r="56" /><path d="M74 92H28a12 12 0 0 0-12 12v48a12 12 0 0 0 12 12H74M182 92h46a12 12 0 0 1 12 12v48a12 12 0 0 1-12 12H182" /></>;
const OWN: Readonly<Record<'trap-card' | 'title-belt' | 'title-belt-slash' | 'trophy-slash', ReactNode>> = {
  'trap-card': <>{strokes(<rect x="52" y="28" width="152" height="200" rx="12" />)}<path d="M144 64 88 140H122L112 192 168 116H134Z" /></>,
  'title-belt': <>{strokes(STRAP)}<path d="M128 96l9.5 20.5 22.5 2.7-16.6 15.3 4.4 22.2L128 145.7l-19.8 11 4.4-22.2L96 119.2l22.5-2.7Z" /></>,
  'title-belt-slash': <>{strokes(STRAP)}{SLASH}</>,
  'trophy-slash': <>{drawn('trophy')}{SLASH}</>,
};

const isOwn = (glyph: AlertGlyph): glyph is keyof typeof OWN => glyph in OWN;

export function AlertIcon({ look, className }: { readonly look: AlertLook; readonly className?: string }) {
  const { ui } = useKayfa();
  if ('card' in look) {
    return (
      <span className={className === undefined ? 'kb-alert-card' : `kb-alert-card ${className}`} aria-hidden="true" data-kb-card={look.card} data-kb-over={look.over ? '' : undefined}>
        <img src={ui.cards.find((c) => c.key === look.card)?.art.mark} alt="" />
      </span>
    );
  }
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 256 256" fill="currentColor">
      {isOwn(look.glyph) ? OWN[look.glyph] : drawn(look.glyph)}
    </svg>
  );
}
