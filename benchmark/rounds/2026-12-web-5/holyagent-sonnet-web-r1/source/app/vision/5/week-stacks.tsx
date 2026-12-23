import type { CSSProperties } from "react"

import { EXAMPLE_REVIEW } from "../../tide/example"
import { compactLength, lengthText } from "../../tide/model"
import { Pebble } from "./pebble"

import styles from "./pebbles.module.css"

const smallSize = (minutes: number) => Math.round(13 + 1.7 * Math.sqrt(minutes))

/** Last week as stacks: a pebble for each task finished, a dashed one for each that was not. */
export const WeekStacks = ({ span }: { readonly span: string }) => {
  const review = EXAMPLE_REVIEW
  return (
    <>
      <p className={styles.weekLead}>
        {span}: <strong>{lengthText(review.focused)}</strong> focused of{" "}
        {lengthText(review.planned)} planned, {review.done} of {review.count} pebbles finished.
      </p>
      <ol className={styles.stacks}>
        {review.days.map((day, index) => (
          <li key={day.name}>
            <div className={styles.stack} style={{ "--order": index } as CSSProperties}>
              {day.entries
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.planned - a.planned)
                .map((entry, place) => (
                  <Pebble
                    key={entry.title}
                    category={entry.category}
                    size={smallSize(entry.planned)}
                    seed={place + index}
                    open={!entry.done}
                  />
                ))}
            </div>
            <span aria-hidden="true">{day.name.slice(0, 3)}</span>
            <strong aria-hidden="true">{compactLength(day.focused)}</strong>
            <small aria-hidden="true">{compactLength(day.planned)}</small>
            <span className="visually-hidden">
              {day.name}: {day.done} of {day.count} tasks finished, {lengthText(day.focused)}{" "}
              focused of {lengthText(day.planned)} planned.
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.key} aria-hidden="true">
        <span>
          <strong>3:35</strong> focused
        </span>
        <span>
          <small>4:45</small> planned
        </span>
        <span>
          <i /> not finished
        </span>
      </p>
      <h3 className={styles.sub}>Where the focus went</h3>
      <ul className={styles.kinds}>
        {review.categories.map((category, index) => (
          <li key={category.id}>
            <Pebble category={category.id} size={28} seed={index} />
            <span>{category.name}</span>
            <strong>{lengthText(category.focused)}</strong>
          </li>
        ))}
      </ul>
    </>
  )
}
