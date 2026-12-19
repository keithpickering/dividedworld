/**
 * Acceptance tests for the ad format and the deal (Task 3): `TOY_ADS`, `dealt`, `alertOf` and `sizeOf`.
 * Boundary: instances/divided-world/ui/adflock/ads.ts, instances/divided-world/ui/adflock/deal.ts, instances/divided-world/flags.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADS, TOY_ADS, alertOf, dealt, type Ad, type Look } from './ads.ts';
import { sizeOf } from './deal.ts';

const LOOKS: readonly Look[] = ['classic', 'loud', 'chat', 'slick', 'keygen'];
const base = ADS[0]!;
const ad = (over: Partial<Ad>): Ad => ({ ...base, key: 'x', alert: undefined, size: undefined, ...over });

const EXPECTED_TOY_ADS: readonly Ad[] = [
  { key: 'wigglers', look: 'chat', title: 'Hot Wigglers in your thread', art: '🐛', text: 'Calm, single Wigglers want to meet YOU. Must love flowers.', cta: 'Meet them', decoy: null, size: 'large', alert: 'ding', toy: { kind: 'wiggler' } },
  { key: 'keygen', look: 'keygen', title: 'AuraGen_v1.3_cracked.exe', art: '💾', text: '', cta: 'GENERATE', decoy: 'dodge', size: 'large', alert: 'error', music: 'mayhem', toy: { kind: 'keygen', logo: 'AURA GENERATOR', byline: 'v1.3 // cracked by MiNUS CREW // 2003', scroller: 'greetz to every jabroni on divided world ... no mod bots were harmed in the making of this crack ... free aura 4 all ... if u paid for this u got scammed ...', nameLabel: 'NAME:', namePlaceholder: 'your name', auraLabel: 'AURA:', aura: '1,000,000', log: ['> Patching Aura.dll... OK', '> Bypassing Mod Bots... OK', '> Injecting 1,000,000 Aura...', '> ERROR 0xDW03: Aura is not transferable'] } },
  { key: 'punch', look: 'loud', title: 'PUNCH THE MOD BOT & WIN!!!', art: '🤖', text: 'Hit him 5 times in 15 seconds and WIN a FREE iPod!*', cta: 'PLAY NOW', decoy: null, size: 'large', alert: 'chord', toy: { kind: 'catch', motion: 'whack', sprite: '🤖', hits: 5, seconds: 15, hit: 'POW!', miss: 'MISSED!', timeout: "TIME'S UP!", prize: 'You won a FREE iPod!* *iPod not included.' } },
  { key: 'duck', look: 'classic', title: 'Catch the Duck!', art: '🦆', text: 'Catch the duck 3 times and win a DATE with a CELEBRITY!!', cta: 'Enter now', decoy: 'hydra', size: 'large', alert: 'chimes', toy: { kind: 'catch', motion: 'fly', sprite: '🦆', hits: 3, seconds: null, hit: 'GOTCHA!', miss: '*quack*', timeout: "TIME'S UP!", prize: 'You have won a DATE with a CELEBRITY!! The celebrity will contact you.' } },
];

test('TOY_ADS is four ads, wigglers, keygen, punch, duck, with every field string for string', () => {
  assert.deepEqual(TOY_ADS.map((a) => a.key), ['wigglers', 'keygen', 'punch', 'duck']);
  assert.deepEqual(TOY_ADS, EXPECTED_TOY_ADS);
});

test("dealt('dev') is ADS less its wigglers, then TOY_ADS: fourteen ads", () => {
  const got = dealt('dev');
  assert.equal(got.length, 14);
  assert.deepEqual(got, [...ADS.filter((a) => a.key !== 'wigglers'), ...TOY_ADS]);
});

test("dealt('dev') has exactly one ad keyed wigglers, a wiggler toy, and no ad says Caterpillar", () => {
  const got = dealt('dev');
  const w = got.filter((a) => a.key === 'wigglers');
  assert.equal(w.length, 1);
  assert.equal(w[0]!.toy?.kind, 'wiggler');
  for (const a of got) assert.doesNotMatch(`${a.title} ${a.text}`, /Caterpillar/, a.key);
});

test("dealt('deployed') has the same ads as ADS, in order", () => {
  assert.deepEqual(dealt('deployed'), ADS);
});

test('alertOf gives an ad its own alert, and else its look\'s', () => {
  for (const alert of ['chord', 'ding', 'chimes', 'error'] as const) assert.equal(alertOf(ad({ look: 'classic', alert })), alert);
  assert.equal(alertOf(ad({ look: 'slick', alert: 'chord' })), 'chord');
  const byLook: Record<Look, string> = { classic: 'chord', loud: 'error', chat: 'ding', slick: 'chimes', keygen: 'error' };
  for (const look of LOOKS) assert.equal(alertOf(ad({ look })), byLook[look], look);
});

test('sizeOf: a large ad of any look is 320 by 300, cut to the layer and to the side gap', () => {
  for (const look of LOOKS) {
    const a = ad({ look, size: 'large' });
    assert.deepEqual(sizeOf(a, 1000, 1000), { w: 320, h: 300 }, look);
    assert.deepEqual(sizeOf(a, 300, 1000), { w: 292, h: 300 }, look);
    assert.deepEqual(sizeOf(a, 1000, 200), { w: 320, h: 200 }, look);
  }
});

test('sizeOf: a keygen ad of no size is 320 by 300', () => {
  assert.deepEqual(sizeOf(ad({ look: 'keygen' }), 1000, 1000), { w: 320, h: 300 });
});

test('[holds] sizeOf: a classic ad of no size is 230 by 190', () => {
  assert.deepEqual(sizeOf(ad({ look: 'classic' }), 1000, 1000), { w: 230, h: 190 });
});
