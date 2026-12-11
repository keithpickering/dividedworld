/**
 * Spritey as a paper puppet rig, in the manner of Paper Mario: The Thousand-Year Door. The breakdown is the owner's 2008
 * sprite sheet's (owner/paper-teotu-sheet.jpg, top left): a head with three faces (front, back, wincing), a body seen
 * from the front and from the back with the far arm attached, the near arm on its own, a shoe flat and a shoe lifted
 * with its sole showing, the sole alone, and a fist seen head-on. The style is the owner's 2013 vector drawing
 * (owner/gang-2013.jpg): the parts that drawing shows are traced from it by trace-spritey.py (spritey-rig.json), and
 * the parts it does not (the back of the head and body, the wincing face, the sole, the fist) are drawn here in its
 * colors and line. This file writes `rig.html`, a page that shows the parts and the rig in motion, and exports the
 * rig's markup and styles for the banner mockup (gen.mjs).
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
const P = Object.fromEntries(rig.pieces.map((p) => [p.name, p]));
const INK = FILL.ink;
const STROKE = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

/* The traced parts. A piece's silhouette is drawn first: a white paper edge outside, its outline in ink, its own white.
   The traced ink sits over the stroke where the drawing had a line; the stroke alone outlines what was filled in behind
   another piece. */
const sil = (p) => `<path d="${p.layers._fig}" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/><path d="${p.layers._fig}" fill="${FILL.white}" ${STROKE} fill-rule="evenodd"/>`;
const layer = (d, k) => d ? `<path d="${d}" fill="${FILL[k]}" fill-rule="evenodd"/>` : '';
const layers = (p, skip = []) => order.filter((k) => !skip.includes(k)).map((k) => layer(p.layers[k], k)).join('');
const sub = (p, name) => order.map((k) => layer(p.sub[name]?.[k], k)).join('');

/* The parts the 2013 drawing does not show, drawn in its line. Coordinates are the drawing's (235 by 340). */
const SOLE_GRAY = '#6e6e78', SOLE_RIB = '#a9a9b2';
const sole = (cx, cy, rx = 27, ry = 10) => `<g class="sole"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${SOLE_GRAY}" ${STROKE}/>${[-0.55, -0.3, -0.05, 0.2, 0.45].map((t) => `<path d="M${cx + t * rx - 4} ${cy - ry * 0.7} q4 ${ry * 0.7} 0 ${ry * 1.4}" fill="none" stroke="${SOLE_RIB}" stroke-width="2"/>`).join('')}</g>`;
const backFin = `<g class="back-fin"><path d="M122 74c20-6 36 10 32 30-3 16-18 24-32 18z" fill="${FILL.red}" ${STROKE}/><path d="M127 82c12-2 20 6 20 18" fill="none" stroke="${FILL.darkred}" stroke-width="2.5" stroke-linecap="round"/></g>`;
const wince = `<g class="face wince"><path d="M64 96l13 11-13 11M136 96l-13 11 13 11" fill="none" ${STROKE} stroke-width="4"/><ellipse cx="104" cy="149" rx="7" ry="9.5" fill="${FILL.eye}" ${STROKE}/></g>`;
const fist = `<g class="fist"><circle cx="0" cy="0" r="15" fill="none" stroke="#fff" stroke-width="7"/><circle cx="0" cy="0" r="15" fill="${FILL.white}" ${STROKE}/><circle cx="-5" cy="-3" r="10" fill="${FILL.shade}"/><circle cx="2" cy="1" r="7.5" fill="${FILL.red}" stroke="${FILL.darkred}" stroke-width="1.5"/></g>`;

/* The rig faces the viewer's left; the toy mirrors it to face right. Each piece turns on its pivot (transform-box:
   view-box puts transform-origin in viewBox units). States on the element the rig sits in (.act): back, wince, walk,
   air, grump. */
const piece = (name, inner) => { const [px, py] = P[name].pivot; return `<g class="pc ${name}" style="transform-origin:${px}px ${py}px">${inner}</g>`; };
export function rigSvg(cls = 'rig') {
  const footL = piece('footL', sole(66, 332) + sil(P.footL) + layers(P.footL));
  const footR = piece('footR', sole(140, 334) + sil(P.footR) + layers(P.footR));
  /* The body: the torso and the far arm as one piece, as the sheet draws them. From the back the panel and the button
     go, and the arms show their bands. */
  const body = piece('torso', sil(P.armL) + layers(P.armL) + sil(P.torso) + layers(P.torso) + `<g class="front">${sub(P.torso, 'front')}</g>`);
  const armNear = piece('armR', sil(P.armR) + layers(P.armR));
  /* A patch under the face, so the sockets' holes do not show through the back of the head. */
  const patch = `<ellipse cx="76" cy="108" rx="14" ry="19" fill="${FILL.white}"/><ellipse cx="126" cy="106" rx="14" ry="19" fill="${FILL.white}"/>`;
  const head = piece('head', sil(P.head) + layers(P.head) + patch + `<g class="face front">${sub(P.head, 'face')}</g>` + wince + backFin);
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${footL}${footR}${body}${armNear}${head}</svg>`;
}

export const rigCss = `
.rig .pc{transform-box:view-box;transition:transform .12s ease-out}
.rig .face{transform-box:view-box;transform-origin:100px 108px}
.rig .sole,.rig .wince,.rig .back-fin{display:none}
/* what the back and the wince swap */
.act.back .rig .face,.act.back .rig .front{display:none}
.act.back .rig .back-fin{display:inline}
.act.wince:not(.back) .rig .face.front{display:none}.act.wince:not(.back) .rig .wince{display:inline}
/* idle: breath, and a blink every four seconds */
.rig .torso{animation:r-breath 3.2s ease-in-out infinite}
.rig .head{animation:r-nod 3.2s ease-in-out infinite}
.rig .face.front{animation:r-blink 4.1s step-end infinite}
@keyframes r-breath{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.018)}}
@keyframes r-nod{0%,100%{transform:translateY(0)}50%{transform:translateY(1.4px)}}
@keyframes r-blink{0%,93%{transform:scaleY(1)}94%,98%{transform:scaleY(.08)}}
/* walk: one stride a .5s. The shoes swing from the hip and lift on the forward swing, showing the sole as the sheet's
   lifted shoe does; the near arm swings against the near shoe; the torso bobs twice a stride; the head follows a beat
   late with a tilt. */
.act.walk .rig .footL{animation:r-foot .5s ease-in-out infinite}
.act.walk .rig .footR{animation:r-foot .5s ease-in-out infinite -.25s}
.act.walk .rig .footL .sole{display:inline;animation:r-sole .5s linear infinite}
.act.walk .rig .footR .sole{display:inline;animation:r-sole .5s linear infinite -.25s}
.act.walk .rig .armR{animation:r-arm .5s ease-in-out infinite}
.act.walk .rig .torso{animation:r-bob .25s ease-in-out infinite alternate}
.act.walk .rig .head{animation:r-head .5s ease-in-out infinite -.06s}
@keyframes r-foot{0%{transform:rotate(-26deg) translateY(0)}25%{transform:rotate(0) translateY(-7px)}50%{transform:rotate(26deg) translateY(0)}100%{transform:rotate(-26deg)}}
@keyframes r-sole{0%,10%{opacity:0}18%,40%{opacity:1}48%,100%{opacity:0}}
@keyframes r-arm{0%,100%{transform:rotate(22deg)}50%{transform:rotate(-22deg)}}
@keyframes r-bob{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes r-head{0%,100%{transform:translateY(-1px) rotate(-2.5deg)}50%{transform:translateY(1.5px) rotate(2.5deg)}}
/* jump: the near arm up, shoes tucked with their soles out */
.act.air .rig .armR{transform:rotate(70deg)}
.act.air .rig .footL{transform:rotate(-30deg) translateY(-4px)}.act.air .rig .footR{transform:rotate(30deg) translateY(-4px)}
.act.air .rig .sole{display:inline}
.act.air .rig .head{animation:none;transform:translateY(-2px)}
/* impatient: a tapping shoe and a tilted head */
.act.grump .rig .footR{animation:r-tap .42s ease-in-out infinite}
.act.grump .rig .head{animation:none;transform:rotate(-5deg) translateX(-2px)}
.act.grump .rig .face.front{animation:r-blink 4.1s step-end infinite,r-squint .42s ease-in-out infinite alternate}
@keyframes r-tap{0%,100%{transform:rotate(0)}40%{transform:rotate(-16deg) translateY(-3px)}}
@keyframes r-squint{from{transform:scaleY(1)}to{transform:scaleY(.72)}}
@media (prefers-reduced-motion:reduce){.rig .pc,.rig .face,.rig .sole{animation:none!important}}
`;

/* The parts page: the sheet's parts, each on its own, then the rig in motion. */
const card = (label, inner, vb = `0 0 ${W} ${H}`) => `<figure><svg viewBox="${vb}">${inner}</svg><figcaption>${label}</figcaption></figure>`;
const headOf = (face) => sil(P.head) + layers(P.head) + `<ellipse cx="76" cy="108" rx="14" ry="19" fill="${FILL.white}"/><ellipse cx="126" cy="106" rx="14" ry="19" fill="${FILL.white}"/>` + face;
const parts = [
  card('head, front', headOf(`<g class="face">${sub(P.head, 'face')}</g>`), '0 -10 235 200'),
  card('head, back', headOf(backFin), '0 -10 235 200'),
  card('head, wincing', headOf(wince.replace('class="face wince"', 'class="face"')), '0 -10 235 200'),
  card('body, front, with the far arm', sil(P.armL) + layers(P.armL) + sil(P.torso) + layers(P.torso) + sub(P.torso, 'front'), '10 150 160 140'),
  card('body, back', sil(P.armL) + layers(P.armL) + sil(P.torso) + layers(P.torso) , '10 150 160 140'),
  card('the near arm', sil(P.armR) + layers(P.armR), '120 170 100 110'),
  card('shoe, flat', sil(P.footR) + layers(P.footR), '95 240 100 110'),
  card('shoe, lifted, with its sole', `<g transform="rotate(-32 138 262)">${sole(140, 334).replace('class="sole"', '')}${sil(P.footR)}${layers(P.footR)}</g>`, '80 230 130 130'),
  card('the sole', sole(140, 300, 34, 13).replace('class="sole"', ''), '95 270 90 60'),
  card('a fist, head-on', `<g transform="translate(140 300)">${fist.replace('class="fist"', '')}</g>`, '110 270 60 60'),
];

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spritey, a paper puppet rig</title>
<meta name="claude:search" content="A paper-puppet character rig: a white robot with a red crest, cut into a head with three faces, a body front and back, an arm, shoes with soles and a fist, in the style of a paper RPG's cutout characters. Buttons play idle, walk, jump, foot-tap, back view, wince and turn animations. A reference page beside a forum theme mockup.">
<style>
body{margin:0;background:#101024;color:#d8d8f0;font:14px/1.5 system-ui,sans-serif}
main{max-width:1180px;margin:0 auto;padding:20px 16px}
h1{font-size:22px;margin:0 0 4px;color:#fff}h2{font-size:15px;margin:26px 0 8px;color:#fff}p{margin:.3em 0;max-width:78ch}
.row{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end}
figure{margin:0}figcaption{font-size:12px;color:#99a;text-align:center;margin-top:4px}
.stage{position:relative;height:420px;border:1px solid #334;border-radius:8px;background:linear-gradient(#0a0a30,#141458 60%,#0b1260);overflow:hidden}
.floor{position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(rgba(70,100,255,.25),rgba(14,22,110,.9));border-top:1px solid rgba(140,150,255,.4)}
.act{position:absolute;left:50%;bottom:40px;width:${W}px;height:${H}px;margin-left:${-W / 2}px;transform-origin:50% 100%}
.act .rig{display:block;width:100%;height:100%;filter:drop-shadow(2px 4px 0 rgba(0,0,20,.35))}
.act.right{transform:scaleX(-1)}
.act.air .lift{animation:j-arc .7s ease-out}
.lift{transform-origin:50% 100%}
@keyframes j-arc{0%{transform:scale(1.15,.85)}18%{transform:translateY(-120px) scale(.94,1.08)}50%{transform:translateY(-160px) scale(1)}85%{transform:translateY(0) scale(1.14,.86)}100%{transform:none}}
.bar{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
button{font:600 13px system-ui;padding:7px 14px;border-radius:6px;border:1px solid #556;background:#1c1c3a;color:#fff;cursor:pointer}button[aria-pressed=true]{background:#3346d8;border-color:#7a88ff}
.x{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.x svg{width:100%;height:150px;background:#1a1a30;border-radius:6px}
.sheet{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}.sheet img{max-width:100%;border:1px solid #334}
${rigCss}
</style></head><body><main>
<h1>Spritey, a paper puppet rig</h1>
<p>The owner's 2008 sprite sheet says how Spritey comes apart; the owner's 2013 vector drawing says how he looks. The parts that drawing shows are traced from it, and the parts it does not are drawn in its line. The rig turns each part on a pivot at its joint, the way Paper Mario: The Thousand-Year Door animates its cutouts, and swaps faces and backs as the sheet does.</p>
<div class="bar" id="bar"><span style="align-self:center;color:#99a">Do:</span><button data-s="" aria-pressed="true">Stand</button><button data-s="walk">Walk</button><button data-s="grump">Tap a foot</button><button data-j>Jump</button><span style="align-self:center;color:#99a;margin-left:10px">Show:</span><button data-t>Turn</button><button data-x="back">Back</button><button data-x="wince">Wince</button></div>
<div class="stage"><div class="floor"></div><div class="act" id="act"><div class="lift">${rigSvg()}</div></div></div>
<h2>The parts, as the 2008 sheet breaks them down</h2>
<div class="x">${parts.join('')}</div>
<h2>The sources</h2>
<div class="sheet"><figure><img src="owner/paper-teotu-sheet.jpg" alt="The 2008 sprite sheet" style="height:240px"><figcaption>the 2008 sheet: the parts, top left</figcaption></figure><figure><img src="owner/spritey-2013.png" alt="Spritey, drawn in 2013" style="height:240px"><figcaption>the 2013 drawing</figcaption></figure><figure>${rigSvg('still').replace('<svg class="still"', '<svg class="still" style="height:240px;width:auto"')}<figcaption>the rig, standing</figcaption></figure></div>
<p>How the trace was made (trace-spritey.py): the drawing is enlarged four times and median-filtered to lose the JPEG's noise; the white page is flood-filled from the border so the figure's own white is kept apart from it; every pixel of the figure is matched to the nearest of ten colors read from the drawing; the ink lines divide the figure into cells, and each cell goes to the piece whose polygon holds most of it, so a piece is made of whole cells and never a slice of a neighbor; a piece takes the ink around its own cells as its outline; where a piece is hidden behind another (the torso under the head and the shoulder rings, the shoe bands under the torso) a completion fills it in; and the face and the body's front detail are kept as sublayers, so the back and the wince can leave them out. Each color is then traced to curves with potrace.</p>
</main>
<script>
const act=document.getElementById('act');
document.getElementById('bar').addEventListener('click',(e)=>{const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-j')){if(act.classList.contains('air'))return;act.classList.add('air');setTimeout(()=>act.classList.remove('air'),700);return}
 if(b.hasAttribute('data-t')){act.classList.toggle('right');return}
 if(b.dataset.x){act.classList.toggle(b.dataset.x);b.setAttribute('aria-pressed',String(act.classList.contains(b.dataset.x)));return}
 for(const o of document.querySelectorAll('#bar [data-s]'))o.setAttribute('aria-pressed',String(o===b));
 act.classList.remove('walk','grump');if(b.dataset.s)act.classList.add(b.dataset.s)});
</script></body></html>`;

fs.writeFileSync(path.join(here, 'rig.html'), page);
console.log('wrote rig.html', page.length);
