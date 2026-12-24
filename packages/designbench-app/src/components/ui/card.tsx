/** @jsxImportSource react */
import { IconAlertTriangle, IconInfoCircle } from "@tabler/icons-react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/** The one panel of the site: a surface with a hairline and a quiet shadow. */
export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  readonly children: ReactNode
  readonly className?: string
  readonly as?: "div" | "section" | "article" | "li"
}) {
  return (
    <Tag className={cn("rounded-xl border border-line bg-surface shadow-quiet", className)}>
      {children}
    </Tag>
  )
}

/**
 * A message that sits in the flow: an error or alert on a translucent fill of its semantic color,
 * or a neutral note. The color is never the only signal; the icon and the words carry it.
 */
export function Callout({
  tone,
  title,
  children,
  className,
}: {
  readonly tone: "error" | "note"
  readonly title: string
  readonly children?: ReactNode
  readonly className?: string
}) {
  const Icon = tone === "error" ? IconAlertTriangle : IconInfoCircle
  return (
    <div
      role={tone === "error" ? "alert" : "note"}
      className={cn(
        "flex items-start gap-3 rounded-xl px-4 py-3 t-body",
        tone === "error"
          ? "bg-fail/10 text-ink ring-1 ring-fail/20 ring-inset"
          : "bg-ink/5 text-ink ring-1 ring-ink/8 ring-inset",
        className,
      )}>
      <Icon
        aria-hidden
        size={20}
        className={cn("mt-0.5 shrink-0", tone === "error" ? "text-fail" : "text-ink-2")}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="font-semibold">{title}</p>
        <div className="text-ink-2">{children}</div>
      </div>
    </div>
  )
}
