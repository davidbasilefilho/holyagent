"use client"

/** Small building blocks the whole vision shares: icon buttons with tooltips, menus and marks. */

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCheck, IconDots } from "@tabler/icons-react"
import {
  createContext,
  useContext,
  type ComponentPropsWithoutRef,
  type ReactNode,
  type RefObject,
} from "react"

import { TAG_LABELS, type TaskTag } from "../../_tide/data"
import styles from "./broadsheet.module.css"
import overlays from "./overlays.module.css"

/** The vision's root element: popups render inside it so they inherit its fonts and colors. */
export const PortalContext = createContext<RefObject<HTMLElement | null> | null>(null)

export function usePortalContainer(): RefObject<HTMLElement | null> | null {
  return useContext(PortalContext)
}

interface IconButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
  /** The accessible name, also shown as the tooltip unless `tip` says more. */
  readonly label: string
  readonly tip?: string
  readonly icon: ReactNode
  readonly tone?: "plain" | "ink"
}

/** An icon-only button: always named, with a tooltip on hover and keyboard focus. */
export function IconButton({
  label,
  tip,
  icon,
  tone = "plain",
  className,
  ...rest
}: IconButtonProps) {
  const container = usePortalContainer()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <button
            type="button"
            aria-label={label}
            className={`${styles.iconButton} ${className ?? ""}`}
            data-tone={tone}
            {...rest}
          />
        }
      >
        {icon}
      </Tooltip.Trigger>
      <Tooltip.Portal container={container}>
        <Tooltip.Positioner sideOffset={6} className={overlays.positioner}>
          <Tooltip.Popup className={overlays.tooltip}>{tip ?? label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export interface MenuEntry {
  readonly label: string
  readonly icon: ReactNode
  readonly onSelect: () => void
  readonly danger?: boolean
}

/** The "more" button of a task: a Base UI menu behind an icon button with a tooltip. */
export function ActionMenu({
  label,
  entries,
  className,
}: {
  readonly label: string
  readonly entries: readonly MenuEntry[]
  readonly className?: string
}) {
  const container = usePortalContainer()
  return (
    <Menu.Root>
      <Tooltip.Root>
        <Tooltip.Trigger
          render={
            <Menu.Trigger
              className={`${styles.iconButton} ${className ?? ""}`}
              data-tone="plain"
              render={<button type="button" aria-label={label} />}
            >
              <IconDots aria-hidden="true" size={18} stroke={1.75} />
            </Menu.Trigger>
          }
        />
        <Tooltip.Portal container={container}>
          <Tooltip.Positioner sideOffset={6} className={overlays.positioner}>
            <Tooltip.Popup className={overlays.tooltip}>{label}</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Menu.Portal container={container}>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className={overlays.positioner}>
          <Menu.Popup className={overlays.menu}>
            {entries.map((entry) => (
              <Menu.Item
                key={entry.label}
                className={overlays.menuItem}
                data-danger={entry.danger ? "" : undefined}
                onClick={entry.onSelect}
              >
                {entry.icon}
                {entry.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** A square checkbox, set like the tick box of a printed form. */
export function TickBox({
  checked,
  onCheckedChange,
  label,
}: {
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
  readonly label: string
}) {
  return (
    <Checkbox.Root
      className={styles.tick}
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={label}
    >
      <Checkbox.Indicator className={styles.tickMark}>
        <IconCheck aria-hidden="true" size={14} stroke={2.5} />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

/**
 * A tag's mark: a small square filled with a print pattern, so a tag reads without color.
 * The tag's name always sits beside it.
 */
export function TagSwatch({ tag }: { readonly tag: TaskTag }) {
  return <span className={styles.swatch} data-tag={tag} aria-hidden="true" />
}

/** The tag's mark and its name, for meta lines. */
export function TagLabel({ tag }: { readonly tag: TaskTag }) {
  return (
    <span className={styles.tagLabel}>
      <TagSwatch tag={tag} />
      {TAG_LABELS[tag]}
    </span>
  )
}

/**
 * Large serif numerals set on a fixed grid, so a ticking readout never shifts its neighbors.
 * Screen readers get the plain text; the digits are decoration.
 */
export function Numerals({ text, className }: { readonly text: string; readonly className?: string }) {
  return (
    <span className={className}>
      <span className={styles.srOnly}>{text}</span>
      <span aria-hidden="true" className={styles.numerals}>
        {Array.from(text).map((char, index) => (
          // The readout's characters have no identity beyond their place.
          <span key={index} className={char >= "0" && char <= "9" ? styles.digit : styles.glyph}>
            {char === " " ? " " : char}
          </span>
        ))}
      </span>
    </span>
  )
}
