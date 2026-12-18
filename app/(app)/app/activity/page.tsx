import { Suspense } from 'react'
import { auth } from '@clerk/nextjs/server'
import { getAuthContext } from '@/lib/auth/context'
import { resolveActorNames } from '@/lib/auth/actor-names'
import { Forbidden } from '@/lib/auth/errors'
import { getActivity, getBalanceOnce } from '@/lib/credits/read'
import { formatResetDate } from '@/lib/credits/format'
import { ActivityTable } from '@/components/activity-table'

async function ActivityContent({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  await auth.protect()
  const { cursor } = await searchParams
  const ctx = await getAuthContext()
  const cur = typeof cursor === 'string' ? cursor : undefined
  let activity
  try {
    activity = await getActivity(ctx, { cursor: cur })
  } catch (e) {
    if (e instanceof Forbidden) {
      return <p className="rounded-card border border-border bg-surface p-8 text-center text-[15px] text-muted">You can&apos;t view this workspace&apos;s credit activity.</p>
    }
    throw e
  }
  const balance = await getBalanceOnce(ctx)
  const names = await resolveActorNames(activity.rows.map((r) => r.actorUserId))
  return (
    <>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['Monthly credits', String(balance.monthly)],
          ['Bonus credits', String(balance.bonus)],
          ['Monthly credits reset on', formatResetDate(balance.resetsAt)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-card border border-border bg-surface p-4">
            <dt className="text-[13px] text-subtle">{label}</dt>
            <dd className="font-display text-[24px] font-bold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <ActivityTable rows={activity.rows} names={names} nextCursor={activity.nextCursor} hasCursor={cur !== undefined} />
    </>
  )
}

export default function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-[30px] font-bold leading-9">Activity</h1>
      <Suspense fallback={<div className="h-48 rounded-card bg-stage" role="status" aria-label="Loading" />}>
        <ActivityContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
