/**
 * The seam (the glass look plan, Task 5; the glass language design, section 7): the one line along the menu bar's foot, the HUD's top
 * edge, and the event band's top and foot. A polyline 2px wide whose stroke is a gradient in user space, from `--kb-glass-seam-dim` at the ends through `-seam-mid` and the
 * neon text color to `-seam-hot` at the hot spot and back, so it is bright where the light is and dim at the ends; and a bloom, `--kb-glass-bloom`
 * blurred, as wide as the hot span and no wider. Nothing else on a glass surface carries a glow along its edge.
 *
 * `hot` is the hot spot's resting place along the width, 0 to 1 (the menu bar's is under the current tab, the HUD's on the aura tab). Unless
 * `parked`, the seam registers its svg with the light (light.ts), and the hot spot follows the light along the width: the light's writes
 * set the two gradients' ends as attributes, with no render, and the light leaving puts the hot spot back at its rest. The HUD's bar is not
 * a pane and the hot spot there is parked on the aura tab.
 *
 * The line's gradient spans the line, its first and last stops dim at the two ends wherever the hot spot stands; a write sets the offsets of
 * the five stops between (the mid, the neon, the hot, the neon, the mid) around the hot spot, held inside the ends. The hot span (the neon
 * to the hot and back to the neon) is a fifth of the width, and the bloom's vector is that span. The stops are classes that read the tokens
 * (base.css), so the seam names no color; under the high key the line is the text color and there is no bloom (base.css).
 */
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { light as pageLight, useLight, type Light } from './light.ts';

export interface SeamProps {
  /** The polyline's points, in the svg's own pixels (the svg is as wide as its holder and its user space is its pixels). */
  readonly points: string;
  /** The hot spot's resting place along the width, 0 to 1. */
  readonly hot: number;
  /** Not registered with the light: the hot spot stays at `hot`. */
  readonly parked?: boolean;
  readonly className?: string;
  /** Where the light is read from; the page's one light unless a test supplies another. */
  readonly source?: Light;
}

/** The hot span's half-width as a share of the width: the line's gradient runs one width, and its hot span is a fifth of that. */
const HOT_HALF = 0.1;
/** The five inner stops' distances from the hot spot, as shares of the width: mid, neon, hot, neon, mid. */
const SEAM_STOPS = [-0.2, -0.1, 0, 0.1, 0.2] as const;
/** How far inside the line's ends an inner stop is held, so the first and last stops stay the dim ones. */
const END = 0.02;

export function Seam({ points, hot, parked = false, className, source = pageLight }: SeamProps) {
  const id = useId().replace(/[^\w-]/g, '');
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const [width, setWidth] = useState(0);
  const line = useRef<SVGLinearGradientElement>(null);
  const bloom = useRef<SVGLinearGradientElement>(null);
  /* The five stops between the dim ends, in order: mid, neon, hot, neon, mid. */
  const stops = useRef<(SVGStopElement | null)[]>([]);
  /* Drawn px per layout px (the menu bar is drawn with CSS `zoom`, and the light's place is in drawn pixels). */
  const zoom = useRef(1);
  /* Where the light has put the hot spot, in layout px as given and not yet held to the width, or null where it has not. */
  const at = useRef<number | null>(null);

  /** Moves the hot spot: a write of attributes, never a render. The spot is held to the line as it stands now, so a width that has since changed cannot strand it. */
  const place = (raw: number | null) => {
    const x = raw === null ? hot * width : Math.min(Math.max(raw, 0), width);
    const share = width > 0 ? x / width : hot;
    line.current?.setAttribute('x2', String(width));
    SEAM_STOPS.forEach((d, i) => stops.current[i]?.setAttribute('offset', String(Math.min(Math.max(share + d, END), 1 - END))));
    bloom.current?.setAttribute('x1', String(x - width * HOT_HALF));
    bloom.current?.setAttribute('x2', String(x + width * HOT_HALF));
  };

  useLayoutEffect(() => {
    if (!svg) return;
    const measure = () => {
      zoom.current = (svg as unknown as { currentCSSZoom?: number }).currentCSSZoom ?? 1;
      setWidth(svg.getBoundingClientRect().width / zoom.current);
    };
    measure();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    watch?.observe(svg);
    /* The observer sees the svg's width change, the window's resize included; the window's event is only the fallback where there is no observer. */
    if (!watch) window.addEventListener('resize', measure);
    return () => { watch?.disconnect(); if (!watch) window.removeEventListener('resize', measure); };
  }, [svg]);

  /* The hot spot rests at `hot` (or stays where the light put it) whenever the width or `hot` changes. */
  useLayoutEffect(() => { place(at.current); });

  useLight(parked ? null : svg, (x) => {
    at.current = x === null ? null : x / zoom.current;
    place(at.current);
  }, source);

  return (
    <svg ref={setSvg} className={className ? `kb-glass-seam ${className}` : 'kb-glass-seam'} aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <defs>
        <linearGradient ref={line} id={`${id}-line`} gradientUnits="userSpaceOnUse" x1="0" y1="0" y2="0">
          <stop offset="0" className="kb-glass-seam-dim" />
          <stop ref={(el) => { stops.current[0] = el; }} offset="0.3" className="kb-glass-seam-mid" />
          <stop ref={(el) => { stops.current[1] = el; }} offset="0.4" className="kb-glass-seam-neon" />
          <stop ref={(el) => { stops.current[2] = el; }} offset="0.5" className="kb-glass-seam-hot" />
          <stop ref={(el) => { stops.current[3] = el; }} offset="0.6" className="kb-glass-seam-neon" />
          <stop ref={(el) => { stops.current[4] = el; }} offset="0.7" className="kb-glass-seam-mid" />
          <stop offset="1" className="kb-glass-seam-dim" />
        </linearGradient>
        <linearGradient ref={bloom} id={`${id}-bloom`} gradientUnits="userSpaceOnUse" y1="0" y2="0">
          <stop offset="0" className="kb-glass-seam-bloom-stop" stopOpacity="0" />
          <stop offset="0.5" className="kb-glass-seam-bloom-stop" />
          <stop offset="1" className="kb-glass-seam-bloom-stop" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline className="kb-glass-seam-bloom" points={points} stroke={`url(#${id}-bloom)`} />
      <polyline className="kb-glass-seam-line" points={points} stroke={`url(#${id}-line)`} />
    </svg>
  );
}
