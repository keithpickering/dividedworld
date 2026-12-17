/*
 * Photographs the list-avatar mockups: the end-to-end build's React board stories (npx vite web --mode e2e --port 5199) with
 * stand-in faces laid beside character names, in the glass Avatar's own markup (`span.kb-avatar > img`, or its first-letter
 * fallback). The faces are drawn here as SVG, so nothing in them is anyone's real picture; a few characters are left with none, to
 * show the letter. Usage: node mock.cjs [origin] [out dir]. Nothing here is product code.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

/* Characters left faceless, as a character with no picture is: the first letter is drawn instead. */
const NONE = new Set(['Thwompson', 'Ringside 3', 'Ringside 4', 'Dr. Bones']);

const CSS = fs.readFileSync(path.join(__dirname, 'mock.css'), 'utf8');

/* Runs in the page: a stand-in face for a name, as an SVG data URL, its hue and mask from the name. */
function install() {
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);
  window.mockFace = (name, none) => {
    const span = document.createElement('span');
    span.className = 'kb-avatar mock-face';
    span.setAttribute('aria-hidden', 'true');
    if (none.includes(name)) {
      const l = document.createElement('span'); l.className = 'kb-avatar-none kb-glass-display-face'; l.textContent = [...name][0];
      span.append(l); return span;
    }
    const h = hash(name), hue = h % 360, hue2 = (hue + 40 + (h >> 8) % 80) % 360, eye = (h >> 4) % 3;
    const band = ['M14 40 Q50 30 86 40 L82 54 Q50 46 18 54 Z', 'M10 42 L90 42 L84 56 L16 56 Z', 'M16 38 Q50 50 84 38 L80 52 Q50 62 20 52 Z'][eye];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${hue2} 60% 28%)"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><ellipse cx="50" cy="52" rx="30" ry="36" fill="hsl(${hue} 30% 88%)"/><path d="${band}" fill="hsl(${hue2} 80% 18%)"/><circle cx="36" cy="46" r="5" fill="#fff"/><circle cx="64" cy="46" r="5" fill="#fff"/><path d="M18 100 Q50 72 82 100 Z" fill="hsl(${hue2} 70% 22%)"/></svg>`;
    const img = document.createElement('img'); img.alt = ''; img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    span.append(img); return span;
  };
}

const SHOTS = [
  /* Season results: today, then the two sizes. */
  { name: '0-results-today', story: 'boards-13-rankings--finished-season' },
  { name: 'a-results-inline', story: 'boards-13-rankings--finished-season', mock: 'inline', lay: 'rankings' },
  { name: 'b-results-column', story: 'boards-13-rankings--finished-season', mock: 'column', lay: 'rankings' },
  { name: 'b-results-column-phone', story: 'boards-13-rankings--finished-season-phone', mock: 'column', lay: 'rankings', phone: true },
  /* The live standings are the same table, so they take the same choice. */
  { name: 'a-standings-inline', story: 'boards-13-rankings--season', mock: 'inline', lay: 'rankings' },
  /* The others. */
  { name: 'c-news-podium', story: 'boards-04-season-news--news', mock: 'news', lay: 'news' },
  { name: 'd-alerts', story: 'boards-02-alerts--open', mock: 'alerts', lay: 'alerts' },
  { name: 'e-admin-trophies', story: 'boards-00-admin-trophies--admin-trophies', mock: 'trophies', lay: 'trophies' },
];

(async () => {
  const [,, origin = 'http://localhost:5199', out = __dirname] = process.argv;
  const b = await chromium.launch();
  for (const s of SHOTS) {
    const viewport = s.phone ? { width: 390, height: 844 } : { width: 1440, height: 1000 };
    const p = await b.newPage({ viewport, deviceScaleFactor: 2 });
    await p.goto(`${origin}/?fixture=boards&story=${s.story}`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(1500);
    if (s.mock) {
      await p.addStyleTag({ content: CSS });
      await p.evaluate(install);
      await p.evaluate(({ lay, mock, none }) => {
        document.documentElement.dataset.mock = mock;
        const face = (name, cls) => { const f = window.mockFace(name.trim(), none); f.classList.add(cls); return f; };
        if (lay === 'rankings') {
          for (const a of document.querySelectorAll('a.kb-rankings-link')) a.before(face(a.textContent, `mock-face--${mock}`));
        } else if (lay === 'news') {
          for (const li of document.querySelectorAll('.kb-season-podium')) {
            const name = li.querySelector('.kb-season-name');
            const box = name.parentElement; box.classList.add('mock-podium');
            box.prepend(face(name.textContent, 'mock-face--podium'));
          }
          for (const a of document.querySelectorAll('.kb-season-item a.kb-season-link[href^="/c/"]')) { const w = document.createElement('span'); w.className = 'mock-nowrap'; a.before(w); w.append(face(a.textContent, 'mock-face--news'), a); }
        } else if (lay === 'alerts') {
          for (const t of document.querySelectorAll('.kb-alerts-who:not(.kb-alerts-who-all)')) t.prepend(face(t.textContent, 'mock-face--tag'));
        } else if (lay === 'trophies') {
          /* Recent awards: the To cell is the third cell of each row. */
          for (const tr of document.querySelectorAll('table tbody tr')) {
            const td = tr.children[2];
            if (td && td.textContent.trim()) { const name = td.textContent; td.classList.add('mock-to'); td.prepend(face(name, 'mock-face--cell')); }
          }
        }
      }, { lay: s.lay, mock: s.mock, none: [...NONE] });
      await p.waitForTimeout(300);
    }
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(300);
    await p.mouse.move(2, 2);
    await p.screenshot({ path: path.join(out, `${s.name}.png`), fullPage: true });
    await p.close();
    console.log(s.name);
  }
  await b.close();
})();
