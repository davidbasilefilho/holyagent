import { DAY_START } from "./time"

/** The five kinds of task. Each vision gives them its own marks; the names stay the same. */
export const CATEGORIES = ["deep", "people", "admin", "body", "home"] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  people: "People",
  admin: "Admin",
  body: "Body",
  home: "Home",
}

/** A task of today. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** The planned length in minutes, a multiple of a quarter hour. */
  readonly minutes: number
  /** When it starts, in minutes from midnight, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** The focus time already spent on it, in seconds. */
  readonly focused: number
}

/** A task of an earlier day. */
export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly minutes: number
  /** Focused minutes. */
  readonly focused: number
  readonly done: boolean
}

/** One day of the review. */
export interface ReviewDay {
  readonly date: Date
  readonly today: boolean
  readonly tasks: ReadonlyArray<PastTask>
}

type Sketch = readonly [
  title: string,
  category: Category,
  start: string,
  minutes: number,
  focused: number,
  done: boolean,
]

const at = (time: string) => {
  const [hours = "0", minutes = "0"] = time.split(":")
  return Number(hours) * 60 + Number(minutes)
}

const PLANNED_TODAY: ReadonlyArray<
  readonly [id: string, title: string, category: Category, start: string, minutes: number]
> = [
  ["swim", "Swim forty lengths", "body", "07:15", 45],
  ["email", "Answer overnight email", "admin", "08:30", 30],
  ["harbour", "Write the harbour exhibit text", "deep", "09:15", 90],
  ["printer", "Call the printer about proofs", "people", "11:00", 45],
  ["walk", "Walk the quay at lunch", "body", "12:30", 30],
  ["audio", "Edit the audio guide script", "deep", "13:45", 75],
  ["floor", "Review the floor plan with Noor", "people", "15:30", 45],
  ["invoice", "Send the lighting invoice", "admin", "16:30", 15],
  ["soup", "Cook fish soup", "home", "18:30", 45],
  ["read", "Read two chapters", "home", "20:30", 45],
  ["bag", "Pack a bag for tomorrow", "home", "22:00", 15],
]

const WAITING: ReadonlyArray<
  readonly [id: string, title: string, category: Category, minutes: number]
> = [
  ["labels", "Label the tide table drawings", "deep", 60],
  ["photographer", "Book the photographer", "admin", 15],
  ["mum", "Ring Mum", "people", 30],
  ["tap", "Fix the kitchen tap", "home", 45],
  ["stretch", "Stretch and roll", "body", 15],
  ["talk", "Outline the spring talk", "deep", 90],
]

/**
 * Today's example tasks as they stand at `now` (minutes from midnight): what lies behind is done,
 * except one longer piece of deep work that is always left partly focused, so there is something to
 * go on with at any hour. Gives the id of that task too.
 */
export const exampleToday = (now: number) => {
  const focus = now >= at("13:45") ? "audio" : "harbour"
  const planned = PLANNED_TODAY.map(([id, title, category, start, minutes]): Task => {
    const done = id !== focus && at(start) + minutes <= now
    const share = id === focus ? 0.42 : done ? 0.8 + ((title.length * 7) % 20) / 100 : 0
    return {
      id,
      title,
      category,
      minutes,
      start: at(start),
      done,
      focused: Math.round(minutes * share) * 60,
    }
  })
  const waiting = WAITING.map(([id, title, category, minutes]): Task => ({
    id,
    title,
    category,
    minutes,
    start: null,
    done: false,
    focused: 0,
  }))
  return { tasks: [...planned, ...waiting], focus }
}

/** The six days before today, oldest first. */
const EARLIER: ReadonlyArray<ReadonlyArray<Sketch>> = [
  [
    ["Swim forty lengths", "body", "07:15", 45, 45, true],
    ["Sort the archive photographs", "deep", "09:00", 120, 104, true],
    ["Lunch with the curators", "people", "12:30", 60, 55, true],
    ["Check loan forms", "admin", "14:00", 45, 38, true],
    ["Draft wall panel three", "deep", "15:15", 75, 40, false],
    ["Bake rye bread", "home", "18:30", 60, 60, true],
  ],
  [
    ["Answer overnight email", "admin", "08:30", 30, 26, true],
    ["Draft wall panel three", "deep", "09:15", 90, 88, true],
    ["Walk the show with lighting", "people", "11:30", 60, 60, true],
    ["Measure the boat shed", "deep", "14:00", 90, 71, true],
    ["Order plinth samples", "admin", "16:00", 30, 0, false],
    ["Laundry", "home", "19:00", 30, 24, true],
  ],
  [
    ["Run to the lighthouse", "body", "07:00", 45, 45, true],
    ["Staff meeting", "people", "09:30", 60, 52, true],
    ["Budget lines for spring", "admin", "11:00", 75, 30, false],
    ["Rewrite the entrance text", "deep", "14:00", 90, 34, false],
    ["Dentist", "body", "16:30", 30, 30, true],
  ],
  [
    ["Budget lines for spring", "admin", "08:30", 75, 75, true],
    ["Rewrite the entrance text", "deep", "10:00", 120, 117, true],
    ["Call the model maker", "people", "13:00", 30, 28, true],
    ["Storyboard the tide film", "deep", "14:00", 120, 108, true],
    ["Order plinth samples", "admin", "16:15", 15, 15, true],
    ["Yoga", "body", "18:00", 45, 45, true],
    ["Mend the bicycle light", "home", "19:30", 30, 26, true],
  ],
  [
    ["Swim forty lengths", "body", "07:15", 45, 40, true],
    ["Storyboard the tide film", "deep", "09:30", 90, 82, true],
    ["Coffee with the harbour master", "people", "11:30", 45, 45, true],
    ["Clear the desk", "home", "15:00", 30, 0, false],
  ],
  [
    ["Long walk on the dunes", "body", "10:00", 90, 90, true],
    ["Plan the coming days", "admin", "12:30", 30, 28, true],
    ["Lunch with the family", "people", "13:30", 90, 90, true],
    ["Paint the hallway shelf", "home", "16:00", 60, 35, false],
  ],
]

/** The days before today, with their dates counted back from it. */
export const examplePast = (today: Date): ReadonlyArray<ReviewDay> =>
  EARLIER.map((tasks, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (EARLIER.length - index))
    return {
      date,
      today: false,
      tasks: tasks.map(([title, category, start, minutes, focused, done]) => ({
        title,
        category,
        start: Math.max(at(start), DAY_START),
        minutes,
        focused,
        done,
      })),
    }
  })
