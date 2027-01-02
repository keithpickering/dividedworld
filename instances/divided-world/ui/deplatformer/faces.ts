/**
 * An avatar for Deplatformer's tower (docs/plans/2027-01-01-deplatformer-plan.md, Task 7): loaded cross-origin so that WebGL may
 * take it, and null where it cannot be read, which leaves a plain head. The URL given is the still, which is what an avatar is
 * everywhere but beside posts and on the profile (docs/plans/2027-01-01-moving-avatars-design.md), so it is never turned into the
 * moving file here.
 */
export type Load = (url: string) => Promise<CanvasImageSource | null>;

export const loadImage: Load = (url) => new Promise((done) => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.onload = () => done(image);
  image.onerror = () => done(null);
  image.src = url;
});

/**
 * The still the climber's head wears: a character's face as `useOwnFaces` (engine/ui/own-faces.ts) has it for the HUD's
 * character, its square avatar and never the portrait, and null (a plain head) where there is no character or it has none.
 */
export const headOf = (face: { readonly avatarSquare?: string | null; readonly avatarPortrait?: string | null } | null | undefined): string | null => face?.avatarSquare ?? null;
