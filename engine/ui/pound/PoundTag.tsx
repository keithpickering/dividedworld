/**
 * The mark of a character waiting in the Pound, as Rankings gives it (engine/ui/rankings/Rankings.tsx) and the member list does. The
 * stylesheet of the page that draws it sets it in that page's world.
 */
import { Tag } from '../glass/Tag.tsx';

export function PoundTag({ className }: { readonly className: string }) {
  return <Tag tone="outline" className={className}>In the Pound</Tag>;
}
