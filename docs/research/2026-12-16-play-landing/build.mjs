// Packs bench.src.html and the three cards' art into play-landing.html, one file with nothing to fetch.
// Run from the repository's root: node docs/research/2026-12-16-play-landing/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cards = join(here, '../../../instances/divided-world/ui/cards');
const art = (key) => `data:image/webp;base64,${readFileSync(join(cards, key, 'art.webp')).toString('base64')}`;
const html = readFileSync(join(here, 'bench.src.html'), 'utf8')
  .replace('__ART_WHOOPS__', art('whoops'))
  .replace('__ART_FAB__', art('feelin-fab'))
  .replace('__ART_KICK__', art('kick-me'));
writeFileSync(join(here, 'play-landing.html'), html);
