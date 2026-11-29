/**
 * Overreaction's setting in the play form (card notes Part 3, Task 11): the emoji the caster adds to one post, and the kind of reaction it
 * scores as. What it gives the form is `{ emoji, quadrant }`, which `overreaction.validateConfig` takes (`localReaction`); a key the player has
 * not given is left out, and the play form waits until both are accepted. The quadrants are the instance's own words, from the engine's
 * context, in the picker's order. The rules' refusal of the emoji (more than one, one the forum already has) shows under the field in their
 * words, once the player has typed something; the quadrant is the radios' own, never refused before they are touched. A mapped emoji or a
 * codeword in the pool with one quadrant has it fixed by the rules (docs/plans/2026-11-29-secret-emoji-design.md, sections 4 and 5): the radios are
 * replaced by a line saying where it scores, and `onChange` carries that quadrant. An emoji with several allowed quadrants shows only those radios,
 * and a quadrant chosen earlier that is not among them is cleared.
 */
import { useId } from 'react';
import { QUADRANTS, type Quadrant } from '../../../../engine/rules/types.ts';
import { quadrantsFor } from '../../../../engine/rules/emoji.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { overreaction } from '../../cards/overreaction.ts';
import { secretEmoji } from '../../secret-emoji.ts';
import { emojiQuadrants } from '../../emoji-quadrants.ts';
import { QuadrantPick } from '../../cards/quadrant-pick/QuadrantPick.tsx';
import { EmojiText } from '../../../../engine/ui/emoji/SecretEmoji.tsx';
import { RefusalLine } from '../../../../engine/ui/glass/RefusalLine.tsx';
import './form.css';

export function OverreactionForm({ config, onChange, id }: ConfigFormProps) {
  const { ui } = useKayfa();
  const own = useId();
  const typed = typeof config?.emoji === 'string' ? config.emoji : '';
  const quadrant = QUADRANTS.find((q) => q === config?.quadrant) as Quadrant | undefined;
  /* What the rules allow for the text: null is the caster's free call, one is fixed, several are a whitelist the radios show. */
  const allowedOf = (text: unknown) => (typeof text === 'string' && text.trim() !== '' ? quadrantsFor(text, { secret: secretEmoji, quadrants: emojiQuadrants }) : null);
  /* A fixed one is asked of the rules with no quadrant: an answer of ok is the map's or the pool's, never the caster's. */
  const fixedOf = (text: unknown) => {
    const answer = allowedOf(text)?.length === 1 ? overreaction.validateConfig({ emoji: text }) : null;
    return answer !== null && answer.ok ? answer.value : null;
  };
  const allowed = allowedOf(typed);
  const fixed = fixedOf(typed);
  const several = allowed !== null && allowed.length > 1 ? allowed : null;
  /* Otherwise it is asked once more with a quadrant they may take, so what comes back is a word about the emoji. */
  const asked = typed.trim() === '' || fixed !== null ? null : overreaction.validateConfig({ emoji: typed, quadrant: several?.[0] ?? 'excitedPositive' });
  const refusal = asked !== null && !asked.ok ? asked.why : '';
  const chosen = asked !== null && asked.ok && quadrant !== undefined && (several === null || several.includes(quadrant)) ? { emoji: asked.value.emoji, label: ui.quadrantLabels[quadrant] } : null;
  const put = (next: { emoji?: string; quadrant?: Quadrant }) => {
    const emoji = 'emoji' in next ? next.emoji : config?.emoji;
    let q = 'quadrant' in next ? next.quadrant : quadrant;
    if ('emoji' in next) {
      /* A fixed quadrant follows the emoji: it is the map's or the pool's, never one the caster chose, so it leaves with the emoji it was fixed by. */
      const now = fixedOf(emoji);
      const list = allowedOf(emoji);
      if (now !== null) q = now.quadrant;
      else if (fixed !== null && !('quadrant' in next)) q = undefined;
      else if (list !== null && q !== undefined && !list.includes(q)) q = undefined;
    }
    onChange({ ...(emoji !== undefined ? { emoji } : {}), ...(q !== undefined ? { quadrant: q } : {}) });
  };
  return (
    <div className="dw-overreaction-form">
      <div className="dw-overreaction-field">
        <label htmlFor={`${own}-emoji`} className="dw-overreaction-label">Emoji</label>
        <input
          id={`${own}-emoji`} type="text" className="dw-overreaction-input" inputMode="text" autoComplete="off" value={typed}
          aria-invalid={refusal !== '' ? true : undefined} aria-describedby={`${own}-help${refusal !== '' ? ` ${own}-why` : ''}`}
          onChange={(e) => put({ emoji: e.target.value })}
        />
        <p id={`${own}-help`} className="dw-overreaction-help">One emoji. Your keyboard's emoji picker works here.</p>
        {refusal !== '' && <RefusalLine id={`${own}-why`} className="dw-overreaction-why">{refusal}</RefusalLine>}
      </div>
      {fixed !== null ? (
        <p className="dw-overreaction-say" role="status">
          <EmojiText text={fixed.emoji} /> scores as {ui.quadrantLabels[fixed.quadrant]} here.
        </p>
      ) : (
        <QuadrantPick legend="Scores as" id={id} value={quadrant} only={several ?? undefined} onChange={(picked) => put({ quadrant: picked.quadrant })} />
      )}
      {chosen !== null && <p className="dw-overreaction-say" role="status">{chosen.emoji} will score as {chosen.label} on this post.</p>}
    </div>
  );
}
