/**
 * The trades admin page, a glass page at /admin/trades (the Trading Post plan, Task 8; its design, sections 4 and 8), reached from the admin pages' strip. The open offers, newest first, as the
 * public list shows them: what each gives, what it asks, when it was posted and when it ends, and never an account (an admin who needs the offerer's name has no use for it here: Close sends the
 * items back to whoever posted the offer). Each has a Close, which asks once, in the row, before it closes: the offer's give side goes back to its offerer's hand and the offerer is alerted.
 *
 * Glass, plain and out of character ("The fiction may lie; the log never does"). An admin's alone: a player who opens it is told so and no offer is asked for.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalmRegion } from '../glass/Calm.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Reading } from '../glass/Reading.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePress } from '../glass/press.tsx';
import { waitsLit } from '../wait.ts';
import { useKayfa } from '../context.tsx';
import type { Id, TradeCursor, TradeOffer } from '../data/api.ts';
import { tradeWords, utcDay } from '../log/lines.ts';
import { AdminPages } from './AdminPages.tsx';
import './trades.css';

export function TradesScreen() {
  const { api, instance, ui } = useKayfa();
  /* null while the read is out; `'unknown'` where it could not be made, which is not a no. */
  const [admin, setAdmin] = useState<boolean | 'unknown' | null>(null);
  const [offers, setOffers] = useState<readonly TradeOffer[] | null>(null);
  const [next, setNext] = useState<TradeCursor | null>(null);
  const [failed, setFailed] = useState(false);
  /* Counts Try again on the admin check. */
  const [attempt, setAttempt] = useState(0);
  /* The offer Close is asking about, the offer being closed, the line a close ended with, and the refusal of the last try. */
  const [asking, setAsking] = useState<Id | null>(null);
  const [busy, setBusy] = useState<Id | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  /* Where focus goes after the next render: a row's confirm or its Close button (by offer), or the status line. */
  const [focus, setFocus] = useState<{ readonly to: 'confirm' | 'close'; readonly offer: Id } | { readonly to: 'status' } | null>(null);
  const status = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus === null) return;
    if (focus.to === 'status') status.current?.focus();
    else document.getElementById(`trade-${focus.to}-${focus.offer}`)?.focus();
    setFocus(null);
  }, [focus]);

  useEffect(() => {
    let live = true;
    void api.isAdmin().then((a) => { if (live) setAdmin(a); }, () => { if (live) setAdmin('unknown'); });
    return () => { live = false; };
  }, [api, attempt]);

  /* `canFill` is off: every open offer is listed, whether or not any reader could fill it, in pages of the cursor's. */
  const read = useCallback(async (before: TradeCursor | null) => {
    try {
      const page = await api.tradingPage('open', null, false, before);
      setOffers((held) => [...(before === null ? [] : held ?? []), ...page.rows]);
      setNext(page.next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  /* Only once the check has answered yes: a read made while it is `'unknown'` would leave its failure to be said after the next check. */
  useEffect(() => { if (admin === true) void read(null); }, [admin, read]);
  /* A wait of its own, not a close's: a second press would read the same page twice. */
  const more = usePress<'more'>();

  const close = async (offer: Id) => {
    if (busy !== null) return;
    setBusy(offer);
    setRefusal(null);
    try {
      const answer = await api.closeOfferAsAdmin(offer);
      if (answer.ok) { setOffers((held) => (held ?? []).filter((o) => o.id !== offer)); setAsking(null); setSaid('Offer closed.'); setFocus({ to: 'status' }); } else { setRefusal(answer.error); setFocus({ to: 'confirm', offer }); }
    } catch {
      setRefusal('The offer could not be closed. Press the button to try again.');
      setFocus({ to: 'confirm', offer });
    } finally {
      setBusy(null);
    }
  };

  if (admin === false) {
    return (
      <div className="kb-trades">
        <PageHead title="Trades" />
        <CalmRegion as="p" className="kb-trades-lead">The trades page is for admins.</CalmRegion>
      </div>
    );
  }

  const { items, wanted } = tradeWords({ instance, ui });
  const at = utcDay;
  /* The admin check and the first page are one wait, and one tree through it and after, so Try again keeps its place. */
  const checked = admin === true;
  const unread = offers === null;
  const broken = admin === 'unknown' ? 'The page could not check whether you are an admin.' : failed && unread ? 'The offers could not be read.' : null;
  const readAgain = () => {
    if (admin === 'unknown') { setAdmin(null); setAttempt((n) => n + 1); return; }
    setFailed(false);
    void read(null);
  };
  return (
    <div className="kb-trades">
      <PageHead title="Trades" />
      {checked && <CalmRegion as="p" className="kb-trades-lead">Every open offer on the Trading Post. Closing one sends what it gives back to the player who posted it.</CalmRegion>}
      {checked && <AdminPages current="trades" />}
      <div role="status" tabIndex={-1} ref={status} className="kb-trades-status">{said}</div>
      {/* More offers that could not be read leave those on show, with the sentence beside them. */}
      {/* refusal-line: the screen's own sentence, never server text */}
      {failed && !unread && <CalmRegion as="p" className="kb-trades-note" role="alert">The offers could not be read. Reload the page to try again.</CalmRegion>}
      <CalmRegion calm={unread}>
      <Reading what="the open offers" busy={unread && broken === null} failed={broken} onRetry={readAgain} lines={8}>
      {offers === null ? null : offers.length === 0 ? (
        <CalmRegion as="p" className="kb-trades-note">No offers are open.</CalmRegion>
      ) : (
        <CalmRegion as="section" aria-label="Open offers" className="kb-trades-calm">
          <table className="kb-trades-table" aria-label="Open offers">
            <thead>
              <tr><th scope="col">Gives</th><th scope="col">Asks</th><th scope="col">Posted</th><th scope="col">Ends</th><th scope="col"><span className="kb-visually-hidden">Close</span></th></tr>
            </thead>
            <tbody>
              {offers.map((o) => {
                const named = `the offer giving ${items(o.give)}`;
                return (
                <tr key={o.id}>
                  <td><span className="kb-trades-col">Gives </span>{items(o.give)}</td>
                  <td><span className="kb-trades-col">Asks </span>{wanted(o.want)}</td>
                  <td><span className="kb-trades-col">Posted </span>{at(o.postedAt)}</td>
                  <td><span className="kb-trades-col">Ends </span>{at(o.endsAt)}</td>
                  <td className="kb-trades-act">
                    {asking === o.id ? (
                      <div role="group" aria-label={`Close ${named}?`}>
                        <p className="kb-trades-ask">Close this offer? Its items go back to the player who posted it, and they are told. It cannot be reopened.</p>
                        {refusal !== null && <RefusalLine className="kb-trades-failure">{refusal}</RefusalLine>}
                        <ButtonRow>
                          <GlassButton id={`trade-confirm-${o.id}`} size="s" kind="primary" aria-label={`Close it: ${named}`} busy={busy === o.id} onClick={() => void close(o.id)}>Close it</GlassButton>
                          <GlassButton size="s" aria-label={`Keep it open: ${named}`} held={waitsLit() && busy !== null} onClick={() => { setAsking(null); setRefusal(null); setFocus({ to: 'close', offer: o.id }); }}>Keep it open</GlassButton>
                        </ButtonRow>
                      </div>
                    ) : (
                      <GlassButton id={`trade-close-${o.id}`} size="s" aria-label={`Close ${named}`} held={waitsLit() && busy !== null} onClick={() => { setAsking(o.id); setRefusal(null); setSaid(null); setFocus({ to: 'confirm', offer: o.id }); }}>Close</GlassButton>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          {next !== null && <ButtonRow><GlassButton size="s" busy={waitsLit() && more.out !== null} onClick={() => void more.run('more', () => read(next))}>Show more offers</GlassButton></ButtonRow>}
        </CalmRegion>
      )}
      </Reading>
      </CalmRegion>
    </div>
  );
}
