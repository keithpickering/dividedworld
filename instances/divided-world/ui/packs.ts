/**
 * How Divided World's packs draw themselves (`InstanceUi.packs`, one entry per `PackRules.key`): a name (the pack's rules', so it is written once) and its art. The
 * Booster's is a picture of the whole pack and the relief the page's light reads (specs/card-art.md, "A pack"); the coin is its mark.
 */
import type { InstanceUi } from '../../../engine/ui/types.ts';
import { packs } from '../packs.ts';
import boosterPicture from './packs/booster/art.webp?url';
import boosterPicture324 from './packs/booster/art-324.webp?url';
import boosterPicture648 from './packs/booster/art-648.webp?url';
import boosterRelief from './packs/booster/relief.webp?url';
import boosterMark from './packs/booster/mark.svg?url';
import boosterArt from './packs/booster/art.json';
import starterPicture from './packs/starter/art.webp?url';
import starterPicture324 from './packs/starter/art-324.webp?url';
import starterPicture648 from './packs/starter/art-648.webp?url';
import starterRelief from './packs/starter/relief.webp?url';
import starterMark from './packs/starter/mark.svg?url';
import starterArt from './packs/starter/art.json';

const nameOf = (key: string): string => {
  const name = packs.find((p) => p.key === key)?.name;
  if (name === undefined) throw new Error(`Divided World's pack "${key}" has no name`);
  return name;
};

export const packsUi: InstanceUi['packs'] = Object.freeze({
  booster: Object.freeze({
    name: nameOf('booster'),
    art: Object.freeze({ color: '#ffd93d', ink: '#1a1403', picture: boosterPicture, pictureSet: [{ src: boosterPicture324, width: 324 }, { src: boosterPicture648, width: 648 }], relief: boosterRelief, mark: boosterMark, credit: boosterArt.credit, tagline: 'Five cards, sight unseen.' }),
  }),
  starter: Object.freeze({
    name: nameOf('starter'),
    art: Object.freeze({ color: '#19e3ff', ink: '#021a1f', picture: starterPicture, pictureSet: [{ src: starterPicture324, width: 324 }, { src: starterPicture648, width: 648 }], relief: starterRelief, mark: starterMark, credit: starterArt.credit, tagline: 'Six cards, two of each flavor.' }),
  }),
});
