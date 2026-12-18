/**
 * Tests for tools/server-only.mjs: an instance's `system/calendar.json` resolves to an empty array in the web build.
 *
 *   node tools/test-server-only.mjs
 *
 * The plugin's hooks are called as Vite calls them, with a stand-in `this.resolve` that answers the way the file system
 * would (the import's path made absolute against its importer).
 */
import path from 'node:path';
import { serverOnlyPlugin } from './server-only.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) { pass++; console.log('  PASS  ' + name); }
  else { failures.push(name + (detail ? '  <- ' + detail : '')); console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : '')); }
}

const plugin = serverOnlyPlugin();
const ctx = { resolve: async (source, importer) => ({ id: path.resolve(path.dirname(importer), source) }) };
const resolveId = (source, importer) => plugin.resolveId.call(ctx, source, importer, {});

const imp = '/repo/instances/divided-world/system/calendar.ts';
const hit = await resolveId('./calendar.json', imp);
check('an instance calendar.json import resolves to the virtual module', typeof hit === 'string' && hit.startsWith('\0'), String(hit));
const other = await resolveId('./calendar.json', '/repo/instances/some-other-game/system/calendar.ts');
check('whatever the instance is called', typeof other === 'string' && other.startsWith('\0'), String(other));
check('the virtual module is an empty array', plugin.load(hit)?.trim() === 'export default [];', String(plugin.load(hit)));
check('another module is not loaded by it', plugin.load('/repo/web/src/main.ts') == null);
check('another json in the same folder is left alone', (await resolveId('./other.json', imp)) == null);
check('a calendar.json outside an instance system folder is left alone', (await resolveId('./calendar.json', '/repo/engine/system/calendar.ts')) == null);
check('a bare import is left alone', (await resolveId('react', imp)) == null);
check('an import with no importer is left alone', (await resolveId('./calendar.json', undefined)) == null);

if (failures.length) { console.log(`\n${failures.length} failed:\n  ` + failures.join('\n  ')); process.exit(1); }
console.log(`\n${pass} passed`);
