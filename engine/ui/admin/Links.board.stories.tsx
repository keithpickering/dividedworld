/**
 * The account links admin page drawn as a story, in the glass's page shell as the route /admin/links puts it (web/src/App.tsx), signed in as an admin,
 * with one flag of each signal, one allowed address and one known link.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { LinksScreen } from './Links.tsx';

const acct = (account: string, ...characters: string[]) => ({ account, characters });
const AT = '2031-03-01T12:00:00Z';

const linksWorld: World = (fake) => {
  fake.signInAs(fake.seed.account('links-admin', { admin: true }));
  fake.setLinks({
    flags: [
      { id: 3, signal: 'votes', at: AT, evidence: { votes: 7, of: 12, days: 14 }, a: acct('acc-a', 'Mira', 'Dax'), b: acct('acc-b') },
      { id: 2, signal: 'network', at: AT, evidence: { sign_ins: 4, days: 30 }, a: acct('acc-c', 'Pip'), b: acct('acc-d', 'Quill', 'Rue') },
      { id: 1, signal: 'door', at: AT, evidence: {}, a: acct('acc-e', 'Solo'), b: null },
    ],
    more: false,
    known: [{ a: acct('acc-f', 'Wren'), b: acct('acc-g', 'Yarrow', 'Zinc'), at: AT }],
    allowed: [{ id: 1, address: 'solo+work@corp.example', holder: acct('acc-e', 'Solo'), at: AT }],
  });
};

function LinksStory() {
  return <Page surface="settings"><LinksScreen /></Page>;
}

const meta: Meta<typeof LinksStory> = {
  title: 'Boards/00 Admin links',
  component: LinksStory,
  parameters: { world: linksWorld, path: '/admin/links', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof LinksStory>;

/** The page on the Main board's layout, at 1440 wide. */
export const AdminLinks: Story = {};
/** The same page on the phone's layout. */
export const AdminLinksPhone: Story = {
  name: 'Admin links, phone 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
