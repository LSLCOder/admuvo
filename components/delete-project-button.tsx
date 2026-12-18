'use client'

import { useState, useTransition } from 'react'
import { Trash2 } from 'lucide-react'
import { deleteProject } from '@/lib/projects/actions'
import { Button } from '@/components/ui/button'

const ERRORS = {
  not_found: 'This project no longer exists.',
  forbidden: 'Only the person who created this project or an admin can delete it.',
  unauthorized: 'Please sign in again to continue.',
} as const

/** Delete with an in-page confirm panel (never window.confirm or a dialog). */
export function DeleteProjectButton({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function confirm() {
    setError(null)
    startTransition(async () => {
      // On success the server action redirects to /app, so only failures come back.
      const result = await deleteProject({ projectId })
      setError(ERRORS[result.error])
    })
  }

  if (!confirming) {
    return (
      <Button variant="secondary" size="lg" onClick={() => setConfirming(true)}>
        <Trash2 size={20} strokeWidth={1.75} aria-hidden="true" />
        Delete project
      </Button>
    )
  }
  return (
    <div
      data-testid="delete-confirm"
      role="group"
      aria-label="Confirm delete"
      className="flex flex-col gap-3 rounded-card border border-danger bg-surface p-4"
    >
      <p className="text-[15px]">
        Delete <strong>{projectName}</strong>? The project and its photo are removed for everyone in this workspace. This
        can&apos;t be undone.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" size="lg" onClick={confirm} disabled={pending}>
          {pending ? 'Deleting...' : 'Yes, delete project'}
        </Button>
        <Button variant="ghost" size="lg" autoFocus onClick={() => setConfirming(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
