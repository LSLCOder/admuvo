import { Suspense } from 'react'
import { auth } from '@clerk/nextjs/server'
import { AppHeader, HeaderSkeleton } from '@/components/app-header'

async function ProtectedHeader() {
  await auth.protect()
  return <AppHeader />
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense fallback={<HeaderSkeleton />}>
        <ProtectedHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 md:px-6">{children}</main>
    </div>
  )
}
