/** A pixel-art PNG imported as `x.png?pixel-art` is its grid and shapes, read from the file at build time (tools/pixel-art.mjs). */
declare module '*.png?pixel-art' {
  import type { PixelArtModule } from './pixel-art.tsx';
  const art: PixelArtModule;
  export default art;
}
