import type { ReactNode } from "react"

import styles from "./bits.module.css"

/** Class names joined, without the ones that do not apply. */
export const cx = (...names: ReadonlyArray<string | false | undefined>) =>
  names.filter(Boolean).join(" ")

/** Text for a screen reader only. */
export function Hidden({ children }: { readonly children: string }) {
  return <span className={styles.hidden}>{children}</span>
}

/** Controls that belong together, named for a screen reader. */
export function Group({
  label,
  className,
  children,
}: {
  readonly label: string
  readonly className?: string | undefined
  readonly children: ReactNode
}) {
  return (
    <fieldset aria-label={label} className={cx(styles.group, className)}>
      {children}
    </fieldset>
  )
}

/**
 * Digits that each take the same width, for a typeface without tabular numerals, so a running
 * timer does not shiver. A screen reader reads the value whole.
 */
export function Digits({ value }: { readonly value: string }) {
  return (
    <>
      <span aria-hidden="true" className={styles.digits}>
        {value.split("").map((digit, index) => (
          // The place of a digit is its identity here.
          // oxlint-disable-next-line react/no-array-index-key
          <span key={index} className={digit === ":" ? styles.colon : styles.digit}>
            {digit}
          </span>
        ))}
      </span>
      <Hidden>{value}</Hidden>
    </>
  )
}
