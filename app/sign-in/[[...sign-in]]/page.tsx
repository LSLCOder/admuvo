import { Suspense } from 'react'
import { SignIn } from '@clerk/nextjs'

export default function SignInPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-bg px-4 py-12">
      <span className="font-display text-2xl font-bold">Admuvo</span>
      <Suspense fallback={null}>
        <SignIn fallbackRedirectUrl="/app" />
      </Suspense>
    </main>
  )
}
