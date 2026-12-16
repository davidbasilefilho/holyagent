/** @jsxImportSource react */
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"

import { cn } from "../../lib/cn.ts"

/** A short set of exclusive choices on one line, such as the width of a capture. */
export function Segmented({
  label,
  value,
  onValueChange,
  choices,
  className,
}: {
  readonly label: string
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly choices: ReadonlyArray<{ readonly value: string; readonly label: string }>
  readonly className?: string
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(String(next))}
      className={cn(
        "inline-flex w-fit max-w-full rounded-lg border border-line bg-surface p-1",
        className,
      )}>
      {choices.map((choice) => (
        <Radio.Root
          key={choice.value}
          value={choice.value}
          className="inline-flex h-9 min-w-11 cursor-pointer items-center justify-center rounded-md px-3 text-sm font-medium text-ink-2 hover:text-ink data-[checked]:bg-ink data-[checked]:text-bg">
          {choice.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  )
}
