import Link from 'next/link'
import { Check } from 'lucide-react'
import type { ProjectCard as Card } from '@/lib/projects/read'

function timeAgo(date: Date): string {
  const s = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d} d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function ProjectCard({ project }: { project: Card }) {
  const initial = project.createdByName.trim().charAt(0).toUpperCase() || '?'
  return (
    <li data-testid="project-card" className="list-none">
      <Link
        href={`/app/projects/${project.id}`}
        className="group flex flex-col gap-3 rounded-card border border-border bg-surface p-3 transition-colors duration-150 hover:bg-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <div className="aspect-square overflow-hidden rounded-card bg-stage">
          {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary delivers the sized, optimised image */}
          <img
            src={project.thumbnailUrl}
            alt={`Thumbnail of ${project.name}`}
            width={400}
            height={400}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="truncate font-sans text-[17px] font-semibold leading-6">{project.name}</h3>
          <div className="flex items-center gap-2 text-[13px] text-subtle">
            <span
              aria-hidden="true"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stage text-[11px] font-medium text-muted"
            >
              {initial}
            </span>
            <span className="truncate">{project.createdByName}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Updated {timeAgo(project.updatedAt)}</span>
          </div>
          {project.approved ? (
            <span className="inline-flex w-fit items-center gap-1 rounded-full bg-stage px-2 py-0.5 text-[13px] font-medium text-success">
              <Check size={16} strokeWidth={1.75} aria-hidden="true" />
              Approved
            </span>
          ) : null}
        </div>
      </Link>
    </li>
  )
}
