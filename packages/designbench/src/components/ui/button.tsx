/** @jsxImportSource react */
import { Button as BaseButton } from "@base-ui/react/button"
import type { ComponentProps } from "react"

import { cn } from "../../lib/cn.ts"

/** The looks a button has: one filled action per view, outlined for the rest, plain for chrome. */
export type ButtonVariant = "solid" | "outline" | "ghost"

/** The props of {@link Button}. */
export interface ButtonProps extends ComponentProps<typeof BaseButton> {
  readonly variant?: ButtonVariant
  readonly size?: "sm" | "md" | "icon"
}

const VARIANTS: Record<ButtonVariant, string> = {
  solid: "bg-accent text-accent-ink border-transparent hover:brightness-110",
  outline: "border-line bg-surface text-ink hover:bg-surface-2",
  ghost: "border-transparent bg-transparent text-ink hover:bg-surface-2",
}

const SIZES = {
  sm: "h-9 gap-1.5 px-3 text-sm",
  md: "h-11 gap-2 px-4 text-sm",
  icon: "size-11 justify-center",
} as const

/** A button with the site's looks; it is a real button, so Enter and Space work. */
export function Button({ variant = "outline", size = "md", className, ...props }: ButtonProps) {
  return (
    <BaseButton
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center rounded-lg border font-medium transition-[background-color,filter,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  )
}
