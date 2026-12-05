/**
 * The Chrome button: `kb-button` on a <button>, on the router's Link when given `to`, or on a <span> when given `as="span"` (a label drawn
 * as a button that does nothing). The glyph is decoration in a box of its own, shown only where a theme sets `--kb-button-glyph`, so the
 * accessible name is the label alone. `size` and `primary` write the data attributes base.css keys its small and primary rules on.
 */
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, HTMLAttributes, ReactNode, Ref } from 'react';
import { Link } from '../router.tsx';
import { GLYPHS, type GlyphName } from './glyphs.tsx';

interface Own {
  readonly glyph?: GlyphName;
  readonly size?: 'small';
  readonly primary?: boolean;
  readonly className?: string;
  readonly children?: ReactNode;
}

type LinkProps = Own & { readonly to: string; readonly as?: undefined; readonly ref?: Ref<HTMLAnchorElement> } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children'>;
type SpanProps = Own & { readonly as: 'span'; readonly to?: undefined; readonly ref?: Ref<HTMLSpanElement> } & Omit<HTMLAttributes<HTMLSpanElement>, 'className' | 'children'>;
type ButtonProps = Own & { readonly as?: undefined; readonly to?: undefined; readonly ref?: Ref<HTMLButtonElement> } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>;
export type BoardButtonProps = LinkProps | SpanProps | ButtonProps;

export function BoardButton(props: BoardButtonProps) {
  const { glyph, size, primary, className, children, as, to, ...rest } = props;
  const shared = {
    className: className ? `kb-button ${className}` : 'kb-button',
    'data-kb-size': size,
    'data-kb-primary': primary ? '' : undefined,
  };
  const inside = (
    <>
      {glyph ? <span className="kb-button-glyph" aria-hidden="true">{GLYPHS[glyph]}</span> : null}
      <span className="kb-button-label">{children}</span>
    </>
  );
  if (to !== undefined) return <Link {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)} {...shared} to={to}>{inside}</Link>;
  if (as === 'span') return <span {...(rest as HTMLAttributes<HTMLSpanElement>)} {...shared}>{inside}</span>;
  return <button {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)} {...shared}>{inside}</button>;
}
