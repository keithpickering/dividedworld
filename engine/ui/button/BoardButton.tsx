/**
 * The Chrome button: `kb-button` on a <button>, on the router's Link when given `to`, or on a <span> when given `as="span"` (a label drawn
 * as a button that does nothing). The glyph is decoration in a box of its own, shown only where a theme sets `--kb-button-glyph`, so the
 * accessible name is the label alone. `size` and `primary` write the data attributes base.css keys its small and primary rules on, and
 * `accent` the one its accent rules key on: what kind of button it is (`create`, a button that starts something new; `search`), so a theme
 * may give that kind a face of its own (docs/plans/2026-12-06-button-accents.md). Each accent draws as the button would without it unless
 * a theme sets its tokens.
 */
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentProps, HTMLAttributes, ReactNode, Ref } from 'react';
import { Link } from '../router.tsx';
import { GLYPHS, type GlyphName } from './glyphs.tsx';

interface Own {
  readonly glyph?: GlyphName;
  readonly size?: 'small';
  readonly primary?: boolean;
  readonly accent?: 'create' | 'search';
  readonly className?: string;
  readonly children?: ReactNode;
}

type LinkProps = Own & { readonly as?: undefined } & Omit<ComponentProps<typeof Link>, 'className' | 'children'>;
type SpanProps = Own & { readonly as: 'span'; readonly to?: undefined; readonly ref?: Ref<HTMLSpanElement> } & Omit<HTMLAttributes<HTMLSpanElement>, 'className' | 'children'>;
type ButtonProps = Own & { readonly as?: undefined; readonly to?: undefined; readonly ref?: Ref<HTMLButtonElement> } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>;
export type BoardButtonProps = LinkProps | SpanProps | ButtonProps;

export function BoardButton(props: BoardButtonProps) {
  const { glyph, size, primary, accent, className, children, as, to, ...rest } = props;
  const shared = {
    className: className ? `kb-button ${className}` : 'kb-button',
    ...(size ? { 'data-kb-size': size } : {}),
    ...(primary ? { 'data-kb-primary': '' } : {}),
    ...(accent ? { 'data-kb-accent': accent } : {}),
  };
  const inside = (
    <>
      {glyph ? <span className="kb-button-glyph" aria-hidden="true">{GLYPHS[glyph]}</span> : null}
      <span className="kb-button-label">{children}</span>
    </>
  );
  if (to !== undefined) return <Link {...(rest as Omit<ComponentProps<typeof Link>, 'to'>)} {...shared} to={to}>{inside}</Link>;
  if (as === 'span') return <span {...(rest as HTMLAttributes<HTMLSpanElement>)} {...shared}>{inside}</span>;
  return <button {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)} {...shared}>{inside}</button>;
}
