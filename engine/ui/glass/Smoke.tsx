/**
 * The glass's smoke: one field of clouds behind every glass surface (the glass polish design,
 * section 6; docs/plans/2026-10-30-glass-to-the-boards-plan.md, section 6, for what it replaced).
 * The field is the instance's (`GlassTheme.smoke.field`): each layer's noise, its place and its loop. A
 * surface is a window onto it: it picks a recipe (`smoke.recipes`), which gives each layer a color
 * and an opacity, and draws each layer as an element whose `mask-image` is the layer's noise,
 * baked when the instance is built and decoded once for the whole page (field.ts), and whose `background-color` is the recipe's
 * color. The elements are laid over an opaque ground (`--kb-glass-ground`), so a page is legible
 * before the masks are decoded and when they never are.
 *
 * The haze is still or it is a loop (docs/plans/2026-12-10-haze-motion-design.md, 2.3 and 2.5). The still masks are drawn first and stand still:
 * they do not slide, they are not animated and they are not compositor layers, held or not. Where the device can play the field's loop
 * (glass/haze-motion.ts, asked here with the field's `motion` and the player's Smoke level, and again when the player's Motion setting changes) the
 * loop's canvas (MotionCanvas.tsx; the page's, the menu bar's and each window over glass draw their own, and the glass root, HazeLoop in haze-motion-react.tsx, asks for it) is laid over the masks when the controller says `ready` and fades in over them
 * (base.css); once it has (`FADE_MS`) the masks are not drawn. If the loop later fails the masks are drawn again. Where it cannot play (no GPU, no
 * source the device decodes well, reduced motion, no `motion` in the field) nothing changes: the still masks are the haze.
 *
 * Windows line up. Each layer is as wide as the viewport (and its own `drift.travel` more, the size the mask was baked at) and is
 * moved by minus its window's own place in the viewport, so the HUD's tab, the hand drawer, a glass
 * page and an overlay show the same clouds in the same place. A window's place is read when it
 * mounts, when the window resizes or scrolls, when its own box changes size (a drawer opening) and
 * when an overlay says it has placed itself (`FIELD_PLACED`). Inside a zoomed window (the HUD below
 * 1440px is drawn with CSS `zoom`) the layers are sized and moved in the window's own pixels, the
 * zoom taken from its box, so they are still the viewport's size and place on the screen.
 *
 * A surface may be given a tint, a class key (`GlassTheme.smoke.tints`): the recipe the instance names for that surface and class replaces the surface's own, and
 * a change of tint is a change of color on the same elements, as a change of surface is. The calm (`useSurfaceStyle`) is the surface's, not the tint's.
 *
 * Moving between surfaces keeps the elements and changes only their color, which base.css fades
 * over the motion feel's screen duration. A layer a recipe gives opacity 0 is still drawn, in
 * transparent color, so a crossing to a surface that uses it fades it in. Under the `low`
 * preference each layer is drawn at a third of its opacity; under `off` no smoke element is drawn
 * and the ground remains, and the decoded masks are let go once no window wants them. The preference
 * is the player's, read from the root's `data-kb-smoke-level` (engine/ui/appearance.ts) and
 * followed as it changes. Below 600px the field's narrow layers are drawn, in the recipe's
 * `narrowColors` or else its first colors, the same rule tools/check-glass-contrast.mjs composites.
 *
 * It says nothing to a screen reader. Where it is not drawn the page loses decoration only.
 *
 * A recipe may carry its own calm (the calm's opacity for its surface, default the theme's): the
 * element that holds a surface's smoke and its text takes useSurfaceStyle's style, so every calm
 * on that text is drawn at the number tools/check-glass-contrast.mjs reads it at.
 */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { FieldLayer, GlassSurface, LayerColor, SmokeRecipe } from '../types.ts';
import { useSmokeLevel } from '../appearance.ts';
import { surfaceCalm } from './apply.ts';
import { CalmScope, useCalmRegions } from './Calm.tsx';
import { FIELD_PLACED, useFieldEnv, useFieldMasks } from './field.ts';
import { fixedAncestor, frameOf } from './smoke-frame.ts';
import { useHazeMotionState } from './haze-motion-react.tsx';
import { MotionCanvas } from './MotionCanvas.tsx';

/** The player's smoke preference (Settings, Accessibility). */
export type SmokeLevel = 'full' | 'low' | 'off';

export interface SmokeProps {
  readonly surface: GlassSurface;
  /**
   * A class key. With one, and a tint the theme names for this surface and the key (`GlassTheme.smoke.tints`), the smoke takes that recipe's colors; otherwise the
   * surface's own. A tint is a surface's recipe once a class is named on it. The layers' elements are kept and only their color changes, as when `surface` changes.
   */
  readonly tint?: string;
  /** Fixes the level; left out, it is the player's preference (Settings, Accessibility). */
  readonly level?: SmokeLevel;
  /**
   * What stands on this smoke: the surface's menu bar, column or panels. The smoke does not wrap it in an element; they are its
   * siblings. Its `CalmRegion`s register with this smoke and are drawn as rects in it (Calm.tsx).
   */
  readonly children?: ReactNode;
  /** Wraps the smoke's own element in a hidden element of this class (the HUD's ground, which has a place and a shape of its own). */
  readonly holder?: string;
  /**
   * Whether this smoke draws the haze's loop on a canvas of its own when the loop plays (Tasks 7 and 8): the page's, the menu bar's and each window over glass (Float, the
   * Overlay's panel, the HUD's tab and drawer) draw the part of the frame their place covers. No smoke asks for the loop: the one request is the glass root's
   * (haze-motion-react.tsx `HazeLoop`), made once for every screen that draws glass, board pages included, so a window over a board page moves too. Left out, the smoke
   * draws the still masks only.
   */
  readonly loop?: boolean;
  /**
   * The layer its loop canvas holds under (glass/smoke-hold.ts): `PAGE_LAYER` for the glass page's own smoke, which a modal hides (the page is bare ground behind it);
   * left out, `CHROME_LAYER`, which a modal leaves playing and a full hold alone holds.
   */
  readonly layer?: string;
}

/** How long the loop takes to fade in over the still masks (base.css, `kb-motion-in`, the motion feel's screen duration, 400ms), after which the masks are not drawn. */
export const FADE_MS = 400;

/** The low preference draws a third of each layer's opacity. */
const LOW = 1 / 3;

/** Where a window stands in the viewport, in the window's own pixels, and how much it is zoomed. */
interface Placement { readonly x: number; readonly y: number; readonly zoom: number }
const HOME: Placement = { x: 0, y: 0, zoom: 1 };

/**
 * The element's place in the viewport, kept current. Measured in a layout effect on mount, so the
 * first frame it draws is already in place, and then on the events that move or resize a window,
 * at most once a frame. `active` false (nothing is drawn) listens to nothing.
 */
function usePlacement(ref: { readonly current: HTMLElement | null }, active: boolean): Placement {
  const [at, setAt] = useState<Placement>(HOME);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const measure = () => {
      const { left, top, zoom } = frameOf(el);
      setAt((was) => (was.x === left / zoom && was.y === top / zoom && was.zoom === zoom ? was : { x: left / zoom, y: top / zoom, zoom }));
    };
    measure();
    let frame: number | null = null;
    const soon = () => { if (frame === null) frame = requestAnimationFrame(() => { frame = null; measure(); }); };
    window.addEventListener('resize', soon);
    /*
     * Only what can move the window is listened to. In the page's flow, any scroll can. A window that is fixed (the HUD's tab, the
     * hand drawer, a glass page's smoke) or inside a fixed element moves with the viewport, so the page scrolling never moves it, and
     * only a scroll inside that element can: listened to there, and nowhere for a fixed window itself. Otherwise every scroll of the
     * page measured every window once a frame.
     */
    const fixed = fixedAncestor(el);
    const scroller = fixed === null ? window : fixed === el ? null : fixed;
    scroller?.addEventListener('scroll', soon, true);
    /* Told by a surface that has just moved itself: measured now, not a frame later, so the clouds are never drawn for a frame at the unplaced offset. */
    window.addEventListener(FIELD_PLACED, measure);
    /* A drawer's `hidden` ending, or a box changing size, moves nothing the events above hear. */
    const grown = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    grown?.observe(el);
    return () => {
      window.removeEventListener('resize', soon);
      scroller?.removeEventListener('scroll', soon, true);
      window.removeEventListener(FIELD_PLACED, measure);
      grown?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [ref, active]);
  return at;
}

export function Smoke({ surface, tint, level: asked, children, holder, loop, layer }: SmokeProps) {
  const { ui } = useKayfa();
  /* The player's preference, as the root is marked (appearance.ts), unless the caller fixes one. */
  const chosen = useSmokeLevel();
  const level = asked ?? chosen;
  const { recipes, surfaces, field, tints } = ui.glass.smoke;
  /* A tint the theme names for this surface and class, if it names a recipe the theme has; else the surface's own recipe. */
  const tinted = tint === undefined ? undefined : tints?.[surface]?.[tint];
  const recipe: SmokeRecipe | undefined = (tinted === undefined ? undefined : recipes[tinted]) ?? recipes[surfaces[surface]];
  const env = useFieldEnv();
  /* Below 600px, the field's narrow layers, in the recipe's narrow colors or its first colors (check-glass-contrast.mjs's narrowColorsOf). */
  const isNarrow = env.narrow && field.narrow !== undefined && field.narrow.length > 0;
  const layers = isNarrow ? field.narrow! : field.layers;
  const colors = useMemo<readonly LayerColor[]>(() => (!recipe ? [] : isNarrow ? recipe.narrowColors ?? recipe.colors.slice(0, layers.length) : recipe.colors), [recipe, isNarrow, layers]);
  const drawn = recipe !== undefined && level !== 'off' && layers.length > 0;
  const urls = useFieldMasks(drawn ? layers : null, isNarrow ? field.masks?.narrow : field.masks?.wide, env.view, env.dpr);
  const root = useRef<HTMLDivElement>(null);
  const at = usePlacement(root, drawn);
  /* The regions standing on this smoke (Calm.tsx): one rect each, in the ground's color, between the layers and the page. */
  const calm = useCalmRegions(root, recipe !== undefined && level !== 'off');
  /* The loop (haze-motion.ts) is followed, not asked for. The masks stand under it while it fades in, and are not drawn once it has, nor once its canvas cannot draw (no context, or a lost one that is not back). */
  const status = useHazeMotionState();
  const playing = !!loop && drawn && status === 'ready';
  const [faded, setFaded] = useState(false);
  const [canDraw, setCanDraw] = useState(true);
  useEffect(() => {
    if (!playing) { setFaded(false); setCanDraw(true); return; }
    const t = setTimeout(() => setFaded(true), FADE_MS);
    return () => clearTimeout(t);
  }, [playing]);
  const stills = !(playing && faded && canDraw);
  /* The layers in runs: those lit from the top stand together under the top light's envelope, in the field's order (the guard composites them in it). */
  const groups = layers.reduce<{ key: string; top: boolean; items: { layer: FieldLayer; i: number }[] }[]>((out, layer, i) => {
    const top = layer.lit === 'top';
    const last = out[out.length - 1];
    if (last && last.top === top) last.items.push({ layer, i });
    else out.push({ key: `${top ? 'top' : 'floor'}${i}`, top, items: [{ layer, i }] });
    return out;
  }, []);
  const topLight = field.lights?.top;
  const scale = level === 'low' ? LOW : 1;
  /* The canvas's colors, the recipe's at the player's level: the same array until one of them changes, so the canvas draws again only for a change. */
  const inks = useMemo(() => colors.map((c) => ({ color: c.color, opacity: c.opacity * scale })), [colors, scale]);
  const smoke = (
    <div ref={root} className="kb-smoke" data-kb-surface={surface} aria-hidden="true">
      <div className="kb-smoke-ground" data-kb-ground="" style={{ background: 'var(--kb-glass-ground)' }} />
      {recipe && level !== 'off' ? (
        /* Marked drawn once every layer has its mask decoded, so a measurement of the smoke (e2e/glass-text.spec.ts) reads it and not the ground alone. */
        <div className="kb-smoke-layers" data-kb-smoke={surfaces[surface]} data-kb-drawn={layers.every((_, i) => urls[i]) ? '' : undefined}>
          {(stills ? groups : []).map((group, g) => {
            const els = group.items.map(({ layer, i }) => {
              const url = urls[i];
              const key = `${isNarrow ? 'n' : 'w'}${i}`;
              if (!url) return null;
              /* A recipe that names no color for this layer draws none of it: no ink, alpha 0. */
              const { color, opacity } = colors[i] ?? { color: undefined, opacity: 0 };
              const { travel } = layer.drift;
              const style = {
                width: `${(env.view.width + travel) / at.zoom}px`,
                height: `${env.view.height / at.zoom}px`,
                /* The recipe's color and opacity are handed over as values; base.css mixes them, so the engine writes no color. */
                '--kb-field-ink': color,
                '--kb-field-alpha': opacity * scale,
                '--kb-field-mask': `url("${url}")`,
                /* A layer inside the top light's element is placed by that element; any other is placed by its own window's place. */
                ...(group.top ? {} : { '--kb-field-x': `${-at.x}px`, '--kb-field-y': `${-at.y}px` }),
              } as CSSProperties;
              return <div key={key} className="kb-smoke-layer" style={style} />;
            });
            if (!group.top) return <Fragment key={group.key}>{els}</Fragment>;
            /*
             * The layers lit from the top stand in one element the size of the field's window, in the viewport's coordinates, whose static
             * envelope is the top light's across the width: the haze is shaped by a light that stays put. Below 600px the light spans
             * the width, so the element is given no place for its light and base.css draws no envelope. The first group's envelope is a
             * veil over the layers and not a mask on the group (`data-kb-veil`, base.css: a mask makes a render surface the haze pays for
             * every frame it drifts); a top group after a floor layer keeps the mask, which hides nothing but its own layers.
             */
            const style = {
              width: `${env.view.width / at.zoom}px`,
              height: `${env.view.height / at.zoom}px`,
              '--kb-field-x': `${-at.x}px`,
              '--kb-field-y': `${-at.y}px`,
              ...(isNarrow || !topLight ? {} : { '--kb-top-at': topLight.at, '--kb-top-spread': topLight.spread }),
            } as CSSProperties;
            return <div key={group.key} className="kb-smoke-top" data-kb-veil={g === 0 ? '' : undefined} style={style}>{els}</div>;
          })}
        </div>
      ) : null}
      {playing ? <MotionCanvas surface={surface} colors={inks} layers={layers} at={at} view={env.view} top={isNarrow ? undefined : topLight} onLive={setCanDraw} {...(layer !== undefined ? { layer } : {})} /> : null}
      {recipe && level !== 'off' ? calm.entries.map((e) => <div key={e.id} ref={calm.refOf(e)} className="kb-smoke-calm" />) : null}
    </div>
  );
  return (
    <CalmScope value={calm.field}>
      {holder === undefined ? smoke : <div className={holder} aria-hidden="true">{smoke}</div>}
      {children}
    </CalmScope>
  );
}

/**
 * The style a surface's own element carries, beside its smoke: the calm its recipe asks for, so
 * the text on it stands in the calm the contrast guard reads it at (surfaceCalm, apply.ts). The
 * element is the one that holds both the smoke and the surface's text.
 */
export function useSurfaceStyle(surface: GlassSurface): CSSProperties | undefined {
  const { ui } = useKayfa();
  return surfaceCalm(ui.glass, surface) as CSSProperties | undefined;
}
