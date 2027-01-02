/**
 * A provider's button: the glass button with the company's mark in its upright part, so the skew does not reach it. The marks are
 * each company's own files (engine/licenses.json), used as pictures and never redrawn, recolored or inlined. Their size and the clear
 * space round them are account.css's.
 */
import type { Ref } from 'react';
import type { ProviderKey } from '../../../rules/providers.ts';
import { GlassButton } from '../../glass/Button.tsx';
import butterfly from './bluesky-butterfly-white.svg?no-inline';
import discord from './discord-symbol-white.svg?no-inline';

const LOGOS: Readonly<Record<ProviderKey, string>> = { atproto: butterfly, discord };

export function ProviderButton({ provider, busy, held, onClick, children, ref }: {
  readonly provider: ProviderKey;
  readonly busy?: boolean;
  readonly held?: boolean;
  readonly onClick: () => void;
  readonly children: string;
  readonly ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <GlassButton ref={ref} busy={busy} held={held} onClick={onClick}>
      <span className="kb-provider">
        <img className="kb-provider-logo" data-provider={provider} src={LOGOS[provider]} alt="" />
        <span>{children}</span>
      </span>
    </GlassButton>
  );
}
