/**
 * The icon of an alert's kind, in the kind's ink (set by the caller's `color`): the shapes Alerts' rows and the toasts both draw. Followed threads,
 * quotes and mentions in the neon, cards, traps and rulings in the salty, settlements, gifts, trades and hints in the ready, news and the code of conduct in the pale (alerts.css, toasts.css).
 *
 * And the icon of what became of the player's own press, for the page's notices (Toasts.tsx): a check in the neon where it worked, a cross in the salty
 * where it did not, and a question mark in the ready where no answer came back, each in a ring no alert has, so the shape tells them apart without the ink.
 */
import type { ReactNode } from 'react';
import type { AlertKind } from '../../rules/alerts.ts';
import type { AlertLook } from './icons.ts';

export const SHAPES: Readonly<Record<AlertKind, ReactNode>> = {
  followed: <><path d="M6 7h20M6 13h20M6 19h13" strokeWidth="2.2" strokeLinecap="round" fill="none" /><circle cx="24" cy="22" r="4" fill="currentColor" stroke="none" /></>,
  quote: <><path d="M6 9h20v12H15l-6 5v-5H6z" fill="none" strokeWidth="2.2" strokeLinejoin="round" /><path d="M11 14h10M11 17.5h6" strokeWidth="2" strokeLinecap="round" /></>,
  /* A quote's bubble with a slash through its words: the quote is not what it seems. */
  framed: <><path d="M6 9h20v12H15l-6 5v-5H6z" fill="none" strokeWidth="2.2" strokeLinejoin="round" /><path d="M12 19l8-7" strokeWidth="2" strokeLinecap="round" /></>,
  /* An @ in a quote's bubble: a post names this character. */
  mention: <><path d="M6 9h20v12H15l-6 5v-5H6z" fill="none" strokeWidth="2.2" strokeLinejoin="round" /><circle cx="16" cy="15" r="1.6" fill="none" strokeWidth="1.6" /><path d="M17.6 15v1a1.2 1.2 0 0 0 2.4 0V15a4 4 0 1 0-1.6 3.2" fill="none" strokeWidth="1.6" strokeLinecap="round" /></>,
  cardOnYours: <><rect x="8" y="5" width="16" height="22" rx="2" fill="none" strokeWidth="2.2" /><path d="M12 12l8 8M20 12l-8 8" strokeWidth="2" strokeLinecap="round" /></>,
  cardEnded: <><rect x="8" y="5" width="16" height="22" rx="2" fill="none" strokeWidth="2.2" /><path d="M12 16h8" strokeWidth="2.2" strokeLinecap="round" /></>,
  trapStruck: <><path d="M7 25h12M10 21h6M13 21V13" strokeWidth="2.2" strokeLinecap="round" fill="none" /><rect x="11" y="4" width="14" height="7" rx="1" transform="rotate(35 18 7.5)" fill="none" strokeWidth="2.2" /></>,
  trapSprang: <><path d="M7 25h12M10 21h6M13 21V13" strokeWidth="2.2" strokeLinecap="round" fill="none" /><rect x="11" y="4" width="14" height="7" rx="1" transform="rotate(35 18 7.5)" fill="none" strokeWidth="2.2" /></>,
  ruling: <><path d="M7 25h12M10 21h6M13 21V13" strokeWidth="2.2" strokeLinecap="round" fill="none" /><rect x="11" y="4" width="14" height="7" rx="1" transform="rotate(35 18 7.5)" fill="none" strokeWidth="2.2" /></>,
  /* A cup and a belt buckle: the character was given a trophy, or lost the belt. */
  trophy: <path d="M9 5h14v6a7 7 0 0 1-14 0zM9 8H5a4 4 0 0 0 4 5M23 8h4a4 4 0 0 1-4 5M16 18v4M11 27h10M13 22h6" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
  beltBack: <><rect x="4" y="11" width="24" height="10" rx="2" fill="none" strokeWidth="2.2" /><path d="M13 12v8h6v-8z" fill="none" strokeWidth="2" strokeLinejoin="round" /></>,
  beltLost: <><rect x="4" y="11" width="24" height="10" rx="2" fill="none" strokeWidth="2.2" /><path d="M13 12v8h6v-8z" fill="none" strokeWidth="2" strokeLinejoin="round" /><path d="M5 27L27 5" strokeWidth="2.2" strokeLinecap="round" /></>,
  /* A wrapped box with a ribbon: a gift reached the character. */
  gift: <><rect x="5" y="13" width="22" height="14" fill="none" strokeWidth="2.2" /><path d="M4 9h24v4H4zM16 9v18" fill="none" strokeWidth="2.2" /><path d="M16 9c-2-5-8-4-6 0M16 9c2-5 8-4 6 0" fill="none" strokeWidth="2" strokeLinecap="round" /></>,
  /* Two arrows passing each other: an offer of the player's was taken. */
  tradeTaken: <path d="M5 11h19M19 6l5 5-5 5M27 21H8M13 16l-5 5 5 5" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
  /* The same arrows with a clock's face under them: an offer ran out its time. */
  tradeExpired: <><path d="M5 9h15M16 4l5 5-5 5" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><circle cx="16" cy="22" r="6" fill="none" strokeWidth="2.2" /><path d="M16 19v3l2.5 1.5" fill="none" strokeWidth="2" strokeLinecap="round" /></>,
  /* The arrows struck through: an admin closed the offer. */
  tradeClosed: <><path d="M5 11h19M19 6l5 5-5 5M27 21H8M13 16l-5 5 5 5" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 27L27 5" strokeWidth="2.2" strokeLinecap="round" /></>,
  /* A page with a check: real moderation of a post, out of the fiction. */
  conduct: <><path d="M8 4h12l4 4v20H8z" fill="none" strokeWidth="2.2" strokeLinejoin="round" /><path d="M12 17l3 3 6-7" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></>,
  hint: <path d="M16 4c1 5 7 7 7 14a7 7 0 0 1-14 0c0-4 2-6 3-8 1 3 2 4 4 4-1-4-1-7 0-10z" fill="none" strokeWidth="2.2" strokeLinejoin="round" />,
  settlement: <><circle cx="16" cy="16" r="10" fill="none" strokeWidth="2.2" /><path d="M16 10v6l4 3" strokeWidth="2.2" strokeLinecap="round" fill="none" /></>,
  update: <><rect x="5" y="6" width="22" height="20" fill="none" strokeWidth="2.2" /><path d="M5 11h22M10 16h12M10 20h8" strokeWidth="2" strokeLinecap="round" /></>,
  seasonNews: <path d="M9 5h14v6a7 7 0 0 1-14 0zM9 8H5a4 4 0 0 0 4 5M23 8h4a4 4 0 0 1-4 5M16 18v4M11 27h10M13 22h6" fill="none" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />,
};

/** What became of the player's own press. */
export type NoticeOutcome = 'worked' | 'didNot' | 'unknown';

const RING = <circle cx="16" cy="16" r="12" fill="none" strokeWidth="2.2" />;
const OUTCOMES: Readonly<Record<NoticeOutcome, ReactNode>> = {
  worked: <>{RING}<path d="M10 16.5l4.5 4.5 8-9.5" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></>,
  didNot: <>{RING}<path d="M11.5 11.5l9 9M20.5 11.5l-9 9" fill="none" strokeWidth="2.2" strokeLinecap="round" /></>,
  unknown: <>{RING}<path d="M12.5 13a3.5 3.5 0 1 1 5.2 3c-1.2.7-1.7 1.3-1.7 2.5" fill="none" strokeWidth="2.2" strokeLinecap="round" /><circle cx="16" cy="22.5" r="1.4" fill="currentColor" stroke="none" /></>,
};
const DRAWN: Readonly<Record<AlertKind | NoticeOutcome, ReactNode>> = { ...SHAPES, ...OUTCOMES };

/** Stub: `look` is taken and not yet drawn. */
export function AlertIcon({ kind = 'ruling', className }: { readonly kind?: AlertKind | NoticeOutcome; readonly look?: AlertLook; readonly className?: string }) {
  return <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 32 32" stroke="currentColor">{DRAWN[kind]}</svg>;
}
