import { DAY_MINUTES } from "../../../lib/tide/data"
import {
  DAY_BAND,
  WAKE_END,
  WAKE_START,
  angleOf,
  bandAt,
  polar,
  ringEdge,
  sectorPath,
} from "./geometry"
import styles from "./dial.module.css"

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const LABEL_RADIUS = DAY_BAND.outer + 36

function hourClass(hour: number, presentHour: number | null): string {
  const night = hour * 60 < WAKE_START || hour * 60 > WAKE_END
  const classes = [styles.hour]
  if (hour % 3 === 0) classes.push(styles.hourMajor)
  else if (night) classes.push(styles.hourHidden)
  else classes.push(styles.hourMinor)
  if (night) classes.push(styles.hourNight)
  if (hour === presentHour) classes.push(styles.hourPresent)
  return classes.join(" ")
}

/** The still parts of the face: disc, the ring with its recessed night, ticks and hour figures. */
export function Face({ presentHour }: { readonly presentHour: number | null }) {
  const nightStart = angleOf(WAKE_END)
  const nightEnd = angleOf(DAY_MINUTES) + (angleOf(WAKE_START) - angleOf(0))
  return (
    <g aria-hidden="true">
      <circle className={styles.disc} r={496} />
      <path className={styles.track} d={sectorPath(angleOf(0), angleOf(DAY_MINUTES))} />
      <path className={styles.recess} d={sectorPath(nightStart, nightEnd)} />
      <path className={styles.edge} d={ringEdge("outer")} />
      <path className={styles.edge} d={ringEdge("inner")} />
      {HOURS.map((hour) => {
        const angle = angleOf(hour * 60)
        const band = bandAt(angle)
        const [x1, y1] = polar(band.outer + 7, angle)
        const [x2, y2] = polar(band.outer + (hour % 3 === 0 ? 17 : 13), angle)
        const [lx, ly] = polar(LABEL_RADIUS, angle)
        return (
          <g key={hour}>
            <line className={styles.tick} x1={x1} y1={y1} x2={x2} y2={y2} />
            <text className={hourClass(hour, presentHour)} x={lx} y={ly} dy="0.36em">
              {hour}
            </text>
          </g>
        )
      })}
    </g>
  )
}
