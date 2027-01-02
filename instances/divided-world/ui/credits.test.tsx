/**
 * The credits /license lists (docs/plans/2026-11-25-licensing-plan.md, Task 5) are held to the manifests they are built from: every
 * `licenses.json` row that qualifies appears, the sounds are one credit, the card, back and pack art that share terms are one credit, and
 * Hot Debate's fire and each Jimmy Wails plate are credited. The art credit speaks for every card, so every `art.json` it speaks for is held to
 * its terms. The scenes under CC0 (scripts, and Hot Box's Blender file) are one `licenses.json` row, held to the scenes on disk.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { credits } from './credits.ts';
import { PLATES } from './jimmy-wails/plates.ts';
import { instanceUi } from './index.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const rows = JSON.parse(fs.readFileSync(path.join(here, '..', 'licenses.json'), 'utf8')) as { files: string[]; maker: string; terms: unknown; work?: string; note?: string }[];
const qualifies = (r: (typeof rows)[number]) => r.terms !== 'layer' || r.maker !== 'Divided World' || r.note !== undefined;

type Credit = Pick<(typeof credits)[number], 'work' | 'terms' | 'termsUrl'>;
/** Each art.json whose terms are not those of a credit that speaks for "every card", one line apiece. `art` is each file's `license` by its path. */
const artFaults = (listed: readonly Credit[], art: Readonly<Record<string, string>>): string[] =>
  listed.filter((c) => c.work.includes('every card')).flatMap((c) => {
    const claimed = `${c.terms}: ${c.termsUrl}`;
    return Object.entries(art).filter(([, license]) => license !== claimed).map(([file, license]) => `${file} says "${license}", and /license says every card is "${claimed}"`);
  });
/** The license of every art.json the credit's words cover: the cards', the card back's and the packs'. */
const artLicenses = (): Record<string, string> => Object.fromEntries(
  fs.globSync(['cards/*/art.json', 'card-back/art.json', 'packs/*/art.json'], { cwd: here }).sort()
    .map((file) => [file, (JSON.parse(fs.readFileSync(path.join(here, file), 'utf8')) as { license: string }).license]),
);

/** The CC0 row's `work`: LICENSE.md, LICENSING.md and the cards' README all point at this row, so it is the one list of what the grant covers. */
const SCENES = 'Scene scripts for the card art';
/** The scenes of the cards, the card back and the packs that are not CC0, each with its reason. A CC0 grant cannot be taken back, so a new scene is listed in the row or here by choice, never by default. */
const NOT_GRANTED: Readonly<Record<string, string>> = {
  'ui/cards/so-very-happy/scene.py': 'its head is measured from an old forum smiley whose maker nothing here records; it waits on the owner',
};
/** Where the row's files and the scenes on disk disagree, one line apiece: a scene in neither list, and a listed file that is not one of those scenes or is left out on purpose. */
const sceneFaults = (listed: readonly string[], scenes: readonly string[], notGranted: Readonly<Record<string, string>>): string[] => [
  ...scenes.filter((f) => !listed.includes(f) && !(f in notGranted)).map((f) => `${f} is in neither the CC0 row nor NOT_GRANTED`),
  ...listed.filter((f) => !scenes.includes(f)).map((f) => `${f} is in the CC0 row and is not a card's, the card back's or a pack's scene`),
  ...listed.filter((f) => f in notGranted).map((f) => `${f} is in the CC0 row and in NOT_GRANTED`),
  ...Object.keys(notGranted).filter((f) => !scenes.includes(f)).map((f) => `${f} is in NOT_GRANTED and does not exist`),
];

describe('Divided World\'s credits', () => {
  test('are what the instance hands /license', () => {
    expect(instanceUi.licensing.credits).toBe(credits);
  });

  test('hold every licenses.json row whose terms are its own, whose maker is not Divided World, or that carries a note', () => {
    const works = new Set(credits.map((c) => `${c.work}|${c.maker}`));
    const qualifying = rows.filter(qualifies);
    expect(qualifying.length).toBeGreaterThan(0);
    for (const r of qualifying) expect(works, `${r.work} (${r.files[0]})`).toContain(`${r.work ?? r.files[0]}|${r.maker}`);
  });

  test('a row\'s own terms are named and linked, and "layer" terms are the instance\'s own', () => {
    const anton = credits.find((c) => c.work === 'Anton');
    expect(anton?.note).toContain('Copyright 2020 The Anton Project Authors');
    expect(anton).toMatchObject({ maker: 'The Anton Project Authors', terms: 'SIL Open Font License 1.1', termsUrl: 'https://openfontlicense.org', source: 'https://github.com/googlefonts/AntonFont' });
    const wiggler = credits.find((c) => c.work === 'Wiggler sprite sheet');
    expect(wiggler?.terms).toBe('Divided World\'s terms (AGPL-3.0-or-later or CC BY 4.0)');
    expect(wiggler?.note).toContain('Nintendo');
  });

  test('name no work twice', () => {
    const keys = credits.map((c) => `${c.work}|${c.maker}|${c.source ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('the shipped sounds are one credit, and every shipped sounds.json row shares one source', () => {
    const manifest = (JSON.parse(fs.readFileSync(path.join(here, 'sounds', 'sounds.json'), 'utf8')) as { file: string; source: string }[]).filter((r) => !r.file.includes('/'));
    expect(new Set(manifest.map((r) => r.source)).size).toBe(1);
    const sounds = credits.filter((c) => c.work === 'Sound effects');
    expect(sounds).toEqual([{ work: 'Sound effects', maker: `Divided World, with ${manifest[0]?.source}`, terms: 'ElevenLabs\' terms; not offered for reuse', termsUrl: 'https://elevenlabs.io/service-specific-terms' }]);
  });

  /* The music's MP3s are in music/, a subfolder that is not a generated one: AdFlock's two are made with ElevenLabs Music, and Deplatformer's tune and fanfare from ElevenLabs Sound Effects samples, so they are a credit each, apart from the sound effects and from the generated folders. */
  test('the music is a credit for each maker of it, and music/ is not a generated folder', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(here, 'sounds', 'sounds.json'), 'utf8')) as { file: string; source: string }[];
    const rows = manifest.filter((r) => r.file.startsWith('music/'));
    const dp = rows.filter((r) => r.file.startsWith('music/deplatformer'));
    expect(dp.map((r) => r.file).sort()).toEqual(['music/deplatformer-star.mp3', 'music/deplatformer.mp3']);
    expect(new Set(dp.map((r) => r.source))).toEqual(new Set(['ElevenLabs Sound Effects samples']));
    expect(new Set(rows.filter((r) => !dp.includes(r)).map((r) => r.source))).toEqual(new Set(['ElevenLabs Music']));
    const terms = { terms: 'ElevenLabs\' terms; not offered for reuse', termsUrl: 'https://elevenlabs.io/service-specific-terms' };
    expect(credits.filter((c) => c.work.startsWith('Music ('))).toEqual([
      { work: 'Music (Cracktro Mayhem, Cracktro Overdrive)', maker: 'Divided World, with ElevenLabs Music', ...terms },
      { work: 'Music (a platformer tune, a star fanfare)', maker: 'Divided World, with ElevenLabs Sound Effects samples', ...terms, note: 'The six notes that open each half of the tune\'s verse are from Nintendo\'s Bob-omb Battlefield theme (Super Mario 64); the rest of the melody is its own. Nintendo\'s theme is not licensed here.' },
    ]);
    expect(credits.some((c) => c.work === 'music sounds'), 'music/ is no generated folder').toBe(false);
    expect(credits.find((c) => c.work === 'Sound effects')?.maker).toBe('Divided World, with ElevenLabs Sound Effects');
  });

  /* A player can read /license before the card is out (docs/plans/2027-01-01-deplatformer-plan.md, PR 11). */
  test('no credit names Deplatformer, whose card is not out', () => {
    expect(JSON.stringify(credits)).not.toMatch(/deplatformer/iu);
  });

  test('the Deplatformer band\'s samples are credited as ElevenLabs\', terms and all', () => {
    expect(credits.filter((c) => c.work === 'One-note samples of a band')).toEqual([
      { work: 'One-note samples of a band', maker: 'Divided World', terms: 'ElevenLabs\' terms; not offered for reuse', termsUrl: 'https://elevenlabs.io/service-specific-terms', source: 'https://elevenlabs.io/sound-effects' },
    ]);
  });

  /* The chip crowd's WAVs are written by sounds/chip/make.mjs: their sounds.json rows (in a subfolder) have a source of their own, so the shipped sounds' one credit, with its ElevenLabs source, cannot name them. They are credited apart, as made for Divided World in this repository. */
  test('the chip crowd has a credit of its own, made for Divided World, apart from the shipped sound effects', () => {
    const chip = credits.filter((c) => c.work === 'Chip crowd sounds');
    expect(chip).toHaveLength(1);
    expect(chip[0]).toMatchObject({ maker: 'Divided World', terms: 'Divided World\'s terms (AGPL-3.0-or-later or CC BY 4.0)' });
    expect(chip[0]?.note).toContain('Made for Divided World in this repository');
    expect(credits.find((c) => c.work === 'Sound effects')?.maker).not.toBe(chip[0]?.maker);
    expect(chip[0]?.note).toContain('ui/sounds/chip/make.mjs');
  });

  test('Cut to Pieces\' sounds have a credit of their own, by name, made for Divided World', () => {
    const cut = credits.filter((c) => c.work === 'Cut to Pieces sounds');
    expect(cut).toHaveLength(1);
    expect(cut[0]).toMatchObject({ maker: 'Divided World', terms: 'Divided World\'s terms (AGPL-3.0-or-later or CC BY 4.0)' });
    expect(cut[0]?.note).toContain('ui/sounds/cut-to-pieces/make.mjs');
  });

  /* One credit is made for each generated folder from its rows, so the rows of a folder must agree on who made them and on what terms. */
  test('every generated sounds folder\'s rows agree on maker and license', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(here, 'sounds', 'sounds.json'), 'utf8')) as { file: string; maker: string; license: string }[];
    const folders = new Map<string, Set<string>>();
    for (const r of manifest.filter((m) => m.file.includes('/'))) {
      const dir = r.file.split('/')[0]!;
      folders.set(dir, (folders.get(dir) ?? new Set()).add(`${r.maker}|${r.license}`));
    }
    expect(folders.size).toBeGreaterThan(0);
    for (const [dir, kinds] of folders) expect(kinds.size, `${dir}'s rows disagree`).toBe(1);
  });

  test('the card, back and pack art under shared terms are one credit', () => {
    const art = credits.filter((c) => c.work.startsWith('Card art'));
    expect(art).toHaveLength(1);
    expect(art[0]).toMatchObject({ work: 'Card art: every card\'s picture and mark, the card back, the pack art', maker: 'Divided World', terms: 'CC0 1.0 Universal', termsUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' });
  });

  /* credits.ts skips an art.json whose license names no URL, so without this a card on other terms is told to players as CC0 (#2291). */
  test('the credit that speaks for every card is true of every card\'s art.json, the card back\'s and the packs\'', () => {
    expect(credits.filter((c) => c.work.includes('every card')), 'the claim this test holds the art to; reword both together').toHaveLength(1);
    const art = artLicenses();
    for (const file of ['cards/front-row/art.json', 'card-back/art.json', 'packs/booster/art.json']) expect(Object.keys(art)).toContain(file);
    expect(artFaults(credits, art)).toEqual([]);
  });

  test('an art.json on other terms is a fault while a credit says every card, whether or not its terms name a URL', () => {
    const cc0 = { work: 'Card art: every card\'s picture', terms: 'CC0', termsUrl: 'https://example.com/cc0' };
    const art = { 'cards/a/art.json': 'CC0: https://example.com/cc0', 'cards/b/art.json': 'Our own terms', 'cards/c/art.json': 'CC BY: https://example.com/by' };
    expect(artFaults([cc0], art)).toEqual([
      'cards/b/art.json says "Our own terms", and /license says every card is "CC0: https://example.com/cc0"',
      'cards/c/art.json says "CC BY: https://example.com/by", and /license says every card is "CC0: https://example.com/cc0"',
    ]);
    expect(artFaults([{ ...cc0, work: 'Card art' }], art), 'a credit that does not say every card claims nothing').toEqual([]);
  });

  test('the CC0 scenes are one row and one credit, and the row lists every card\'s, the card back\'s and the packs\' but the ones left out', () => {
    const granted = rows.filter((r) => r.work === SCENES);
    expect(granted, `the "${SCENES}" row of licenses.json`).toHaveLength(1);
    expect(granted[0]).toMatchObject({ maker: 'Divided World', terms: { name: 'CC0 1.0 Universal', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } });
    const scenes = fs.globSync('{cards/*,card-back,packs/*}/scene.{py,blend}', { cwd: here }).map((f) => `ui/${f}`).sort();
    for (const f of ['ui/cards/whoops/scene.py', 'ui/cards/hot-box/scene.blend', 'ui/card-back/scene.py', 'ui/packs/booster/scene.py', 'ui/packs/starter/scene.py']) expect(scenes).toContain(f);
    expect(sceneFaults(granted[0]!.files, scenes, NOT_GRANTED)).toEqual([]);
    expect(credits.filter((c) => c.work === SCENES)).toMatchObject([{ maker: 'Divided World', terms: 'CC0 1.0 Universal', termsUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }]);
  });

  test('a scene nobody decided on, a shared helper in the row, a scene in both lists and a left-out scene that is gone are faults', () => {
    expect(sceneFaults(['a/scene.py', 'rig.py', 'c/scene.py'], ['a/scene.py', 'b/scene.py', 'c/scene.py'], { 'c/scene.py': 'x', 'gone/scene.py': 'x' })).toEqual([
      'b/scene.py is in neither the CC0 row nor NOT_GRANTED',
      'rig.py is in the CC0 row and is not a card\'s, the card back\'s or a pack\'s scene',
      'c/scene.py is in the CC0 row and in NOT_GRANTED',
      'gone/scene.py is in NOT_GRANTED and does not exist',
    ]);
  });

  test('Hot Debate\'s fire and each Jimmy Wails plate are credited', () => {
    expect(credits.find((c) => c.work === 'Animated fire')).toMatchObject({ maker: 'Nevit Dilmen', terms: 'CC BY-SA 3.0', termsUrl: 'https://creativecommons.org/licenses/by-sa/3.0/' });
    for (const p of PLATES) expect(credits.some((c) => c.source === p.credit.source && c.maker === p.credit.author && c.work === 'Photograph of Jimmy Wales (Wikimedia Commons)' && c.note === 'Cropped and faded for the Jimmy Wails banner.'), p.key).toBe(true);
  });
});
