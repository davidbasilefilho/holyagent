/** @jsxImportSource react */
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import { useIndicator } from "./indicator.ts"
import { Hint } from "./tooltip.tsx"

/** One choice of a {@link Segmented} control. */
export interface SegmentChoice {
  readonly value: string
  readonly label: string
  readonly icon?: ReactNode
  /** A count shown after the label, such as how many items a filter keeps. */
  readonly count?: number
}

/**
 * A short set of exclusive choices on one line, such as a filter or a width. The chosen segment's
 * fill slides to it. With `iconOnly` each segment shows its icon and names itself in a tooltip.
 */
export function Segmented({
  label,
  value,
  onValueChange,
  choices,
  iconOnly = false,
  stretch = false,
  className,
}: {
  readonly label: string
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly choices: ReadonlyArray<SegmentChoice>
  readonly iconOnly?: boolean
  /** Share the full width between the choices, for a control that spans its container. */
  readonly stretch?: boolean
  readonly className?: string
}) {
  const { ref: indicatorRef, style: indicatorStyle } = useIndicator(value, "[data-checked]")
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(String(next))}
      ref={indicatorRef}
      className={cn(
        "relative inline-flex w-fit max-w-full shrink-0 items-center rounded-lg bg-ink/6 p-0.5",
        stretch && "flex w-full",
        className,
      )}>
      <span
        aria-hidden
        style={indicatorStyle}
        className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 origin-left rounded-md bg-surface shadow-quiet transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]"
      />
      {choices.map((choice) => {
        const item = (
          <Radio.Root
            key={choice.value}
            value={choice.value}
            aria-label={iconOnly ? choice.label : undefined}
            className={cn(
              "press relative z-[1] inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[0.8125rem] font-semibold whitespace-nowrap text-ink-2 hover:text-ink active:bg-ink/5 data-[checked]:text-ink",
              iconOnly ? "w-9" : stretch ? "min-w-0 flex-1 px-1.5" : "px-3",
            )}>
            {choice.icon}
            <span className={iconOnly ? "sr-only" : undefined}>{choice.label}</span>
            <span className={cn("t-num text-ink-3", choice.count === undefined && "hidden")}>
              {choice.count}
            </span>
          </Radio.Root>
        )
        return iconOnly ? (
          <Hint key={choice.value} label={choice.label} side="bottom">
            {item}
          </Hint>
        ) : (
          item
        )
      })}
    </RadioGroup>
  )
}
