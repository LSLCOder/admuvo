import { ButtonLink } from '@/components/ui/button'

export default function ProjectNotFound() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface p-12 text-center">
      <h1 className="font-display text-[22px] font-semibold leading-7">Project not found</h1>
      <p className="text-[15px] text-muted">It may have been deleted, or it belongs to another workspace.</p>
      <ButtonLink href="/app" variant="primary" size="lg">
        Back to projects
      </ButtonLink>
    </div>
  )
}
