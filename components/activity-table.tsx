import Link from 'next/link'
import type { ActivityRow } from '@/lib/credits/read'
import { ACTION_LABEL, KIND_LABEL, STATUS_LABEL, formatSigned, formatStamp } from '@/lib/credits/format'

const TD = 'px-4 py-3 whitespace-nowrap'

export function ActivityTable({
  rows,
  names,
  nextCursor,
  hasCursor,
}: {
  rows: ActivityRow[]
  names: Map<string, string>
  nextCursor: string | null
  hasCursor: boolean
}) {
  if (rows.length === 0) {
    return <p className="rounded-card border border-border bg-surface p-8 text-center text-[15px] text-muted">No credit activity yet.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      <div
        className="overflow-x-auto rounded-card border border-border bg-surface focus-visible:outline-2 focus-visible:outline-focus"
        tabIndex={0}
        role="region"
        aria-label="Credit activity"
      >
        <table className="w-full text-left text-[14px]">
          <thead className="bg-stage text-subtle">
            <tr>
              {['Date', 'Who', 'What', 'Project', 'Amount', 'Status'].map((h) => (
                <th key={h} scope="col" className={`px-4 py-2 font-medium ${h === 'Amount' ? 'text-right' : ''}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border last:border-b-0">
                <td className={`${TD} text-subtle`}>{formatStamp(r.createdAt)}</td>
                <td className={TD}>{r.actorUserId ? (names.get(r.actorUserId) ?? 'Unknown') : 'System'}</td>
                <td className={TD}>
                  {KIND_LABEL[r.kind]}
                  {r.action ? <span className="text-subtle"> · {ACTION_LABEL[r.action]}</span> : null}
                </td>
                <td className={`${TD} text-subtle`}>-</td>
                <td className={`${TD} font-medium tabular-nums text-right ${r.amount > 0 ? 'text-success' : 'text-ink'}`}>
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
      <div className="flex justify-center gap-3">
      {hasCursor ? (
        <Link href="/app/activity" className="rounded-input border border-border bg-surface px-4 py-2 text-[15px] font-medium hover:bg-stage">
          Latest
        </Link>
      ) : null}
      {nextCursor ? (
        <Link
          href={`/app/activity?cursor=${encodeURIComponent(nextCursor)}`}
          className="rounded-input border border-border bg-surface px-4 py-2 text-[15px] font-medium hover:bg-stage"
        >
          Older activity
        </Link>
      ) : null}
      </div>
    </div>
  )
}
