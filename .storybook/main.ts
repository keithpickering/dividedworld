/**
 * Storybook over the engine's screens. Stories live beside their components in engine/ui/; the
 * preview (.storybook/preview.tsx) is a composition root, like web/, and hands them an
 * instance's look and words.
 */
import type { StorybookConfig } from '@storybook/react-vite';
import { themePreviewPlugin } from '../tools/theme-preview.mjs';
import { pixelArtPlugin } from '../tools/pixel-art.mjs';
import { buildOptions } from '../web/vite.config.ts';

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../engine/ui/**/*.stories.tsx', '../instances/*/ui/**/*.stories.tsx'],
  /* The instance's public files, so a story can load what the site serves at its root (the mail stories' images and fonts). */
  staticDirs: ['../instances/divided-world/ui/public'],
  addons: ['@storybook/addon-a11y'],
  /* A theme imported as `theme.css?preview` is its preview module (tools/theme-preview.mjs). */
  /* A built Storybook keeps a moving avatar's names as the site's build does (web/vite.config.ts), or its story would stay still. */
  viteFinal: (config) => ({ ...config, build: { ...config.build, assetsInlineLimit: buildOptions().assetsInlineLimit, rolldownOptions: { ...config.build?.rolldownOptions, output: buildOptions().rolldownOptions.output } }, plugins: [themePreviewPlugin(), pixelArtPlugin(), ...(config.plugins ?? [])] }),
};

export default config;
