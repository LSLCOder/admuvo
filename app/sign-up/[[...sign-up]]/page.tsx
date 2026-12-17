import { Suspense } from 'react'
import { SignUp } from '@clerk/nextjs'

export default function SignUpPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-bg px-4 py-12">
      <span className="font-display text-2xl font-bold">AdMuse</span>
      <Suspense fallback={null}>
        <SignUp fallbackRedirectUrl="/app" />
      </Suspense>
    </main>
  )
}
