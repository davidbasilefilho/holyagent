import { CATEGORIES, type CategoryId, DAY_END, DAY_START, pastDay, type PastTask } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as a clock time: 570 is "09:30". */
export const clock = (minute: number) => `${two(Math.floor(minute / 60))}:${two(minute % 60)}`

/** The clock time a real minute of the day falls in, seconds dropped. */
export const clockNow = (minute: number) => clock(Math.floor(minute) % DAY_END)

/** A span as "09:00 to 10:30". */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length in minutes as "45 min", "1 h" or "1 h 15 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** The digits of a timer: "24:59", or "1:04:59" from an hour up. */
export const digits = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = two(whole % 60)
  return hours === 0 ? `${two(minutes)}:${rest}` : `${hours}:${two(minutes)}:${rest}`
}

/** A minute of the day kept inside the hours the planner shows. */
export const withinDay = (minute: number) => Math.min(DAY_END, Math.max(DAY_START, minute))

/** The hours the planner shows, 6 to 23. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)

const formatter = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", options)
const WEEKDAY = formatter({ weekday: "long" })
const MONTH = formatter({ month: "long" })

/** The parts of a date a heading is set from. */
export const dateParts = (time: number) => {
  const date = new Date(time)
  const weekday = WEEKDAY.format(date)
  return {
    weekday,
    short: weekday.slice(0, 3),
    day: date.getDate(),
    month: MONTH.format(date),
    year: date.getFullYear(),
  }
}

export type DateParts = ReturnType<typeof dateParts>

export interface PastDay {
  readonly key: string
  readonly date: DateParts
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const sum = <Item>(items: ReadonlyArray<Item>, of: (item: Item) => number) =>
  items.reduce((total, item) => total + of(item), 0)

/** The seven days before `now`, oldest first, with the totals every review shows. */
export const pastWeek = (now: number) => {
  const days: ReadonlyArray<PastDay> = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now)
    date.setHours(12, 0, 0, 0)
    date.setDate(date.getDate() - 7 + index)
    const tasks = pastDay(date.getDay())
    return {
      key: `day-${index}`,
      date: dateParts(date.getTime()),
      tasks,
      planned: sum(tasks, (task) => task.minutes),
      focused: sum(tasks, (task) => task.focused),
      done: tasks.filter((task) => task.done).length,
    }
  })
  const all = days.flatMap((day) => day.tasks)
  const categories: ReadonlyArray<{ id: CategoryId; name: string; focused: number }> =
    CATEGORIES.map(({ id, name }) => ({
      id,
      name,
      focused: sum(
        all.filter((task) => task.category === id),
        (task) => task.focused,
      ),
    })).toSorted((a, b) => b.focused - a.focused)
  return {
    days,
    categories,
    planned: sum(days, (day) => day.planned),
    focused: sum(days, (day) => day.focused),
    done: sum(days, (day) => day.done),
    tasks: all.length,
  }
}

export type PastWeek = ReturnType<typeof pastWeek>
