/**
 * A secret emoji, drawn (docs/plans/2026-11-29-secret-emoji-design.md, section 3). To every card and to the server a codeword is its
 * text: the parse tree, the visible text, search and the export are unchanged. Only the drawing differs, and only where the instance
 * (`InstanceUi.secretEmoji`) holds the codeword's hash: the picture stands where the codeword lies whole in plain words, and a codeword
 * the pool does not hold is the text it is.
 *
 * The picture teaches its codeword: hover, a tap (the span takes `tabIndex={-1}` so a tap focuses it) or focus inside it shows the
 * codeword in a tip. The tip is `aria-hidden` because the picture's `alt` already says it, and it is `data-kb-quotable="shown"` and only
 * clipped (never `display: none`) until then, so a quote or a copy of the words reads the codeword once: the image itself is skipped by both. It stands off the picture, so it is
 * `data-kb-measure="skip"`: a cover judges the picture by the picture's own box (engine/ui/cards/judge.ts), never by where its tip stands.
 */
import { useMemo, type ReactNode } from 'react';
import { CODEWORD, codewordHash } from '../../rules/emoji.ts';
import { useKayfaIfAny } from '../context.tsx';
import './secret-emoji.css';

export interface SecretEntry { readonly hash: string; readonly name: string; readonly art: string }

/** One piece of a text: words, or a codeword in the pool and its entry. */
export type Piece = string | { readonly codeword: string; readonly entry: SecretEntry };

const NONE: ReadonlyMap<string, SecretEntry> = new Map();

/** The instance's pool by hash; empty where there is none (no provider, no `secretEmoji`). */
export function useSecrets(): ReadonlyMap<string, SecretEntry> {
  const pool = useKayfaIfAny()?.ui.secretEmoji;
  return useMemo(() => (pool && pool.length > 0 ? new Map(pool.map((e) => [e.hash, e])) : NONE), [pool]);
}

/** The pool's entry for `text` when it is exactly a codeword in the pool (case-folded), else undefined. */
export function secretOf(text: string, secrets: ReadonlyMap<string, SecretEntry>): { readonly codeword: string; readonly entry: SecretEntry } | undefined {
  if (secrets.size === 0) return undefined;
  const codeword = text.trim().toLowerCase();
  if (!CODEWORD.test(codeword)) return undefined;
  const entry = secrets.get(codewordHash(codeword));
  return entry === undefined ? undefined : { codeword, entry };
}

const RUN = /:[A-Za-z0-9_]{2,14}:/g;

/** The text's pieces: strings, and each `:…:` run that is a codeword in the pool as its entry. A run that is not one is left in the words, and the scan resumes just after its first colon so `:a_:example:` still finds the second. */
export function splitSecrets(text: string, secrets: ReadonlyMap<string, SecretEntry>): Piece[] {
  if (secrets.size === 0 || !text.includes(':')) return [text];
  const out: Piece[] = [];
  let from = 0;
  RUN.lastIndex = 0;
  for (let m = RUN.exec(text); m !== null; m = RUN.exec(text)) {
    const found = secretOf(m[0], secrets);
    if (found === undefined) { RUN.lastIndex = m.index + 1; continue; }
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push(found);
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out.length === 0 ? [text] : out;
}

/** A codeword's picture. `focusable` (the default) lets a tap or a click focus it, which is what shows its tip on a touch screen; a chip or a button, which is the control, turns it off. */
export function SecretGlyph({ codeword, entry, focusable = true }: { readonly codeword: string; readonly entry: SecretEntry; readonly focusable?: boolean }): ReactNode {
  return (
    <span className="kb-secret-emoji" {...(focusable ? { tabIndex: -1 } : {})}>
      <img src={entry.art} alt={`${entry.name}, ${codeword}`} draggable={false} />
      <span className="kb-secret-tip" aria-hidden="true" data-kb-quotable="shown" data-kb-measure="skip">{codeword}</span>
    </span>
  );
}

/** A chip's or a button's emoji: the picture when `text` is a codeword in the pool, else the text. */
export function EmojiText({ text }: { readonly text: string }): ReactNode {
  const secrets = useSecrets();
  const found = secretOf(text, secrets);
  /* A chip or a button is itself the focus target, so its picture takes no focus of its own (`focusable={false}`). */
  return found === undefined ? text : <SecretGlyph codeword={found.codeword} entry={found.entry} focusable={false} />;
}
