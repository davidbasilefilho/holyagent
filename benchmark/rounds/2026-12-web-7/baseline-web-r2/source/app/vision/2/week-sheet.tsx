import { Dialog } from "@base-ui/react/dialog"
import { IconCheck, IconX } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import { duration } from "../../tide/time"
import { reviewOf } from "../../tide/week"

import styles from "./river.module.css"

const WIDTH = 700
const HEIGHT = 200
const FLOOR = 190

interface Point {
  readonly x: number
  readonly y: number
}

/** A smooth line through the points: each piece leaves and arrives level, like a swell. */
const swell = (points: ReadonlyArray<Point>) =>
  points
    .map((point, index) => {
      const before = points[index - 1]
      if (!before) return `M${point.x} ${point.y}`
      const middle = (before.x + point.x) / 2
      return `C${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
    })
    .join("")

/** The weekly review: a sheet over the page with the week's focus as one swell. */
export function WeekSheet({
  open,
  onOpenChange,
  today,
  theme,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly today: string
  readonly theme: string
}) {
  const review = reviewOf(today)
  const [chosen, setChosen] = useState(() =>
    review.days.findIndex((day) => day.date.weekday === review.best.date.weekday),
  )
  const top = Math.max(...review.days.map((day) => day.planned))
  const yOf = (minutes: number) => FLOOR - (minutes / top) * 160
  const column = WIDTH / 7
  const points = review.days.map((day, index) => ({
    x: column * (index + 0.5),
    y: yOf(day.focused),
  }))
  const line = [{ x: 0, y: points[0]?.y ?? 0 }, ...points, { x: WIDTH, y: points.at(-1)?.y ?? 0 }]
  const day = review.days[chosen]
  const point = points[chosen]
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Popup className={styles["sheet"]}>
          <div className={styles["sheetHead"]}>
            <Dialog.Title className={styles["sheetTitle"]}>The past week</Dialog.Title>
            <Dialog.Close className={styles["soft"]}>
              <IconX size={18} aria-hidden="true" /> Close
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles["sheetLead"]}>
            {duration(review.focused)} of focus out of {duration(review.planned)} planned, and{" "}
            {review.done} of {review.tasks} tasks done. The water stood highest on{" "}
            {review.best.date.weekday}.
          </Dialog.Description>

          <div className={styles["swell"]}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              <path className={styles["swellArea"]} d={`${swell(line)}V${HEIGHT}H0Z`} />
              <path className={styles["swellLine"]} d={swell(line)} />
            </svg>
            {review.days.map((item) => (
              <span
                key={item.date.weekday}
                className={styles["planMark"]}
                aria-hidden="true"
                style={
                  {
                    "--at": `${((review.days.indexOf(item) + 0.5) / 7) * 100}%`,
                    top: `${(yOf(item.planned) / HEIGHT) * 100}%`,
                  } as CSSProperties
                }
              />
            ))}
            {point ? (
              <span
                className={styles["buoy"]}
                aria-hidden="true"
                style={{
                  left: `${(point.x / WIDTH) * 100}%`,
                  top: `${(point.y / HEIGHT) * 100}%`,
                }}
              />
            ) : null}
          </div>
          <fieldset className={styles["days"]} aria-label="Choose a day">
            {review.days.map((item, index) => (
              <button
                key={item.date.weekday}
                type="button"
                aria-pressed={index === chosen}
                onClick={() => setChosen(index)}
              >
                <span aria-hidden="true">{item.date.weekday.slice(0, 3)}</span>
                <span className="visually-hidden">{item.date.weekday}, </span>
                <strong>{(item.focused / 60).toFixed(1).replace(".0", "")} h</strong>
              </button>
            ))}
          </fieldset>
          <p className={styles["key"]}>
            The water is time focused. The dashes above it are what was planned.
          </p>

          {day ? (
            <section className={styles["dayDetail"]} aria-labelledby="chosen-day" key={chosen}>
              <h3 id="chosen-day">
                {day.date.weekday}, {day.date.day} {day.date.month}
              </h3>
              <p>
                {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
                {day.tasks.length} tasks done
              </p>
              <ul>
                {day.tasks.map((task) => (
                  <li key={task.title}>
                    <span className={styles["tickBox"]} data-done={task.done || undefined}>
                      {task.done ? <IconCheck size={14} stroke={2.5} aria-hidden="true" /> : null}
                    </span>
                    <span>
                      {task.title}
                      <span className="visually-hidden">{task.done ? ", done" : ", not done"}</span>
                    </span>
                    <span>
                      {duration(task.focused)} of {duration(task.planned)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
