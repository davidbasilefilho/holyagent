import { CATEGORIES, type Category, type Task } from "./model"

// The example content every vision shows: a freelance translator's day, the tasks waiting for a
// place in it, and the week before. It lives in memory only.

/** Title, category, planned minutes, start, and the minutes that get focused once it has passed. */
type Row = readonly [string, Category, number, string, number]

const TODAY: ReadonlyArray<Row> = [
  ["Run along the river", "health", 45, "07:30", 43],
  ["Sort last month's receipts", "admin", 30, "08:30", 18],
  ["Draft chapter three", "deep", 90, "09:30", 84],
  ["Call Inês about the cover", "admin", 30, "11:15", 30],
  ["Translate the preface", "deep", 75, "12:30", 71],
  ["Spanish listening practice", "learning", 45, "14:15", 40],
  ["Edit the museum leaflet", "deep", 60, "15:30", 57],
  ["Mend the garden gate", "home", 45, "17:15", 45],
  ["Cook leek soup", "home", 45, "18:30", 45],
  ["Phonetics course, unit five", "learning", 60, "20:00", 52],
]

const WAITING: ReadonlyArray<readonly [string, Category, number]> = [
  ["Reply to the printer", "admin", 15],
  ["Outline the grant application", "deep", 60],
  ["Book the dentist", "health", 15],
  ["Review flashcards", "learning", 30],
  ["Repot the balcony herbs", "home", 45],
]

const minutesOf = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number)
  return hours * 60 + minutes
}

/** The task that stays open when its time has passed, as one does on most days. */
const LEFT_OPEN = 1

/**
 * The example day as it stands at `minute`: what has passed is done, the task of the moment is part
 * way through. Very early or late the day is shown as it stands at 09:45 or 20:30, so there is
 * always something finished and something to do.
 */
export const exampleTasks = (minute: number): ReadonlyArray<Task> => {
  const at = Math.min(20 * 60 + 30, Math.max(9 * 60 + 45, minute))
  const day = TODAY.map(([title, category, minutes, time, focused], index): Task => {
    const start = minutesOf(time)
    const passed = start + minutes <= at
    const spent = passed ? focused : Math.max(0, Math.min(at - start, minutes) * 0.8)
    return {
      id: `day-${index}`,
      title,
      category,
      minutes,
      start,
      done: passed && index !== LEFT_OPEN,
      focused: Math.round(spent * 60),
    }
  })
  const waiting = WAITING.map(([title, category, minutes], index): Task => ({
    id: `waiting-${index}`,
    title,
    category,
    minutes,
    start: null,
    done: false,
    focused: 0,
  }))
  return [...day, ...waiting]
}

/** One task of a past day: planned and focused in minutes. */
export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly name: string
  readonly short: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

/** The week before this one, Monday first. A task counts as done from nine tenths of its plan. */
const LAST_WEEK: ReadonlyArray<readonly [string, ReadonlyArray<Row>]> = [
  [
    "Monday",
    [
      ["Run along the river", "health", 45, "07:30", 45],
      ["Plan the week", "admin", 30, "08:45", 30],
      ["Draft chapter one", "deep", 120, "09:30", 112],
      ["Phonetics course, unit three", "learning", 60, "14:00", 38],
      ["Clear the cellar", "home", 60, "17:30", 60],
    ],
  ],
  [
    "Tuesday",
    [
      ["Draft chapter one", "deep", 120, "09:00", 118],
      ["Check the glossary", "deep", 60, "11:15", 60],
      ["Invoices", "admin", 45, "13:30", 41],
      ["Spanish listening practice", "learning", 45, "15:00", 45],
      ["Edit the wine list", "deep", 75, "16:15", 70],
      ["Swim", "health", 60, "18:30", 60],
    ],
  ],
  [
    "Wednesday",
    [
      ["Tax adviser", "admin", 90, "09:30", 85],
      ["Draft chapter two", "deep", 120, "11:30", 46],
      ["Yoga", "health", 60, "17:00", 0],
      ["Cook for Marta", "home", 75, "18:30", 75],
    ],
  ],
  [
    "Thursday",
    [
      ["Run along the river", "health", 45, "07:30", 42],
      ["Draft chapter two", "deep", 150, "09:00", 146],
      ["Call the museum", "admin", 30, "12:00", 30],
      ["Translate the audio guide", "deep", 90, "13:30", 88],
      ["Spanish listening practice", "learning", 45, "15:30", 45],
      ["Mend the bicycle", "home", 45, "17:00", 20],
    ],
  ],
  [
    "Friday",
    [
      ["Draft chapter two", "deep", 90, "09:00", 90],
      ["Answer the publisher", "admin", 30, "11:00", 28],
      ["Phonetics course, unit four", "learning", 60, "13:30", 54],
      ["Proofread the leaflet", "deep", 60, "15:00", 35],
      ["Climbing", "health", 90, "18:00", 90],
    ],
  ],
  [
    "Saturday",
    [
      ["Market and lunch", "home", 60, "10:30", 60],
      ["Review flashcards", "learning", 30, "15:00", 12],
      ["Long walk", "health", 90, "16:00", 85],
    ],
  ],
  [
    "Sunday",
    [
      ["Repot the ferns", "home", 45, "11:00", 45],
      ["Read for the grant", "deep", 60, "16:00", 57],
    ],
  ],
]

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

export const WEEK: ReadonlyArray<PastDay> = LAST_WEEK.map(([name, rows]) => {
  const tasks = rows.map(([title, category, planned, time, focused]): PastTask => ({
    title,
    category,
    start: minutesOf(time),
    planned,
    focused,
    done: focused >= planned * 0.9,
  }))
  return {
    name,
    short: name.slice(0, 3),
    tasks,
    planned: sum(tasks.map((task) => task.planned)),
    focused: sum(tasks.map((task) => task.focused)),
    done: tasks.filter((task) => task.done).length,
  }
})

export const WEEK_TOTAL = {
  planned: sum(WEEK.map((day) => day.planned)),
  focused: sum(WEEK.map((day) => day.focused)),
  done: sum(WEEK.map((day) => day.done)),
  count: sum(WEEK.map((day) => day.tasks.length)),
}

/** Minutes focused in each category over the week, the largest first. */
export const WEEK_CATEGORIES = CATEGORIES.map((category) => ({
  category,
  focused: sum(
    WEEK.flatMap((day) => day.tasks)
      .filter((task) => task.category === category)
      .map((task) => task.focused),
  ),
})).toSorted((a, b) => b.focused - a.focused)

/** The day with the most focused time. */
export const BEST_DAY = WEEK.reduce((best, day) => (day.focused > best.focused ? day : best))

export const share = (focused: number, planned: number) =>
  planned === 0 ? 0 : Math.round((focused / planned) * 100)
