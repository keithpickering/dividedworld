// Inlines the instance's fonts into mock.html, so the board opens anywhere on its own.
import { readFileSync, writeFileSync } from 'node:fs';
const fonts = '../../../instances/divided-world/ui/fonts/';
const face = (family, file, weight) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(new URL(fonts + file, import.meta.url)).toString('base64')}) format('woff2')}`;
const css = [face('Anton', 'Anton-Regular.woff2', 400), face('Barlow Condensed', 'BarlowCondensed-Medium.woff2', 500), face('Barlow Condensed', 'BarlowCondensed-Bold.woff2', 700), face('Barlow Condensed', 'BarlowCondensed-ExtraBold.woff2', 800)].join('\n');
const src = null;
for (const [from, to] of [['mock-1.src.html', 'mock-1.html'], ['mock.src.html', 'mock.html']]) writeFileSync(new URL(to, import.meta.url), readFileSync(new URL(from, import.meta.url), 'utf8').replace('/*FONTS*/', css));
