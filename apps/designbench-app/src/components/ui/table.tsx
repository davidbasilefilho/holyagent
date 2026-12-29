/** @jsxImportSource react */
import type { MouseEvent, ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/**
 * The one table of the site. Every table, from the rounds to the criteria and the gates, is drawn
 * by this component: one header style, one row rhythm, and rows that answer the pointer. On a phone
 * each row reflows into a card: the cell marked `lead` takes the first line and the others wrap
 * onto the next, each led by its `label`, so no table is wider than the screen. The scroller is
 * positioned, so nothing inside it (a visually hidden label included) widens the page.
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
        "relative overflow-x-auto rounded-xl border border-line bg-surface shadow-quiet",
        className,
      )}>
      <table className="w-full border-collapse text-left t-body max-sm:block max-sm:[&>tbody]:block max-sm:[&>thead]:sr-only">
        {children}
      </table>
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
 * opens something) also shows focus and a pressed state like any control. Put a link with
 * {@link STRETCH} and `data-stretch` in it to make the whole row its target.
 */
export function Tr({
  children,
  interactive = false,
  selected = false,
  onContextMenu,
  className,
}: {
  readonly children: ReactNode
  readonly interactive?: boolean
  readonly selected?: boolean
  readonly onContextMenu?: ((event: MouseEvent<HTMLElement>) => void) | undefined
  readonly className?: string
}) {
  return (
    <tr
      aria-selected={interactive ? selected : undefined}
      onContextMenu={onContextMenu}
      className={cn(
        "border-b border-line transition-colors duration-[var(--dur-1)] last:border-b-0 hover:bg-surface-2/70",
        "max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-5 max-sm:gap-y-2 max-sm:px-4 max-sm:py-3.5",
        interactive &&
          "press relative cursor-pointer hover:bg-surface-2 focus-within:bg-surface-2 active:bg-surface-3/60 has-[[data-stretch]:focus-visible]:outline-2 has-[[data-stretch]:focus-visible]:-outline-offset-2 has-[[data-stretch]:focus-visible]:outline-accent",
        selected && "bg-accent/6 hover:bg-accent/10",
        className,
      )}>
      {children}
    </tr>
  )
}

/**
 * One body cell. In a phone's card, `lead` puts the cell on a line of its own at the top, and
 * `label` (the column's name) leads the cell's value, since the header row is not shown there.
 */
export function Td({
  children,
  className,
  align = "start",
  colSpan,
  lead = false,
  label,
}: {
  readonly children?: ReactNode
  readonly className?: string
  readonly align?: "start" | "end" | "center"
  readonly colSpan?: number
  readonly lead?: boolean
  readonly label?: string
}) {
  return (
    <td
      colSpan={colSpan}
      data-label={label}
      className={cn(
        "px-4 py-3.5 align-middle first:pl-5 last:pr-5",
        "max-sm:min-w-0 max-sm:p-0 max-sm:first:pl-0 max-sm:last:pr-0",
        lead ? "max-sm:basis-full" : "max-sm:text-left",
        label !== undefined &&
          "max-sm:before:mb-0.5 max-sm:before:block max-sm:before:t-label max-sm:before:font-normal max-sm:before:text-ink-3 max-sm:before:content-[attr(data-label)]",
        align === "end" && "text-right",
        align === "center" && "text-center",
        className,
      )}>
      {children}
    </td>
  )
}

/**
 * The class a row's main link takes so that the whole row is its target, over anything a cell
 * draws; a control of its own in the row sits in a later cell with `z-[1]`.
 */
export const STRETCH =
  "outline-none after:absolute after:inset-0 after:z-[1] after:content-[''] focus-visible:outline-none"
