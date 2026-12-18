import { Suspense } from 'react'
import { auth } from '@clerk/nextjs/server'
import { UploadDropZone } from '@/components/upload-drop-zone'

async function Gate({ children }: { children: React.ReactNode }) {
  await auth.protect()
  return children
}

export default function NewProjectPage() {
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-6">
      <h1 className="font-display text-[30px] font-bold leading-9">New project</h1>
      <Suspense fallback={<div className="h-64 rounded-card bg-stage" role="status" aria-label="Loading" />}>
        <Gate>
          <UploadDropZone />
        </Gate>
      </Suspense>
    </div>
  )
}
