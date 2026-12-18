import Link from 'next/link'
import { ButtonLink } from '@/components/ui/button'

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between px-4 py-4">
        <span className="font-display text-xl font-bold">Admuvo</span>
        <nav className="flex items-center gap-3">
          <Link href="/sign-in" className="text-[15px] font-medium text-muted hover:text-ink">
            Sign in
          </Link>
          <ButtonLink href="/sign-up" variant="accent">
            Start free
          </ButtonLink>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col items-start justify-center gap-6 px-4 py-16">
        <h1 className="max-w-3xl font-display text-4xl font-bold leading-10 md:text-5xl md:leading-[52px]">
          Turn one product photo into ads people stop for.
        </h1>
        <ButtonLink href="/sign-up" variant="accent" size="lg">
          Start free
        </ButtonLink>
      </main>
    </div>
  )
}
