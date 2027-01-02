import { createRoot } from 'react-dom/client';
import '../../engine/ui/base.css';
import '../../engine/ui/glass/tokens.css';
import '../../engine/ui/glass/base.css';
import '../../engine/ui/glass/calm.css';
import '../../engine/ui/glass/parts.css';
import '../../engine/ui/glass/contrast.css';
import '../../instances/divided-world/ui/vending/vending.css';
import { applyAppearance, stageTheme, themeLanded } from '../../engine/ui/appearance.ts';
import { watchRoom } from '../../engine/ui/room.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { createBackend } from './data/backend.ts';
import { storyFromAddress } from './data/fixtures/address.ts';
import { claimSplash } from '../../engine/ui/frame/splash/handoff.ts';
import { rememberedPreference, SPLASH_KEY } from '../../engine/ui/frame/splash/stored.ts';
import { StartError } from './StartError.tsx';
import { StoryRoute } from './StoryRoute.tsx';
import { storyBusy, storyFailed } from '../../engine/ui/story-moves.ts';

claimSplash();
const root = createRoot(document.getElementById('root')!);
/* The end-to-end build's story route (web/src/data/fixtures/stories.tsx): the board match's stories, with no app around them. */
const story = import.meta.env.MODE === 'e2e' ? storyFromAddress(globalThis.location.search) : null;
/*
 * The theme this device last wore is asked for at once, beside the session, so the first page seldom waits for it; with none remembered
 * the device decides, until the account's preferences are read (App applies them then). It is not remembered: it lacks the account's
 * text size and title bar colors, which would be written over the good record.
 */
let kept: string | null = null;
try { kept = localStorage.getItem(SPLASH_KEY); } catch { /* blocked storage */ }
const early = story === null ? rememberedPreference(kept) : null;
if (early) applyAppearance(document, early, instanceUi.themes, undefined, { remember: false });
else applyAppearance(document, { theme: 'system', motion: 'system' }, instanceUi.themes);
/* The narrow layout hangs on the root's mark, so it is there before the first render, whatever that draws. */
watchRoom();
if (story !== null) {
  /* The story's scripted moves are pending until it has drawn (engine/ui/story-moves.ts): the mark is held from before the story loads, and the route lets it go (StoryRoute.tsx). */
  const release = storyBusy();
  import('./data/fixtures/stories.tsx')
    .then(({ boardStory }) => { root.render(<StoryRoute Story={boardStory(story)} release={release} />); })
    .catch((error: unknown) => { storyFailed(error); release(); root.render(<StartError error={error} />); });
} else {
  createBackend().then(
    (api) => root.render(<App api={api} themeIn={() => themeLanded(document)} stageIn={(pref) => stageTheme(document, pref, instanceUi.themes)} />),
    (error: unknown) => root.render(<StartError error={error} />),
  );
}
