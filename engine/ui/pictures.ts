/**
 * How the engine's pictures in a post load (an avatar, a portrait, worn gear, a trophy, an `[img]`, a `[video]`'s thumbnail, a mention's face): lazily, so a long page fetches only what
 * comes near the screen, except under a row's fold (thread/fold.tsx, `FoldedRow`), which provides `true` for as long as the row folds. A lazy picture in a
 * hidden row is never fetched, so it has no size when the fold measures the row it opens; loaded eagerly while the row is shut, every picture has its size
 * by the press, and the row opens to its real height (issue #1880). One that has not arrived by the press (a slow connection) is caught as it lands, while the
 * row opens (fold.tsx, `useFoldMotion`; issue #1893). Nothing else on the board is made eager.
 */
import { createContext, useContext } from 'react';

export const EagerPicturesCtx = createContext(false);

/** The `loading` of a picture drawn here: `eager` under a fold, else `lazy`. */
export const usePictureLoading = (): 'eager' | 'lazy' => (useContext(EagerPicturesCtx) ? 'eager' : 'lazy');
