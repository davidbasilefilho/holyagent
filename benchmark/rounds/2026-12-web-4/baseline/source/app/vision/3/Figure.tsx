import { durationLong } from "../../../lib/tide/format"
import styles from "./dial.module.css"

/** A span of minutes as fine figures with small units: 6h 15m, or 45m. */
export function Figure({ minutes, className }: { readonly minutes: number; readonly className?: string }) {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const mins = whole % 60
  return (
    <span className={className ? `${styles.figure} ${className}` : styles.figure}>
      <span aria-hidden="true">
        {hours > 0 ? (
          <>
            {hours}
            <span className={styles.unit}>h</span>
            {mins > 0 ? " " : null}
          </>
        ) : null}
        {mins > 0 || hours === 0 ? (
          <>
            {String(mins).padStart(hours > 0 ? 2 : 1, "0")}
            <span className={styles.unit}>m</span>
          </>
        ) : null}
      </span>
      <span className="sr-only">{durationLong(whole)}</span>
    </span>
  )
}
