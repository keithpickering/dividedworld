/**
 * Guard: a built gear item's record is whole and current: its spec.json reads, its built.json was made from that spec,
 * its model is there and its renders agree with the spec. A model changed by hand is listed, never failed.
 *
 *   node tools/check-gear-builds.mjs [--root <directory>]     (default: the repository)
 *
 * The design is docs/plans/2026-12-19-scripted-gear-design.md (section 6), and the plan is
 * docs/plans/2026-12-19-scripted-gear-plan.md (Task 1). A scripted item's folder, `instances/<name>/ui/gear/<key>/`,
 * holds what was asked for (`spec.json`), what the builder made of it (`model.blend`), the builder's record
 * (`built.json`: the sha256 of the spec it read, of the model it wrote, and its bpy version) and the renders with their
 * `views.json`. CI has no bpy, so it cannot build or render again to compare. It reads the record instead:
 *
 * - A spec edited since its build leaves stale renders, so its hash must be the one in built.json. It is hashed with
 *   every CRLF turned to LF, so a checkout that rewrites line endings does not read as an edit. The model is binary and
 *   is hashed as it is.
 * - A model whose bytes are not the ones the builder wrote was tweaked by the owner in Blender. That is allowed, and
 *   from then on the item is theirs: it is named in the build's tail so that nobody forgets it, and it is no fault.
 *   It is called tweaked only when there is a well-formed record to differ from.
 * - A folder with neither spec.json nor built.json is a hand-made item or a color variant, and is not this guard's.
 *
 * Every rule of an item is checked, so one run says all that is wrong. The one exception is a spec.json that cannot be
 * read at all (not JSON, not an object, or over 4096 bytes): every other rule would be read against it, so it is that
 * item's one fault. Folders are items by the same reading as tools/check-gear-art.mjs (`KEY`); what a picture and
 * views.json must be in themselves is that guard's to say, and this one reads only views.json's view names and default.
 *
 * `gearBuildFaults` is exported and reads only the root it is handed, so tools/test-gear-builds.mjs drives it red over
 * scratch folders. No instance is named here.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KEY, read } from './art-files.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SPEC_CAP = 4096;
/** The five views the engine names. */
const VIEWS = ['front', 'three-quarter-left', 'three-quarter-right', 'side-left', 'side-right'];
const WORN = ['head', 'neck'];
const HASH = /^[0-9a-f]{64}$/u;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v !== '';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
/** A file's bytes with every CRLF turned to LF; latin1 carries every byte through unchanged. */
const lf = (bytes) => Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');

/** `{ value }` for bytes that are a JSON object, else `{ fault }` with the words after the file's name. */
function jsonObject(bytes) {
  let value;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch {
    return { fault: 'is not JSON' };
  }
  return isObject(value) ? { value } : { fault: 'is not a JSON object' };
}

/** The directories directly in a directory whose names `ok` accepts, sorted; none when it is not a directory. */
function folders(dir, ok = (/** @type {string} */ _name) => true) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && ok(e.name)).map((e) => e.name).sort();
}

/**
 * Whether an instance has the family's script. The name is looked up in the folder's listing, never joined into a path,
 * so a name such as `../x` finds nothing outside families/.
 */
function hasFamily(instance, family) {
  const dir = path.join(instance, 'ui', 'gear-kit', 'families');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false;
  return fs.readdirSync(dir, { withFileTypes: true }).some((e) => e.isFile() && e.name === `${family}.py`);
}

/** The faults of a readable spec.json's own fields, each the words after the item's name. */
function specFaults(spec, instance, families) {
  const out = [];
  const has = (k) => Object.hasOwn(spec, k);
  if (has('family') === has('dress')) out.push(`spec.json must have exactly one of family and dress; it has ${has('family') ? 'both' : 'neither'}`);
  if (has('family')) {
    if (!text(spec.family)) out.push("spec.json's family must be a non-empty string");
    else if (!hasFamily(instance, spec.family)) out.push(`spec.json's family ${JSON.stringify(spec.family)} has no file in ${families}/`);
  }
  if (has('dress') && !(isObject(spec.dress) && Object.keys(spec.dress).length > 0 && Object.values(spec.dress).every(text))) {
    out.push("spec.json's dress must be a non-empty object whose every value is a non-empty string");
  }
  const views = Array.isArray(spec.views) ? spec.views : [];
  if (views.length === 0) out.push("spec.json's views must be a non-empty array of view names");
  for (const [i, v] of views.entries()) {
    if (!VIEWS.includes(v)) out.push(`spec.json's views names ${JSON.stringify(v)}, which is not one of ${VIEWS.join(', ')}`);
    else if (views.indexOf(v) !== i) out.push(`spec.json's views repeats ${JSON.stringify(v)}`);
  }
  if (!views.includes(spec.default)) out.push("spec.json's default is not one of its views");
  if (has('worn') && !WORN.includes(spec.worn)) out.push('spec.json\'s worn, when there, must be "head" or "neck"');
  return out;
}

/** The faults of built.json's form; `spec` and `model` come back only when each is a well-formed hash. */
function readRecord(bytes) {
  const json = jsonObject(bytes);
  if ('fault' in json) return { faults: [`built.json ${json.fault}`] };
  const faults = [];
  const hashes = {};
  for (const k of ['spec', 'model']) {
    const v = json.value[k];
    if (typeof v === 'string' && HASH.test(v)) hashes[k] = v;
    else faults.push(`built.json's ${k} must be 64 lowercase hex digits`);
  }
  if (!text(json.value.bpy)) faults.push("built.json's bpy must be a non-empty string");
  return { faults, ...hashes };
}

/** How views.json disagrees with a readable spec. */
function renderFaults(bytes, spec) {
  const json = jsonObject(bytes);
  if ('fault' in json) return [`the renders disagree with the spec: views.json ${json.fault} (render it again)`];
  const out = [];
  const listed = isObject(json.value.views) ? Object.keys(json.value.views) : [];
  const asked = new Set(Array.isArray(spec.views) ? spec.views : []);
  const names = (list) => `(${[...list].join(', ') || 'none'})`;
  if (!isObject(json.value.views) || listed.length !== asked.size || !listed.every((v) => asked.has(v))) {
    out.push(`the renders disagree with the spec: views.json's views are ${names(listed)} and spec.json's are ${names(asked)} (render it again)`);
  }
  if (json.value.default !== spec.default) {
    out.push(`the renders disagree with the spec: views.json's default is ${JSON.stringify(json.value.default)} and spec.json's is ${JSON.stringify(spec.default)} (render it again)`);
  }
  return out;
}

/** One item folder's faults (the words after its name) and whether its model was tweaked. */
function readItem(dir, instance, families) {
  const specBytes = read(path.join(dir, 'spec.json'));
  const builtBytes = read(path.join(dir, 'built.json'));
  if (specBytes === null && builtBytes === null) return { faults: [], tweaked: false };

  const faults = [];
  let spec = null;
  if (specBytes === null) faults.push('has built.json and no spec.json');
  else {
    if (specBytes.length > SPEC_CAP) return { faults: [`spec.json is ${specBytes.length} bytes; it may be at most ${SPEC_CAP}`], tweaked: false };
    const json = jsonObject(specBytes);
    if ('fault' in json) return { faults: [`spec.json ${json.fault}`], tweaked: false };
    spec = json.value;
    faults.push(...specFaults(spec, instance, families));
  }

  const model = read(path.join(dir, 'model.blend'));
  let tweaked = false;
  if (builtBytes === null) faults.push('is not built: it has a spec.json and no built.json (build it)');
  else {
    const record = readRecord(builtBytes);
    faults.push(...record.faults);
    if (specBytes !== null && record.spec && record.spec !== sha256(lf(specBytes))) faults.push('spec.json changed since it was built (build and render it again)');
    tweaked = record.faults.length === 0 && model !== null && sha256(model) !== record.model;
  }
  if (model === null) faults.push('has no model: model.blend is missing (build it)');

  const views = read(path.join(dir, 'views.json'));
  if (views === null) faults.push('is not rendered: it has no views.json (render it)');
  else if (spec !== null) faults.push(...renderFaults(views, spec));
  return { faults, tweaked };
}

/**
 * The record faults of every gear item under a root, each a sentence opening with the item's name, and the names of the
 * items whose model was changed by hand since its build, sorted.
 * @param {string} root
 * @returns {{ faults: string[], tweaked: string[] }}
 */
export function gearBuildFaults(root) {
  const faults = [];
  const tweaked = [];
  for (const i of folders(path.join(root, 'instances'))) {
    const instance = path.join(root, 'instances', i);
    const gear = path.join(instance, 'ui', 'gear');
    for (const key of folders(gear, (name) => KEY.test(name))) {
      const name = `instances/${i}/ui/gear/${key}`;
      const item = readItem(path.join(gear, key), instance, `instances/${i}/ui/gear-kit/families`);
      faults.push(...item.faults.map((f) => `${name}: ${f}`));
      if (item.tweaked) tweaked.push(name);
    }
  }
  return { faults, tweaked: tweaked.sort() };
}

function main() {
  const i = process.argv.indexOf('--root');
  const root = path.resolve(i === -1 ? repoRoot : process.argv[i + 1]);
  const { faults, tweaked } = gearBuildFaults(root);
  if (faults.length) {
    console.error(`  gear builds: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${f}`);
    process.exit(1);
  }
  for (const t of tweaked) console.log(`  gear builds: note: ${t}: its model.blend was changed by hand since its build; this is not a fault`);
  console.log("  gear builds: every built item's spec, record and renders agree");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
