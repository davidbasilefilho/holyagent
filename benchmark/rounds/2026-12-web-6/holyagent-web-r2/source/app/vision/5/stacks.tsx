import type { CSSProperties } from "react"

import { WEEK, WEEK_TOTALS } from "../../tide/data"
import { length } from "../../tide/time"

import styles from "./stacks.module.css"

/** Last week as stacks: a pebble for each task finished, a dashed one for each left undone. */
export function Stacks() {
  const { planned, focused, done, count, best } = WEEK_TOTALS
  return (
    <>
      <p className={styles["lead"]}>
        {done} of {count} pebbles landed. {length(focused)} focused of {length(planned)} planned,
        most of it on {best.name}.
      </p>
      <div className={styles["stacks"]} aria-hidden="true">
        {WEEK.map((day, column) => (
          <div key={day.name}>
            {day.tasks
              .toSorted((a, b) => Number(b.done) - Number(a.done) || b.duration - a.duration)
              .map((task, index) => (
                <i
                  key={task.start}
                  data-category={task.category}
                  data-left={task.done ? undefined : ""}
                  title={task.title}
                  style={
                    {
                      "--tall": `${9 + (task.duration / 15) * 3.6}px`,
                      "--lean": `${((column * 5 + index * 7) % 5) - 2}px`,
                      "--order": index + column,
                    } as CSSProperties
                  }
                />
              ))}
          </div>
        ))}
      </div>
      <table className={styles["days"]}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {WEEK.map((day) => (
            <tr key={day.name} data-best={day === best ? "" : undefined}>
              <th scope="row">{day.short}</th>
              <td>{length(day.focused)}</td>
              <td>{length(day.planned)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
