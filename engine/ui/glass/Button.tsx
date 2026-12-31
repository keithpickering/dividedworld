import type { AnchorHTMLAttributes, ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import { Link } from '../router.tsx';
import { usePendingControl } from './claims.tsx';
import { plainClick } from './keys.ts';
import { useInDialog } from './Overlay.tsx';
import type { GlassCue } from './cues.ts';
import { Spinner } from './Spinner.tsx';
import { useCue, useWarmCue } from './useCue.ts';

export type GlassButtonKind = 'primary' | 'secondary' | 'quiet';
export type GlassButtonSize = 'm' | 's';
/** A tone other than the neon: `ready` is gold (the ready and the earned), `salty` is Salty pink (a spend). None is the neon. */
export type GlassButtonTone = 'salty' | 'ready';

/** A tone is a primary's: it is typed on `kind: 'primary'` and nowhere else. */
type Kinded =
  | { readonly kind?: GlassButtonKind; readonly tone?: undefined }
  | { readonly kind: 'primary'; readonly tone?: GlassButtonTone };
type Common = Kinded & {
  readonly size?: GlassButtonSize;
  readonly children?: ReactNode;
  /** A wait is out: the label gives way to the spinner and a press does nothing. The control is not `disabled`, so focus stays. */
  readonly busy?: boolean;
  /** What a press sounds: a cue of the glass, or `null` for none. By default `dead` when the button is `aria-disabled`, `dialog.confirm` for a primary inside an Overlay, else the kind's `btn.*`. Nothing sounds while busy. */
  readonly cue?: GlassCue | null;
};
/** Without `to`, a button and its props. */
type AsButton = Common & { readonly to?: undefined; /** Another press of its group is out. */ readonly held?: boolean; readonly ref?: Ref<HTMLButtonElement> } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;
/** With `to`, the router's Link and an anchor's props (plus `state`, `replace` and `early`, which the router's Link takes, and `disabled`, which a link has no attribute for). */
type AsLink = Common & { readonly to: string; readonly ref?: Ref<HTMLAnchorElement>; readonly disabled?: boolean; readonly state?: unknown; readonly replace?: boolean; readonly early?: boolean } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'>;
export type GlassButtonProps = AsButton | AsLink;

/**
 * The glass's skewed control, the one every screen draws instead of a button of its own. Its
 * measure comes from the control tokens (tokens.css) and its kind from the fills the glass's
 * primary, secondary and quiet controls have always had (parts.css). The label is held upright
 * inside the skew, in one grid cell with the spinner, so the width is the label's whether or not
 * it is busy. A link with `to` is busy, too, while the load it started is out. A link that is
 * disabled is an anchor with no href: it goes nowhere and leaves the tab order. A link it draws carries `data-kb-cue`: it sounds its own cue, so the page's link tap (Page.tsx) leaves it alone.
 *
 * `tone` is a primary's, and typed on a primary alone: `ready` (gold, as the neon is for an ordinary control) is a gold border and ink at rest and the gold fill
 * lit, and `salty` (a spend) is the Salty fill at rest and lit with the light's shine. The control says it with `data-kb-tone`, which `.kb-glass-lit` reads too (parts.css).
 */
export function GlassButton(props: GlassButtonProps) {
  const { kind = 'secondary', size = 'm', tone, children, className } = props;
  const toneAttr = tone === undefined ? {} : { 'data-kb-tone': tone };
  const { source, pending } = usePendingControl(props.to !== undefined);
  const busy = props.busy === true || pending;
  const cls = `kb-glass-button kb-glass-skew${className ? ` ${className}` : ''}`;
  const label = <span className="kb-glass-upright"><span className="kb-glass-label">{children}</span><Spinner /></span>;
  const play = useCue();
  const inDialog = useInDialog();
  const asked = props.cue;
  const disabledNow = props['aria-disabled'] === true || props['aria-disabled'] === 'true' || (props.to !== undefined && props.disabled === true);
  /* The note of a press that is not busy, fetched while the button is drawn so its first press is not dropped as late. */
  const note: GlassCue | null = asked === null ? null : asked ?? (disabledNow ? 'dead' : kind === 'primary' && inDialog ? 'dialog.confirm' : `btn.${kind}`);
  useWarmCue(note);
  const sound = () => {
    if (note !== null) play(note);
  };
  const busyAttr = busy ? { 'aria-busy': true as const } : {};
  if (props.to !== undefined) {
    const { kind: _k, size: _s, tone: _o, children: _c, className: _n, busy: _b, cue: _q, to, disabled, onClick, state, replace, early, ...anchor } = props;
    if (disabled === true || anchor['aria-disabled'] === true || anchor['aria-disabled'] === 'true') {
      const { href: _h, target: _t, rel: _r, download: _d, tabIndex: _i, ...rest } = anchor;
      return <a {...rest} role="link" aria-disabled="true" data-kb-cue="" onClick={(e) => { if (plainClick(e)) sound(); }} className={cls} data-kb-kind={kind} data-kb-size={size} {...toneAttr}><span className="kb-glass-upright"><span className="kb-glass-label">{children}</span></span></a>;
    }
    const press = (e: MouseEvent<HTMLAnchorElement>) => {
      if (busy) { e.preventDefault(); return; }
      if (plainClick(e)) sound();
      onClick?.(e);
    };
    return <Link {...anchor} {...busyAttr} data-kb-cue="" wait="own" to={to} source={source} state={state} replace={replace} early={early} onClick={press} className={cls} data-kb-kind={kind} data-kb-size={size} {...toneAttr}>{label}</Link>;
  }
  const { kind: _k, size: _s, tone: _o, children: _c, className: _n, busy: _b, cue: _q, to: _t, type, onClick, ...rest } = props;
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (busy) { e.preventDefault(); return; }
    sound();
    onClick?.(e);
  };
  return <button type={type ?? 'button'} {...rest} {...busyAttr} onClick={press} className={cls} data-kb-kind={kind} data-kb-size={size} {...toneAttr}>{label}</button>;
}

/** Controls side by side: the row breaks between them and never inside one. */
export function ButtonRow({ children, align }: { readonly children?: ReactNode; readonly align?: 'start' | 'end' | 'center' }) {
  return <div className="kb-button-row" data-kb-align={align}>{children}</div>;
}
