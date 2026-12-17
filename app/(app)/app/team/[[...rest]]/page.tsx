import { Suspense } from 'react'
import { CreateOrganization, OrganizationProfile } from '@clerk/nextjs'
import { getAuthContext } from '@/lib/auth/context'

async function TeamContent() {
  const ctx = await getAuthContext()
  if (ctx.workspaceKind === 'PERSONAL') {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="font-display text-[30px] font-bold leading-9">Create a team</h1>
        <p className="text-[15px] text-muted">Share projects and credits with teammates.</p>
        <CreateOrganization afterCreateOrganizationUrl="/app" />
      </section>
    )
  }
  return <OrganizationProfile path="/app/team" routing="path" />
}

export default function TeamPage() {
  return (
    <Suspense fallback={<div className="h-48 rounded-card bg-stage" />}>
      <TeamContent />
    </Suspense>
  )
}
