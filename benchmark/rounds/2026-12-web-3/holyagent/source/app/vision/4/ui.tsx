"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCheck } from "@tabler/icons-react"
import type { ComponentPropsWithoutRef, ReactNode } from "react"

import type { Category } from "../../tide/data"

import styles from "./ui.module.css"

/** Joins class names, skipping the empty ones. */
export function cx(...parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ")
}

/** The class that carries tokens, type and focus rings; give it to the root and to every portal. */
export const THEME = styles.theme

/** One punched hole shape per category, so a category never depends on color. */
export function Glyph({
  category,
  size = 12,
}: {
  readonly category: Category
  readonly size?: number
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      style={{ flex: "none" }}
    >
      {category === "deep" && <rect x="1" y="1" width="10" height="10" />}
      {category === "admin" && <circle cx="6" cy="6" r="5" />}
      {category === "meeting" && <path d="M6 0.5 11.5 6 6 11.5 0.5 6z" />}
      {category === "personal" && <path d="M6 1 11.5 11H0.5z" />}
      {category === "health" && <path d="M4 0.5h4v3.5h3.5v4H8v3.5H4V8H0.5V4H4z" />}
    </svg>
  )
}

interface IconButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
  /** The accessible name, also shown as the tooltip. */
  readonly label: string
  readonly children: ReactNode
  readonly bordered?: boolean
  readonly compact?: boolean
}

/** An icon-only button with an accessible name and a tooltip on hover and focus. */
export function IconButton({
  label,
  children,
  bordered,
  compact,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <button
            type={type}
            aria-label={label}
            className={cx(
              styles.iconButton,
              bordered && styles.bordered,
              compact && styles.compact,
              className,
            )}
            {...rest}
          />
        }
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className={cx(THEME, styles.tip)}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

interface CheckProps {
  readonly id?: string
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
  /** The accessible name. */
  readonly label: string
}

/** A real check box (Base UI) drawn as a square that fills with ink. */
export function Check({ id, checked, onCheckedChange, label }: CheckProps) {
  return (
    <Checkbox.Root
      id={id}
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(next)}
      aria-label={label}
      className={styles.check}
    >
      <Checkbox.Indicator className={styles.checkMark}>
        <IconCheck size={18} stroke={3.5} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}
