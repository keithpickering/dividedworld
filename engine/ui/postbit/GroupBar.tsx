/**
 * A member group's rank bar (docs/plans/2026-12-13-group-bars-design.md): one `span` holding the group's words as text, which the stylesheet draws
 * as a 72 by 11 pixel bar (a game piece whole, so no theme restyles it). The words are the group's singular badge ("Regular") where it has one,
 * else its name; they are as the instance wrote them, and the capitals are the stylesheet's, so a screen reader reads "Regulars" and not a picture.
 *
 * The group's color is the instance's, inline as `--kb-group-color`. The face is `data-kb-face`: `art` where the instance gave the group a picture
 * (the picture is inline as `--kb-bar-art`), else `stripe` for a striped group (how a punishment group reads at a glance), else `hatch`.
 * A staff office has a bar of its own (`OfficeBar`), hatched, in the instance's color for the office where it names one.
 *
 * Public: a character's group is public (characters_public), and so is its look.
 */
import type { CSSProperties, JSX } from 'react';
import type { ScreenSettings } from '../data/api.ts';
import './postbit.css';

export type GroupLook = Pick<ScreenSettings['groups'][number], 'key' | 'name' | 'badge' | 'color' | 'stripe'>;

/** A URL as a CSS string inside `url("...")`: a quote, a backslash or a parenthesis is escaped, and a line break is written as an escape, so the value stays one. */
function cssUrl(url: string): string {
  return `url("${url.replace(/[\\"()]/gu, '\\$&').replace(/\r?\n|\r|\f/gu, '\\a ')}")`;
}

/** A group's bar. `art` is the URL of the group's 72 by 11 picture, where the instance has one; an empty or blank one is none. */
export function GroupBar({ look, art }: { readonly look: GroupLook; readonly art?: string; readonly smooth?: string }): JSX.Element {
  const url = art?.trim();
  const face = url ? 'art' : look.stripe ? 'stripe' : 'hatch';
  const style = { '--kb-group-color': look.color, ...(url ? { '--kb-bar-art': cssUrl(url) } : {}) } as CSSProperties;
  return (
    <span className="kb-group-bar" data-kb-face={face} style={style}>
      {look.badge ?? look.name}
    </span>
  );
}

export type BarOffice = 'boss' | 'mod';
export const OFFICE_WORDS: { readonly boss: 'Administrator'; readonly mod: 'Moderator' } = { boss: 'Administrator', mod: 'Moderator' };

/** A staff office's bar. `color` is the instance's #rrggbb for the office, where it names one. */
export function OfficeBar({ office, color }: { readonly office: BarOffice; readonly color?: string }): JSX.Element {
  return (
    <span className="kb-group-bar" data-kb-office={office} data-kb-face="hatch" style={color ? ({ '--kb-group-color': color } as CSSProperties) : undefined}>
      {OFFICE_WORDS[office]}
    </span>
  );
}
