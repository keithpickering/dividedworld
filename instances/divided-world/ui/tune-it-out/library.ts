/**
 * Tune It Out's clip library as the build finds it: the owner's manifest (`clips/clips.json`, each row's key and caption, in the order the owner listed them) and the URL of every
 * `.webm`, `.mp4` and `.srt` beside it. Nothing here decides anything: `channels.ts` builds the channels from these two, and its test mocks this file, because `import.meta.glob` is
 * Vite's and does not exist under plain node.
 */
import manifest from './clips/clips.json';

export interface ClipRow { readonly key: string; readonly caption: string }

/** The manifest's rows, in order. */
export const MANIFEST: readonly ClipRow[] = manifest as readonly ClipRow[];

/** Each file's URL, by its path (`./clips/<key>.<ext>`). Without a clip there is nothing to match, and this is empty. */
export const URLS: Readonly<Record<string, string>> = import.meta.glob('./clips/*.{webm,mp4,srt}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
