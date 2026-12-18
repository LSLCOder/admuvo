'use client'

import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { createProject, createUploadSignature } from '@/lib/projects/actions'
import { UPLOAD_MESSAGES, UPLOAD_RULES, checkUpload, nameFromFileName } from '@/lib/projects/rules'
import type { SignedUpload } from '@/lib/cloudinary/provider'
import { Button } from '@/components/ui/button'

type Phase = 'idle' | 'dragging' | 'checking' | 'uploading' | 'creating' | 'error'

const FORMAT_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const formatOf = (file: File) => FORMAT_BY_MIME[file.type] ?? file.type.split('/')[1] ?? ''

const CREATE_ERRORS = {
  unauthorized: 'Please sign in again to continue.',
  invalid_input: 'The upload could not be confirmed. Please try again.',
  not_found: 'The upload could not be confirmed. Please try again.',
  unavailable: 'The image service is busy. Please try again in a moment.',
  format: UPLOAD_MESSAGES.format,
  too_large: UPLOAD_MESSAGES.too_large,
  too_small: UPLOAD_MESSAGES.too_small,
} as const

/** POSTs exactly the signed fields to Cloudinary; resolves when the asset is stored. */
function uploadToCloudinary(file: File, s: SignedUpload, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    form.append('api_key', s.apiKey)
    form.append('timestamp', String(s.timestamp))
    form.append('signature', s.signature)
    form.append('public_id', s.publicId)
    form.append('asset_folder', s.assetFolder)
    form.append('allowed_formats', s.allowedFormats)
    form.append('transformation', s.transformation)
    form.append('overwrite', s.overwrite)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${s.cloudName}/image/upload`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let message = 'The upload failed. Please try again.'
      try {
        const m = (JSON.parse(xhr.responseText) as { error?: { message?: string } }).error?.message
        if (m) message = `The upload was rejected: ${m}`
      } catch {
        // keep the generic message
      }
      reject(new Error(message))
    }
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'))
    xhr.send(form)
  })
}

export function UploadDropZone() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // Set when the upload is stored but the server could not confirm it (image service busy): retry
  // createProject with the same id instead of uploading again.
  const [retry, setRetry] = useState<{ projectId: string; name: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // State updates are async: a ref blocks a second drop/pick that arrives before the re-render.
  const workingRef = useRef(false)

  const busy = phase === 'checking' || phase === 'uploading' || phase === 'creating'

  function fail(message: string) {
    setError(message)
    setPhase('error')
    if (inputRef.current) inputRef.current.value = '' // allow choosing the same file again
  }

  /** Runs the server re-check; on success the action redirects, so only failures come back. */
  async function confirm(input: { projectId: string; name: string }) {
    setPhase('creating')
    const result = await createProject(input)
    setRetry(result.error === 'unavailable' ? input : null)
    fail(CREATE_ERRORS[result.error])
  }

  async function handleFile(file: File) {
    setError(null)
    setRetry(null)
    setProgress(0)
    setPhase('checking')

    // Format and size first: cheap, and a non-image never reaches the decoder. The placeholder
    // dimensions pass the size rule, so only format/bytes can fail here.
    const minSide = UPLOAD_RULES.minShortSide
    const early = checkUpload({ format: formatOf(file), bytes: file.size, width: minSide, height: minSide })
    if (early) return fail(UPLOAD_MESSAGES[early])

    let width = 0
    let height = 0
    try {
      const bitmap = await createImageBitmap(file)
      width = bitmap.width
      height = bitmap.height
      bitmap.close()
    } catch {
      return fail(UPLOAD_MESSAGES.format) // not a decodable image
    }
    const rejection = checkUpload({ format: formatOf(file), bytes: file.size, width, height })
    if (rejection) return fail(UPLOAD_MESSAGES[rejection])

    try {
      const sig = await createUploadSignature()
      if (!sig.ok) {
        return fail(
          sig.error === 'upload_limit'
            ? 'Daily upload limit reached (20 per day). Try again tomorrow.'
            : 'Please sign in again to continue.',
        )
      }
      setPhase('uploading')
      await uploadToCloudinary(file, sig.upload, setProgress)
      await confirm({ projectId: sig.projectId, name: nameFromFileName(file.name) })
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    }
  }

  /** One job at a time: the ref guard holds until the job settles. */
  function run(job: () => Promise<void>) {
    if (workingRef.current) return
    workingRef.current = true
    void job().finally(() => {
      workingRef.current = false
    })
  }

  function pick(file: File | undefined) {
    if (!file || busy) return
    run(() => handleFile(file))
  }

  function tryAgain() {
    if (!retry) return
    const input = retry
    setError(null)
    run(() =>
      confirm(input).catch((e: unknown) => {
        fail(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
      }),
    )
  }

  const label =
    phase === 'checking'
      ? 'Checking your photo...'
      : phase === 'uploading'
        ? `Uploading... ${progress}%`
        : phase === 'creating'
          ? 'Creating your project...'
          : phase === 'dragging'
            ? 'Drop it here'
            : 'Drop a product photo or browse'

  return (
    <div className="flex flex-col gap-3">
      <label
        data-phase={phase}
        onDragOver={(e) => {
          e.preventDefault()
          if (!busy) setPhase('dragging')
        }}
        onDragLeave={() => {
          if (phase === 'dragging') setPhase('idle')
        }}
        onDrop={(e) => {
          e.preventDefault()
          if (phase === 'dragging') setPhase('idle')
          pick(e.dataTransfer.files[0])
        }}
        className={`flex min-h-64 cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed p-8 text-center transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${
          phase === 'dragging' ? 'border-ink bg-accent-soft' : phase === 'error' ? 'border-danger bg-stage' : 'border-border bg-stage hover:bg-border/40'
        } ${busy ? 'cursor-progress' : ''}`}
      >
        <ImagePlus size={32} strokeWidth={1.75} aria-hidden="true" className="text-muted" />
        <span className="text-[17px] font-semibold">{label}</span>
        <span className="text-[13px] text-muted">JPG, PNG, WebP · up to 10 MB · at least 512 px</span>
        {phase === 'uploading' ? (
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-border"
          >
            <div className="h-full bg-ink transition-[width] duration-150" style={{ width: `${progress}%` }} />
          </div>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose a product photo"
          disabled={busy}
          className="sr-only"
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>
      <div aria-live="polite" role="status" className="min-h-6 text-center text-[15px] font-medium text-danger">
        {error}
      </div>
      {retry && phase === 'error' ? (
        <div className="flex justify-center">
          <Button variant="secondary" size="lg" onClick={tryAgain}>
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  )
}
