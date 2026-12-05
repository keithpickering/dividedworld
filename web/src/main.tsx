import { createRoot } from 'react-dom/client';
import '../../engine/ui/base.css';
import '../../engine/ui/glass/tokens.css';
import '../../engine/ui/glass/base.css';
import '../../engine/ui/glass/calm.css';
import '../../engine/ui/glass/parts.css';
import '../../engine/ui/glass/contrast.css';
import '../../instances/divided-world/ui/vending/vending.css';
import { applyAppearance } from '../../engine/ui/appearance.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { createBackend } from './data/backend.ts';
import { storyFromAddress } from './data/fixtures/address.ts';
import { claimSplash } from '../../engine/ui/frame/splash/handoff.ts';
import { StartError } from './StartError.tsx';
import { StoryRoute } from './StoryRoute.tsx';
import { storyBusy, storyFailed } from '../../engine/ui/story-moves.ts';

claimSplash();
// The device decides until the account's preferences are read (App's Appearance applies them then).
applyAppearance(document, { theme: 'system', motion: 'system' }, instanceUi.themes);
const root = createRoot(document.getElementById('root')!);
/* The end-to-end build's story route (web/src/data/fixtures/stories.tsx): the board match's stories, with no app around them. */
const story = import.meta.env.MODE === 'e2e' ? storyFromAddress(globalThis.location.search) : null;
if (story !== null) {
  /* The story's scripted moves are pending until it has drawn (engine/ui/story-moves.ts): the mark is held from before the story loads, and the route lets it go (StoryRoute.tsx). */
  const release = storyBusy();
  import('./data/fixtures/stories.tsx')
    .then(({ boardStory }) => { root.render(<StoryRoute Story={boardStory(story)} release={release} />); })
    .catch((error: unknown) => { storyFailed(error); release(); root.render(<StartError error={error} />); });
} else {
  createBackend().then(
    (api) => root.render(<App api={api} />),
    (error: unknown) => root.render(<StartError error={error} />),
  );
}
