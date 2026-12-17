/* Lays the photographs mock.cjs took into one sheet for each option and screen. Usage: node sheets.cjs <shots dir> [out dir]. */
const { chromium } = require('playwright');
(async () => {
  const [,, shots, outdir = __dirname] = process.argv; const dsf = 2;
  const b = await chromium.launch();
  const names = { today: 'Today (the build as it stands)', 'a-stretch': 'A · Stretch', 'b-hug': 'B · Hug', 'c-dock': 'C · Dock' };
  const states = { none: 'No card kinds', one: 'One Overreaction (Hype)', spread: 'Three, spread out', stacked: 'Three, all in Hype' };
  for (const [o, name] of Object.entries(names)) for (const screen of ['popover', 'sheet']) {
    const p = await b.newPage({ viewport: { width: screen === "popover" ? 1840 : 1360, height: 600 }, deviceScaleFactor: +dsf });
    const html = `<body style="margin:0;background:#15151c;color:#eee;font:600 22px system-ui;padding:24px"><div style="margin-bottom:16px;font-size:28px">${name} — ${screen === 'popover' ? 'desktop popover' : 'phone sheet'}</div><div style="display:flex;gap:16px;align-items:flex-start">${Object.entries(states).map(([s, cap]) => `<figure style="margin:0;flex:1"><figcaption style="margin-bottom:8px;color:#aab">${cap}</figcaption><img style="width:100%" src="data:image/png;base64,${require("fs").readFileSync(`${shots}/${screen}-${o}-${s}.png`).toString("base64")}"></figure>`).join('')}</div></body>`;
    await p.setContent(html, { waitUntil: 'load' }); await p.waitForTimeout(300);
    await p.screenshot({ path: `${outdir}/${o === "today" ? "0-today" : o}-${screen === "popover" ? "desktop" : "phone"}.png`, fullPage: true });
    await p.close();
  }
  await b.close();
})();
