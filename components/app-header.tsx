import { Suspense } from 'react'
import Link from 'next/link'
import { OrganizationSwitcher, UserButton } from '@clerk/nextjs'
import { ButtonLink } from '@/components/ui/button'
import { CreditPill, CreditPillFallback } from '@/components/credit-pill'

export function Wordmark() {
  return (
    <Link href="/app" className="font-display text-xl font-bold text-ink">
      Admuvo
    </Link>
  )
}

export function HeaderSkeleton() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center px-4 md:px-6">
        <Wordmark />
      </div>
    </header>
  )
}

export function AppHeader() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 md:px-6">
        <Wordmark />
        <OrganizationSwitcher
          hidePersonal={false}
          afterSelectOrganizationUrl="/app"
          afterSelectPersonalUrl="/app"
        />
        <div className="flex-1" aria-hidden="true" />
        <Suspense fallback={<CreditPillFallback />}>
          <CreditPill />
        </Suspense>
        <ButtonLink href="/app/new" variant="primary">
          New project
        </ButtonLink>
        <UserButton />
      </div>
    </header>
  )
}
