// STUB (acceptance pack, guide polaroid, Task 1): the drawing's props as the spec gives them; the component raises. The build replaces this file.
import type { ReactElement } from 'react';

export interface PixelArtModule {
  readonly width: number;
  readonly height: number;
  readonly paths: readonly { readonly fill: string; readonly d: string }[];
  readonly raster: string;
}

export function PixelArt(_props: { readonly art: PixelArtModule; readonly className?: string }): ReactElement {
  throw new Error('not built');
}
