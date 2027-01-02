/**
 * The composition root's moderation email: one outbox row, rendered for the deployed instance. The
 * engine's template (engine/mail/conduct.ts, with the instance's word overrides from its code of
 * conduct) becomes a `Mail`, which the shell draws as HTML with the instance's theme and as text.
 */
import { renderMail } from '../../../../engine/mail/conduct.ts';
import type { MailTemplate } from '../../../../engine/mail/conduct.ts';
import { renderHtml, renderText } from '../../../../engine/mail/render.ts';
import { PROVIDERS } from '../../../../engine/rules/providers.ts';
import type { ProviderKey } from '../../../../engine/rules/providers.ts';
import { conduct, mailTheme } from '../instance.ts';

/**
 * The outbox's facts as the template reads them (supabase/migrations/0237_conduct_mail.sql): the database writes `post`, `thread` and `conduct` as paths
 * on the site and `section` as the section's key, since it knows neither the site's address nor the instance's words; here the paths become addresses
 * and the key becomes the section's title from the instance's code of conduct (a key the code no longer holds stays as written). A `provider` is a
 * provider's key (supabase/migrations/1000_connections.sql) and becomes the name the engine says in a sentence (a key it does not hold stays as written).
 */
function resolved(facts: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const out: Record<string, unknown> = { ...facts };
  for (const slot of ['post', 'thread', 'conduct']) {
    const v = out[slot];
    if (typeof v === 'string' && v.startsWith('/')) out[slot] = `${mailTheme.site}${v}`;
  }
  const key = out.section;
  if (typeof key === 'string') out.section = conduct.sections.find((c) => c.key === key)?.title ?? key;
  const provider = out.provider;
  if (typeof provider === 'string' && Object.hasOwn(PROVIDERS, provider)) out.provider = PROVIDERS[provider as ProviderKey].name;
  return out;
}

/** Sent straight to the provider, never through Go's templates, so an author's `{{` is only text (`goTemplate: false`). */
export function renderOutboxRow(row: { readonly template: MailTemplate; readonly facts: Readonly<Record<string, unknown>> }): { subject: string; text: string; html: string } {
  const mail = renderMail(row.template, resolved(row.facts), { override: conduct.mail });
  return { subject: mail.subject, text: renderText(mail), html: renderHtml(mailTheme, mail, { goTemplate: false }) };
}
