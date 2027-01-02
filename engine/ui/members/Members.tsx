/**
 * The member list at /members (docs/plans/2027-01-01-profiles-and-people-design.md, section 4; `members.png` in its research folder): every
 * member's name, group, month joined, posts and last active, 50 to a page, by name, newest month joined or most posts. The address holds
 * the order and the page. It is a board page, drawn from its document (`members_page`), so a load or a failure is the router's.
 *
 * On a phone the columns are the name, the posts and the last active (members.css).
 */
import { useKayfa } from '../context.tsx';
import type { MemberRow, MemberSort, MembersPage } from '../data/api.ts';
import { FrontDoor } from '../front-door/FrontDoor.tsx';
import { Ago, PageLinks } from '../mini.tsx';
import { PoundTag } from '../pound/PoundTag.tsx';
import { monthYear } from '../postbit/dates.ts';
import { Link } from '../router.tsx';
import { isSignedOutDoc, type ScreenDoc } from '../screen-docs.ts';
import { PageTitle } from '../title.ts';
import '../board/board.css';
import './members.css';

const PER_PAGE = 50;

/** The address of an order and a page of it: the name order and the first page are the plain address. */
export function membersHref(sort: MemberSort, page: number): string {
  const query = new URLSearchParams();
  if (sort !== 'name') query.set('sort', sort);
  if (page !== 1) query.set('page', String(page));
  const text = String(query);
  return text === '' ? '/members' : `/members?${text}`;
}

export function MembersScreen({ doc }: { readonly doc: ScreenDoc<MembersPage> }) {
  return isSignedOutDoc(doc) ? <FrontDoor /> : <Members {...doc} />;
}

/** A column's head. One with a `sort` is a link to that order; the one in force says so, with an arrow for the eye. */
function Head({ label, sort, inForce, className }: { readonly label: string; readonly sort?: MemberSort; readonly inForce: MemberSort; readonly className: string }) {
  const on = sort === inForce;
  const ascending = sort === 'name';
  return (
    <th scope="col" role="columnheader" className={className} aria-sort={on ? (ascending ? 'ascending' : 'descending') : undefined}>
      {sort === undefined ? label : <Link to={membersHref(sort, 1)}>{label}</Link>}
      {on && <span aria-hidden="true">{ascending ? ' ▲' : ' ▼'}</span>}
    </th>
  );
}

function Row({ row }: { readonly row: MemberRow }) {
  const { settings } = useKayfa();
  const group = settings.groups.find((g) => g.key === row.group);
  return (
    <tr role="row">
      <td role="cell" className="kb-members-name">
        <Link to={`/c/${encodeURIComponent(row.id)}`}>{row.name}</Link>
        {row.inPound && <> <PoundTag className="kb-members-pound" /></>}
      </td>
      <td role="cell" className="kb-members-group">{group?.badge ?? group?.name}</td>
      <td role="cell" className="kb-members-joined">{monthYear(row.joined)}</td>
      <td role="cell" className="kb-num kb-members-posts">{row.posts.toLocaleString('en-US')}</td>
      <td role="cell" className="kb-small kb-members-active">
        {row.lastActive === null
          ? <><span aria-hidden="true">—</span><span className="kb-visually-hidden">Never</span></>
          : <Ago at={row.lastActive} />}
      </td>
    </tr>
  );
}

export function Members({ sort, page, total, rows }: MembersPage) {
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  return (
    <div className="kb-members">
      <p className="kb-crumb"><Link to="/">Index</Link> › Members</p>
      <PageTitle page="Members" />
      <h1 className="kb-heading">Members</h1>
      <p className="kb-members-count">{total.toLocaleString('en-US')} {total === 1 ? 'member' : 'members'}</p>
      {rows.length === 0
        ? <p>{total === 0 ? 'No members yet.' : 'Nothing on this page.'}</p>
        : (
          <table className="kb-table kb-members-table" role="table">
            <caption className="kb-visually-hidden">Members</caption>
            <thead role="rowgroup">
              <tr role="row">
                <Head label="Character" sort="name" inForce={sort} className="kb-members-name" />
                <Head label="Group" inForce={sort} className="kb-members-group" />
                <Head label="Joined" sort="joined" inForce={sort} className="kb-members-joined" />
                <Head label="Posts" sort="posts" inForce={sort} className="kb-members-posts" />
                <Head label="Last active" inForce={sort} className="kb-members-active" />
              </tr>
            </thead>
            <tbody role="rowgroup">{rows.map((r) => <Row key={r.id} row={r} />)}</tbody>
          </table>
        )}
      {(pages > 1 || page > pages) && <PageLinks label="Pages of the members" page={page} pages={pages} href={(p) => membersHref(sort, p)} />}
    </div>
  );
}
