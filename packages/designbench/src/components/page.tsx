/** @jsxImportSource react */
import type { ReactNode } from "react"

import { cn } from "../lib/cn.ts"

/** The column every reading page sits in: one width and one gutter for the whole site. */
export function Page({
  children,
  className,
}: {
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <div className={cn("mx-auto w-full max-w-[76rem] px-4 pt-8 pb-24 sm:px-8 sm:pt-12", className)}>
      {children}
    </div>
  )
}

/**
 * The head of a page: its title and at most one short line under it, with the page's actions on the
 * same top line at the right.
 */
export function PageHead({
  title,
  lead,
  actions,
  eyebrow,
}: {
  readonly title: ReactNode
  readonly lead?: ReactNode
  readonly actions?: ReactNode
  readonly eyebrow?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
      <div className="flex min-w-0 flex-col gap-2">
        <div className={cn(eyebrow === undefined && "hidden")}>{eyebrow}</div>
        <h1 className="t-title">{title}</h1>
        <p className={cn("max-w-[60ch] t-body text-ink-2", lead === undefined && "hidden")}>
          {lead}
        </p>
      </div>
      <div
        className={cn(
          "flex shrink-0 flex-wrap items-center gap-2",
          actions === undefined && "hidden",
        )}>
        {actions}
      </div>
    </header>
  )
}

/** A section of a page: a heading in the section role and its content, spaced from the next. */
export function Section({
  title,
  aside,
  children,
  id,
  className,
}: {
  readonly title: ReactNode
  readonly aside?: ReactNode
  readonly children: ReactNode
  readonly id: string
  readonly className?: string
}) {
  return (
    <section aria-labelledby={id} className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 id={id} className="t-section">
          {title}
        </h2>
        <div className={cn("flex flex-wrap items-center gap-2", aside === undefined && "hidden")}>
          {aside}
        </div>
      </div>
      {children}
    </section>
  )
}
