import { Suspense } from 'react'
import Link from 'next/link'
import { auth } from '@clerk/nextjs/server'
import { getAuthContext } from '@/lib/auth/context'
import { listProjects } from '@/lib/projects/read'
import { ButtonLink } from '@/components/ui/button'
import { ProjectCard } from '@/components/project-card'

const PAGER = 'inline-flex h-11 items-center rounded-input border border-border bg-surface px-4 text-[15px] font-medium hover:bg-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'

async function ProjectsContent({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  await auth.protect()
  const { cursor } = await searchParams
  const cur = typeof cursor === 'string' && cursor.length > 0 ? cursor : undefined
  const ctx = await getAuthContext()
  const { items, nextCursor } = await listProjects(ctx, cur)

  if (items.length === 0 && !cur) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface p-12 text-center">
        <p className="text-[15px] text-muted">No projects yet. Upload a product photo to start.</p>
        <ButtonLink href="/app/new" variant="primary" size="lg">
          Upload your first product photo
        </ButtonLink>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4" aria-label="Projects">
        {items.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </ul>
      <div className="flex justify-center gap-3">
        {cur ? (
          <Link href="/app" className={PAGER}>
            Latest
          </Link>
        ) : null}
        {nextCursor ? (
          <Link href={`/app?cursor=${encodeURIComponent(nextCursor)}`} className={PAGER}>
            Older projects
          </Link>
        ) : null}
      </div>
    </div>
  )
}

export default function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-[30px] font-bold leading-9">Projects</h1>
        <ButtonLink href="/app/new" variant="primary" size="lg">
          New project
        </ButtonLink>
      </div>
      <Suspense fallback={<div className="h-48 rounded-card bg-stage" role="status" aria-label="Loading" />}>
        <ProjectsContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
