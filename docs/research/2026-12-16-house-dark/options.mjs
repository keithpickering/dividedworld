/**
 * The House theme's dark mode, four drafts (the owner, 2026-12-16: the cool dark gray reads as a 2010s dark mode; a 2003 board's
 * dark skin was a bold color under white text, or black; the light version's title bars already work with the banner). Each draft is
 * a set of token overrides laid over the House theme's dark block in the running app by shoot.mjs. A reference for the look, not a
 * theme file: the contrast check has not read these values.
 */

/* What every draft takes from the light block: the column heads, the boards' bar and the primary button, in sky. */
const SKY_BARS = {
  '--kb-head-bg': 'repeating-linear-gradient(0deg, #1d4a85 0 1px, transparent 1px 3px), linear-gradient(#3a72b9, #2f66ac 50%, #275a9c 51%, #1c4a85)',
  '--kb-head-fg': '#fff',
  '--kb-head-shadow': '0 1px 0 #10305c',
  '--kb-nav-bg': 'linear-gradient(#4a77b5, #2f5994 50%, #264d84 51%, #1d3f70)',
  '--kb-nav-fg': '#fff',
  '--kb-button-primary-bg': 'linear-gradient(#3a72b9, #2f66ac 50%, #275a9c 51%, #1c4a85)',
  '--kb-button-primary-hover-bg': 'linear-gradient(#3a72b9, #346cb3 50%, #2b60a3 51%, #20508d)',
};

/* Navy gel pills, for the grounds where the slate pills would read gray. */
const NAVY_PILLS = {
  '--kb-button-bg': 'linear-gradient(#44699e 0%, #2b4f85 48%, #193a6b 52%, #2e538a 100%)',
  '--kb-button-hover-bg': 'linear-gradient(#4b72a8 0%, #325a92 48%, #204478 52%, #365e97 100%)',
  '--kb-button-edge': '#000',
  '--kb-button-fg': '#fff',
};

export const OPTIONS = [
  { key: 'light', mode: 'light', name: 'Light, for reference', note: 'The light House theme, which the drafts borrow their bars from.', tokens: {} },
  { key: 'current', name: 'Today', note: 'The dark House theme as it stands: cool slate rows, slate bars.', tokens: {} },
  {
    key: 'slate-sky',
    name: 'A. Slate, sky bars',
    note: 'The smallest step: today’s slate grounds, with the light version’s column heads, boards’ bar and primary button.',
    tokens: { ...SKY_BARS },
  },
  {
    key: 'black',
    name: 'B. Black',
    note: 'The black skin: a true black page, near-black rows in a sky-blue grid, white words, navy section bars and navy pills.',
    tokens: {
      ...SKY_BARS, ...NAVY_PILLS,
      '--kb-bg': '#000', '--kb-fg': '#f0f0f0', '--kb-muted': '#a9b1bd', '--kb-rule': '#f0f0f0',
      '--kb-link': '#8ec4ff', '--kb-link-visited': '#c3b4f5', '--kb-link-hover': '#fff',
      '--kb-grid': '#27477a', '--kb-frame': '#2c5590',
      '--kb-row-1': '#0a0a0c', '--kb-row-2': '#111115', '--kb-row-3': '#19191f',
      '--kb-bar-bg': 'linear-gradient(#1e3a66, #172f55 50%, #122746 51%, #0d1e38)', '--kb-bar-fg': '#fff',
      '--kb-chip-bg': '#111115', '--kb-tag-bg': '#111115', '--kb-mini-bg': '#111115', '--kb-input-bg': '#000', '--kb-input-edge': '#4a6fa8',
      '--kb-badge-b': '#19191f',
    },
  },
  {
    key: 'navy',
    name: 'C. Deep navy',
    note: 'A bold color at night strength: a midnight-blue page, navy rows that alternate, white words, pale sky links.',
    tokens: {
      ...SKY_BARS, ...NAVY_PILLS,
      '--kb-bg': '#040d20', '--kb-fg': '#fff', '--kb-muted': '#b4c6e2', '--kb-rule': '#fff',
      '--kb-link': '#b9dcff', '--kb-link-visited': '#d4c8fb', '--kb-link-hover': '#fff',
      '--kb-grid': '#33568f', '--kb-frame': '#000',
      '--kb-row-1': '#102750', '--kb-row-2': '#0c2044', '--kb-row-3': '#183463',
      '--kb-bar-bg': 'linear-gradient(#0d1c3a, #0a1630 50%, #071127 51%, #050c1d)', '--kb-bar-fg': '#fff',
      '--kb-chip-bg': '#0c2044', '--kb-tag-bg': '#0c2044', '--kb-mini-bg': '#0c2044', '--kb-input-bg': '#040d20', '--kb-input-edge': '#5b82bf',
      '--kb-badge-b': '#183463', '--kb-badge-b-fg': '#fff', '--kb-pip-empty': '#4a628a',
      '--kb-icon-back': '#4f6f9e', '--kb-icon-line': '#86a5d0',
    },
  },
  {
    key: 'royal',
    name: 'D. Royal blue',
    note: 'The bold skin: the whole board in the masthead’s blue, white words on it, and the light version’s pale section bars and pale pills kept.',
    tokens: {
      ...SKY_BARS,
      '--kb-bg': '#0f2f5f', '--kb-fg': '#fff', '--kb-muted': '#d3e2f6', '--kb-rule': '#fff',
      '--kb-link': '#e2f0ff', '--kb-link-visited': '#e6dcff', '--kb-link-hover': '#fff',
      '--kb-grid': '#6f9bd6', '--kb-frame': '#0a1f42',
      '--kb-row-1': '#1e529a', '--kb-row-2': '#1a4a8d', '--kb-row-3': '#2560b0',
      '--kb-bar-bg': 'linear-gradient(#ffffff, #e4edf8 50%, #d5e2f2 51%, #c7d8ee)', '--kb-bar-fg': '#0d1b2e', '--kb-bar-shadow': '0 1px 0 #fff',
      '--kb-chip-bg': '#143d78', '--kb-tag-bg': '#143d78', '--kb-mini-bg': '#143d78', '--kb-input-bg': '#fff', '--kb-input-edge': '#0a1f42',
      '--kb-badge-b': '#143d78', '--kb-badge-b-fg': '#fff', '--kb-pip-empty': '#5f86c0',
      '--kb-icon-back': '#9dbbe2', '--kb-icon-front': '#f2f7fd', '--kb-icon-line': '#0a1f42', '--kb-icon-hot': '#fff',
      '--kb-button-bg': 'linear-gradient(#ffffff 0%, #d6e7f9 48%, #a7c9ee 52%, #dcebfa 100%)',
      '--kb-button-hover-bg': 'linear-gradient(#ffffff 0%, #e4f0fc 48%, #bcd7f3 52%, #e8f2fd 100%)',
      '--kb-button-edge': '#0a1f42', '--kb-button-fg': '#0d2547', '--kb-button-hover-fg': '#0d2547',
      '--kb-button-fg-shadow': '0 1px 0 rgb(255 255 255 / 0.9), 0 0 5px rgb(255 255 255 / 0.7)',
      '--kb-selection-fg': '#0d1b2e', '--kb-selection-bg': '#fff',
    },
  },
];

export const css = (tokens) => `html:root:root:root{${Object.entries(tokens).map(([k, v]) => `${k}:${v}`).join(';')}}`
  /* The search and the composer are inputs on the option's own ground; a white input takes dark ink. */
  + (tokens['--kb-input-bg'] === '#fff' ? 'html:root .kb-frame input,html:root .kb-frame textarea{color:#0d1b2e}' : '');
