/*
 * Record, written 2026-12-31. A post's row as a picture WebGL will take: a copy of it in an SVG's foreignObject, drawn into a canvas.
 * - The SVG is a `data:` URL: Chromium taints a canvas a `blob:` one was drawn into.
 * - The SVG is the row's own size and the canvas draws it larger. A scale inside the SVG (a viewBox) is not given to a positioned, turned or filtered element by WebKit, which draws those at half size.
 */
export async function snap(row, { density = 2, leave = '' } = {}) {
  const box = row.getBoundingClientRect(), w = box.width, h = box.height;
  const copy = row.cloneNode(true);
  copy.removeAttribute('id'); if (leave) copy.classList.add(leave);
  const wrap = document.createElement('div'); wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const css = document.createElement('style');
  /* The picture's own width is not the window's, so the phone's layout is chosen here and not by its media query. */
  css.textContent = document.getElementById('board').textContent.replace(/@media \(max-width:620px\)/, matchMedia('(max-width:620px)').matches ? '@media all' : '@media not all');
  wrap.append(css, copy); wrap.style.cssText = `width:${w}px;-webkit-text-size-adjust:100%`;
  const scale = Math.min(density, 2048 / w, 4096 / h);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(wrap)}</foreignObject></svg>`;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  /* WebKit can draw a first pass before the pictures in it are in, so it is drawn until two passes agree. */
  let last = -1, tries = 0;
  for (; tries < 6; tries++) {
    ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 1604) sum += d[i] * 3 + d[i + 1] * 5 + d[i + 3];
    if (sum > 0 && sum === last) break;
    last = sum; await new Promise((r) => setTimeout(r, 60));
  }
  if (last <= 0) throw new Error('the picture came out blank');
  return { canvas: c, w, h, scale, tries };
}
