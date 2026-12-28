/**
 * The Chrome button: `kb-button` on a <button>, on the router's Link when given `to`, or on a <span> when given `as="span"` (a label drawn
 * as a button that does nothing). The glyph is decoration in a box of its own, shown only where a theme sets `--kb-button-glyph`, so the
 * accessible name is the label alone. `size` and `primary` write the data attributes base.css keys its small and primary rules on, and
 * `accent` the one its accent rules key on: what kind of button it is (`create`, a button that starts something new; `search`), so a theme
 * may give that kind a face of its own (docs/plans/2026-12-06-button-accents.md). Each accent draws as the button would without it unless
 * a theme sets its tokens.
 *
 * A <button> that loads clicks as it is pressed, as a 2003 board's form post did (the press-and-landing-sounds design, section 3): it plays
 * the instance's `boardSounds.navigate`, before its own `onClick`, and marks the press so that a move it starts does not click again. One
 * that only works the page it is on says `press="quiet"`; a disabled or `aria-disabled` one says nothing. A link takes no `press`, since the
 * move it starts clicks, and neither does a span. It only plays: `NavClick` warms the key for the whole app.
 */
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentProps, HTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import { useSound } from '../audio/sound.ts';
import { useKayfaIfAny } from '../context.tsx';
import { CLICK_PLAY, markPress } from '../frame/nav-click.ts';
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

type LinkProps = Own & { readonly as?: undefined; readonly press?: undefined } & Omit<ComponentProps<typeof Link>, 'className' | 'children'>;
type SpanProps = Own & { readonly as: 'span'; readonly to?: undefined; readonly press?: undefined; readonly ref?: Ref<HTMLSpanElement> } & Omit<HTMLAttributes<HTMLSpanElement>, 'className' | 'children'>;
type ButtonProps = Own & { readonly as?: undefined; readonly to?: undefined; readonly press?: 'loads' | 'quiet'; readonly ref?: Ref<HTMLButtonElement> } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>;
export type BoardButtonProps = LinkProps | SpanProps | ButtonProps;

export function BoardButton(props: BoardButtonProps) {
  const { glyph, size, primary, accent, className, children, as, to, press, ...rest } = props;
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
  return <PressButton {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)} {...shared} press={press}>{inside}</PressButton>;
}

/** The <button> form, apart so that only it asks for the page's sound. A `ref` is among its props. */
function PressButton({ press = 'loads', onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { readonly press?: 'loads' | 'quiet' | undefined; readonly ref?: Ref<HTMLButtonElement> }) {
  /* Outside a KayfaProvider there is no key, and the press is silent. */
  const key = useKayfaIfAny()?.ui.boardSounds?.navigate;
  const sound = useSound();
  const clicked = (e: MouseEvent<HTMLButtonElement>) => {
    const off = rest.disabled || rest['aria-disabled'] === true || rest['aria-disabled'] === 'true';
    if (press === 'loads' && !off) {
      markPress();
      if (key) void sound.play(key, CLICK_PLAY);
    }
    onClick?.(e);
  };
  return <button {...rest} onClick={clicked} />;
}
