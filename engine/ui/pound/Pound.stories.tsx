/** What a player reads of the Pound away from My characters and the letter form (the Pound's plan, Task 13): the alerts, My log, and a hidden post read by the character's next player. */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../context.tsx';
import type { Id } from '../data/api.ts';
import { Page } from '../glass/Page.tsx';
import { LoadedAlerts, LoadedLog, LoadedThread } from '../loaded.tsx';
import { classOf, type World } from '../story.tsx';
import { storyWork } from '../story-moves.ts';

const meta: Meta = { title: 'Pound/What a player reads', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * A player and somebody else, each giving characters up and writing for the other's, so that every line there is has happened to the player: a letter chosen, not chosen, unruled, set
 * aside and waiting; and a character taken back, asked for and landed, asked for and adopted by somebody else, and adopted without being asked for.
 */
const everything: World = (fake, instance) => {
  const { seed, clock } = fake;
  const face = classOf(instance.classes, 'face').key;
  const heel = classOf(instance.classes, 'heel').key;
  const me = seed.account('story-player');
  const other = seed.account('story-other');
  const third = seed.account('story-third');
  for (const a of [me, other, third]) seed.wallet(a, 900);
  seed.staff('boss', 'The Boss', 'boss');
  seed.character(me, 'Pipewrench', face);
  const [spritey, gloomba, thwomp] = ['Spritey', 'Gloomba', 'Thwomp'].map((n) => seed.character(me, n, face)) as [Id, Id, Id];
  const [bones, wiggler, lakitu, boo, cheep] = ['Dry Bones', 'Wiggler', 'Lakitu', 'Boo Radley', 'Cheep Cheep'].map((n) => seed.character(other, n, heel)) as [Id, Id, Id, Id, Id];
  const as = (who: Id, act: () => Promise<unknown>) => { fake.signInAs(who); void act(); clock.advance(HOUR); };
  const letter = (who: Id, mask: Id) => as(who, () => fake.writeLetter(mask, heel, 'I would look after it.'));

  as(me, () => fake.giveUp(spritey));
  clock.advance(4 * DAY);
  as(me, () => fake.reclaim(spritey));
  for (const mask of [gloomba, thwomp]) as(me, () => fake.giveUp(mask));
  for (const mask of [bones, wiggler, lakitu, boo, cheep]) as(other, () => fake.giveUp(mask));
  clock.advance(4 * DAY);
  letter(other, gloomba);
  as(me, () => fake.reclaim(gloomba));
  letter(other, thwomp);
  for (const mask of [bones, wiggler, lakitu, boo]) letter(me, mask);
  letter(third, wiggler);
  clock.advance(DAY);
  fake.closeFile(gloomba, 'placed', other);
  clock.advance(HOUR);
  fake.closeFile(thwomp, 'placed', other);
  clock.advance(HOUR);
  fake.closeFile(bones, 'placed', me);
  clock.advance(HOUR);
  fake.closeFile(wiggler, 'placed', third);
  clock.advance(HOUR);
  fake.closeFile(lakitu, 'failed');
  clock.advance(HOUR);
  /* A full roster when the ruling comes. */
  const extra = Array.from({ length: 6 }, (_, i) => seed.character(me, `Extra ${'ABCDEF'[i]}`, face));
  fake.closeFile(boo, 'nobody');
  for (const c of extra) seed.retire(c);
  clock.advance(HOUR);
  letter(me, cheep);
  fake.signInAs(me);
};

export const MyLog: Story = { parameters: { world: everything, path: '/log' }, render: () => <Page surface="log"><LoadedLog /></Page> };

/** The six alerts, each about an Act of the Pound's thread. */
const alerts: World = (fake, instance) => {
  const { seed, clock } = fake;
  const cls = classOf(instance.classes, 'face').key;
  const me = seed.account('story-player');
  seed.character(me, 'Pipewrench', cls);
  const names = { letterChosen: 'Dry Bones', letterNotChosen: 'Wiggler', letterRefunded: 'Lakitu', reclaimLanded: 'Spritey', reclaimDropped: 'Gloomba', adopted: 'Thwomp' } as const;
  for (const [sub, name] of Object.entries(names)) {
    const mask = seed.character(me, name, cls);
    const { act } = seed.thread('general', mask, 'Season 1: The Pound', 'A place in the thread.');
    clock.advance(HOUR);
    seed.alert(me, { kind: 'ruling', sub, act, character: mask, at: clock.now() });
  }
  fake.signInAs(me);
};
export const Alerts: Story = { parameters: { world: alerts, path: '/alerts' }, render: () => <Page surface="settings"><LoadedAlerts /></Page> };

/** A post an admin hid until it is edited, whose character a player other than its writer has now. */
const hidden: World = (fake, instance) => {
  const { seed, clock } = fake;
  const cls = classOf(instance.classes, 'face').key;
  const other = seed.account('story-other');
  const me = seed.account('story-player');
  seed.wallet(me, 500);
  const spritey = seed.character(other, 'Spritey', cls);
  const { thread } = seed.thread('general', seed.character(seed.account('story-third'), 'Gloomba', cls), 'Best kart part?', 'It is the wheel.');
  seed.hide(seed.post(thread, spritey, 'Words an admin hid.'), 'hideUntilEdited');
  fake.signInAs(other);
  void fake.giveUp(spritey);
  fake.signInAs(me);
  void fake.writeLetter(spritey, cls, 'I would look after it.');
  clock.advance(DAY);
  fake.closeFile(spritey, 'placed', me);
};
function FirstThread() {
  const { api } = useKayfa();
  const [id, setId] = useState<Id | null>(null);
  useEffect(() => {
    void storyWork((async () => {
      for (const board of await api.boards()) {
        const [found] = (await api.threads(board.id, { offset: 0, limit: 1 })).threads;
        if (found) return found.id;
      }
      return null;
    })()).then(setId);
  }, [api]);
  return id ? <LoadedThread thread={id} /> : <div aria-busy="true" />;
}
export const HiddenPost: Story = { parameters: { world: hidden }, render: () => <FirstThread /> };
