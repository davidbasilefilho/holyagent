/** @jsxImportSource react */
import { cn } from "../lib/cn.ts"

/** A placeholder block that holds the space of content that is still on its way. */
export function Block({ className }: { readonly className?: string }) {
  return <div aria-hidden className={cn("shimmer rounded-lg", className)} />
}

/**
 * What the first visit shows while the rows are fetched for the first time; later visits never see
 * it.
 */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading the benchmark">
      <div className="h-14 border-b border-line bg-surface" />
      <div className="mx-auto w-full max-w-[76rem] px-4 pt-12 sm:px-8">
        <Block className="h-14 w-72" />
        <Block className="mt-4 h-5 w-full max-w-lg" />
        <div className="mt-12 grid gap-4 md:grid-cols-2">
          <Block className="h-64" />
          <Block className="h-64" />
        </div>
      </div>
    </div>
  )
}
