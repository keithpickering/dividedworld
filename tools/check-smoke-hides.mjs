/**
 * Guard: whatever hides the smoke's still layers hides the loop's canvas with them.
 *
 *   node tools/check-smoke-hides.mjs
 *
 * The smoke draws the haze twice: the still masks (`.kb-smoke-layers`) and, where the loop plays, a canvas over them (`.kb-smoke-motion`, glass/MotionCanvas.tsx). A rule
 * that hides the masks (`display: none`, `visibility: hidden`) for a reason of its own (high contrast puts solid ground under every line of glass text; a hold gives the
 * page back to the compositor) hides what the player sees as the haze only if it hides the canvas too. High contrast hid the masks and left the canvas drawn under
 * every window, text included, because the rule named one and not the other (#1528).
 *
 * Read: every `engine/**` and `instances/**` stylesheet, comments kept. A rule whose selector names `.kb-smoke-layers` and whose declarations hide (`display: none` or
 * `visibility: hidden`) must also name `.kb-smoke-motion` in its selector, or carry the stated exception, `smoke-layers-only: <why the canvas is hidden another way>`,
 * in a comment just before it (between the previous rule and its selector). A rule that shows the layers (`display: block`) is not a hide and is not read.
 *
 * `hideFaults` is exported and pure over `{ path: text }`, so tools/test-smoke-hides.mjs drives it red.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HIDES = /(?:display\s*:\s*none|visibility\s*:\s*hidden)/;

/**
 * @param {Record<string, string>} files stylesheet text by path
 * @returns {{ file: string, selector: string }[]}
 */
export function hideFaults(files) {
  const faults = [];
  for (const [file, text] of Object.entries(files)) {
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const prelude = m[1];
      const selector = prelude.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();
      if (!/\.kb-smoke-layers\b/.test(selector) || !HIDES.test(m[2])) continue;
      if (/\.kb-smoke-motion\b/.test(selector)) continue;
      if (/\/\*[^]*?smoke-layers-only:\s*\S[^]*?\*\//.test(prelude)) continue;
      faults.push({ file, selector });
    }
  }
  return faults;
}

/** Every stylesheet under engine/ and instances/. */
export function stylesheets() {
  /** @type {Record<string, string>} */
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(repoRoot, dir), { withFileTypes: true })) {
      if (e.name === 'node_modules') continue;
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith('.css')) out[rel] = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    }
  };
  for (const d of ['engine', 'instances']) if (fs.existsSync(path.join(repoRoot, d))) walk(d);
  return out;
}

function main() {
  const files = stylesheets();
  /* A guard reading nothing would pass. */
  if (!Object.values(files).some((t) => t.includes('.kb-smoke-layers'))) {
    console.error('  smoke-hides: no stylesheet names .kb-smoke-layers, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = hideFaults(files);
  if (faults.length) {
    console.error(`  smoke-hides: ${faults.length} rule(s) hide the smoke's layers and not its loop canvas:`);
    for (const f of faults) console.error(`    ${f.file}  ${f.selector}`);
    console.error('  Name `.kb-smoke-motion` in the rule, or say in a comment just before it `smoke-layers-only: <why the canvas is hidden another way>`.');
    process.exit(1);
  }
  console.log(`  smoke-hides: ${Object.keys(files).length} stylesheet(s), every rule that hides the smoke's layers hides its loop canvas or says why not`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
