import type { TradingTab } from '../glass-docs.ts';
import { GLASS_NAV } from '../glass/nav.ts';

/** Where the Trading Post's tab is: the open offers are the page itself, the others `?tab=` (an alert about the player's own offer opens `?tab=mine`). */
export const tradingAt = (tab: TradingTab): string => (tab === 'open' ? GLASS_NAV.trading : `${GLASS_NAV.trading}?tab=${tab}`);
