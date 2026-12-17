import Link from 'next/link'
import type { ActivityRow } from '@/lib/credits/read'
import { ACTION_LABEL, KIND_LABEL, STATUS_LABEL, formatSigned, formatStamp } from '@/lib/credits/format'

const TD = 'block px-4 py-1 md:table-cell md:py-3'

export function ActivityTable({
  rows,
  names,
  nextCursor,
}: {
  rows: ActivityRow[]
  names: Map<string, string>
  nextCursor: string | null
}) {
  if (rows.length === 0) {
    return <p className="rounded-card border border-border bg-surface p-8 text-center text-[15px] text-muted">No credit activity yet.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <table className="block w-full text-left text-[14px] md:table">
          <thead className="hidden bg-stage text-subtle md:table-header-group">
            <tr>
              {['Date', 'Who', 'What', 'Project', 'Amount', 'Status'].map((h) => (
                <th key={h} scope="col" className={`px-4 py-2 font-medium ${h === 'Amount' ? 'text-right' : ''}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {rows.map((r) => (
              <tr key={r.id} className="block border-b border-border py-2 last:border-b-0 md:table-row md:py-0">
                <td className={`${TD} text-subtle`}>{formatStamp(r.createdAt)}</td>
                <td className={TD}>{r.actorUserId ? (names.get(r.actorUserId) ?? 'Unknown') : 'System'}</td>
                <td className={TD}>
                  {KIND_LABEL[r.kind]}
                  {r.action ? <span className="text-subtle"> · {ACTION_LABEL[r.action]}</span> : null}
                </td>
                <td className={`${TD} text-subtle`}>-</td>
                <td className={`${TD} font-medium tabular-nums md:text-right ${r.amount > 0 ? 'text-success' : 'text-ink'}`}>
                  {formatSigned(r.amount)}
                </td>
                <td className={TD}>
                  {r.receiptStatus ? (
                    <span className="rounded-full bg-stage px-2 py-0.5 text-[12px] text-muted">{STATUS_LABEL[r.receiptStatus]}</span>
                  ) : (
                    <span className="text-subtle">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {nextCursor ? (
        <Link
          href={`/app/activity?cursor=${encodeURIComponent(nextCursor)}`}
          className="self-center rounded-input border border-border bg-surface px-4 py-2 text-[15px] font-medium hover:bg-stage"
        >
          Load more
        </Link>
      ) : null}
    </div>
  )
}
