import type { InstanceUi } from '../../../../engine/ui/types.ts';
import { secretEmoji } from '../../secret-emoji.ts';

/* The pictures, filed by hash (art/<hash>.svg), joined to the pool by that name as ui/credits.ts joins its files. tools/check-secret-emoji.mjs fails an entry with no picture, so the skip below is only for a build in between. */
const pictures = import.meta.glob<string>('./art/*.svg', { eager: true, query: '?url', import: 'default' });

export const secretEmojiUi: NonNullable<InstanceUi['secretEmoji']> = secretEmoji.flatMap((e) => {
  const art = pictures[`./art/${e.hash}.svg`];
  return art === undefined ? [] : [{ hash: e.hash, name: e.name, art }];
});
