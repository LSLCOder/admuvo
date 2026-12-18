import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import { ArrowLeft } from 'lucide-react'
import { getAuthContext } from '@/lib/auth/context'
import { can } from '@/lib/auth/policy'
import { getCloudinary } from '@/lib/cloudinary'
import { getProject } from '@/lib/projects/read'
import { ProjectTitle } from '@/components/project-title'
import { DeleteProjectButton } from '@/components/delete-project-button'

async function ProjectContent({ params }: { params: Promise<{ projectId: string }> }) {
  await auth.protect()
  const { projectId } = await params
  const ctx = await getAuthContext()
  const project = await getProject(ctx, projectId)
  if (!project) notFound()
  const canDelete = can(ctx, 'project.delete', { createdBy: project.createdBy })
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/app"
        className="inline-flex h-11 w-fit items-center gap-2 rounded-input pr-3 text-[15px] font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        All projects
      </Link>
      <ProjectTitle projectId={project.id} name={project.name} />
      <div className="flex justify-center rounded-canvas bg-stage p-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary delivers the sized, optimised image */}
        <img
          src={getCloudinary().imageUrl(project.originalPublicId, 'page')}
          alt={`Original photo of ${project.name}`}
          className="max-h-[70vh] w-auto max-w-full rounded-card object-contain"
        />
      </div>
      {canDelete ? (
        <div className="max-w-xl">
          <DeleteProjectButton projectId={project.id} projectName={project.name} />
        </div>
      ) : null}
    </div>
  )
}

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  return (
    <Suspense fallback={<div className="h-96 rounded-card bg-stage" role="status" aria-label="Loading" />}>
      <ProjectContent params={params} />
    </Suspense>
  )
}
