/** @jsxImportSource react */
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/**
 * The one table of the site. Every table, from the rounds to the criteria and the gates, is drawn
 * by this component: one header style, one row rhythm, and rows that answer the pointer.
 */
export function Table({
  label,
  children,
  className,
}: {
  readonly label: string
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "overflow-x-auto rounded-xl border border-line bg-surface shadow-quiet",
        className,
      )}>
      <table className="w-full border-collapse text-left t-body">{children}</table>
    </div>
  )
}

/** The header row of a {@link Table}. */
export function TableHead({ children }: { readonly children: ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-line">{children}</tr>
    </thead>
  )
}

/** One header cell, in the label style. */
export function Th({
  children,
  className,
  align = "start",
  sort,
}: {
  readonly children?: ReactNode
  readonly className?: string
  readonly align?: "start" | "end" | "center"
  readonly sort?: "ascending" | "descending" | "none"
}) {
  return (
    <th
      scope="col"
      aria-sort={sort}
      className={cn(
        "h-11 px-4 align-middle t-label whitespace-nowrap first:pl-5 last:pr-5",
        align === "end" && "text-right",
        align === "center" && "text-center",
        className,
      )}>
      {children}
    </th>
  )
}

/**
 * One body row. Every row answers the pointer with a quiet hover; an interactive row (one that
 * opens or selects something) also shows focus and a pressed state like any control. Put a link
 * with {@link STRETCH} and `data-stretch` in it to make the whole row the target.
 */
export function Tr({
  children,
  interactive = false,
  selected = false,
  className,
}: {
  readonly children: ReactNode
  readonly interactive?: boolean
  readonly selected?: boolean
  readonly className?: string
}) {
  return (
    <tr
      aria-selected={interactive ? selected : undefined}
      className={cn(
        "border-b border-line transition-colors duration-[var(--dur-1)] last:border-b-0 hover:bg-surface-2/70",
        interactive &&
          "press relative cursor-pointer hover:bg-surface-2 focus-within:bg-surface-2 active:bg-surface-3 has-[a[data-stretch]:focus-visible]:outline-2 has-[a[data-stretch]:focus-visible]:-outline-offset-2 has-[a[data-stretch]:focus-visible]:outline-accent",
        selected && "bg-accent/6 hover:bg-accent/10",
        className,
      )}>
      {children}
    </tr>
  )
}

/** One body cell. */
export function Td({
  children,
  className,
  align = "start",
  colSpan,
}: {
  readonly children?: ReactNode
  readonly className?: string
  readonly align?: "start" | "end" | "center"
  readonly colSpan?: number
}) {
  return (
    <td
      colSpan={colSpan}
      className={cn(
        "px-4 py-3.5 align-middle first:pl-5 last:pr-5",
        align === "end" && "text-right",
        align === "center" && "text-center",
        className,
      )}>
      {children}
    </td>
  )
}

/** The class a row's main link takes so that the whole row is its target. */
export const STRETCH =
  "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
