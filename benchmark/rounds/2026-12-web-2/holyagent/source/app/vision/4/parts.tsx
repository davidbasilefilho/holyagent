"use client"

/** Small pieces Pebble's screens share: tag marks, icon buttons with tooltips, menus. */

import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconBolt,
  IconBook2,
  IconDots,
  IconInbox,
  IconLeaf,
  IconUsers,
  type Icon,
} from "@tabler/icons-react"
import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react"

import { TAG_LABELS, type TaskTag } from "../../_tide/data"
import { formatClock } from "../../_tide/time"

import ui from "./ui.module.css"

/** Each tag has a shape as well as a color, so color is never the only signal. */
export const TAG_ICONS: Readonly<Record<TaskTag, Icon>> = {
  deep: IconBolt,
  meeting: IconUsers,
  admin: IconInbox,
  personal: IconLeaf,
  learning: IconBook2,
}

export function TagIcon({ tag, size = 16 }: { readonly tag: TaskTag; readonly size?: number }) {
  const Glyph = TAG_ICONS[tag]
  return <Glyph size={size} stroke={2.5} aria-hidden="true" />
}

export function TagChip({ tag }: { readonly tag: TaskTag }) {
  return (
    <span className={ui.chip} data-tag={tag}>
      <TagIcon tag={tag} />
      {TAG_LABELS[tag]}
    </span>
  )
}

/** "09:30–10:15" for a start minute and a length. */
export function formatRange(start: number, durationMin: number): string {
  return `${formatClock(start)}–${formatClock(start + durationMin)}`
}

/** The element popups render into, so they sit inside the vision and share its tokens. */
export const PortalContext = createContext<HTMLElement | null>(null)

export function usePortalContainer(): HTMLElement | null {
  return useContext(PortalContext)
}

/** True while the media query matches; false on the server. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", listener)
      return () => list.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

type IconButtonProps = Omit<ComponentPropsWithoutRef<"button">, "aria-label" | "type"> & {
  /** The accessible name, also shown as the tooltip. */
  readonly label: string
  readonly children: ReactNode
}

/** An icon-only button: named for screen readers, with a tooltip on hover and focus. */
export function IconButton({ label, children, ...props }: IconButtonProps) {
  const container = usePortalContainer()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger type="button" aria-label={label} {...props}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal container={container}>
        <Tooltip.Positioner sideOffset={8} className={ui.tooltipPositioner}>
          <Tooltip.Popup className={ui.tooltip}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export interface MenuAction {
  readonly id: string
  readonly label: string
  readonly icon: Icon
  readonly onSelect: () => void
  readonly danger?: boolean
}

/** A round "more" button that opens a menu of actions. */
export function ActionMenu({
  label,
  actions,
  className,
}: {
  readonly label: string
  readonly actions: readonly MenuAction[]
  readonly className: string
}) {
  const container = usePortalContainer()
  return (
    <Menu.Root>
      <Menu.Trigger className={className} aria-label={label}>
        <IconDots size={20} stroke={2.5} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal container={container}>
        <Menu.Positioner sideOffset={8} align="end" className={ui.menuPositioner}>
          <Menu.Popup className={ui.menuPopup} finalFocus={false}>
            {actions.map((action) => (
              <Menu.Item
                key={action.id}
                className={`${ui.menuItem} ${action.danger === true ? ui.menuItemDanger : ""}`}
                onClick={action.onSelect}
              >
                <action.icon size={20} stroke={2.5} aria-hidden="true" />
                {action.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
