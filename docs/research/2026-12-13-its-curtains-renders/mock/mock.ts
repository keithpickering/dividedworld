/* The proof's page: today's curtain (the game's own stylesheet and swag drawing) beside the rendered one, in a fabric and at a size from the address.
   ?fabric=red&w=1078&h=420&show=both|today|new&beads=1  Press a curtain to open or shut it. */
import { FABRICS, type Fabric } from '../../../../instances/divided-world/cards/its-curtains.ts';
import { NOISE_URI, swagArt } from '../../../../instances/divided-world/ui/its-curtains/drawing.ts';
import { TUNING } from '../../../../instances/divided-world/ui/its-curtains/tuning.ts';
import '../../../../instances/divided-world/ui/its-curtains/curtains.css';

const q = new URLSearchParams(location.search);
const fabric = (q.get('fabric') ?? 'red') as Fabric;
const W = Number(q.get('w') ?? 1078), H = Number(q.get('h') ?? 420);
const show = q.get('show') ?? 'both';
const N = TUNING.shape.pleatsPerHalf, SWAGS = TUNING.shape.swags, SH = TUNING.shape.swagHeightPx;
const GOLD = { light: '#fff2a8', body: '#e2ba00', dark: '#aa8c00', deep: '#5c4300', edge: '#4f3a00', stripe: '#e8c42a', body2: '#b08e00' };

function box(label: string): HTMLElement {
  const f = FABRICS[fabric];
  const wrap = document.createElement('div'); wrap.className = 'wrap';
  wrap.innerHTML = `<p>${label}</p><div class="post" style="width:${W}px;height:${H}px"><div class="dw-curtain"><div class="dw-curtain-face dw-curtain-button" data-kb-over-ink
    style="--dw-dark:${f.dark};--dw-mid:${f.mid};--dw-light:${f.light};--dw-noise:url(&quot;${NOISE_URI}&quot;);--dw-swag-h:${SH}px;--dw-tex:${TUNING.shape.textureStrength};--dw-half:${TUNING.shape.halfWidthPercent}%">
    <span class="dw-curtain-art"></span></div></div></div>`;
  const face = wrap.querySelector<HTMLElement>('.dw-curtain-face')!;
  face.addEventListener('click', () => { if (face.hasAttribute('data-dw-opening')) face.removeAttribute('data-dw-opening'); else face.setAttribute('data-dw-opening', ''); });
  face.style.pointerEvents = 'auto';
  document.body.append(wrap);
  return wrap.querySelector<HTMLElement>('.dw-curtain-art')!;
}
const pleats = (right: boolean, cls: string): string => Array.from({ length: N }, (_, i) => `<i class="dw-curtain-pleat ${cls}" style="--i:${(right ? N : 0) + i};${right ? `z-index:${N - i}` : ''}"></i>`).join('');

function today(): void {
  const art = box('Today'), a = swagArt(W, SWAGS, SH), tw = a.trimWidth, k = a.k, r = (v: number) => Math.round(v * 100) / 100;
  const circles = (l: readonly { x: number; y: number; r: number }[]) => l.map((b) => `<circle cx="${b.x}" cy="${b.y}" r="${b.r}"/>`).join('');
  art.innerHTML = `<span class="dw-curtain-half dw-curtain-left">${pleats(false, '')}</span><span class="dw-curtain-half dw-curtain-right">${pleats(true, '')}</span>
  <span class="dw-curtain-swags"><svg class="dw-curtain-swags-main" width="${a.width}" height="${a.height}" viewBox="0 0 ${a.width} ${a.height}"><defs>
    <linearGradient id="f" x1="0" x2="1"><stop offset="0" style="stop-color:var(--dw-dark)"/><stop offset=".24" style="stop-color:var(--dw-mid)"/><stop offset=".5" style="stop-color:var(--dw-light)"/><stop offset=".75" style="stop-color:var(--dw-mid)"/><stop offset="1" style="stop-color:var(--dw-dark)"/></linearGradient>
    <linearGradient id="h" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
    <linearGradient id="rail" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${GOLD.light}"/><stop offset=".35" stop-color="${GOLD.body}"/><stop offset=".7" stop-color="${GOLD.dark}"/><stop offset="1" stop-color="${GOLD.deep}"/></linearGradient>
    <radialGradient id="b" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#fffbe2"/><stop offset=".22" stop-color="#f8de6a"/><stop offset=".6" stop-color="#c99a06"/><stop offset="1" stop-color="#5e4400"/></radialGradient>
    <pattern id="n" patternUnits="userSpaceOnUse" width="96" height="192"><image href="${NOISE_URI}" width="96" height="192"/></pattern><path id="t" d="${a.trim}"/></defs>
    <path d="${a.shape}" fill="url(#f)"/><path d="${a.shape}" fill="url(#h)"/><path d="${a.shape}" fill="url(#n)" style="opacity:var(--dw-tex)"/>
    <rect x="0" y="0" width="${a.width}" height="${a.railHeight}" fill="url(#rail)"/>
    <use href="#t" fill="none" stroke="${GOLD.edge}" stroke-width="${r(tw + 1.6)}"/><use href="#t" fill="none" stroke="${GOLD.body2}" stroke-width="${tw}"/>
    <use href="#t" fill="none" stroke="${GOLD.stripe}" stroke-width="${tw}" stroke-dasharray="${r(2.6 * k)} ${r(2.6 * k)}"/>
    <use href="#t" fill="none" stroke="#fff4c4" stroke-opacity=".8" stroke-width="${r(tw * 0.28)}" transform="translate(0 ${r(-tw * 0.26)})"/>
    <g fill="url(#b)" stroke="${GOLD.edge}" stroke-width=".5">${circles(a.beads)}</g></svg></span>`;
}

function rendered(): void {
  const art = box('Rendered'), a = swagArt(W, SWAGS, SH);
  const fringe = q.get('trim') === 'fringe', k = a.k, sw = W / SWAGS;
  /* fringe: the beads go, a fringe hangs under the braid, and a tassel hangs where two swags meet */
  const beads = fringe
    ? Array.from({ length: SWAGS + 1 }, (_, i) => `<img src="art/tassel.webp" alt="" style="left:${Math.min(W - 6 * k, Math.max(-2 * k, i * sw - 8 * k))}px;top:${(SH * 12) / 60 - 1}px;width:${16 * k}px;height:${32 * k}px">`).join('')
    : a.beads.map((b) => `<img src="art/bead.webp" alt="" style="left:${b.x - b.r * 1.15}px;top:${b.y - b.r * 1.15}px;width:${b.r * 2.3}px;height:${b.r * 2.3}px">`).join('');
  art.innerHTML = `<span class="dw-curtain-half dw-curtain-left">${pleats(false, 'r-pleat')}</span><span class="dw-curtain-half dw-curtain-right">${pleats(true, 'r-pleat')}</span>
  <span class="dw-curtain-swags r-swags" style="height:${a.height}px"><span class="r-swag-cloth"></span>${fringe ? '<span class="r-swag-fringe"></span>' : ''}<span class="r-swag-gold"></span>${beads}</span>`;
}

if (show !== 'new') today();
if (show !== 'today') rendered();
