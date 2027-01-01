/**
 * A small world on the in-memory backend, for `npm run dev:web` without a Supabase project and for
 * the end-to-end flows (playwright.config.ts builds with --mode e2e). Its names are made up for
 * the demo; nothing here is a real player or a real post.
 */
import type { PreferencesPatch } from '../../engine/ui/data/api.ts';
import type { Fake } from '../../engine/ui/data/fake.ts';
import { captions } from '../../engine/ui/audio/captions.ts';

export interface Demo {
  readonly me: string;
  readonly other: string;
  readonly characters: { readonly pipewrench: string; readonly hooligan: string; readonly spritey: string };
  readonly thread: string;
  /** A thread of 170 Acts, nine pages of twenty: post 142 is on page 8. */
  readonly longThread: string;
}

export function seedDemo(fake: Fake): Demo {
  const day = 86_400_000;
  const t0 = Date.parse('2026-10-01T12:00:00Z');
  fake.seed.season({ number: 1, startsAt: '2026-10-01T00:00:00Z' });
  const me = fake.seed.account('demo-player', { seasoned: true });
  /* How players reach the admins, so the Reach a person page (/contact) shows its links in e2e; its unset state is the unit tests'. */
  fake.seed.contact([{ label: 'Discord', href: 'https://discord.example/users/admin' }, { label: 'Email', href: 'admin@example.test' }]);
  const other = fake.seed.account('demo-other', { seasoned: true });
  /* The account links page (/admin/links) shows a flag of each signal and a known link, as the demo's admin reads them. */
  const link = (account: string, ...characters: string[]) => ({ account, characters });
  fake.setLinks({
    flags: [
      { id: 3, signal: 'votes', at: new Date(t0).toISOString(), evidence: { votes: 7, of: 12, days: 14 }, a: link(me, 'Pipewrench', 'Mrs. Hooligan'), b: link(other, 'Spritey') },
      { id: 2, signal: 'network', at: new Date(t0).toISOString(), evidence: { sign_ins: 4, days: 30 }, a: link(me, 'Pipewrench', 'Mrs. Hooligan'), b: link(other, 'Spritey') },
      { id: 1, signal: 'door', at: new Date(t0).toISOString(), evidence: {}, a: link(other, 'Spritey'), b: null },
    ],
    more: false,
    known: [{ a: link('known-a', 'Wren'), b: link('known-b', 'Yarrow', 'Zinc'), at: new Date(t0).toISOString() }],
  });
  const pipewrench = fake.seed.character(me, 'Pipewrench', 'heel', { at: t0 });
  const hooligan = fake.seed.character(me, 'Mrs. Hooligan', 'face', { at: t0 + day });
  const spritey = fake.seed.character(other, 'Spritey', 'jabroni', { at: t0 + 2 * day });
  const { thread, act } = fake.seed.thread('general', spritey, 'Who keeps reacting with a thumbs up?', 'Every post I make, a single [b]👍[/b]. Show yourself.', { at: t0 + 3 * day });
  fake.seed.post(thread, pipewrench, 'It was me. It is always me.', { at: t0 + 3 * day + 3_600_000 });
  fake.seed.post(thread, spritey, 'I knew it.', { at: t0 + 3 * day + 7_200_000 });
  fake.seed.react(other, spritey, fake.seed.post(thread, hooligan, 'Calm down, everyone.', { at: t0 + 4 * day }), 'thumbs-up');
  fake.seed.react(me, pipewrench, act, 'fire');
  fake.seed.thread('general', hooligan, 'Rate my avatar', 'Be honest.', { at: t0 + 5 * day });
  const long = fake.seed.thread('general', spritey, 'The long one', 'Post 1 of a thread long enough to have pages.', { at: t0 + 4 * day });
  for (let n = 2; n <= 170; n++) {
    fake.seed.post(long.thread, n % 3 === 0 ? hooligan : n % 2 === 0 ? pipewrench : spritey, `Post ${n} of the long thread. [i]Still going.[/i]`, { at: t0 + 4 * day + n * 60_000 });
  }
  /* A staff persona with a week of crowd response, for the staff profile's Crowd Response section. */
  fake.seed.staff('director', 'The Director', 'boss', { title: 'Head of Board Operations', at: t0 });
  const week = fake.clock.now();
  [['doubleDown', 4, 19, 2, 11], ['listen', 7, 14, 3, 9], ['listen', 10, 9, 4, 6], [null, 0, 0, 0, 0], ['shrug', 14, 6, 6, 4], ['shrug', 12, 8, 5, 3], ['listen', 14, 8, 3, 1]].forEach(([stance, hype, heat, calm, groan], i) => {
    const counts = { excitedPositive: hype as number, excitedNegative: heat as number, calmPositive: calm as number, boredNegative: groan as number };
    fake.seed.crowdDay('director', stance === null
      ? { slot: week - i * day, outcome: 'quiet' }
      : { slot: week - i * day, counts, stance: stance as 'listen' | 'doubleDown' | 'shrug', ...(i === 0 ? { about: { act, thread, seq: 1 }, reason: 'You booed the question. I cannot process why.' } : {}) });
  });
  fake.seed.settle({ at: t0 + 6 * day, wallet: { [me]: 240 }, standings: { [pipewrench]: 140, [hooligan]: 60, [spritey]: 90 } });
  fake.seed.cards(me, { whoops: 2, 'stick-around': 1 });
  fake.seed.estimate(me, { entries: [{ character: pipewrench, reason: 'heel.drewHeat', amount: 85 }] });
  fake.seed.views(thread, 3);
  fake.signInAs(me);
  keepPreferences(fake);
  return { me, other, characters: { pipewrench, hooligan, spritey }, thread, longThread: long.thread };
}

/**
 * For the end-to-end flows only: keep the bytes of each avatar upload on `globalThis.__kbAvatars`,
 * so a test can read the files the browser's canvas really made and hold them to the same chunk
 * check the server applies (e2e/avatar.spec.ts). The files are kept as plain numbers a page can
 * hand to a test.
 */
export function recordAvatarUploads(fake: Fake): void {
  const real = fake.setAvatar.bind(fake);
  const bytes = async (b: Blob | null) => (b ? Array.from(new Uint8Array(await b.arrayBuffer())) : null);
  const kept: { readonly square: number[] | null; readonly portrait: number[] | null; readonly moving: { readonly square: number[] | null; readonly portrait: number[] | null } | null; readonly keys: string[] }[] = [];
  (globalThis as { __kbAvatars?: unknown }).__kbAvatars = kept;
  fake.setAvatar = async (upload) => {
    const moving = upload.moving ? { square: await bytes(upload.moving.square), portrait: await bytes(upload.moving.portrait) } : null;
    kept.push({ square: await bytes(upload.square), portrait: await bytes(upload.portrait), moving, keys: Object.keys(upload) });
    return real(upload);
  };
}

/**
 * For the end-to-end flows only: the fake and its demo world on `globalThis.__kbFake` and
 * `globalThis.__kbDemo`, so a test can play the part of another player, or of the reader in another
 * tab, while the page is open (a post that comes while the reader is in the glass, e2e/focus.spec.ts), and the page's caption store
 * on `globalThis.__kbCaptions`, so a test can show a caption on the real bar (e2e/captions.spec.ts).
 * Only the e2e build calls it; a development build and every Supabase build leave both unset.
 */
export function exposeFake(fake: Fake, demo: Demo): void {
  Object.assign(globalThis, { __kbFake: fake, __kbDemo: demo, __kbCaptions: captions });
}

/**
 * The demo world starts over on every load, so a player's saved preferences are kept for the tab
 * (session storage) and put back on the demo account: "change the theme, reload, still dark"
 * is then something the end-to-end flow can see. The real backend keeps them in the account.
 */
function keepPreferences(fake: Fake): void {
  const key = 'kb-demo-preferences';
  try {
    const kept = globalThis.sessionStorage?.getItem(key);
    if (kept) void fake.setPreferences(JSON.parse(kept) as PreferencesPatch);
  } catch { /* nothing kept: the defaults hold */ }
  const real = fake.setPreferences.bind(fake);
  fake.setPreferences = async (p) => {
    const r = await real(p);
    if (r.ok) { try { globalThis.sessionStorage?.setItem(key, JSON.stringify({ ...r.value, cuesClosed: undefined, cuesFollowed: undefined })); } catch { /* not kept */ } }
    return r;
  };
}
