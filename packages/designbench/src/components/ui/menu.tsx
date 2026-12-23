/** @jsxImportSource react */
import { Menu as BaseMenu } from "@base-ui/react/menu"
import type { ReactElement, ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import type { Anchor } from "./popover.tsx"

/** One action of a {@link Menu}: something it does, or a page it opens as a real link. */
export type MenuAction = {
  readonly label: string
  readonly icon?: ReactNode
} & (
  | { readonly onSelect: () => void; readonly disabled?: boolean }
  | {
      /** The link the item renders, without children, such as `<OriginLink to="/rounds" />`. */
      readonly link: ReactElement
    }
)

const ITEM =
  "press flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[0.875rem] text-ink outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45 data-[highlighted]:bg-ink/6 active:bg-ink/10"

/**
 * A short list of actions that opens from its trigger and folds back into it. With `open` and an
 * `anchor` and no trigger it is a context menu at a point, such as over a text selection.
 */
export function Menu({
  trigger,
  anchor,
  open,
  onOpenChange,
  label,
  actions,
  side = "bottom",
  align = "start",
}: {
  readonly trigger?: ReactElement
  readonly anchor?: Anchor
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly label: string
  readonly actions: ReadonlyArray<MenuAction>
  readonly side?: "top" | "bottom" | "left" | "right"
  readonly align?: "start" | "center" | "end"
}) {
  return (
    <BaseMenu.Root
      modal={false}
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined
        ? {}
        : { onOpenChange: (next: boolean) => onOpenChange(next) })}>
      <BaseMenu.Trigger
        render={trigger ?? <span aria-hidden className="sr-only" />}
        nativeButton={trigger !== undefined}
      />
      <BaseMenu.Portal>
        <BaseMenu.Positioner
          sideOffset={6}
          collisionPadding={12}
          side={side}
          align={align}
          {...(anchor === undefined ? {} : { anchor })}
          className="z-[75]">
          <BaseMenu.Popup
            aria-label={label}
            className={cn(
              "popup min-w-48 rounded-xl border border-line bg-surface p-1 shadow-panel outline-none",
            )}>
            {actions.map((action) => {
              const content = (
                <>
                  <span aria-hidden className="text-ink-2">
                    {action.icon}
                  </span>
                  {action.label}
                </>
              )
              return "link" in action ? (
                <BaseMenu.LinkItem
                  key={action.label}
                  closeOnClick
                  render={action.link}
                  className={ITEM}>
                  {content}
                </BaseMenu.LinkItem>
              ) : (
                <BaseMenu.Item
                  key={action.label}
                  disabled={action.disabled ?? false}
                  onClick={action.onSelect}
                  className={ITEM}>
                  {content}
                </BaseMenu.Item>
              )
            })}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}
