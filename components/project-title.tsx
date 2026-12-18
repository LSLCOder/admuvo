'use client'

import { useRef, useState, useTransition } from 'react'
import { Pencil } from 'lucide-react'
import { renameProject } from '@/lib/projects/actions'
import { Button } from '@/components/ui/button'

const ERRORS = {
  not_found: 'This project no longer exists.',
  invalid_name: 'Use 1 to 80 characters for the name.',
  unauthorized: 'Please sign in again to continue.',
} as const

export function ProjectTitle({ projectId, name }: { projectId: string; name: string }) {
  const [current, setCurrent] = useState(name)
  const [draft, setDraft] = useState(name)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const editRef = useRef<HTMLButtonElement>(null)

  function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await renameProject({ projectId, name: draft })
      if (result.ok) {
        setCurrent(result.name)
        setEditing(false)
        setTimeout(() => editRef.current?.focus(), 0)
      } else {
        setError(ERRORS[result.error])
      }
    })
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="min-w-0 break-words font-display text-[30px] font-bold leading-9">{current}</h1>
        <button
          ref={editRef}
          type="button"
          aria-label="Rename project"
          onClick={() => {
            setDraft(current)
            setError(null)
            setEditing(true)
          }}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-input text-muted hover:bg-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Pencil size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="project-name">
          Project name
        </label>
        <input
          id="project-name"
          autoFocus
          value={draft}
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false)
          }}
          aria-describedby={error ? 'project-name-error' : undefined}
          aria-invalid={error ? true : undefined}
          className="h-11 min-w-0 flex-1 rounded-input border border-border bg-surface px-3 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        <Button type="submit" variant="primary" size="lg" disabled={pending} aria-label="Save name">
          {pending ? 'Saving...' : 'Save'}
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={() => setEditing(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p id="project-name-error" role="alert" className="text-[14px] text-danger">
          {error}
        </p>
      ) : null}
    </form>
  )
}
