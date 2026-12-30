/**
 * A member group's rank bar (docs/plans/2026-12-13-group-bars-design.md, docs/plans/2026-12-13-bar-styles-design.md): one `span` holding the group's
 * words as text, which the stylesheet draws as a game piece whole, in one of three styles the root's `data-kb-bars` names: `pixel` (72 by 11 pixels
 * shown at 144 by 22), `flat`, or none, which is the gel bar (the flat bar is the gel bar with its gloss, rounding and shadow taken off; both are 144 by 19). A theme
 * picks the style by name and draws none of it. The words are the group's singular badge ("Regular") where it has one, else its name; they are as the
 * instance wrote them, and the capitals are the stylesheet's, so a screen reader reads "Regulars" and not a picture.
 *
 * The group's color is the instance's, inline as `--kb-group-color`. The pixel style reads `data-kb-face`: `art` where the instance gave the group a
 * picture (inline as `--kb-bar-art`), else `stripe` for a striped group (how a punishment group reads at a glance), else `hatch`. The gel and flat
 * styles read `data-kb-ground` (`stripe` for a striped group, else `plain`) and `data-kb-smooth`, present where the group has a 144 by 19 picture
 * (inline as `--kb-bar-smooth`), and never the face. A staff office has a bar of its own (`OfficeBar`), plain, in the instance's color for the office
 * where it names one, and never smooth. A class its player made public has one too (`ClassBar`), plain, in the class's color.
 * While a character is banned, a striped bar in the engine's own color (`BannedBar`) stands in place of its group's.
 *
 * Public: a character's group is public (characters_public), and so is its look. A class is drawn only from a reveal (reveals.ts).
 */
import type { CSSProperties, JSX } from 'react';
import type { ScreenSettings } from '../data/api.ts';
import './postbit.css';

export type GroupLook = Pick<ScreenSettings['groups'][number], 'key' | 'name' | 'badge' | 'color' | 'stripe'>;

/** A URL as a CSS string inside `url("...")`: a quote, a backslash or a parenthesis is escaped, and a line break is written as an escape, so the value stays one. */
function cssUrl(url: string): string {
  return `url("${url.replace(/[\\"()]/gu, '\\$&').replace(/\r?\n|\r|\f/gu, '\\a ')}")`;
}

/** A group's bar. `art` is the URL of the group's 72 by 11 picture for the pixel bar; `smooth` the URL of its 144 by 19 picture for the gel and flat bars. An empty or blank one is none. */
export function GroupBar({ look, art, smooth }: { readonly look: GroupLook; readonly art?: string; readonly smooth?: string }): JSX.Element {
  const url = art?.trim();
  const smoothUrl = smooth?.trim();
  const face = url ? 'art' : look.stripe ? 'stripe' : 'hatch';
  const style = {
    '--kb-group-color': look.color,
    ...(url ? { '--kb-bar-art': cssUrl(url) } : {}),
    ...(smoothUrl ? { '--kb-bar-smooth': cssUrl(smoothUrl) } : {}),
  } as CSSProperties;
  return (
    <span className="kb-group-bar" data-kb-face={face} data-kb-ground={look.stripe ? 'stripe' : 'plain'} data-kb-smooth={smoothUrl ? '' : undefined} style={style}>
      {look.badge ?? look.name}
    </span>
  );
}

/**
 * The bar in place of a banned character's group while its ban holds: striped as a punishment group's is, in the engine's own color
 * (`--kb-banned-bar-color`, which a theme may set). The word is in capitals in the text itself. `until` is the ban's last day in words, for a screen reader.
 */
export function BannedBar({ until }: { readonly until: string }): JSX.Element {
  return (
    <span className="kb-group-bar" data-kb-banned="" data-kb-face="stripe" data-kb-ground="stripe">
      BANNED<span className="kb-visually-hidden"> until {until}</span>
    </span>
  );
}

export type BarOffice = 'boss' | 'mod';
export const OFFICE_WORDS: { readonly boss: 'Administrator'; readonly mod: 'Moderator' } = { boss: 'Administrator', mod: 'Moderator' };

/** A staff office's bar. `color` is the instance's #rrggbb for the office, where it names one. */
export function OfficeBar({ office, color }: { readonly office: BarOffice; readonly color?: string }): JSX.Element {
  return (
    <span className="kb-group-bar" data-kb-office={office} data-kb-face="hatch" data-kb-ground="plain" style={color ? ({ '--kb-group-color': color } as CSSProperties) : undefined}>
      {OFFICE_WORDS[office]}
    </span>
  );
}

/** The bar of a class its player made public: the class's name alone, in `color`, its badge's fill in the glass, so a class is one color wherever it is said. The profile says when it was revealed. */
export function ClassBar({ cls, name, color }: { readonly cls: string; readonly name: string; readonly color?: string }): JSX.Element {
  return (
    <span className="kb-group-bar" data-kb-class={cls} data-kb-face="hatch" data-kb-ground="plain" style={color ? ({ '--kb-group-color': color } as CSSProperties) : undefined}>
      {name}
    </span>
  );
}
