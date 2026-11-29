/**
 * The first-load splash's static markup: the plugin puts it in <body> before #root, as a sibling, so createRoot never clears it.
 * No style attribute, <style> or <script> here: the page's policy would block them, so the look is splash.css and the work is the
 * splash script. The progressbar has no value: it says the page is loading, never how far.
 */
export const SPLASH_HTML = `<div id="kb-splash" class="kb-splash">
  <p id="kb-splash-text" class="kb-splash-text"></p>
  <span class="kb-splash-meter" role="progressbar" aria-label="Loading the page"><span class="kb-splash-fill"></span></span>
</div>
<noscript><p class="kb-splash-noscript">This site needs JavaScript to run.</p></noscript>`;
