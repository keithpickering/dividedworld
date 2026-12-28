/**
 * The glass's WAVs (sounds/glass/, written by make.mjs) as the bundler serves them: each is a `?url` import, as every other sound's is, so a production build
 * copies it into the output under a hashed name. A glob would do this in one line, but Vite's `import.meta.glob` does not exist in the node:test files that import
 * sounds.ts, so the imports are written out; sounds.test.ts holds this list to the files in the folder, so a WAV added there and not here fails.
 */

import g_arm_pepperoni from './sounds/glass/arm-pepperoni.wav?url';
import g_arm_salty from './sounds/glass/arm-salty.wav?url';
import g_arm_sweet from './sounds/glass/arm-sweet.wav?url';
import g_confirm from './sounds/glass/confirm.wav?url';
import g_dead from './sounds/glass/dead.wav?url';
import g_dialog_close_smooth from './sounds/glass/dialog-close-smooth.wav?url';
import g_dialog_close_snappy from './sounds/glass/dialog-close-snappy.wav?url';
import g_dialog_close_still from './sounds/glass/dialog-close-still.wav?url';
import g_dialog_open_smooth from './sounds/glass/dialog-open-smooth.wav?url';
import g_dialog_open_snappy from './sounds/glass/dialog-open-snappy.wav?url';
import g_dialog_open_still from './sounds/glass/dialog-open-still.wav?url';
import g_fill_count_0 from './sounds/glass/fill-count-0.wav?url';
import g_fill_count_1 from './sounds/glass/fill-count-1.wav?url';
import g_fill_count_2 from './sounds/glass/fill-count-2.wav?url';
import g_fill_count_3 from './sounds/glass/fill-count-3.wav?url';
import g_fill_count_4 from './sounds/glass/fill-count-4.wav?url';
import g_fill_count_5 from './sounds/glass/fill-count-5.wav?url';
import g_fill_count_6 from './sounds/glass/fill-count-6.wav?url';
import g_fill_count_7 from './sounds/glass/fill-count-7.wav?url';
import g_fill_count_8 from './sounds/glass/fill-count-8.wav?url';
import g_fill_count_9 from './sounds/glass/fill-count-9.wav?url';
import g_fill_set_0 from './sounds/glass/fill-set-0.wav?url';
import g_fill_set_1 from './sounds/glass/fill-set-1.wav?url';
import g_fill_set_2 from './sounds/glass/fill-set-2.wav?url';
import g_fill_set_3 from './sounds/glass/fill-set-3.wav?url';
import g_fill_text_0 from './sounds/glass/fill-text-0.wav?url';
import g_fill_text_1 from './sounds/glass/fill-text-1.wav?url';
import g_fill_text_2 from './sounds/glass/fill-text-2.wav?url';
import g_fill_text_3 from './sounds/glass/fill-text-3.wav?url';
import g_land_boredNegative from './sounds/glass/land-boredNegative.wav?url';
import g_land_calmPositive from './sounds/glass/land-calmPositive.wav?url';
import g_land_excitedNegative from './sounds/glass/land-excitedNegative.wav?url';
import g_land_excitedPositive from './sounds/glass/land-excitedPositive.wav?url';
import g_link from './sounds/glass/link.wav?url';
import g_menu_back from './sounds/glass/menu-back.wav?url';
import g_pane_close_smooth from './sounds/glass/pane-close-smooth.wav?url';
import g_pane_close_snappy from './sounds/glass/pane-close-snappy.wav?url';
import g_pane_close_still from './sounds/glass/pane-close-still.wav?url';
import g_pane_open_smooth from './sounds/glass/pane-open-smooth.wav?url';
import g_pane_open_snappy from './sounds/glass/pane-open-snappy.wav?url';
import g_pane_open_still from './sounds/glass/pane-open-still.wav?url';
import g_picker_close from './sounds/glass/picker-close.wav?url';
import g_picker_open from './sounds/glass/picker-open.wav?url';
import g_press_boredNegative from './sounds/glass/press-boredNegative.wav?url';
import g_press_calmPositive from './sounds/glass/press-calmPositive.wav?url';
import g_press_excitedNegative from './sounds/glass/press-excitedNegative.wav?url';
import g_press_excitedPositive from './sounds/glass/press-excitedPositive.wav?url';
import g_primary from './sounds/glass/primary.wav?url';
import g_quiet from './sounds/glass/quiet.wav?url';
import g_refusal from './sounds/glass/refusal.wav?url';
import g_screen_smooth_left from './sounds/glass/screen-smooth-left.wav?url';
import g_screen_smooth_right from './sounds/glass/screen-smooth-right.wav?url';
import g_screen_snappy_left from './sounds/glass/screen-snappy-left.wav?url';
import g_screen_snappy_right from './sounds/glass/screen-snappy-right.wav?url';
import g_secondary from './sounds/glass/secondary.wav?url';
import g_step_0 from './sounds/glass/step-0.wav?url';
import g_step_1 from './sounds/glass/step-1.wav?url';
import g_step_10 from './sounds/glass/step-10.wav?url';
import g_step_11 from './sounds/glass/step-11.wav?url';
import g_step_2 from './sounds/glass/step-2.wav?url';
import g_step_3 from './sounds/glass/step-3.wav?url';
import g_step_4 from './sounds/glass/step-4.wav?url';
import g_step_5 from './sounds/glass/step-5.wav?url';
import g_step_6 from './sounds/glass/step-6.wav?url';
import g_step_7 from './sounds/glass/step-7.wav?url';
import g_step_8 from './sounds/glass/step-8.wav?url';
import g_step_9 from './sounds/glass/step-9.wav?url';
import g_strip_smooth_left from './sounds/glass/strip-smooth-left.wav?url';
import g_strip_smooth_right from './sounds/glass/strip-smooth-right.wav?url';
import g_strip_snappy_left from './sounds/glass/strip-snappy-left.wav?url';
import g_strip_snappy_right from './sounds/glass/strip-snappy-right.wav?url';
import g_subtab_0 from './sounds/glass/subtab-0.wav?url';
import g_subtab_1 from './sounds/glass/subtab-1.wav?url';
import g_tab_0 from './sounds/glass/tab-0.wav?url';
import g_tab_1 from './sounds/glass/tab-1.wav?url';
import g_tab_10 from './sounds/glass/tab-10.wav?url';
import g_tab_11 from './sounds/glass/tab-11.wav?url';
import g_tab_2 from './sounds/glass/tab-2.wav?url';
import g_tab_3 from './sounds/glass/tab-3.wav?url';
import g_tab_4 from './sounds/glass/tab-4.wav?url';
import g_tab_5 from './sounds/glass/tab-5.wav?url';
import g_tab_6 from './sounds/glass/tab-6.wav?url';
import g_tab_7 from './sounds/glass/tab-7.wav?url';
import g_tab_8 from './sounds/glass/tab-8.wav?url';
import g_tab_9 from './sounds/glass/tab-9.wav?url';
import g_tick_1 from './sounds/glass/tick-1.wav?url';
import g_tick_2 from './sounds/glass/tick-2.wav?url';
import g_tick_3 from './sounds/glass/tick-3.wav?url';
import g_toast from './sounds/glass/toast.wav?url';
import g_toggle_off from './sounds/glass/toggle-off.wav?url';
import g_toggle_on from './sounds/glass/toggle-on.wav?url';
import g_undo from './sounds/glass/undo.wav?url';

export const GLASS_URLS: Readonly<Record<string, string>> = Object.freeze({
  'arm-pepperoni': g_arm_pepperoni,
  'arm-salty': g_arm_salty,
  'arm-sweet': g_arm_sweet,
  'confirm': g_confirm,
  'dead': g_dead,
  'dialog-close-smooth': g_dialog_close_smooth,
  'dialog-close-snappy': g_dialog_close_snappy,
  'dialog-close-still': g_dialog_close_still,
  'dialog-open-smooth': g_dialog_open_smooth,
  'dialog-open-snappy': g_dialog_open_snappy,
  'dialog-open-still': g_dialog_open_still,
  'fill-count-0': g_fill_count_0,
  'fill-count-1': g_fill_count_1,
  'fill-count-2': g_fill_count_2,
  'fill-count-3': g_fill_count_3,
  'fill-count-4': g_fill_count_4,
  'fill-count-5': g_fill_count_5,
  'fill-count-6': g_fill_count_6,
  'fill-count-7': g_fill_count_7,
  'fill-count-8': g_fill_count_8,
  'fill-count-9': g_fill_count_9,
  'fill-set-0': g_fill_set_0,
  'fill-set-1': g_fill_set_1,
  'fill-set-2': g_fill_set_2,
  'fill-set-3': g_fill_set_3,
  'fill-text-0': g_fill_text_0,
  'fill-text-1': g_fill_text_1,
  'fill-text-2': g_fill_text_2,
  'fill-text-3': g_fill_text_3,
  'land-boredNegative': g_land_boredNegative,
  'land-calmPositive': g_land_calmPositive,
  'land-excitedNegative': g_land_excitedNegative,
  'land-excitedPositive': g_land_excitedPositive,
  'link': g_link,
  'menu-back': g_menu_back,
  'pane-close-smooth': g_pane_close_smooth,
  'pane-close-snappy': g_pane_close_snappy,
  'pane-close-still': g_pane_close_still,
  'pane-open-smooth': g_pane_open_smooth,
  'pane-open-snappy': g_pane_open_snappy,
  'pane-open-still': g_pane_open_still,
  'picker-close': g_picker_close,
  'picker-open': g_picker_open,
  'press-boredNegative': g_press_boredNegative,
  'press-calmPositive': g_press_calmPositive,
  'press-excitedNegative': g_press_excitedNegative,
  'press-excitedPositive': g_press_excitedPositive,
  'primary': g_primary,
  'quiet': g_quiet,
  'refusal': g_refusal,
  'screen-smooth-left': g_screen_smooth_left,
  'screen-smooth-right': g_screen_smooth_right,
  'screen-snappy-left': g_screen_snappy_left,
  'screen-snappy-right': g_screen_snappy_right,
  'secondary': g_secondary,
  'step-0': g_step_0,
  'step-1': g_step_1,
  'step-10': g_step_10,
  'step-11': g_step_11,
  'step-2': g_step_2,
  'step-3': g_step_3,
  'step-4': g_step_4,
  'step-5': g_step_5,
  'step-6': g_step_6,
  'step-7': g_step_7,
  'step-8': g_step_8,
  'step-9': g_step_9,
  'strip-smooth-left': g_strip_smooth_left,
  'strip-smooth-right': g_strip_smooth_right,
  'strip-snappy-left': g_strip_snappy_left,
  'strip-snappy-right': g_strip_snappy_right,
  'subtab-0': g_subtab_0,
  'subtab-1': g_subtab_1,
  'tab-0': g_tab_0,
  'tab-1': g_tab_1,
  'tab-10': g_tab_10,
  'tab-11': g_tab_11,
  'tab-2': g_tab_2,
  'tab-3': g_tab_3,
  'tab-4': g_tab_4,
  'tab-5': g_tab_5,
  'tab-6': g_tab_6,
  'tab-7': g_tab_7,
  'tab-8': g_tab_8,
  'tab-9': g_tab_9,
  'tick-1': g_tick_1,
  'tick-2': g_tick_2,
  'tick-3': g_tick_3,
  'toast': g_toast,
  'toggle-off': g_toggle_off,
  'toggle-on': g_toggle_on,
  'undo': g_undo,
});
