/**
 * The end-to-end build's story route (web/src/main.tsx; web/src/data/fixtures/stories.tsx): one board story, with no app around it.
 *
 * The story's scripted moves are pending until it has drawn (engine/ui/story-moves.ts): main.tsx takes the mark before the story
 * loads and hands its release here, which lets it go at the story's first commit, when the story's own holds are taken (layout
 * effects run before this passive one), so a harness never finds the mark clear before the story has begun.
 *
 * A story that throws (as it renders, or in an effect) never commits, so nothing would let the mark go and the harness would wait out
 * its timeout. The route catches it: the mark is let go, the root says the story failed and why (`STORY_FAILED`, which
 * e2e/settled.ts fails on at once with the story's own error), and the page says it could not start.
 */
import { Component, useEffect, type ComponentType, type ReactNode } from 'react';
import { EndSplash } from '../../engine/ui/frame/splash/handoff.ts';
import { storyFailed } from '../../engine/ui/story-moves.ts';
import { StartError } from './StartError.tsx';

class Caught extends Component<{ readonly release: () => void; readonly children: ReactNode }, { readonly error: unknown; readonly failed: boolean }> {
  override state = { error: null as unknown, failed: false };
  static getDerivedStateFromError(error: unknown) { return { error, failed: true }; }
  override componentDidCatch(error: unknown) {
    storyFailed(error);
    this.props.release();
  }
  override render() { return this.state.failed ? <StartError error={this.state.error} /> : this.props.children; }
}

export function StoryRoute({ Story, release }: { readonly Story: ComponentType; readonly release: () => void }) {
  const Drawn = () => { useEffect(release, []); return null; };
  return <Caught release={release}><EndSplash /><Story /><Drawn /></Caught>;
}
