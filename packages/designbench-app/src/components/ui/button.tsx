/** @jsxImportSource react */
import { Button as BaseButton } from "@base-ui/react/button"
import type { ComponentProps } from "react"

import { cn } from "../../lib/cn.ts"

/** The looks a control has: one solid primary action per view, quiet for the rest, plain for chrome. */
export type ButtonVariant = "primary" | "quiet" | "ghost"

/** The sizes a control has: a compact one for toolbars, the default, and square icon buttons. */
export type ButtonSize = "sm" | "md" | "icon" | "icon-sm"

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  primary: "border-transparent bg-ink text-bg hover:bg-ink/85 active:bg-ink/75 disabled:bg-ink/40",
  quiet:
    "border-line bg-surface text-ink shadow-quiet hover:border-line-strong hover:bg-surface-2 active:bg-surface-3",
  ghost:
    "border-transparent bg-transparent text-ink-2 hover:bg-ink/6 hover:text-ink active:bg-ink/10",
}

const SIZES: Readonly<Record<ButtonSize, string>> = {
  sm: "h-8 gap-1.5 px-2.5 text-[0.8125rem]",
  md: "h-10 gap-2 px-3.5 text-[0.875rem]",
  icon: "size-10 justify-center",
  "icon-sm": "size-8 justify-center",
}

/**
 * The class of a control with the site's looks, for an element that is not a {@link Button} (a
 * router link that looks like one). Hover, focus-visible and pressed states are part of it.
 */
export const buttonClass = (variant: ButtonVariant = "quiet", size: ButtonSize = "md"): string =>
  cn(
    "press inline-flex shrink-0 cursor-pointer items-center rounded-lg border font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
  )

/** The props of {@link Button}. */
export interface ButtonProps extends ComponentProps<typeof BaseButton> {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
}

/** The one button of the site; it is a real button, so Enter and Space work. */
export function Button({ variant = "quiet", size = "md", className, ...props }: ButtonProps) {
  return <BaseButton className={cn(buttonClass(variant, size), className)} {...props} />
}
