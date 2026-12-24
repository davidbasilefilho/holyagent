import { Tabs } from "@base-ui/react/tabs"
import { IconCheck, IconCircleDashed } from "@tabler/icons-react"

import { CATEGORIES, CATEGORY_NAMES, type Task } from "../../tide/data"
import { clockTime, duration } from "../../tide/format"
import { totalsOf, weekOf } from "../../tide/planner"
import { arc } from "./geometry"
import { Kind } from "./kind"

import base from "../../tide/base.module.css"
import styles from "./nocturne.module.css"

/** The past seven days as seven rings; the chosen one opens its day beneath. */
export const Week = ({ tasks }: { readonly tasks: ReadonlyArray<Task> }) => {
  const days = weekOf(tasks)
  const total = totalsOf(days)
  const kinds = CATEGORIES.map((category) => ({
    category,
    focused: days
      .flatMap((day) => day.entries)
      .filter((entry) => entry.category === category)
      .reduce((sum, entry) => sum + entry.focused, 0),
  }))
  return (
    <div className={styles.week}>
      <h2 className={styles.weekTitle}>
        <span>{duration(total.focused)}</span> focused of {duration(total.planned)} planned,{" "}
        {total.done} of {total.count} tasks done
      </h2>
      <Tabs.Root defaultValue={6} className={styles.days}>
        <Tabs.List className={styles.rings} aria-label="Days of the week">
          {days.map((day, index) => {
            const sum = totalsOf([day])
            const share = sum.planned === 0 ? 0 : Math.min(1, sum.focused / sum.planned)
            return (
              <Tabs.Tab key={day.date} value={index} className={styles.ringTab}>
                <span className={styles.small}>
                  <svg viewBox="-60 -60 120 120" aria-hidden="true">
                    <circle r={48} />
                    <path
                      d={arc(0, share * 360, 48)}
                      pathLength={1}
                      style={{ animationDelay: `${index * 90}ms` }}
                    />
                  </svg>
                  <span>
                    {Math.round(share * 100)}
                    <small>%</small>
                  </span>
                </span>
                <span className={styles.ringDay}>
                  {day.weekday.slice(0, 3)}
                  <i>{day.weekday.slice(3)}</i>
                </span>
                <span className={styles.ringDate}>{day.today ? "Today" : day.date}</span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {days.map((day, index) => {
          const sum = totalsOf([day])
          return (
            <Tabs.Panel key={day.date} value={index} className={styles.dayPanel}>
              <h3>
                {day.weekday} {day.date}
                <span>
                  {duration(sum.focused)} of {duration(sum.planned)}, {sum.done} of {sum.count} done
                </span>
              </h3>
              <ul>
                {day.entries.map((entry) => (
                  <li key={`${entry.title}-${entry.start}`} data-kind={entry.category}>
                    <span className={styles.when}>
                      {entry.start === null ? "Any time" : clockTime(entry.start)}
                    </span>
                    <Kind category={entry.category} named />
                    <span className={styles.name}>{entry.title}</span>
                    <span className={styles.when}>
                      {duration(entry.focused)} of {duration(entry.planned)}
                    </span>
                    <span className={styles.state}>
                      {entry.done ? (
                        <IconCheck size={18} aria-hidden="true" />
                      ) : (
                        <IconCircleDashed size={18} aria-hidden="true" />
                      )}
                      {entry.done ? "Done" : "Open"}
                    </span>
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
      <section className={styles.kinds} aria-labelledby="n-kinds">
        <h3 id="n-kinds">Where the focus went</h3>
        <ul>
          {kinds.map(({ category, focused }) => (
            <li key={category} data-kind={category}>
              <Kind category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span>{duration(focused)}</span>
              <span className={styles.kindBar} aria-hidden="true">
                <span style={{ width: `${(focused / Math.max(total.focused, 1)) * 100}%` }} />
              </span>
              <span className={base.hidden}>
                {Math.round((focused / Math.max(total.focused, 1)) * 100)}% of the week
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
