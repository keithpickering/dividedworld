/**
 * The moment's plate alone (docs/plans/2026-12-19-moment-plate-plan.md, Task 2), for the owner's eye: a moment's ("As it landed"), a spin's ("As it was spun") and the present's
 * ("The present", with the way back named "Back to the rewind"), each at a desktop's width and at a phone's (390). Nothing here acts: Reset and the way back do nothing in a story.
 * Each stands on a stand-in for the row it meets, so the edge in the play's ink reads where it will in a post.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { MomentPlate } from './MomentPlate.tsx';

const AT = '2026-11-02T15:04:00.000Z';
const phone = { globals: { viewport: { value: 'glassPhone390', isRotated: false } } } as const;
const none = () => undefined;

const meta: Meta<typeof MomentPlate> = {
  title: 'Cards/MomentPlate',
  component: MomentPlate,
  parameters: { path: '/' },
  decorators: [(Story) => (
    <div style={{ padding: 'var(--kb-glass-space-s)' }}>
      <Story />
      <div style={{ border: '1px solid currentColor', borderTop: 0, padding: 'var(--kb-glass-space-s)' }}>The post's row stands here, under the plate.</div>
    </div>
  )],
};
export default meta;
type Story = StoryObj<typeof MomentPlate>;

const landed = { label: 'As it landed', at: AT, reset: none, back: none, note: true, ink: 'var(--kb-glass-salty)' } as const;
const spun = { label: 'As it was spun', at: AT, back: none, note: true } as const;
const present = { label: 'The present', back: none, backLabel: 'Back to the rewind' } as const;

export const Landed: Story = { args: landed };
export const LandedPhone: Story = { args: landed, ...phone };
export const Spun: Story = { args: spun };
export const SpunPhone: Story = { args: spun, ...phone };
export const Present: Story = { args: present };
export const PresentPhone: Story = { args: present, ...phone };
