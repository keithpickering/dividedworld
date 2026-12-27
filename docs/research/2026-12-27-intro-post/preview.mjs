/**
 * Draws post.bbcode as a forum would, on a light board and a dark one, as one page that needs no network.
 *
 *   node docs/research/2026-12-27-intro-post/preview.mjs <file.html>
 *
 * It knows the four tags the post uses and refuses any other, so the post stays within what every old forum reads.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = 'https://dw.gripe/intro/', PICTURES = path.resolve('instances/divided-world/ui/public/intro');
const out = process.argv[2];
if (!out) throw new Error('say where the page goes');
const text = readFileSync(new URL('./post.bbcode', import.meta.url), 'utf8').trim().replace(/&/gu, '&amp;').replace(/</gu, '&lt;');
const picture = (url) => {
  if (!url.startsWith(BASE)) throw new Error(`a picture is not one of the post's own: ${url}`);
  const file = url.slice(BASE.length);
  return `<img alt="${file}" src="data:image/${path.extname(file).slice(1)};base64,${readFileSync(`${PICTURES}/${file}`).toString('base64')}">`;
};
const html = text
  .replace(/\[img\](.*?)\[\/img\]/gu, (_, url) => picture(url))
  .replace(/\[url=(.*?)\]/gu, '<a href="$1">').replace(/\[\/url\]/gu, '</a>')
  .replace(/\[(\/?)i\]/gu, '<$1i>')
  .replace(/\[center\]/gu, '<div class="c">').replace(/\[\/center\]/gu, '</div>');
const left = html.replace(/<[^>]*>/gu, '').match(/\[\/?[a-z]+(?:=[^\]]*)?\]/u);
if (left) throw new Error(`a tag this post does not use: ${left[0]}`);
for (const tag of ['a', 'i', 'div']) {
  const n = (re) => (html.match(re) ?? []).length;
  if (n(new RegExp(`<${tag}[ >]`, 'gu')) !== n(new RegExp(`</${tag}>`, 'gu'))) throw new Error(`a [${tag === 'div' ? 'center' : tag === 'a' ? 'url' : tag}] is left open`);
}
const body = html.replace(/\n/gu, '<br>');
writeFileSync(out, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Divided World intro post</title><style>
body{margin:0;font:13px/1.55 Verdana,Geneva,sans-serif;background:#d5dbe6;color:#1b2430}
input{position:absolute;opacity:0}label{display:block;padding:10px;text-align:center;cursor:pointer;background:#33507c;color:#fff}input:focus-visible+label{outline:3px solid #ffd23f;outline-offset:-3px}
.p{max-width:820px;margin:16px auto;padding:20px;box-sizing:border-box;background:#fff;border:1px solid #9fb0c9;overflow-wrap:anywhere}.c{text-align:center}img{max-width:100%;vertical-align:middle}a{color:#2456a6}
body:has(input:checked){background:#101014;color:#dcdce4}input:checked~.p{background:#1c1c22;border-color:#3a3a46}input:checked~.p a{color:#8fc7ff}
</style><input type="checkbox" id="d"><label for="d">Preview: press here for a dark forum or a light one</label><div class="p">${body}</div></html>\n`);
console.log(`${text.length} characters of BBCode, ${(text.match(/\[img\]/gu) ?? []).length} pictures`);
