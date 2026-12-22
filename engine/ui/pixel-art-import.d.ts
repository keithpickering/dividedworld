/** A pixel-art PNG imported as `x.png?pixel-art` is its grid and shapes, read from the file at build time (tools/pixel-art.mjs).
 * Not named `pixel-art.d.ts`: TypeScript drops a declaration file that shares its base name with `pixel-art.tsx`, and the
 * import would not resolve. */
declare module '*.png?pixel-art' {
  import type { PixelArtModule } from './pixel-art.tsx';
  const art: PixelArtModule;
  export default art;
}
