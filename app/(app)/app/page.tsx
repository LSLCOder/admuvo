import { Suspense } from 'react'
import { auth } from '@clerk/nextjs/server'
import { ButtonLink } from '@/components/ui/button'

async function Gate({ children }: { children: React.ReactNode }) {
  await auth.protect()
  return children
}

export default function ProjectsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-[30px] font-bold leading-9">Projects</h1>
      <Suspense fallback={null}>
        <Gate>
          <div className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface p-12 text-center">
            <p className="text-[15px] text-muted">No projects yet. Upload a product photo to start.</p>
            <ButtonLink href="/app/new" variant="primary">
              New project
            </ButtonLink>
          </div>
        </Gate>
      </Suspense>
    </div>
  )
}
