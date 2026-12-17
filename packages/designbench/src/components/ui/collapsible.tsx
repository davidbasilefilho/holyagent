/** @jsxImportSource react */
import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible"
import { IconChevronDown } from "@tabler/icons-react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/**
 * A line that opens a panel in place. The panel's height animates between closed and its full
 * height, and its content is laid out at the final width, so no line of text reflows as it opens.
 */
export function Collapsible({
  label,
  children,
  className,
}: {
  readonly label: string
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <BaseCollapsible.Root className={cn("flex flex-col", className)}>
      <BaseCollapsible.Trigger className="group press -mx-1.5 inline-flex h-8 w-fit cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[0.8125rem] font-semibold text-ink-2 hover:bg-ink/6 hover:text-ink active:bg-ink/10">
        <IconChevronDown
          aria-hidden
          size={16}
          className="transition-transform duration-[var(--dur-2)] group-data-[panel-open]:rotate-180"
        />
        {label}
      </BaseCollapsible.Trigger>
      <BaseCollapsible.Panel className="collapsible-panel">{children}</BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  )
}
