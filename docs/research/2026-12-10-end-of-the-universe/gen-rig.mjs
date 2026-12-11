/**
 * Spritey as a paper puppet rig, in the manner of Paper Mario: The Thousand-Year Door: the owner's 2013 vector drawing
 * (owner/gang-2013.jpg, the only record of it) traced back into vectors by trace-spritey.py and cut into six pieces
 * (head, torso, two arms, two boots), each turning on a pivot at its joint. This file writes `rig.html`, a page that
 * shows the trace, the exploded pieces and the rig in motion, and exports the rig's markup and styles for the banner
 * mockup (gen.mjs).
 *
 *   node docs/research/2026-12-10-end-of-the-universe/gen-rig.mjs
 *
 * A reference for the look and the feel, not code to copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = JSON.parse(fs.readFileSync(path.join(here, 'spritey-rig.json'), 'utf8'));
const { w: W, h: H, fill: FILL, order } = rig;

/* The whole figure, as one SVG. The rig faces the viewer's left; the toy mirrors it to face right. Each piece is a
   group that turns on its pivot (transform-box: view-box puts transform-origin in viewBox units). A white edge under
   each piece is the paper it is cut from. The eyes travel in a group of their own, for the blink. */
const piece = (p) => {
    const [px, py] = p.pivot;
    /* The piece's silhouette: a white paper edge outside, then its outline in ink, then its own white. The traced ink sits
       over the stroke where the drawing had a line, and the stroke alone outlines the parts filled in behind another piece. */
    const paper = `<path d="${p.layers._fig}" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/><path d="${p.layers._fig}" fill="${FILL.white}" stroke="${FILL.ink}" stroke-width="3" stroke-linejoin="round" fill-rule="evenodd"/>`;
    const layer = (k) => p.layers[k] ? `<path d="${p.layers[k]}" fill="${FILL[k]}" fill-rule="evenodd"/>` : '';
    const eyes = p.name === 'head' ? `<g class="eyes">${layer('pupil')}${layer('eye')}</g>` : '';
    const body = order.filter((k) => !(p.name === 'head' && (k === 'pupil' || k === 'eye'))).map((k) => k === 'ink' ? eyes + layer(k) : layer(k)).join('');
    return `<g class="pc ${p.name}" style="transform-origin:${px}px ${py}px">${paper}${body}</g>`;
};
export function rigSvg(cls = 'rig') {
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${rig.pieces.map(piece).join('')}</svg>`;
}

/* The rig's motion. `.act` is the element the states go on: idle (breath and a blink), walk, jump, tap, grump. */
export const rigCss = `
.rig .pc{transform-box:view-box;transition:transform .12s ease-out}
.rig .eyes{transform-box:view-box;transform-origin:100px 108px}
/* idle: breath, and a blink every four seconds */
.rig .torso{animation:r-breath 3.2s ease-in-out infinite}
.rig .head{animation:r-nod 3.2s ease-in-out infinite}
.rig .eyes{animation:r-blink 4.1s step-end infinite}
@keyframes r-breath{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.018)}}
@keyframes r-nod{0%,100%{transform:translateY(0)}50%{transform:translateY(1.4px)}}
@keyframes r-blink{0%,93%{transform:scaleY(1)}94%,98%{transform:scaleY(.08)}}
/* walk: one stride a .5s. The boots swing from the hip and lift on the forward swing, the arms swing against them,
   the torso bobs twice a stride, the head follows a beat late with a tilt. */
.act.walk .rig .footL{animation:r-foot .5s ease-in-out infinite}
.act.walk .rig .footR{animation:r-foot .5s ease-in-out infinite -.25s}
.act.walk .rig .armL{animation:r-arm .5s ease-in-out infinite -.25s}
.act.walk .rig .armR{animation:r-arm .5s ease-in-out infinite}
.act.walk .rig .torso{animation:r-bob .25s ease-in-out infinite alternate}
.act.walk .rig .head{animation:r-head .5s ease-in-out infinite -.06s}
@keyframes r-foot{0%{transform:rotate(-26deg) translateY(0)}25%{transform:rotate(0) translateY(-7px)}50%{transform:rotate(26deg) translateY(0)}100%{transform:rotate(-26deg)}}
@keyframes r-arm{0%,100%{transform:rotate(22deg)}50%{transform:rotate(-22deg)}}
@keyframes r-bob{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes r-head{0%,100%{transform:translateY(-1px) rotate(-2.5deg)}50%{transform:translateY(1.5px) rotate(2.5deg)}}
/* jump: arms up, boots tucked; the whole figure squashes and stretches (on .lift, the toy's own element) */
.act.air .rig .armL{transform:rotate(-70deg)}.act.air .rig .armR{transform:rotate(70deg)}
.act.air .rig .footL{transform:rotate(-30deg) translateY(-4px)}.act.air .rig .footR{transform:rotate(30deg) translateY(-4px)}
.act.air .rig .head{animation:none;transform:translateY(-2px)}
/* impatient: a tapping boot, arms down, a tilted head */
.act.grump .rig .footR{animation:r-tap .42s ease-in-out infinite}
.act.grump .rig .head{animation:none;transform:rotate(-5deg) translateX(-2px)}
.act.grump .rig .eyes{animation:r-blink 4.1s step-end infinite,r-squint .42s ease-in-out infinite alternate}
@keyframes r-tap{0%,100%{transform:rotate(0)}40%{transform:rotate(-16deg) translateY(-3px)}}
@keyframes r-squint{from{transform:scaleY(1)}to{transform:scaleY(.72)}}
@media (prefers-reduced-motion:reduce){.rig .pc,.rig .eyes{animation:none!important}}
`;

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spritey, a paper puppet rig</title>
<meta name="claude:search" content="A paper-puppet character rig: a white robot with a red crest, traced from a 2013 vector drawing and cut into head, torso, arms and boots that turn on pivots. Buttons play idle, walk, jump, foot-tap and turn animations, in the style of a paper RPG's cutout characters. A reference page beside a forum theme mockup.">
<style>
body{margin:0;background:#101024;color:#d8d8f0;font:14px/1.5 system-ui,sans-serif}
main{max-width:1180px;margin:0 auto;padding:20px 16px}
h1{font-size:22px;margin:0 0 4px;color:#fff}h2{font-size:15px;margin:26px 0 8px;color:#fff}p{margin:.3em 0;max-width:72ch}
.row{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end}
figure{margin:0}figcaption{font-size:12px;color:#99a}
.stage{position:relative;height:420px;border:1px solid #334;border-radius:8px;background:linear-gradient(#0a0a30,#141458 60%,#0b1260);overflow:hidden}
.floor{position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(rgba(70,100,255,.25),rgba(14,22,110,.9));border-top:1px solid rgba(140,150,255,.4)}
.act{position:absolute;left:50%;bottom:40px;width:${W}px;height:${H}px;margin-left:${-W / 2}px;transform-origin:50% 100%}
.act .rig{display:block;width:100%;height:100%;filter:drop-shadow(2px 4px 0 rgba(0,0,20,.35))}
.act.right{transform:scaleX(-1)}
.act.air .lift{animation:j-arc .7s ease-out}
.lift{transform-origin:50% 100%}
@keyframes j-arc{0%{transform:scale(1.15,.85)}18%{transform:translateY(-120px) scale(.94,1.08)}50%{transform:translateY(-160px) scale(1)}85%{transform:translateY(0) scale(1.14,.86)}100%{transform:none}}
.act.walk .mover{animation:stroll 6s linear infinite alternate}
.bar{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
button{font:600 13px system-ui;padding:7px 14px;border-radius:6px;border:1px solid #556;background:#1c1c3a;color:#fff;cursor:pointer}button[aria-pressed=true]{background:#3346d8;border-color:#7a88ff}
.x{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.x svg{width:100%;height:auto;background:#1a1a30;border-radius:6px}
${rigCss}
</style></head><body><main>
<h1>Spritey, a paper puppet rig</h1>
<p>The owner's 2013 vector drawing of Spritey, traced back from the one JPEG that survives, and cut into six paper pieces that turn on pivots, the way Paper Mario: The Thousand-Year Door animates its cutouts. Every piece is a vector, so the puppet stays sharp at any size.</p>
<div class="bar" id="bar"><button data-s="" aria-pressed="true">Idle</button><button data-s="walk">Walk</button><button data-s="grump">Tap a foot</button><button data-j>Jump</button><button data-t>Turn</button></div>
<div class="stage"><div class="floor"></div><div class="act" id="act"><div class="lift">${rigSvg()}</div></div></div>
<h2>The pieces and their pivots</h2>
<div class="x">${rig.pieces.map((p) => `<figure><svg viewBox="0 0 ${W} ${H}"><path d="${rig.pieces.map((q) => q.layers._fig).join('')}" fill="#fff" opacity=".12"/>${piece(p)}<circle cx="${p.pivot[0]}" cy="${p.pivot[1]}" r="4" fill="#3f6" stroke="#000"/></svg><figcaption>${p.name}</figcaption></figure>`).join('')}</div>
<h2>From the drawing to the trace</h2>
<div class="row"><figure><img src="owner/spritey-2013.png" alt="" height="300"><figcaption>the 2013 drawing, as the JPEG kept it</figcaption></figure><figure>${rigSvg('still').replace('<svg class="still"', '<svg class="still" style="height:300px;width:auto"')}<figcaption>the trace, in nine flat colors, with its paper edge</figcaption></figure></div>
<p>How the trace was made (trace-spritey.py): the drawing is enlarged four times and median-filtered to lose the JPEG's noise; the white page is flood-filled from the border so the figure's own white is kept apart from it; every pixel of the figure is matched to the nearest of nine colors read from the drawing; each color is traced to curves with potrace; and the ink lines divide the figure into cells, each cell goes to the piece whose polygon holds most of it, a piece takes the ink around its own cells as its outline, and where a piece is hidden behind another (the torso under the head and the shoulder rings, the boot bands under the torso) a completion fills it in, so each piece is whole.</p>
</main>
<script>
const act=document.getElementById('act');
document.getElementById('bar').addEventListener('click',(e)=>{const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-j')){if(act.classList.contains('air'))return;act.classList.add('air');setTimeout(()=>act.classList.remove('air'),700);return}
 if(b.hasAttribute('data-t')){act.classList.toggle('right');return}
 for(const o of document.querySelectorAll('#bar [data-s]'))o.setAttribute('aria-pressed',String(o===b));
 act.classList.remove('walk','grump');if(b.dataset.s)act.classList.add(b.dataset.s)});
</script></body></html>`;

fs.writeFileSync(path.join(here, 'rig.html'), page);
console.log('wrote rig.html', page.length);
