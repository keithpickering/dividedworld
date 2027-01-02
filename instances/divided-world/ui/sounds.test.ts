/**
 * Tests for Divided World's sound levels (docs/plans/2026-11-12-laugh-track-band-plan.md, Task 2): the gain worked out
 * from the manifest, and the manifest and the slots naming the same files.
 *
 * `sounds.ts` imports each file as `?url`, which Vite resolves and Node does not; a loader hook registered here
 * answers those imports with the file's name, as Vite would answer with its URL.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import manifest from './sounds/sounds.json' with { type: 'json' };

import './url-loader-stub.ts';
const { ADFLOCK_LEVEL, CUT_LEVEL, DEPLATFORMER_LEVEL, DEPLATFORMER_MUSIC_LEVEL, GLASS_LEVEL, GLASS_MENU_LEVEL, gainOf, sounds } = await import('./sounds.ts');
const { GLASS_URLS } = await import('./glass-urls.ts');
const { slotOf } = await import('./deplatformer/noises.ts');

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
/** The slots that are files: Tune It Out's are made in the page (`bytes`) and have neither a file nor a manifest entry. A file is named in the manifest by its path below sounds/ (the chip crowd's are in chip/). */
const filed = sounds.slots.filter((s) => s.bytes === undefined);
const fileOf = (src: string) => src.replace(/^vite-url:\.\/sounds\//, '');

test('gainOf: up or down to -18 LUFS', () => {
  assert.ok(near(gainOf({ lufs: -38, peak: -24 }), 10));
  assert.ok(near(gainOf({ lufs: -12, peak: -1 }), 10 ** (-6 / 20)));
});

test('gainOf: never so far up that the peak passes -1 dBFS', () => {
  const g = gainOf({ lufs: -30, peak: -4 });
  assert.ok(near(g, 10 ** (3 / 20)), String(g));
  assert.ok(g > 1.41 && g < 1.42);
});

test('every slot has a finite gain above 0, and every file in the manifest is a slot\'s', () => {
  for (const s of sounds.slots) assert.ok(Number.isFinite(s.gain) && (s.gain as number) > 0, `${s.key} has no usable gain`);
  /* A file may carry two slots, each with its own caption and level (Autocorrect's loops, docs/plans/2026-11-30-autocorrect-sounds-design.md, section 2.1), so the slots' files are compared as a set. */
  const slotFiles = [...new Set(filed.map((s) => fileOf(s.src)))].sort();
  assert.deepEqual(slotFiles, manifest.map((e) => e.file).sort());
});

/* A slot's level (the design's mix, index.test.tsx's table) only takes a sound down, so its peak never passes the ceiling gainOf holds. */
/* AdFlock's slots are the exception: their files hold the bench's mix (ui/sounds/adflock/make.mjs), so a slot's gain is ADFLOCK_LEVEL itself and not the manifest's loudness. AdFlock's music (music/) is measured, as other files are. Cut to Pieces' are made the same way, at CUT_LEVEL. */
test('every slot\'s gain is the gain of its own file\'s manifest entry, or that times a level below 1', () => {
  for (const s of filed) {
    if (s.key.startsWith('adflock.') && !fileOf(s.src).startsWith('music/')) { assert.equal(s.gain, ADFLOCK_LEVEL, s.key); continue; }
    if (s.key.startsWith('cutToPieces.')) { assert.equal(s.gain, CUT_LEVEL, s.key); continue; }
    if (s.key.startsWith('deplatformer.')) continue; /* the bench's mix: the Deplatformer test below */
    const file = fileOf(s.src);
    const entry = manifest.find((e) => e.file === file);
    assert.ok(entry, `${s.key} names ${file}, which the manifest lacks`);
    const level = (s.gain as number) / gainOf(entry);
    assert.ok(level > 0 && (level < 1 || near(level, 1)), `${s.key} has gain ${s.gain}, above the gain of ${file}`);
  }
});

test('laugh-3 is loud and near full scale: brought down for loudness, and its peak ends under -1 dBFS', () => {
  const entry = manifest.find((e) => e.file === 'laugh-3.mp3');
  assert.ok(entry);
  assert.deepEqual([entry.lufs, entry.peak], [-11.7, -0.9]);
  const slot = sounds.slots.find((s) => s.key === 'laugh-track.laugh-3');
  assert.ok(slot && near(slot.gain as number, 10 ** (-6.3 / 20)), String(slot?.gain));
  assert.ok(20 * Math.log10(slot.gain as number) + entry.peak <= -1);
});

test('the chip crowd: one murmur loop and a laugh, a cheer and a boo, on the game bus, each captioned, and they are in the manifest', () => {
  const chips = sounds.slots.filter((s) => s.key.startsWith('laugh-track.chip-'));
  assert.deepEqual(chips.map((s) => s.key), ['laugh-track.chip-murmur', 'laugh-track.chip-laugh', 'laugh-track.chip-cheer', 'laugh-track.chip-boo']);
  assert.deepEqual(chips.map((s) => s.loop === true), [true, false, false, false]);
  assert.deepEqual(chips.map((s) => s.caption), ['The audience murmurs', 'The audience laughs', 'The audience cheers', 'The audience boos']);
  for (const s of chips) {
    assert.equal(s.bus, 'game');
    /* A gain above 1 is right where a file is quieter than the target (laugh-track.chip-laugh is -21.6 LUFS against -18): gainOf lifts it to the target and holds its peak under the ceiling. */
    assert.ok(Number.isFinite(s.gain) && (s.gain as number) > 0, `${s.key} gain ${s.gain}`);
    assert.ok(/^vite-url:\.\/sounds\/chip\/chip-(murmur|laugh|cheer|boo)\.wav$/.test(s.src), s.src);
  }
});

test('the autocorrect tape: eleven slots on the game bus, captioned as the design says, loops where it says, and the loops share their two files', () => {
  const tape = sounds.slots.filter((s) => s.key.startsWith('autocorrect.'));
  assert.deepEqual(tape.map((s) => s.key), [
    'autocorrect.peek-start', 'autocorrect.peek-fast-1', 'autocorrect.peek-fast-2', 'autocorrect.peek',
    'autocorrect.settle', 'autocorrect.corner', 'autocorrect.pick', 'autocorrect.peel', 'autocorrect.unroll', 'autocorrect.tear', 'autocorrect.pop',
  ]);
  assert.deepEqual(tape.map((s) => s.bus), Array(11).fill('game'));
  assert.deepEqual(tape.map((s) => s.caption), [
    'Tape lifts', 'Tape lifts', 'Tape lifts', 'Tape lifts',
    'Tape sticks back down', 'Corner lifts', 'Corner lifts', 'Tape peels away', 'Tape presses back down', 'Tape tears', 'Tape pops off',
  ]);
  assert.deepEqual(tape.map((s) => s.loop === true), [false, false, false, true, true, true, false, true, true, false, false]);
  const file = (key: string) => fileOf(tape.find((s) => s.key === key)?.src ?? '');
  assert.equal(file('autocorrect.settle'), file('autocorrect.peek'));
  assert.equal(file('autocorrect.corner'), file('autocorrect.peek'));
  /* A tear is an early pop (the owner's, 2026-11-30): the recorded tear was too massive. */
  assert.equal(file('autocorrect.tear'), 'autocorrect-pop.mp3');
  assert.equal(file('autocorrect.unroll'), file('autocorrect.peel'));
  assert.equal(file('autocorrect.peek'), 'autocorrect-peek-slow-loop.mp3');
  assert.equal(file('autocorrect.peel'), 'autocorrect-roll-loop.mp3');
  assert.equal(file('autocorrect.peek-start'), 'autocorrect-peek-start.mp3');
});

test('the banner toy: a jump, a bump, a rise, a coin, a bounce and a game over, on the interface bus (the owner, 2026-12-07), captioned', () => {
  const toy = sounds.slots.filter((s) => s.key.startsWith('banner-toy.'));
  assert.deepEqual(toy.map((s) => s.key), ['banner-toy.jump', 'banner-toy.bump', 'banner-toy.rise', 'banner-toy.coin', 'banner-toy.bounce', 'banner-toy.over']);
  for (const s of toy) {
    assert.equal(s.bus, 'interface', s.key);
    assert.ok(s.caption.length > 0, s.key);
    assert.equal(s.loop, undefined, `${s.key} ends`);
  }
  assert.equal(sounds.preview?.interface, 'glass.primary', 'the interface volume previews the glass primary button (Task 4)');
  const over = toy.find((s) => s.key === 'banner-toy.over')!;
  const boo = sounds.slots.find((s) => s.key === 'laugh-track.chip-boo')!;
  assert.equal(over.src, boo.src, 'the game over is Laugh Track\'s chip boo (the owner, until a sound of its own)');
  assert.equal(boo.bus, 'game', 'Laugh Track\'s own stays on the game bus');
});

/* The event band (docs/plans/2026-12-14-event-band-plan.md, Task 5): eighteen slots on the game bus, each incidental, one for each WAV of sounds/event/, in the glass's inks, with the plan's captions. */
test('the event band: eighteen slots on the game bus, one per WAV of sounds/event/, each incidental and captioned as the plan says, and they are in the manifest', () => {
  const eventDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sounds', 'event');
  const files = fs.readdirSync(eventDir).filter((f) => f.endsWith('.wav')).sort();
  const event = sounds.slots.filter((s) => s.key.startsWith('event.'));
  const MOVE = ['land', 'met', 'drain', 'struck', 'short', 'handover'];
  assert.deepEqual(event.map((s) => s.key), [
    'event.open', 'event.latch', 'event.blade', 'event.arrive', 'event.empty',
    ...['face', 'heel', 'jabroni', 'technician', 'tweener', 'lurker', 'debut', ...MOVE.map((m) => `move-${m}`)].map((c) => `event.hit-${c}`),
  ]);
  assert.deepEqual(event.map((s) => `event-${s.key.slice('event.'.length)}.wav`).sort(), files);
  const captions: Record<string, string> = { 'event.open': 'The lights drop', 'event.latch': 'A latch clicks', 'event.blade': 'A blade is drawn', 'event.arrive': 'Steel rushes in', 'event.empty': 'An empty mount rings',
    'event.hit-move-land': 'Steel slams down', 'event.hit-move-met': 'Steel rings out, rising', 'event.hit-move-drain': 'Steel fades', 'event.hit-move-struck': 'Steel is struck hard', 'event.hit-move-short': 'Steel clangs', 'event.hit-move-handover': 'Steel taps twice' };
  for (const s of event) {
    assert.equal(s.bus, 'game', s.key);
    assert.equal(s.captionKind, 'incidental', s.key);
    assert.equal(s.caption, captions[s.key] ?? 'Steel slams home', `${s.key} caption`);
    assert.ok(/^var\(--kb-glass-[a-z-]+\)$/.test(s.ink ?? ''), `${s.key} ink ${s.ink} is not a glass token`);
    assert.equal(s.loop, undefined, `${s.key} ends`);
    assert.ok(Number.isFinite(s.gain) && (s.gain as number) > 0, `${s.key} gain`);
    assert.equal(s.src, `vite-url:./sounds/event/event-${s.key.slice('event.'.length)}.wav`, `${s.key} src`);
    assert.ok(manifest.some((e) => e.file === `event/event-${s.key.slice('event.'.length)}.wav`), `${s.key} is not in the manifest`);
  }
});

/* The glass (docs/plans/2026-12-14-glass-sounds-plan.md, Task 4): one slot per WAV of Task 3, on the interface bus, incidental, and captioned as the plan says. */
test('the glass set: one slot per glass WAV, keyed glass.<name>, on the interface bus, incidental, with no ink and the plan\'s captions', () => {
  const glassDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sounds', 'glass');
  const files = fs.readdirSync(glassDir).filter((f) => f.endsWith('.wav')).sort();
  const glass = sounds.slots.filter((s) => s.key.startsWith('glass.'));
  /* The menu's opening is the event band's file (issue #1731): a glass slot with no file of the glass's own. */
  assert.deepEqual(glass.map((s) => s.key).sort(), [...files.map((f) => `glass.${f.slice(0, -'.wav'.length)}`), 'glass.menu-open'].sort());
  assert.equal(glass.length, 93);
  assert.deepEqual(Object.keys(GLASS_URLS).sort(), files.map((f) => f.slice(0, -'.wav'.length)), 'glass-urls.ts imports exactly the folder\'s WAVs');
  const captionOf = (key: string): string => {
    if (key.startsWith('glass.land-')) return 'Reaction lands';
    if (key.startsWith('glass.tick-')) return 'Countdown ticks';
    if (key === 'glass.toast') return 'Alert chimes';
    if (key === 'glass.refusal') return 'Refused';
    if (key === 'glass.link') return 'Link tap';
    if (key === 'glass.menu-open') return 'Menu opens';
    if (key === 'glass.menu-back') return 'Menu closes';
    if (key.startsWith('glass.screen-') || key.startsWith('glass.strip-')) return 'Screen slides in';
    if (key.startsWith('glass.dialog-open-')) return 'Dialog opens';
    if (key.startsWith('glass.dialog-close-')) return 'Dialog closes';
    if (key.startsWith('glass.pane-open-')) return 'Pane opens';
    if (key.startsWith('glass.pane-close-')) return 'Pane closes';
    if (key.startsWith('glass.arm-')) return `${key.slice('glass.arm-'.length)[0]!.toUpperCase()}${key.slice('glass.arm-'.length + 1)} card armed`;
    return 'Click';
  };
  for (const s of glass) {
    assert.equal(s.bus, 'interface', `${s.key} is not on the interface bus`);
    assert.equal(s.captionKind, 'incidental', `${s.key} is not incidental`);
    assert.equal(s.ink, '', `${s.key} has ink`);
    assert.equal(s.caption, captionOf(s.key), `${s.key} caption`);
    /* A bundler URL, as every other slot's is: under the loader stub, `vite-url:` and the file's path. A bare './sounds/glass/x.wav' string would not be bundled and would 404 in a build. */
    assert.equal(s.src, s.key === 'glass.menu-open' ? 'vite-url:./sounds/event/event-open.wav' : `vite-url:./sounds/glass/${s.key.slice('glass.'.length)}.wav`, `${s.key} is not the bundler's URL for its file`);
    assert.ok(!s.src.startsWith('./sounds/glass/'), `${s.key} is a bare path, which a build does not bundle`);
    assert.equal(s.gain, s.key === 'glass.menu-open' || s.key === 'glass.menu-back' ? GLASS_MENU_LEVEL : GLASS_LEVEL, `${s.key} is not at its level`);
    assert.ok(Number.isFinite(s.gain) && (s.gain as number) > 0, `${s.key} gain ${s.gain}`);
  }
});

test('the sponge\'s drag is the one slot that rings a plate, and the music the only slots that loop from a point', () => {
  const drag = sounds.slots.find((s) => s.key === 'sponge.drag');
  assert.deepEqual(drag?.resonance, { baseHz: 260, decayS: 0.9, damping: 0.6, aspect: 0.62, wet: 0.3 });
  assert.deepEqual(sounds.slots.filter((s) => s.resonance !== undefined).map((s) => s.key), ['sponge.drag']);
  assert.deepEqual(sounds.slots.filter((s) => s.loopFrom !== undefined).map((s) => [s.key, s.loopFrom]), [['adflock.mayhem', 13.715692], ['adflock.overdrive', 13.717891], ['deplatformer.tune', 6.903084]]);
});

/* docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1: the owner's can, the file as cut for the card. */
test('the spray can plays the owner\'s cut as it is, at a level tuned by ear, with the pepperoni cards\' ink', () => {
  const slot = sounds.slots.find((s) => s.key === 'graffiti.spray');
  assert.ok(slot, 'no graffiti.spray slot');
  assert.equal(slot.captionKind, 'incidental');
  assert.equal(slot.ink, 'var(--kb-pepperoni)');
  const entry = manifest.find((e) => e.file === 'graffiti-spray.mp3');
  assert.ok(entry, 'not in the manifest');
  assert.ok(near(slot.gain!, gainOf(entry) * 0.6), `the gain is ${slot.gain}`);
  const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url));
  assert.ok(read('./sounds/graffiti-spray.mp3').equals(read('../../../docs/research/2026-12-23-graffiti-spray-on/graffiti-spray.mp3')), 'the file is not the research cut, byte for byte');
});

/* docs/plans/2027-01-01-deplatformer-plan.md, Task 6: the files hold the bench's mix, so a gain is a level, the knob times the bench's own level for each noise. */
const BENCH_LEVEL = { jump: 0.42, land: 0.5, step: 0.22, fall: 0.3, flop: 0.7, slip: 0.75, hose: 0.3, get: 0.65, send: 0.65, away: 0.7, bell: 0.4, chair: 0.5, squash: 0.6, shove: 0.35, star: 0.6, rise: 0.5, gears: 0.12 };
test('Deplatformer: each noise is the knob times the bench\'s level, and the tune and fanfare are the music\'s knob', () => {
  assert.equal(DEPLATFORMER_LEVEL, 0.7);
  assert.equal(DEPLATFORMER_MUSIC_LEVEL, 0.7);
  const slot = (key: string) => sounds.slots.find((s) => s.key === key);
  for (const [noise, level] of Object.entries(BENCH_LEVEL)) assert.ok(near(slot(`deplatformer.${noise}`)?.gain ?? -1, DEPLATFORMER_LEVEL * level), `${noise}: ${slot(`deplatformer.${noise}`)?.gain}`);
  for (const name of ['tune', 'fanfare']) assert.equal(slot(`deplatformer.${name}`)?.gain, DEPLATFORMER_MUSIC_LEVEL, name);
});

test('Deplatformer: the files are the ones the design names, the loops the folder\'s loop names', () => {
  const file = (key: string) => fileOf(sounds.slots.find((s) => s.key === key)?.src ?? '');
  for (const noise of Object.keys(BENCH_LEVEL)) assert.equal(file(`deplatformer.${noise}`), `deplatformer-${noise}${noise === 'hose' || noise === 'gears' ? '-loop' : ''}.mp3`, noise);
  assert.equal(file('deplatformer.tune'), 'music/deplatformer.mp3');
  assert.equal(file('deplatformer.fanfare'), 'music/deplatformer-star.mp3');
});

/* What a climb says (deplatformer/noises.ts) is found among the slots: a noise with no slot would throw in development and be silent in production. */
const NOISES = ['jump', 'land', 'step', 'fall', 'flop', 'slip', 'hose', 'get', 'send', 'away', 'bell', 'chair', 'squash', 'shove', 'star', 'rise', 'gears', 'tune', 'fanfare', 'hit', 'clang', 'peel'] as const satisfies readonly Parameters<typeof slotOf>[0][];
const ALL_NAMED: Exclude<Parameters<typeof slotOf>[0], (typeof NOISES)[number]> extends never ? true : never = true;

test('every noise of a climb has its slot, and a noise that goes on is a loop', () => {
  assert.ok(ALL_NAMED);
  for (const noise of NOISES) {
    const slot = sounds.slots.find((s) => s.key === slotOf(noise));
    assert.ok(slot, `${noise}: no slot ${slotOf(noise)}`);
    if (noise === 'hose' || noise === 'gears' || noise === 'tune' || noise === 'peel') assert.equal(slot.loop, true, noise);
  }
});
