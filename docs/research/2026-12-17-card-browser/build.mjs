// Packs bench.src.html, cards.json, the card faces under faces/ and the glass's faces into card-browser.html, one file with nothing to fetch.
// Run from the repository's root: node docs/research/2026-12-17-card-browser/build.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = join(here, '../../../instances/divided-world/ui/fonts');
const font = (name) => `data:font/woff2;base64,${readFileSync(join(fonts, name)).toString('base64')}`;
const faces = Object.fromEntries(readdirSync(join(here, 'faces')).filter((f) => f.endsWith('.webp'))
  .map((f) => [f.replace(/\.webp$/u, ''), `data:image/webp;base64,${readFileSync(join(here, 'faces', f)).toString('base64')}`]));
const html = readFileSync(join(here, 'bench.src.html'), 'utf8')
  .replace('__CARDS__', () => readFileSync(join(here, 'cards.json'), 'utf8'))
  .replace('__FACES__', () => JSON.stringify(faces))
  .replace('__FONT_ANTON__', font('Anton-Regular.woff2'))
  .replace('__FONT_BARLOW_XBI__', font('BarlowCondensed-ExtraBoldItalic.woff2'))
  .replace('__FONT_BARLOW_SB__', font('BarlowCondensed-SemiBold.woff2'))
  .replace('__FONT_BARLOW_M__', font('BarlowCondensed-Medium.woff2'));
writeFileSync(join(here, 'card-browser.html'), html);
