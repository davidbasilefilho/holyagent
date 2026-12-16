/** @jsxImportSource react */
import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible"
import { IconChevronDown } from "@tabler/icons-react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/**
 * A heading that opens a panel in place. The panel's height animates between closed and its full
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
      <BaseCollapsible.Trigger className="group inline-flex min-h-11 w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
        <IconChevronDown
          aria-hidden
          size={16}
          className="transition-transform duration-150 group-data-[panel-open]:rotate-180"
        />
        {label}
      </BaseCollapsible.Trigger>
      <BaseCollapsible.Panel className="collapsible-panel">{children}</BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  )
}
