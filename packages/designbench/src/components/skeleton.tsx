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
    <div
      role="status"
      aria-label="Loading the benchmark"
      className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Block className="h-8 w-48" />
      <Block className="mt-3 h-5 w-full max-w-lg" />
      <div className="mt-8 flex flex-col gap-3">
        <Block className="h-14" />
        <Block className="h-14" />
        <Block className="h-14" />
      </div>
    </div>
  )
}
