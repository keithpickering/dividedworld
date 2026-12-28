/**
 * The drawing of a pixel-art module (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 1): one `svg` on the grid's own viewBox, the 1×
 * raster under the vector squares, one `path` for each color in order.
 *
 * The raster is under the shapes so that the seams a fractional size leaves between adjacent squares show the neighboring color and not
 * the page. It is a picture, so it is hidden from a screen reader (the caller names it) and keeps its colors under forced colors.
 */
import type { CSSProperties, ReactElement } from 'react';

export interface PixelArtModule {
  readonly width: number;
  readonly height: number;
  readonly paths: readonly { readonly fill: string; readonly d: string }[];
  readonly raster: string;
}

const SVG_STYLE: CSSProperties = { width: '100%', height: 'auto', forcedColorAdjust: 'none' };
const IMAGE_STYLE: CSSProperties = { imageRendering: 'pixelated' };

export function PixelArt({ art, className }: { readonly art: PixelArtModule; readonly className?: string }): ReactElement {
  return (
    <svg
      viewBox={`0 0 ${art.width} ${art.height}`}
      aria-hidden="true"
      focusable="false"
      shapeRendering="geometricPrecision"
      className={className}
      style={SVG_STYLE}
    >
      <image href={art.raster} width={art.width} height={art.height} preserveAspectRatio="none" style={IMAGE_STYLE} />
      {art.paths.map((p) => (
        <path key={p.fill} fill={p.fill} d={p.d} />
      ))}
    </svg>
  );
}
