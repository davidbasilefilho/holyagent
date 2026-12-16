/** @jsxImportSource react */
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconStar, IconStarFilled } from "@tabler/icons-react"

import { cn } from "../../lib/cn.ts"
import { MAX_STARS } from "../../shared/evaluation.ts"
import { MAX_SCORE } from "../../shared/rubric.ts"

const STEPS = [0, 1, 2, 3, 4, 5] as const

/**
 * The score of one criterion as up to five stars. A star is a fifth of the 0 to 1000 scale, so the
 * value stored for three stars is 600. "0" is a choice of its own because 0 is a real score: the
 * criterion's function is absent.
 */
export function Stars({
  value,
  onValueChange,
  disabled,
  label,
}: {
  /** The stars given, or `null` when the criterion is not scored yet. */
  readonly value: number | null
  readonly onValueChange: (stars: number) => void
  readonly disabled: boolean
  readonly label: string
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value === null ? null : String(value)}
      disabled={disabled}
      onValueChange={(next) => onValueChange(Number(next))}
      className="flex flex-wrap items-center gap-1">
      {STEPS.map((step) => {
        const filled = value !== null && step > 0 && step <= value
        return (
          <Radio.Root
            key={step}
            value={String(step)}
            aria-label={`${step} ${step === 1 ? "star" : "stars"}, ${(step * MAX_SCORE) / MAX_STARS} of ${MAX_SCORE}`}
            className={cn(
              "inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border border-transparent text-ink-2 transition-colors duration-150 hover:bg-surface-2 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
              step === 0 &&
                "border-line text-sm font-semibold data-[checked]:border-ink data-[checked]:text-ink",
            )}>
            {step === 0 ? (
              "0"
            ) : filled ? (
              <IconStarFilled aria-hidden size={26} className="text-accent" />
            ) : (
              <IconStar aria-hidden size={26} />
            )}
          </Radio.Root>
        )
      })}
    </RadioGroup>
  )
}
