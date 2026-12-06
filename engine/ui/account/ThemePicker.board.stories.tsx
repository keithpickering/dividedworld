/**
 * Settings › The board, drawn as stories against the board look boards `docs/research/2026-11-06-board-look/19-theme-picker.html` (House chosen),
 * `20-theme-picker-one-mode.html` (Hot Rod chosen, the Mode row held to dark) and `21-theme-picker-phone.html` (390 by 844): the screen itself
 * (`SettingsScreen`) in the glass's page shell, as the route /settings?section=board puts it, signed in.
 *
 * The themes are the instance's own: the composition root (.storybook/preview.tsx) hands every story the instance's `InstanceUi`, so
 * the tiles and the miniature are drawn from its theme files, as the app draws them, and this story names no instance and holds no color.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { KayfaProvider, useKayfa } from '../context.tsx';
import { Page } from '../glass/Page.tsx';
import type { World } from '../story.tsx';
import { SettingsScreen } from './Settings.tsx';
import { storyWork } from '../story-moves.ts';

const signedIn = (theme?: string): World => (fake) => {
  const me = fake.seed.account('story-player', { email: 'demo-player@example.test' });
  fake.signInAs(me);
  /* The fake answers a preference at once (no await in it), so the choice is held before the screen reads it. */
  if (theme) void storyWork(fake.setPreferences({ theme }));
};

function PickerStory() {
  return <Page surface="account"><SettingsScreen /></Page>;
}

/** The same screen for an instance that offers `count` themes (the instance's own, the last repeated under another key and name, or the first few), so the row's rows are seen at other counts (or with long names). */
function CountStory({ count, long = false }: { readonly count: number; readonly long?: boolean }) {
  const kayfa = useKayfa();
  const base = kayfa.ui.themes;
  const named = Array.from({ length: count }, (_, i) => (i < base.length ? base[i]! : { ...base[base.length - 1]!, key: `${base[base.length - 1]!.key}-${i}`, name: `Theme ${i + 1}` }));
  const themes = long ? named.map((t, i) => ({ ...t, name: `${t.name} Deluxe` })) : named;
  return <KayfaProvider value={{ ...kayfa, ui: { ...kayfa.ui, themes } }}><PickerStory /></KayfaProvider>;
}

const meta: Meta<typeof PickerStory> = {
  title: 'Boards/19 Theme picker',
  component: PickerStory,
  parameters: { world: signedIn(), path: '/settings?section=board', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof PickerStory>;

/** Settings › The board with the house theme chosen, at 1440 wide (board 19). */
export const Picker: Story = {};
/** The same with Hot Debate chosen (its key is still `hot-rod`), a theme that holds one mode: the Mode row held to dark, and says why (board 20). */
export const OneMode: Story = { name: 'One mode', parameters: { world: signedIn('hot-rod') } };
/** The Phone board's layout, at 390 by 844 (board 21's first screen). */
export const PickerPhone: Story = { name: 'Picker, phone 390 × 844', globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
/** The phone with Hot Debate chosen (board 21's second screen). */
export const OneModePhone: Story = { name: 'One mode, phone 390 × 844', parameters: { world: signedIn('hot-rod') }, globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
/** Six themes, at 1440 wide: two rows of three in Settings' column (e2e/theme-tiles.spec.ts). */
export const SixThemes: Story = { name: 'Six themes', render: () => <CountStory count={6} /> };
/** Six themes on the phone, 390 by 844: two rows of three. */
export const SixThemesPhone: Story = { name: 'Six themes, phone 390 × 844', render: () => <CountStory count={6} />, globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
/** Six themes with longer names (a word added to each): the row takes its floor from the words, so nothing overflows at any width (e2e/theme-tiles.spec.ts). */
export const LongNames: Story = { name: 'Long names', render: () => <CountStory count={6} long /> };
/** Four themes, at 1440 wide: the row never leaves one tile alone (e2e/theme-tiles.spec.ts). */
export const FourThemes: Story = { name: 'Four themes', render: () => <CountStory count={4} /> };
/** Seven themes, at 1440 wide: a count that divides by nothing, so five and two, never six and one (e2e/theme-tiles.spec.ts). */
export const SevenThemes: Story = { name: 'Seven themes', render: () => <CountStory count={7} /> };
