/* Writes data.js beside this file: the game's own chair, materials, faces and sounds, inlined so the bench is a page and three scripts. node make-data.mjs */
import fs from 'node:fs';
const ui = new URL('../../../instances/divided-world/ui/', import.meta.url), at = (p) => fs.readFileSync(new URL(p, ui));
const url = (p, type) => `data:${type};base64,${at(p).toString('base64')}`;
const out = {
  meshes: JSON.parse(at('steel-chair/art/meshes.json')), bytes: at('steel-chair/art/meshes.bin').toString('base64'), caps: url('steel-chair/art/matcaps.webp', 'image/webp'),
  face: url('avatars/snuckles_square.png', 'image/png'), author: url('avatars/coolguy-square.webp', 'image/webp'),
  sounds: Object.fromEntries(Object.entries({ jump: 'sounds/banner-toy-jump.mp3', coin: 'sounds/banner-toy-coin.mp3', hit: 'sounds/steel-chair-hit.mp3', clang: 'sounds/steel-chair-settle-1.mp3', peel: 'sounds/autocorrect-peek-fast-1.mp3', bump: 'sounds/banner-toy-bump.mp3' }).map(([k, p]) => [k, at(p).toString('base64')])),
};
fs.writeFileSync(new URL('data.js', import.meta.url), `export default ${JSON.stringify(out)};\n`);
