/**
 * The admin's pages, reached from each other (the booster packs design, the amendment of 2026-11-07, "the admin pages share sub-navigation"): a strip of
 * tabs under a page's lead (`Tabs as="nav"`), Moves (the queue), Reports, The machine, Trophies, Jobs and Trades, the current one marked `aria-current="page"`. While any scheduled job is stopped, a plain line over the tabs says which and since when, linking to Jobs
 * (the job health design, section 3). While the instance has no admin address (Settings.conduct.adminAddress), a second plain line says so, since moderation
 * mail and the door's variant-address email both wait on someone being reachable by reply; the client holds no settings rows, so the strip learns it from the
 * `addressSet` the reports read (`admin_reports`) already returns, once per page, and a read that fails or is refused shows nothing. The Admin tab of the menu
 * still opens the queue; a later admin page adds a tab here. Plain, out-of-character text like the pages around it; the strip stands in a calm of its own, as the lead above it does, so its words are legible on the smoke at a phone.
 */
import { useEffect, useState } from 'react';
import { GLASS_NAV } from '../glass/nav.ts';
import { CalmRegion } from '../glass/Calm.tsx';
import { Tabs } from '../glass/Tabs.tsx';
import { JOBS, stoppedJobs } from '../../rules/jobs.ts';
import { useKayfa } from '../context.tsx';
import { useJobHealth } from '../jobs/useJobHealth.ts';
import { shortTime } from '../postbit/dates.ts';
import { Link } from '../router.tsx';
import './admin-pages.css';

export type AdminPage = 'moves' | 'reports' | 'machine' | 'trophies' | 'jobs' | 'links' | 'trades';

/** The strip's line while jobs are stopped: how many, which (in the jobs' order) and since when (the earliest), or null while none is. */
function StoppedLine() {
  const { api } = useKayfa();
  const health = useJobHealth();
  const stopped = health === null ? [] : stoppedJobs(health);
  if (stopped.length === 0) return null;
  const names = JOBS.map((j) => j.name).filter((n) => stopped.some((h) => h.job === n)).map((n) => n.replace(/^kayfabb-/u, ''));
  const times = stopped.flatMap((h) => (h.since === null ? [] : [Date.parse(h.since)])).filter((t) => !Number.isNaN(t));
  const since = times.length === 0 ? null : shortTime(new Date(Math.min(...times)).toISOString(), api.now());
  const lead = `${stopped.length} ${stopped.length === 1 ? 'job has' : 'jobs have'} stopped`;
  return (
    <CalmRegion as="p" role="status" className="kb-admin-pages-stopped">
      <Link to={GLASS_NAV.adminJobs}>{lead}</Link>{`: ${names.join(', ')}${since === null ? '' : `, since ${since}`}.`}
    </CalmRegion>
  );
}

/** Said while no admin address is set. Plain and true: the variant email's no-reply wording is in engine/mail/door.ts. */
export const NO_ADMIN_ADDRESS = 'No admin address is set (Settings.conduct.adminAddress). Until it is, moderation emails wait unsent, and the door\'s variant-address email goes out with no reply address: it tells a newcomer to sign in with the address they first used, or to ask for a code again later.';

function NoAddressLine() {
  const { api } = useKayfa();
  const [unset, setUnset] = useState(false);
  useEffect(() => {
    let live = true;
    api.reportsPage().then((page) => { if (live && page !== null) setUnset(!page.addressSet); }, () => {});
    return () => { live = false; };
  }, [api]);
  if (!unset) return null;
  return <CalmRegion as="p" role="status" className="kb-admin-pages-stopped">{NO_ADMIN_ADDRESS}</CalmRegion>;
}

export function AdminPages({ current }: { readonly current: AdminPage }) {
  return (
    <>
      <StoppedLine />
      {current === 'reports' ? null : <NoAddressLine />}
      <Strip current={current} />
    </>
  );
}

function Strip({ current }: { readonly current: AdminPage }) {
  /* The strip's tabs, in the order the pages are listed, each a link to its page. */
  const pages = [
    { id: 'moves', label: 'Moves', to: GLASS_NAV.admin },
    { id: 'reports', label: 'Reports', to: GLASS_NAV.adminReports },
    { id: 'machine', label: 'The machine', to: GLASS_NAV.adminMachine },
    { id: 'trophies', label: 'Trophies', to: GLASS_NAV.adminTrophies },
    { id: 'jobs', label: 'Jobs', to: GLASS_NAV.adminJobs },
    { id: 'links', label: 'Links', to: GLASS_NAV.adminLinks },
    { id: 'trades', label: 'Trades', to: GLASS_NAV.adminTrades },
  ];
  return (
    <CalmRegion className="kb-admin-pages">
      <Tabs as="nav" label="Admin pages" current={current} items={pages} />
    </CalmRegion>
  );
}
