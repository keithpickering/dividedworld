/**
 * The credits /license lists (`InstanceUi.licensing.credits`; docs/plans/2026-11-25-licensing-plan.md, Task 5), built from the manifests
 * tools/check-licenses.mjs reads, so the page cannot say what the manifests do not: the rows of `licenses.json` that are not simply the
 * instance's own work, the sounds, the card, back and pack art that carries other terms, Hot Debate's fire, each Jimmy Wails plate and the
 * prose icons, Phosphor's drawings copied under their MIT License (./prose-icons/).
 * A row whose terms are the layer's, by the layer's maker, with no note, is the instance's own and needs no credit.
 */
import type { LicenseCredit } from '../../../engine/ui/types.ts';
import licenses from '../licenses.json' with { type: 'json' };
import sounds from './sounds/sounds.json' with { type: 'json' };
import backArt from './card-back/art.json' with { type: 'json' };
import throbberArt from './throbber/art.json' with { type: 'json' };
import boosterArt from './packs/booster/art.json' with { type: 'json' };
import starterArt from './packs/starter/art.json' with { type: 'json' };
import { HOT_DEBATE_CREDIT } from './hot-debate-credit.ts';
import { PROSE_ICONS_CREDIT } from './prose-icons/icons.tsx';
import { PLATES } from './jimmy-wails/plates.ts';

const OWN = 'Divided World';
type Terms = 'layer' | { readonly name: string; readonly url: string };
interface Row { readonly files: readonly string[]; readonly maker: string; readonly terms: Terms; readonly work?: string; readonly source?: string; readonly note?: string }
interface Art { readonly credit: string; readonly license: string }

const fromRows = (rows: readonly Row[]): LicenseCredit[] => {
  const out = new Map<string, LicenseCredit>();
  for (const r of rows) {
    if (r.terms === 'layer' && r.maker === OWN && r.note === undefined) continue;
    const own = r.terms === 'layer';
    const work = r.work ?? r.files[0] ?? '';
    /* A work declared in more than one place (a font in the board's folder and the mail's) is one credit, the first row's. */
    if (out.has(`${work}|${r.maker}`)) continue;
    out.set(`${work}|${r.maker}`, {
      work, maker: r.maker,
      terms: own ? 'Divided World\'s terms (AGPL-3.0-or-later or CC BY 4.0)' : (r.terms as { name: string }).name,
      ...(own ? {} : { termsUrl: (r.terms as { url: string }).url }),
      ...(r.source === undefined ? {} : { source: r.source }),
      ...(r.note === undefined ? {} : { note: r.note }),
    });
  }
  return [...out.values()];
};

/** The art.json files that share a maker and terms, as one credit. Only terms that name a URL are credited; art offered without other terms is the instance's own. */
const ART = import.meta.glob<Art>('./cards/*/art.json', { eager: true, import: 'default' });
const artFiles: readonly Art[] = [...Object.values(ART), backArt, throbberArt, boosterArt, starterArt];
const fromArt = (): LicenseCredit[] => {
  const groups = new Map<string, LicenseCredit>();
  for (const a of artFiles) {
    const m = /^(.*?):\s*(https?:\/\/\S+)$/.exec(a.license);
    if (!m) continue;
    groups.set(`${a.credit}|${a.license}`, { work: 'Card art: every card\'s picture and mark, the card back, the pack art', maker: a.credit, terms: m[1] as string, termsUrl: m[2] as string });
  }
  return [...groups.values()];
};

type SoundRow = { readonly file: string; readonly source: string; readonly maker: string; readonly license: string };
const soundRows = sounds as readonly SoundRow[];
/** A row in a subfolder of sounds/ is a generated one (check-sounds.mjs, rule 8): written by that folder's make.mjs, not shipped like the files, so it is credited apart. The music/ folder (rule 9) is the other kind of subfolder and is no generated one: its MP3s are made with ElevenLabs Music or from ElevenLabs samples. */
const MUSIC = 'music/';
const music = (r: SoundRow) => r.file.startsWith(MUSIC);
const generated = (r: SoundRow) => r.file.includes('/') && !music(r);

/** The shipped sounds share one source (credits.test.tsx holds sounds.json to that), so they are one credit. */
const soundCredit = (): LicenseCredit[] => {
  const first = soundRows.find((r) => !r.file.includes('/'));
  if (first === undefined) return [];
  return [{ work: 'Sound effects', maker: `Divided World, with ${first.source}`, terms: 'ElevenLabs\' terms; not offered for reuse', termsUrl: 'https://elevenlabs.io/service-specific-terms' }];
};

/** The music is credited apart from the sound effects, a credit for each maker of it: AdFlock's two tracks, made with ElevenLabs Music on the owner's paid plan, and Deplatformer's tune and fanfare, rendered from ElevenLabs Sound Effects samples (ui/deplatformer/music/), under the same terms as the sound effects. That card is not out yet, so its credit does not name it. A third entry is the credit's note: the owner settled that the tune quotes Nintendo's notes, at the start of each half of its verse, and that its credit says so. */
const MUSIC_WORKS: readonly (readonly [string, (r: SoundRow) => boolean, string?])[] = [
  ['Music (Cracktro Mayhem, Cracktro Overdrive)', (r) => !r.file.startsWith(`${MUSIC}deplatformer`)],
  ['Music (a platformer tune, a star fanfare)', (r) => r.file.startsWith(`${MUSIC}deplatformer`),
    'The six notes that open each half of the tune\'s verse are from Nintendo\'s Bob-omb Battlefield theme (Super Mario 64); the rest of the melody is its own. Nintendo\'s theme is not licensed here.'],
];
const musicCredit = (): LicenseCredit[] => MUSIC_WORKS.flatMap(([work, mine, note]) => {
  const first = soundRows.find((r) => music(r) && mine(r));
  return first === undefined ? [] : [{ work, maker: `Divided World, with ${first.source}`, terms: 'ElevenLabs\' terms; not offered for reuse', termsUrl: 'https://elevenlabs.io/service-specific-terms', ...(note === undefined ? {} : { note }) }];
});

/** What a generated folder's credit calls its work, where the folder has a name of its own; any other is "<folder> sounds". */
const GENERATED_WORK: Readonly<Record<string, string>> = { chip: 'Chip crowd sounds', 'cut-to-pieces': 'Cut to Pieces sounds', event: 'Event band sounds', glass: 'Glass interface sounds', landing: 'Play landing sounds' };

/** One credit for each generated folder: made for Divided World in this repository by the folder's make.mjs, under the terms and maker its rows give (credits.test.tsx holds a folder's rows to agree). */
const generatedCredits = (): LicenseCredit[] => {
  const folders = new Map<string, SoundRow>();
  for (const r of soundRows.filter(generated)) {
    const dir = r.file.split('/')[0]!;
    if (!folders.has(dir)) folders.set(dir, r);
  }
  return [...folders].map(([dir, r]) => ({
    work: GENERATED_WORK[dir] ?? `${dir} sounds`, maker: r.maker, terms: r.license,
    note: `Made for Divided World in this repository: ui/sounds/${dir}/make.mjs synthesizes them from a seeded generator, so they are not the shipped sound effects and no one else made them.`,
  }));
};

const fromPlates = (): LicenseCredit[] => {
  const out = new Map<string, LicenseCredit>();
  for (const p of PLATES) out.set(p.credit.source, { work: 'Photograph of Jimmy Wales (Wikimedia Commons)', maker: p.credit.author, terms: p.credit.license, termsUrl: p.credit.licenseUrl, source: p.credit.source, note: 'Cropped and faded for the Jimmy Wails banner.' });
  return [...out.values()];
};

export const credits: readonly LicenseCredit[] = Object.freeze([
  ...fromRows(licenses as readonly Row[]),
  ...soundCredit(),
  ...musicCredit(),
  ...generatedCredits(),
  ...fromArt(),
  { work: HOT_DEBATE_CREDIT.work, maker: HOT_DEBATE_CREDIT.author, terms: HOT_DEBATE_CREDIT.license, termsUrl: HOT_DEBATE_CREDIT.licenseUrl, source: HOT_DEBATE_CREDIT.source },
  ...fromPlates(),
  { ...PROSE_ICONS_CREDIT },
]);
