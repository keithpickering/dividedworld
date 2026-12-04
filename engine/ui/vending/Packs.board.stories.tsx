/**
 * The booster packs boards (docs/research/2026-11-07-booster-packs/, 01-machine, 02-reveal, 03-hit and the first three screens of 04-phone) as
 * stories, so the board match (e2e/boards/2026-11-07-booster-packs/) reads each through the end-to-end build's story route beside its board. Each is
 * the Vending Machine itself, in the glass's page shell, in the world the boards draw: a wallet of 5.62 and a hand of two, the Booster in A1, the first
 * card slot pulled by the Boss and the ninth marked up, the last card slot hidden. The reveal's screens are reached by the same presses a player makes
 * (select the Booster, Buy, turn cards), which the manifests list.
 *
 * What the story chooses, since the fake rolls with its own fixed generator: the answer the machine gives to a pack is set here, four commons and then
 * Main Event, so the hit is the rare board 03 draws; each of the five is named by its key. The
 * hand holds what the fake rolled; only the story's answer says what was shown. Nothing here acts: it is a specimen for the board match and the
 * owner's review.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { facesOf, refundedFace, unknownFace } from '../cards/faces.ts';
import { useKayfa } from '../context.tsx';
import { Layers } from '../glass/layer.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Page } from '../glass/Page.tsx';
import { cardOf, type World } from '../story.tsx';
import { PackArt } from './PackArt.tsx';
import { PackOpening } from './PackOpening.tsx';
import { Vending } from './Vending.tsx';
import testPicture from './pack-test-art.webp?url';
import testRelief from './pack-test-relief.webp?url';

/** The two cards in the player's hand, one of each. */
const HELD = ['4d-chess', 'autocorrect'] as const;
/** The pack's answer: four cards in this order (to the story, four commons), then the hit. */
const SHOWN = ['autocorrect', 'below-the-fold', 'feelin-fab', 'hype-up'] as const;
/** The rare the board's hit draws. */
const HIT = 'main-event';

/** The world of the boards: the machine as the instance seeds it, a wallet of 5.62, a hand of two, and two of the Boss's moves in force. */
const world: World = (fake, instance) => {
  const me = fake.seed.account('story-player');
  fake.seed.character(me, 'Pipewrench', instance.classes[0]!.key);
  fake.seed.wallet(me, 562);
  fake.seed.cards(me, Object.fromEntries(HELD.map((key) => [cardOf(instance.cards, key).key, 1])));
  /* Slots are found by the card they hold, never by their place, so the story does not follow the instance's order: Whoops! is pulled (the board's A2) and Stick Around is marked up from its price to one and a half times it (the board's E1); both are commons, on sale under the machine's rule. */
  const slotOf = (card: string) => instance.machine.find((m) => 'card' in m.item && m.item.card === card);
  const pulled = slotOf('whoops');
  if (pulled) {
    fake.seed.slot(pulled.item, {
      availability: 'soldOut',
      move: { kind: 'pullSlot', act: 'story-pull', ends: '2026-11-09T12:00:00Z', was: pulled.price, percent: null, hours: null, demand: { kind: 'distinctCharactersOnBoard', params: { board: 'general', count: 12 } }, progress: { done: 7, of: 12, met: false, checkedAt: '2026-11-07T10:00:00Z' } },
    });
  }
  const marked = slotOf('stick-around');
  if (marked) {
    const was = marked.price;
    fake.seed.slot(marked.item, {
      price: Math.round(was * 1.5),
      move: { kind: 'repriceSlot', act: 'story-markup', ends: '2026-11-08T20:00:00Z', was, percent: 150, hours: null, demand: { kind: 'postsOnBoard', params: { board: 'general', count: 20 } }, progress: { done: 4, of: 20, met: false, checkedAt: '2026-11-07T10:00:00Z' } },
    });
  }
  /* The pack's answer: four commons, then Main Event, the rare the board draws, each found by its key so the story does not follow the instance's order. */
  const shown = [...SHOWN, HIT].map((key) => cardOf(instance.cards, key).key);
  const real = fake.buyPack.bind(fake);
  fake.buyPack = async (s) => {
    const answer = await real(s);
    return answer.ok ? { ...answer, value: { ...answer.value, contents: shown } } : answer;
  };
  fake.signInAs(me);
};

function MachinePage() {
  return <Page surface="vending"><Vending /></Page>;
}

const meta: Meta<typeof MachinePage> = {
  title: 'Boards/Booster packs',
  component: MachinePage,
  parameters: { world, boardsMachine: true, path: '/vending', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof MachinePage>;

const phone = { viewport: { value: 'glassPhone390', isRotated: false } } as const;

/** The machine at 1440 wide, as board 01 draws it. The Booster is selected by a press, as a player does. */
export const Machine: Story = {};
/** The machine on the Phone board's layout, at 390 by 844 (board 04's first screen). */
export const MachinePhone: Story = { name: 'Machine, phone 390 × 844', globals: phone };

type Setting = 'reduce' | 'smooth' | 'snappy';
const SETTINGS: ReadonlyArray<readonly [Setting, string]> = [['smooth', 'Smooth'], ['snappy', 'Snappy'], ['reduce', 'Off']];

/** Marks the root the way Settings does for a motion preference (`data-kb-motion`, `data-kb-motion-feel`), so the story shows what the player would get. */
function setRoot(s: Setting | null): void {
  const root = document.documentElement;
  if (s === null) root.removeAttribute('data-kb-motion');
  else root.setAttribute('data-kb-motion', s === 'reduce' ? 'reduce' : 'full');
  if (s === 'smooth' || s === 'snappy') root.setAttribute('data-kb-motion-feel', s); else root.removeAttribute('data-kb-motion-feel');
}

function Feels() {
  const [setting, setSetting] = useState<Setting>('smooth');
  useEffect(() => {
    setRoot(setting);
    return () => setRoot(null);
  }, [setting]);
  return (
    <Page surface="vending">
      <ButtonRow>
        {SETTINGS.map(([key, label]) => <GlassButton key={key} size="s" kind={setting === key ? 'primary' : 'secondary'} aria-pressed={setting === key} onClick={() => setSetting(key)}>{label}</GlassButton>)}
      </ButtonRow>
      <Vending />
    </Page>
  );
}

/**
 * The reveal in motion, at each feel (the design's amendment of 2026-11-07, "The reveal's motion"; plan Task 10): the machine with a switch for Smooth, Snappy and Off,
 * which sets the root's marks as Settings does. Select the Booster and buy it to play the entrance, turn a card (Space), Turn all, and leave by Done or Esc; buy a
 * single card to play its drop and flight to the Your hand link. For the owner to tune; no board draws it, so no manifest reads it.
 */
export const RevealAtEachFeel: Story = {
  name: 'Reveal, at each feel',
  render: () => <Feels />,
};

/** The engine's own test pictures (a 1080 by 1680 transparent-ground picture and its 540 by 840 relief, a plain rounded pack with a dome); they are not an instance's art. */
const lookPictured = { color: 'var(--kb-glass-ready)', ink: 'var(--kb-glass-ground)', picture: testPicture, relief: testRelief } as const;
const lookDrawn = { color: 'var(--kb-glass-ready)', ink: 'var(--kb-glass-ground)' } as const;

function PicturedPacks() {
  const sizes = [86, 180] as const;
  const parts = ['whole', 'opened', 'top'] as const;
  const row = { display: 'flex', gap: 'var(--kb-glass-space-l)', alignItems: 'flex-end', marginBlock: 'var(--kb-glass-space-m)' } as const;
  return (
    <Page surface="vending">
      {sizes.map((width) => (
        <div key={width} style={row}>
          {parts.map((part) => <PackArt key={part} name="Booster" count={5} art={lookPictured} part={part} width={width} />)}
          <PackArt name="Booster" count={5} art={lookDrawn} width={width} />
        </div>
      ))}
    </Page>
  );
}

/**
 * A pack with a picture and a relief (specs/card-art.md, "A pack"), lit by the page's shine loop as the pointer moves: at 86px and at 180px, whole, opened
 * and top, with the drawn pack that has no picture last in each row. The pictures are the engine's test fixtures. For the owner and the render's review; no board draws it.
 */
export const Pictured: Story = { name: 'Pictured', render: () => <PicturedPacks /> };

/** Six cards, none the hit (a fixed pack): the cards are the instance's first six, by key. */
function FixedReveal() {
  const { instance, ui } = useKayfa();
  const faces = useMemo(() => facesOf(instance.cards, ui.cards, instance.settings, ui.copy.cardKinds), [instance, ui.cards, ui.copy.cardKinds]);
  const six = faces.slice(0, 6);
  return (
    <Page surface="vending">
      <Layers><PackOpening hit={false} name="Starter Pack" art={lookDrawn} cards={six} note={null} onClose={() => {}} /></Layers>
    </Page>
  );
}

/** The reveal of a fixed pack: six cards, "6 of 6", and no hit (no gold back, tag, halo or sparks on the last). For the owner's review; no board draws it. */
export const FixedSixNoHit: Story = { name: 'Reveal, fixed pack of six, no hit', render: () => <FixedReveal /> };

/** A pack with a card the machine no longer has and a withdrawn card refunded at opening: each the instance's card back with plain words, claiming no rarity or alignment. */
function WithdrawnReveal() {
  const { instance, ui } = useKayfa();
  const faces = useMemo(() => facesOf(instance.cards, ui.cards, instance.settings, ui.copy.cardKinds), [instance, ui.cards, ui.copy.cardKinds]);
  const cards = [faces[0]!, unknownFace('gone', ui.cardBack), faces[1]!, refundedFace('bluff', ui.cardBack, 100), faces[2]!];
  return (
    <Page surface="vending">
      <Layers><PackOpening hit={false} name="Starter Pack" art={lookDrawn} cards={cards} note={null} onClose={() => {}} /></Layers>
    </Page>
  );
}

/** The reveal with an unknown card and a refund slip among real cards. */
export const WithdrawnAndUnknown: Story = { name: 'Reveal, unknown card and refund slip', render: () => <WithdrawnReveal /> };
