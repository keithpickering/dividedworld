/**
 * The longest a character's name may be, as the characters table holds it (supabase/migrations/0001_core.sql). A leaf module with no imports,
 * so the parser (engine/bbcode/parse.ts, a mention's name) and the rules (actions.ts, which reach the parser through their own imports) can
 * both read it without a cycle: imported from actions.ts, it was not yet initialized when actions.ts was the first module loaded.
 */
export const NAME_MAX_LENGTH = 40;
