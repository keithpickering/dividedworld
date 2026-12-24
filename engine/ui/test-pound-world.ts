/**
 * A world in the Pound for tests: a mask that has revealed its class, given up by its player, and another player who can write for it and be chosen.
 */
import { testInstance } from './test-world.tsx';
import type { Instance } from '../rules/types.ts';
import { createFake } from './data/fake.ts';

export const adoptionInstance = { ...testInstance, settings: { ...testInstance.settings, charactersPerPlayer: 3, systemEnabled: true, pound: { letterPrice: 70, fileHours: 24, staleHours: 48, lettersMost: 2, rulingsPerDay: 20 } } } as unknown as Instance;

export function poundWorld(instance: Instance = adoptionInstance) {
  const fake = createFake({ instance });
  const account = (name: string) => {
    const id = fake.seed.account(name);
    fake.seed.wallet(id, 500);
    return id;
  };
  const giver = account('giver');
  const writer = account('writer');
  const viewer = account('viewer');
  const mask = fake.seed.character(giver, 'Spritey', 'heel', { at: fake.now() - 86_400_000 });
  const other = fake.seed.character(viewer, 'Gloomba', 'face', { at: fake.now() - 86_400_000 });
  const said = fake.seed.thread('general', other, 'A thread', 'first', { at: fake.now() - 3_600_000 });
  /* Revealed in another thread, so a page of `thread` does not hold the mask until it posts there. */
  const aside = fake.seed.thread('general', other, 'Another thread', 'first', { at: fake.now() - 3_600_000 });
  const reveal = fake.seed.reveal(mask, aside.thread, { at: fake.now() - 60_000 });
  const tick = () => fake.clock.advance(60_000);
  /** The mask is given up and the writer's letter is filed; signed in as the viewer after. Answers the Pound's thread. */
  const giveUp = async (): Promise<string> => {
    tick();
    fake.signInAs(giver);
    const gave = await fake.giveUp(mask);
    if (!gave.ok) throw new Error(gave.error);
    fake.signInAs(writer);
    const wrote = await fake.writeLetter(mask, 'face', 'Pick me.');
    if (!wrote.ok) throw new Error(wrote.error);
    fake.signInAs(viewer);
    return gave.value.thread!;
  };
  /** The file closes on the writer. */
  const place = (line = 'Off you go.') => {
    tick();
    fake.closeFile(mask, 'placed', writer, line);
    tick();
  };
  fake.signInAs(viewer);
  return { fake, giver, writer, viewer, mask, other, thread: said.thread, reveal, giveUp, place };
}
