/**
 * Tests for the guard in tools/check-card-art.mjs.
 *
 *   node tools/test-card-art.mjs
 *
 * The guard fails a card-art folder (instances/<name>/ui/cards/<key>/), or an instance's card back
 * folder (instances/<name>/ui/card-back/, docs/plans/2026-11-11-rendered-card-back-plan.md, Task 1), that lacks a file, has no
 * canvas or two, the wrong canvas (an SVG off its viewBox; a WebP that is not one, is the wrong size
 * or is animated), a bad manifest, an oversize file, or an SVG that runs or reaches out
 * (docs/plans/2026-11-05-card-template-plan.md, Task 2; docs/plans/2026-11-11-rendered-card-art-plan.md,
 * Task 1). Each
 * case writes a repository-shaped scratch folder in os.tmpdir() and runs the check over it through
 * its function and through the command, whose exit code is what the build reads. One case reads the
 * repository: it makes one committed art's copies again and compares them with the record.
 *
 * A fixture's raster art is given its two smaller copies and the instance's record of them (`supplyCopies`), so a case
 * is red only for what it poisons. The last cases drive tools/make-art-copies.mjs over scratch folders too
 * (docs/plans/2026-12-19-art-copies-plan.md, Task 1): what it removes, and what it refuses.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rasterFolders } from './art-copies.mjs';
import { cardArtFaults } from './check-card-art.mjs';
import { makeArtCopies } from './make-art-copies.mjs';
import { initWebp } from './webp-wasm.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-card-art.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'card-art-'));
let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const ART = (inner = '', attrs = '') => `<svg ${NS} viewBox="0 0 540 840"${attrs}>${inner}<rect width="540" height="840"/></svg>`;
const MARK = `<svg ${NS} viewBox="0 0 120 120"><circle cx="60" cy="60" r="50"/></svg>`;
const JSON_OK = JSON.stringify({ credit: 'An Artist', license: 'CC BY 4.0' });

// Real WebP images, made once with Pillow (libwebp) and held as base64: a flat gray, at 1080 by 1680 saved lossy
// (a "VP8 " chunk), lossless ("VP8L") and lossy with a partly transparent alpha channel ("VP8X"), and at 540 by 840.
const b64 = (s) => Buffer.from(s, 'base64');
const WEBP_LOSSY = b64('UklGRuYMAABXRUJQVlA4INoMAABwgwGdASo4BJAGPm02m0mkIyKhIAgAgA2JaW7hd2EbQAwwi5OQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ9YAA/ooAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==');
const WEBP_LOSSLESS = b64('UklGRnAAAABXRUJQVlA4TGMAAAAvN8SjAQdQwAIWsP8BAUnS//9hRP8z/vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5fwkA');
const WEBP_EXT = b64('UklGRl4NAABXRUJQVlA4WAoAAAAQAAAANwQAjwYAQUxQSF0AAAABB1DAiAgISJL+/w8j+p/xn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c9//vOf//znP//5z3/+85///Oc///nPf/7zn//85z//+c//SwAAVlA4INoMAABwgwGdASo4BJAGPm02m0mkIyKhIAgAgA2JaW7hd2EbQAwwi5OQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ9YAA/ooAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==');
const WEBP_SMALL = b64('UklGRmgDAABXRUJQVlA4IFwDAAAwZACdASocAkgDPm02m0mkIyKhIAgAgA2JaW7hd2EbQAwwi5OQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIbwAA/ooAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
/** A copy of a buffer with `edit(copy)` applied. */
const altered = (buf, edit) => {
  const c = Buffer.from(buf);
  edit(c);
  return c;
};

const { encode, decode } = await initWebp();
/** A WebP from the tools' own encoder, `pixel(x, y)` giving each pixel's [r, g, b]; a flat gray unless said. */
const encoded = async (width, height, pixel = (/** @type {number} */ _x, /** @type {number} */ _y) => [128, 128, 128]) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...pixel(x, y), 255], (y * width + x) * 4);
  return Buffer.from(await encode({ data, width, height }, { quality: 82 }));
};
const COPY_324 = await encoded(324, 504);
const COPY_648 = await encoded(648, 1008);
const sha = (b) => createHash('sha256').update(b).digest('hex');

/**
 * Gives every folder of the demo instance that holds an art.webp its two copies, and the instance their record.
 * `edit(ui)` runs between the two, so what it changes in a copy is what the record records.
 */
function supplyCopies(dir, edit = (/** @type {string} */ _ui) => {}) {
  const ui = path.join(dir, 'instances/demo/ui');
  const kept = (kind) => (fs.existsSync(path.join(ui, kind)) ? fs.readdirSync(path.join(ui, kind)).map((k) => `${kind}/${k}`) : []);
  const raster = [...kept('cards'), ...kept('packs'), 'card-back'].filter((f) => fs.existsSync(path.join(ui, f, 'art.webp')));
  for (const f of raster) {
    fs.writeFileSync(path.join(ui, f, 'art-324.webp'), COPY_324);
    fs.writeFileSync(path.join(ui, f, 'art-648.webp'), COPY_648);
  }
  edit(ui);
  if (raster.length === 0) return dir;
  const of = (f, name) => (fs.existsSync(path.join(ui, f, name)) ? sha(fs.readFileSync(path.join(ui, f, name))) : '');
  const record = Object.fromEntries(raster.map((f) => [f, { source: of(f, 'art.webp'), 324: of(f, 'art-324.webp'), 648: of(f, 'art-648.webp') }]));
  fs.writeFileSync(path.join(ui, 'art-copies.json'), JSON.stringify(record));
  return dir;
}

let n = 0;
/**
 * A repository-shaped folder with one clean card folder, then `poison(files)` applied: `files` maps
 * a name in the card folder to its content (a string or a Buffer), or to null for no file.
 * @param {(files: Record<string, string | Buffer | null>) => void} [poison]
 */
function repo(poison = () => {}) {
  /** @type {Record<string, string | Buffer | null>} */
  const files = { 'art.svg': ART(), 'mark.svg': MARK, 'art.json': JSON_OK };
  poison(files);
  const dir = path.join(root, `r${n++}`);
  const card = path.join(dir, 'instances/demo/ui/cards/demo-card');
  fs.mkdirSync(card, { recursive: true });
  for (const [f, body] of Object.entries(files)) if (body !== null) fs.writeFileSync(path.join(card, f), body);
  return supplyCopies(dir);
}
const run = (dir) => spawnSync(process.execPath, [script, '--root', dir], { encoding: 'utf8' });

/** One poison: the function names it (matching `want`), and the command exits 1 saying so. */
function red(name, poison, want) {
  const dir = repo(poison);
  const faults = cardArtFaults(dir);
  const hit = faults.some((f) => want.test(f));
  check(name, hit, JSON.stringify(faults));
  const c = run(dir);
  check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
}
/** A file that must pass. */
function green(name, poison) {
  const dir = repo(poison);
  const faults = cardArtFaults(dir);
  check(name, faults.length === 0, JSON.stringify(faults));
  const c = run(dir);
  check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
}
const art = (inner, attrs) => (f) => { f['art.svg'] = ART(inner, attrs); };

try {
  green('a clean card folder has no fault', () => {});

  /* ---- the real shape of a repository with none ---- */
  {
    const dir = path.join(root, 'empty');
    fs.mkdirSync(path.join(dir, 'instances/demo/ui/cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'instances/demo/ui/cards/stick-around.svg'), '<svg onload="x()"/>');
    check('no card folder (a plain file in ui/cards/ is ignored) has no fault', cardArtFaults(dir).length === 0);
    check('  and the command exits 0', run(dir).status === 0);
    const none = path.join(root, 'no-instances');
    fs.mkdirSync(none);
    check('a repository with no instances has no fault', cardArtFaults(none).length === 0);
  }

  /* ---- (1) files ---- */
  red('mark.svg missing', (f) => { f['mark.svg'] = null; }, /mark\.svg.*missing/);
  red('art.json missing', (f) => { f['art.json'] = null; }, /art\.json.*missing/);
  red('no canvas at all', (f) => { f['art.svg'] = null; }, /missing a canvas; a card's art folder holds art\.svg or art\.webp/);

  /* ---- (2), (3) canvases ---- */
  red('a canvas at 0 0 120 110', (f) => { f['art.svg'] = `<svg ${NS} viewBox="0 0 120 110"/>`; }, /art\.svg.*viewBox/);
  red('a canvas with no viewBox', (f) => { f['art.svg'] = `<svg ${NS}/>`; }, /art\.svg.*viewBox/);
  red('a mark at 0 0 120 110', (f) => { f['mark.svg'] = `<svg ${NS} viewBox="0 0 120 110"/>`; }, /mark\.svg.*square/);
  green('a canvas viewBox with any whitespace passes', (f) => { f['art.svg'] = `<svg ${NS} viewBox=" 0\t0  540\n840 "/>`; });

  /* ---- (4) manifest ---- */
  red('a manifest with an empty credit', (f) => { f['art.json'] = JSON.stringify({ credit: '', license: 'x' }); }, /art\.json.*credit/);
  red('a manifest with no license', (f) => { f['art.json'] = JSON.stringify({ credit: 'x' }); }, /art\.json.*license/);
  red('a manifest that is not JSON', (f) => { f['art.json'] = '{credit:'; }, /art\.json.*JSON/);

  /* ---- (5) sizes ---- */
  red('a canvas of 201 KB', (f) => { f['art.svg'] = ART(`<!--${'a'.repeat(201 * 1024)}-->`); }, /art\.svg.*200 KB/);
  red('a mark over 20 KB', (f) => { f['mark.svg'] = `<svg ${NS} viewBox="0 0 1 1"><!--${'a'.repeat(21 * 1024)}--></svg>`; }, /mark\.svg.*20 KB/);
  red('a manifest over 2 KB', (f) => { f['art.json'] = JSON.stringify({ credit: 'x'.repeat(3000), license: 'y' }); }, /art\.json.*2 KB/);

  /* ---- (6) nothing runs or reaches out ---- */
  red('a canvas holding <SCRIPT>', art('<SCRIPT>alert(1)</SCRIPT>'), /art\.svg.*<script/i);
  red('a canvas holding <foreignObject>', art('<foreignObject width="1" height="1"/>'), /art\.svg.*foreignObject/i);
  red('a canvas holding <image href="data:...">', art('<image href="data:image/png;base64,AAAA"/>'), /art\.svg.*<image/i);
  red('a canvas with onload', art('', ' onload="alert(1)"'), /art\.svg.*on/i);
  red('a canvas with an ONCLICK attribute in another case', art('<g ONCLICK="x()"/>'), /art\.svg.*on/i);
  red('a canvas with <style>@import</style>', art('<style>@import "x.css";</style>'), /art\.svg.*@import/i);
  red('a canvas with fill="url(https://example.com/a#b)"', art('<rect fill="url(https://example.com/a#b)"/>'), /art\.svg.*url\(/);
  red('a canvas with <use href="https://example.com/a.svg#b"/>', art('<use href="https://example.com/a.svg#b"/>'), /art\.svg.*href/);
  red('a canvas with xlink:href to a URL', art('<use xlink:href="https://example.com/a.svg#b"/>'), /art\.svg.*href/);
  red('a mark holding <script>', (f) => { f['mark.svg'] = `<svg ${NS} viewBox="0 0 1 1"><script/></svg>`; }, /mark\.svg.*<script/i);
  red('a CSS url( outside an attribute', art('<style>.a{fill:url(https://x/y)}</style>'), /art\.svg.*url\(/);
  {
    // The reading is linear in the file: a canvas just under its cap, one long run of text with no "=" in it (a
    // comment, a title), is read in well under a second, not retried from every character of the run.
    const dir = repo(art(`<!--${'a'.repeat(190 * 1024)}-->`));
    const t0 = performance.now();
    const faults = cardArtFaults(dir);
    const ms = performance.now() - t0;
    check('a canvas just under its cap, one long run of text, is read in under a second', faults.length === 0 && ms < 1000, `${Math.round(ms)} ms ${JSON.stringify(faults)}`);
  }
  green('a fragment fill="url(#g)" passes', art('<defs><linearGradient id="g"/></defs><rect fill="url(#g)"/>'));
  green('a fragment <use href="#p"/> passes', art('<path id="p" d="M0 0"/><use href="#p"/><use xlink:href="#p"/>'));
  green('attributes that merely contain "on" later (e.g. d, stroke-linecap) pass', art('<path d="M0 0" stroke-linecap="round" font-size="3"/>'));

  /* ---- the hostile cases beyond the plan's list ---- */
  red('an entity-encoded href (&#x6a;avascript:)', art('<a href="&#x6a;avascript:alert(1)"/>'), /art\.svg.*(character reference|href)/);
  red('a decimal-encoded href (&#106;avascript:)', art('<a href="&#106;avascript:alert(1)"/>'), /art\.svg.*(character reference|href)/);
  red('an encoded fragment-looking href (&#35; is #, but rejected)', art('<use href="&#35;p"/>'), /art\.svg.*character reference/);
  red('a <set> writing an href', art('<a><set attributeName="href" to="https://x/"/></a>'), /art\.svg.*(<set|<animate)/i);
  red('an <animate> writing xlink:href', art('<a><animate attributeName="xlink:href" values="https://x/"/></a>'), /art\.svg.*(<set|<animate)/i);
  red('an <animate> with attributeName spelled in upper case', art('<a><ANIMATE ATTRIBUTENAME="HREF" values="https://x/"/></a>'), /art\.svg.*(<set|<animate)/i);
  red('an <animate> writing xml:base', art('<a><animate attributeName="xml:base" values="https://x/"/></a>'), /art\.svg.*(<set|<animate)/i);
  red('a decoy <svg viewBox> inside a comment before the real root', (f) => { f['art.svg'] = `<!-- <svg viewBox="0 0 540 840"> --><svg ${NS} viewBox="0 0 1 1"/>`; }, /art\.svg.*viewBox/);
  red('a DOCTYPE fault says to delete the line', (f) => { f['art.svg'] = `<!DOCTYPE svg>${ART()}`; }, /art\.svg.*delete the DOCTYPE line/);
  green('an <animate> of an ordinary attribute passes', art('<rect><animate attributeName="opacity" values="0;1" dur="1s"/></rect>'));
  red('an xml:base', art('', ' xml:base="https://example.com/"'), /art\.svg.*xml:base/i);
  red('a <!DOCTYPE with an entity', (f) => { f['art.svg'] = `<!DOCTYPE svg [<!ENTITY u "https://x/">]>${ART('<use href="&u;"/>')}`; }, /art\.svg.*(<!DOCTYPE|<!ENTITY)/i);
  red('an <!ENTITY alone', art('<!ENTITY u "https://x/">'), /art\.svg.*<!ENTITY/i);
  red('an href with a leading space before #', art('<use href=" https://x/"/>'), /art\.svg.*href/);
  red('an unquoted href to a URL', art('<use href=https://x/a.svg />'), /art\.svg.*href/);

  /* ---- a raster canvas (specs/card-art.md, docs/plans/2026-11-11-rendered-card-art-design.md section 3) ---- */
  const webp = (buf) => (f) => { f['art.svg'] = null; f['art.webp'] = buf; };
  green('a canvas of art.webp, lossy (VP8 ), with no art.svg', webp(WEBP_LOSSY));
  green('a canvas of art.webp, lossless (VP8L), with no art.svg', webp(WEBP_LOSSLESS));
  green('a canvas of art.webp, extended (VP8X), with no art.svg', webp(WEBP_EXT));
  green('an art.webp with a file the guard does not read beside it', (f) => { webp(WEBP_LOSSY)(f); f['scene.py'] = 'print(1)'; });
  red('both art.svg and art.webp', (f) => { f['art.webp'] = WEBP_LOSSY; }, /holds art\.svg and art\.webp; a card has one canvas/);
  red('a PNG named art.webp', webp(PNG), /art\.webp.*is not a WebP image$/m);
  red('a WebP of 540 by 840', webp(WEBP_SMALL), /art\.webp.*is 540 by 840; a raster canvas is exactly 1080 by 1680/);
  red('a lossy WebP whose width bytes say 1081', webp(altered(WEBP_LOSSY, (c) => { c.writeUInt16LE(1081, 26); })), /art\.webp.*is 1081 by 1680/);
  red('an extended WebP with its animation flag set', webp(altered(WEBP_EXT, (c) => { c[20] |= 2; })), /art\.webp.*is animated; a card's art is a still image/);
  red('a valid WebP padded past 400 KB', webp(Buffer.concat([WEBP_LOSSY, Buffer.alloc(401 * 1024)])), /art\.webp.*400 KB/);
  red('a WebP cut to 20 bytes', webp(WEBP_LOSSY.subarray(0, 20)), /art\.webp.*is not a WebP image$/m);
  red('an art.webp whose first chunk is ALPH', webp(altered(WEBP_LOSSY, (c) => { c.write('ALPH', 12, 'latin1'); })), /art\.webp.*is not a WebP image this guard can read/);
  // Each header check on its own: a file wrong in one place only, so no other check can catch it instead.
  red('a WebP whose first four bytes are not RIFF', webp(altered(WEBP_LOSSY, (c) => { c.write('RIFX', 0, 'latin1'); })), /art\.webp.*is not a WebP image$/m);
  red('a RIFF file that is not a WebP (WAVE)', webp(altered(WEBP_LOSSY, (c) => { c.write('WAVE', 8, 'latin1'); })), /art\.webp.*is not a WebP image$/m);
  red('a lossy WebP with no start code', webp(altered(WEBP_LOSSY, (c) => { c[23] = 0; })), /art\.webp.*is not a WebP image this guard can read/);
  red('a lossless WebP with no signature byte', webp(altered(WEBP_LOSSLESS, (c) => { c[20] = 0; })), /art\.webp.*is not a WebP image this guard can read/);
  red('a lossy WebP cut to 27 bytes, inside its size', webp(WEBP_LOSSY.subarray(0, 27)), /art\.webp.*is not a WebP image$/m);
  // A lossy frame's width and height are 14 bits each; the two bits above them are a scale, which is not the size.
  green('a lossy WebP with scale bits set above its width and height', webp(altered(WEBP_LOSSY, (c) => { c.writeUInt16LE(1080 | 0x4000, 26); c.writeUInt16LE(1680 | 0x8000, 28); })));

  // A folder beside the card folders whose name could not be a card's key is not a card: a tool's leavings, such as
  // Python's __pycache__ when a scene is run, or a dot-folder. A folder named as a key could be is still read.
  const beside = (name, file) => { const dir = repo(); const d = path.join(dir, 'instances/demo/ui/cards', name); fs.mkdirSync(d, { recursive: true }); if (file) fs.writeFileSync(path.join(d, file), 'x'); return dir; };
  for (const name of ['__pycache__', '.cache', 'Notes', 'old_art']) {
    const dir = beside(name, 'rig.cpython-313.pyc');
    check(`a folder named ${name} beside the card folders is not read as a card`, cardArtFaults(dir).length === 0, JSON.stringify(cardArtFaults(dir)));
    const c = run(dir);
    check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
  }
  // A key may open with a digit (4d-chess), as the catalog's own check allows.
  for (const name of ['second-card', '4d-card']) {
    const dir = beside(name, null);
    const faults = cardArtFaults(dir);
    const want = new RegExp(`${name}.*missing a canvas`);
    check(`an empty folder named as a card key could be (${name}) is still read, and fails`, faults.some((f) => want.test(f)), JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
  }

  /* ---- a back folder (docs/plans/2026-11-11-rendered-card-back-design.md section 3) ---- */
  // A repository with the clean card folder and, beside the cards, `instances/demo/ui/card-back/` holding `files`
  // (the same shape as repo()'s: a name to its content, or null for no file) after `poison(files)` is applied.
  /** @param {(files: Record<string, string | Buffer | null>) => void} [poison] */
  const backRepo = (poison = () => {}) => {
    /** @type {Record<string, string | Buffer | null>} */
    const files = { 'art.webp': WEBP_LOSSY, 'art.json': JSON_OK };
    poison(files);
    const dir = repo();
    const back = path.join(dir, 'instances/demo/ui/card-back');
    fs.mkdirSync(back, { recursive: true });
    for (const [f, body] of Object.entries(files)) if (body !== null) fs.writeFileSync(path.join(back, f), body);
    return supplyCopies(dir);
  };
  const backGreen = (name, poison) => {
    const dir = backRepo(poison);
    const faults = cardArtFaults(dir);
    check(name, faults.length === 0, JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
  };
  const backRed = (name, poison, want) => {
    const dir = backRepo(poison);
    const faults = cardArtFaults(dir);
    check(name, faults.some((f) => want.test(f)), JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
  };

  backGreen('a back with art.webp and art.json', () => {});
  backGreen('a back with a scene.py beside its pictures', (f) => { f['scene.py'] = 'print(1)'; });
  backGreen('a back with a hit.webp of 540 by 840 beside its pictures (every card has one back; hit.* is not read)', (f) => { f['hit.webp'] = WEBP_SMALL; });
  {
    const dir = backRepo();
    const c = run(dir);
    check('the passing line counts the card folder and the back folder', c.status === 0 && /1 card folder\(s\).*1 card back folder\(s\)/.test(c.stdout), c.stdout);
  }

  backRed('a back folder with no art.*', (f) => { f['art.webp'] = null; }, /card-back.*missing a canvas; a card back's folder holds art\.svg or art\.webp and art\.json/);
  backRed('a back with art.svg and art.webp', (f) => { f['art.svg'] = ART(); }, /card-back.*holds art\.svg and art\.webp/);
  backRed('an art.svg in a back holding <script', (f) => { f['art.webp'] = null; f['art.svg'] = ART('<script/>'); }, /card-back.*art\.svg.*<script/i);
  backRed('a back with no art.json', (f) => { f['art.json'] = null; }, /card-back.*art\.json.*missing/);
  backRed('a back with an art.json with an empty credit', (f) => { f['art.json'] = JSON.stringify({ credit: '', license: 'x' }); }, /card-back.*art\.json.*credit/);

  /* ---- a pack folder (docs/plans/2026-11-12-booster-pack-render-design.md section 5) ---- */
  // A WebP header of a given size and no image data, read by the guard as a VP8X file: `flags` is the VP8X flag byte
  // (2 is the animation flag), and `pad` extra bytes follow so a file can be made as large as a case needs.
  const webpAt = (w, h, flags = 0, pad = 0) => {
    const b = Buffer.alloc(30 + pad);
    b.write('RIFF', 0, 'latin1');
    b.writeUInt32LE(b.length - 8, 4);
    b.write('WEBPVP8X', 8, 'latin1');
    b.writeUInt32LE(10, 16);
    b[20] = flags;
    b.writeUIntLE(w - 1, 24, 3);
    b.writeUIntLE(h - 1, 27, 3);
    return b;
  };
  // A repository with the clean card folder and, beside the cards, `instances/demo/ui/packs/demo-pack/` holding the
  // files of today's Booster (art.svg, mark.svg, art.json) after `poison(files)` is applied.
  /** @param {(files: Record<string, string | Buffer | null>) => void} [poison] */
  const packRepo = (poison = () => {}) => {
    /** @type {Record<string, string | Buffer | null>} */
    const files = { 'art.svg': ART(), 'mark.svg': MARK, 'art.json': JSON_OK };
    poison(files);
    const dir = repo();
    const pack = path.join(dir, 'instances/demo/ui/packs/demo-pack');
    fs.mkdirSync(pack, { recursive: true });
    for (const [f, body] of Object.entries(files)) if (body !== null) fs.writeFileSync(path.join(pack, f), body);
    return supplyCopies(dir);
  };
  const packGreen = (name, poison) => {
    const dir = packRepo(poison);
    const faults = cardArtFaults(dir);
    check(name, faults.length === 0, JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 0', c.status === 0, `${c.status} ${c.stderr}`);
  };
  const packRed = (name, poison, want) => {
    const dir = packRepo(poison);
    const faults = cardArtFaults(dir);
    check(name, faults.some((f) => want.test(f)), JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
  };
  const rendered = (f) => { f['art.svg'] = null; f['art.webp'] = WEBP_LOSSY; };

  packGreen('a pack with art.svg, mark.svg and art.json (today\'s Booster)', () => {});
  packGreen('a pack with art.webp, mark.svg and art.json', rendered);
  packGreen('a pack with art.webp, relief.webp of 540 by 840, mark.svg and art.json', (f) => { rendered(f); f['relief.webp'] = WEBP_SMALL; });
  packGreen('a relief.webp built by the header writer at 540 by 840', (f) => { rendered(f); f['relief.webp'] = webpAt(540, 840); });
  {
    const dir = packRepo();
    const c = run(dir);
    check('the passing line counts the card folder and the pack folder', c.status === 0 && /1 card folder\(s\).*1 pack folder\(s\)/.test(c.stdout), c.stdout);
  }

  packRed('a pack folder with no art.*', (f) => { f['art.svg'] = null; }, /packs.*missing a canvas; a pack's art folder holds art\.svg or art\.webp, mark\.svg and art\.json, and may hold relief\.webp beside art\.webp/);
  packRed('a pack with art.svg and art.webp', (f) => { f['art.webp'] = WEBP_LOSSY; }, /packs.*holds art\.svg and art\.webp/);
  packRed('a pack with no mark.svg', (f) => { f['mark.svg'] = null; }, /packs.*mark\.svg.*missing; a pack's art folder holds/);
  packRed('a pack with no art.json', (f) => { f['art.json'] = null; }, /packs.*art\.json.*missing; a pack's art folder holds/);
  packRed('a relief.webp of 1080 by 1680', (f) => { rendered(f); f['relief.webp'] = WEBP_LOSSY; }, /relief\.webp.*is 1080 by 1680; a raster canvas is exactly 540 by 840/);
  packRed('a relief.webp that is a PNG', (f) => { rendered(f); f['relief.webp'] = PNG; }, /relief\.webp.*is not a WebP image$/m);
  packRed('an animated relief.webp', (f) => { rendered(f); f['relief.webp'] = webpAt(540, 840, 2); }, /relief\.webp.*is animated/);
  packRed('a relief.webp padded past 200 KB', (f) => { rendered(f); f['relief.webp'] = webpAt(540, 840, 0, 201 * 1024); }, /relief\.webp.*200 KB/);
  packRed('a relief.webp beside an art.svg and no art.webp', (f) => { f['relief.webp'] = WEBP_SMALL; }, /relief\.webp is the relief of a rendered pack; this folder has no art\.webp/);
  packRed('a pack art.svg holding <script', (f) => { f['art.svg'] = ART('<script/>'); }, /packs.*art\.svg.*<script/i);
  // A card's own messages keep their words, and a card folder is still not a pack: relief.webp there is not read.
  green('a relief.webp in a card folder is not read', (f) => { f['relief.webp'] = PNG; });

  /* ---- a raster art's copies and their record (docs/plans/2026-12-19-art-copies-plan.md, Task 1) ---- */
  // A repository with a raster card, a raster card back, and an SVG pack. `edit(ui)`
  // runs before the record is made and `later(ui)` after it.
  /** @param {{ edit?: (ui: string) => void, later?: (ui: string) => void }} [hooks] */
  const copiesRepo = ({ edit, later = () => {} } = {}) => {
    const dir = repo((f) => { f['art.svg'] = null; f['art.webp'] = WEBP_LOSSY; });
    const ui = path.join(dir, 'instances/demo/ui');
    const beside = { 'card-back/art.webp': WEBP_LOSSY, 'card-back/art.json': JSON_OK, 'packs/demo-pack/art.svg': ART(), 'packs/demo-pack/mark.svg': MARK, 'packs/demo-pack/art.json': JSON_OK };
    for (const [f, body] of Object.entries(beside)) {
      fs.mkdirSync(path.dirname(path.join(ui, f)), { recursive: true });
      fs.writeFileSync(path.join(ui, f), body);
    }
    supplyCopies(dir, edit);
    later(ui);
    return dir;
  };
  const verdict = (name, dir, want) => {
    const faults = cardArtFaults(dir);
    check(name, faults.some((f) => want.test(f)), JSON.stringify(faults));
    const c = run(dir);
    check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
  };
  const copyRed = (name, hooks, want) => verdict(name, copiesRepo(hooks), want);
  const at = (ui, f) => path.join(ui, f);
  const CARD = 'cards/demo-card';
  const put = (f, body) => (ui) => fs.writeFileSync(at(ui, f), body);
  const drop = (f) => (ui) => fs.rmSync(at(ui, f));
  /** Rewrites the record through `change(record)`, which edits it or returns another value in its place. */
  const rerecord = (change) => (ui) => {
    const record = JSON.parse(fs.readFileSync(at(ui, 'art-copies.json'), 'utf8'));
    const next = change(record);
    fs.writeFileSync(at(ui, 'art-copies.json'), JSON.stringify(next === undefined ? record : next));
  };

  {
    const dir = copiesRepo();
    const faults = cardArtFaults(dir);
    check('raster art with its copies and their record has no fault', faults.length === 0, JSON.stringify(faults));
  }
  copyRed('a card folder with no art-324.webp', { later: drop(`${CARD}/art-324.webp`) }, /demo-card\/art-324\.webp: missing; run node tools\/make-art-copies\.mjs/);
  copyRed('a card back with no art-648.webp', { later: drop('card-back/art-648.webp') }, /card-back\/art-648\.webp: missing; run/);
  copyRed('an art-324.webp of 648 by 1008', { edit: put(`${CARD}/art-324.webp`, COPY_648) }, /art-324\.webp: is 648 by 1008; this copy is exactly 324 by 504/);
  copyRed('an art-648.webp of 324 by 504', { edit: put(`${CARD}/art-648.webp`, COPY_324) }, /art-648\.webp: is 324 by 504; this copy is exactly 648 by 1008/);
  copyRed('an art-324.webp padded past 60 KB', { edit: put(`${CARD}/art-324.webp`, Buffer.concat([COPY_324, Buffer.alloc(61 * 1024)])) }, /art-324\.webp: is \d+ bytes; it may be at most 60 KB/);
  copyRed('an art-648.webp padded past 160 KB', { edit: put(`${CARD}/art-648.webp`, Buffer.concat([COPY_648, Buffer.alloc(161 * 1024)])) }, /art-648\.webp: is \d+ bytes; it may be at most 160 KB/);
  copyRed('an art-324.webp that is a PNG', { edit: put(`${CARD}/art-324.webp`, PNG) }, /art-324\.webp: is not a WebP image$/m);
  copyRed('an animated art-324.webp', { edit: put(`${CARD}/art-324.webp`, webpAt(324, 504, 2)) }, /art-324\.webp: is animated/);
  copyRed('a copy beside an art.svg', { later: put('packs/demo-pack/art-324.webp', COPY_324) }, /demo-pack\/art-324\.webp: is a copy of an art\.webp, and this folder has none/);
  copyRed('a copy in a folder with no canvas', { later: (ui) => { fs.mkdirSync(at(ui, 'cards/bare')); put('cards/bare/art-648.webp', COPY_648)(ui); } }, /bare\/art-648\.webp: is a copy of an art\.webp, and this folder has none/);
  copyRed('the record removed', { later: drop('art-copies.json') }, /art-copies\.json: missing; run node tools\/make-art-copies\.mjs/);
  copyRed('a record that is not JSON', { later: put('art-copies.json', '{"cards/demo-card":') }, /art-copies\.json: is not JSON/);
  for (const [what, value] of [['null', null], ['an array', []], ['a string', 'x']]) {
    copyRed(`a record that is ${what}`, { later: rerecord(() => value) }, /art-copies\.json: is not an object of folder entries/);
  }
  for (const [what, value] of [['null', null], ['an array', []], ['a number', 3]]) {
    copyRed(`an entry that is ${what}`, { later: rerecord((r) => { r[CARD] = value; }) }, /art-copies\.json: the entry for cards\/demo-card is not an object/);
  }
  copyRed('an entry with no "648"', { later: rerecord((r) => { delete r[CARD][648]; }) }, /art-copies\.json: the entry for cards\/demo-card has no "648" hash/);
  copyRed('an entry whose "source" is a number', { later: rerecord((r) => { r[CARD].source = 1; }) }, /art-copies\.json: the entry for cards\/demo-card has no "source" hash/);
  copyRed('an entry with an extra key', { later: rerecord((r) => { r[CARD]['162'] = 'x'; }) }, /art-copies\.json: the entry for cards\/demo-card has the key "162"/);
  copyRed('an art.webp changed after its copies were made', { later: put(`${CARD}/art.webp`, WEBP_LOSSLESS) }, /demo-card\/art\.webp: changed after its copies were made; run node tools\/make-art-copies\.mjs/);
  copyRed('a copy with a byte changed after its header', { later: put(`${CARD}/art-648.webp`, altered(COPY_648, (c) => { c[c.length - 3] ^= 0xff; })) }, /demo-card\/art-648\.webp: is not the file the record holds/);
  copyRed('a raster folder with no entry in the record', { later: rerecord((r) => { delete r[CARD]; }) }, /art-copies\.json: has no entry for cards\/demo-card; run/);
  copyRed('an entry for a folder with no art.webp', { later: rerecord((r) => { r['cards/ghost'] = r[CARD]; }) }, /art-copies\.json: has an entry for cards\/ghost, which holds no art\.webp/);
  verdict('a record left in an instance with no raster art', (() => { const d = repo(); fs.writeFileSync(path.join(d, 'instances/demo/ui/art-copies.json'), '{}'); return d; })(), /art-copies\.json: no folder here holds an art\.webp/);

  /* ---- the make tool: what it removes and what it refuses ---- */
  const SOURCE = await encoded(1080, 1680);
  const made = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, e.message);
    }
  };
  /** The message of what `promise` rejects with, or '' when it resolves. */
  const refusal = (/** @type {Promise<unknown>} */ promise) => promise.then(() => '', (e) => e.message);
  const exists = (dir, f) => fs.existsSync(path.join(dir, 'instances/demo/ui', f));
  const sourced = (art) => {
    const dir = repo((f) => { f['art.svg'] = null; f['art.webp'] = art; });
    fs.rmSync(path.join(dir, 'instances/demo/ui/art-copies.json'));
    for (const w of [324, 648]) fs.rmSync(path.join(dir, `instances/demo/ui/${CARD}/art-${w}.webp`));
    return dir;
  };

  await made('the tool makes copies the guard passes', async () => {
    const dir = sourced(SOURCE);
    await makeArtCopies(dir);
    check('the tool makes copies the guard passes', cardArtFaults(dir).length === 0, JSON.stringify(cardArtFaults(dir)));
  });
  await made('a card gone from art.webp to art.svg loses its copies and the record, and the guard passes again', async () => {
    const dir = sourced(SOURCE);
    await makeArtCopies(dir);
    const card = path.join(dir, 'instances/demo/ui', CARD);
    fs.rmSync(path.join(card, 'art.webp'));
    fs.writeFileSync(path.join(card, 'art.svg'), ART());
    await makeArtCopies(dir);
    const left = [`${CARD}/art-324.webp`, `${CARD}/art-648.webp`, 'art-copies.json'].filter((f) => exists(dir, f));
    check('a card gone from art.webp to art.svg loses its copies and the record, and the guard passes again', left.length === 0 && cardArtFaults(dir).length === 0, JSON.stringify([left, cardArtFaults(dir)]));
  });
  for (const [what, art, want] of /** @type {[string, Buffer, RegExp][]} */ ([['not a WebP', PNG, /demo-card\/art\.webp: is not a WebP image/], ['540 by 840', WEBP_SMALL, /demo-card\/art\.webp: is 540 by 840/], ['animated', webpAt(1080, 1680, 2), /demo-card\/art\.webp: is animated/], ['a right header over no picture', webpAt(1080, 1680), /demo-card\/art\.webp: cannot be decoded/]])) {
    await made(`the tool refuses a source that is ${what}`, async () => {
      const dir = sourced(art);
      const said = await refusal(makeArtCopies(dir));
      check(`the tool refuses a source that is ${what}, naming it and writing nothing`, want.test(said) && !exists(dir, `${CARD}/art-324.webp`) && !exists(dir, 'art-copies.json'), said);
    });
  }
  await made('the tool keeps the light and the alpha of its source', async () => {
    // Three bands: white against clear black, whose edge falls inside a copy's pixel; an alpha that fades from clear to
    // solid; and black and white columns a pixel wide, whose average in linear light is 188 and in sRGB values 128.
    const data = new Uint8ClampedArray(1080 * 1680 * 4);
    for (let y = 0; y < 1680; y++) {
      for (let x = 0; x < 1080; x++) {
        const v = (x % 2) * 255;
        data.set(y < 560 ? (x < 541 ? [255, 255, 255, 255] : [0, 0, 0, 0]) : y < 1120 ? [128, 128, 128, (x * 255) / 1079] : [v, v, v, 255], (y * 1080 + x) * 4);
      }
    }
    const dir = sourced(Buffer.from(await encode({ data, width: 1080, height: 1680 }, { lossless: 1, exact: 1 })));
    await makeArtCopies(dir);
    const copy = await decode(fs.readFileSync(path.join(dir, 'instances/demo/ui', CARD, 'art-324.webp')));
    const row = (y) => Array.from({ length: 324 }, (_, x) => [...copy.data.subarray((y * 324 + x) * 4, (y * 324 + x) * 4 + 4)]);
    const [edge, fade, columns] = [row(84), row(252), row(420)];
    const partly = edge.filter(([, , , a]) => a > 40 && a < 215);
    check('a white edge on a clear ground is white in the copy, not darkened', partly.length > 0 && partly.every(([r]) => r > 215), JSON.stringify(partly));
    check('  and the ground beside it is clear', edge.slice(200).every(([, , , a]) => a === 0), JSON.stringify(edge[250]));
    const levels = new Set(fade.map(([, , , a]) => a)).size;
    check('an alpha that fades keeps its steps in the copy', levels > 200, `${levels} levels`);
    check('fine light and dark columns average as light does', columns.slice(20, 300).every(([r]) => r > 170 && r < 205), JSON.stringify(columns[150]));
  });
  await made('the tool makes a committed art\'s copies as the record holds them', async () => {
    // One art of this repository, made again: the resampler and the quality are what the committed copies were made with.
    const repository = path.resolve(path.dirname(script), '..');
    const { instance, folder } = rasterFolders(repository)[0];
    const ui = path.join(repository, 'instances', instance, 'ui');
    const dir = sourced(fs.readFileSync(path.join(ui, folder, 'art.webp')));
    await makeArtCopies(dir);
    const of = (/** @type {string} */ from, /** @type {string} */ key) => JSON.stringify(JSON.parse(fs.readFileSync(path.join(from, 'art-copies.json'), 'utf8'))[key]);
    const [now, kept] = [of(path.join(dir, 'instances/demo/ui'), CARD), of(ui, folder)];
    check(`the tool makes a committed art's copies (${folder}) as the record holds them`, now === kept, `${now} is not ${kept}; run node tools/make-art-copies.mjs`);
  });
  await made('the tool refuses a copy over its cap', async () => {
    // Noise in blocks about a copy's pixel across, which lossy coding cannot make small.
    const noise = [];
    let seed = 1;
    for (let i = 0; i < 270 * 420 * 3; i++) noise.push((seed = (seed * 48271) % 0x7fffffff) & 255);
    const dir = sourced(await encoded(1080, 1680, (x, y) => noise.slice((Math.floor(y / 4) * 270 + Math.floor(x / 4)) * 3, (Math.floor(y / 4) * 270 + Math.floor(x / 4)) * 3 + 3)));
    const said = await refusal(makeArtCopies(dir));
    check('the tool refuses a copy over its cap, naming the file and the cap and writing nothing', /demo-card\/art-(324|648)\.webp: .*(60|160) KB/.test(said) && !exists(dir, `${CARD}/art-324.webp`), said);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n  card art: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-card-art: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
