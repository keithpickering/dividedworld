/* `node shoot.cjs`: 01-styles.png from 01-styles.html. */
const { chromium } = require('playwright'); const path = require('node:path');
(async () => { const b = await chromium.launch({ args: ['--allow-file-access-from-files'] }); const p = await b.newPage({ viewport: { width: 940, height: 900 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(__dirname, '01-styles.html')); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, '01-styles.png'), fullPage: true }); await b.close(); })();
