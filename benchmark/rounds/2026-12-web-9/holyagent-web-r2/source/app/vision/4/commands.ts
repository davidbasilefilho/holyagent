import { CATEGORIES, type Category, MAX_MINUTES, STEP, type Task } from "../../tide/data"
import { clock, nearestFree, span } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"

// The command line of the punch card: `add Call Sam 30m @16:00 #admin`, `start 4`, `stop`.

export interface Reply {
  readonly text: string
  readonly failed: boolean
}

/** The commands as the page lists them: what to type, and what it does. */
export const COMMANDS = [
  { example: "add Call Sam 30m @16:00", does: "Add a task" },
  { example: "start 4", does: "Start the timer" },
  { example: "stop", does: "Stop the timer" },
  { example: "done 4", does: "Mark done" },
  { example: "move 5 @13:30", does: "Set or move" },
  { example: "remove 13", does: "Remove" },
] as const

const ok = (text: string): Reply => ({ text, failed: false })
const no = (text: string): Reply => ({ text, failed: true })

const minutesOf = (word: string) => {
  const [, hours, minutes] = /^(?:(\d+)h)?(?:(\d+)m?)?$/i.exec(word) ?? []
  if (!/[hm]/i.test(word) || (hours === undefined && minutes === undefined)) return undefined
  const total = Number(hours ?? 0) * 60 + Number(minutes ?? 0)
  return Math.min(MAX_MINUTES, Math.max(STEP, Math.ceil(total / STEP) * STEP))
}

const timeOf = (word: string) => {
  const [, hours, minutes] = /^@(\d{1,2}):?(\d{2})?$/.exec(word) ?? []
  if (hours === undefined || Number(hours) > 23 || Number(minutes ?? 0) > 59) return undefined
  return Number(hours) * 60 + Number(minutes ?? 0)
}

const categoryOf = (word: string): Category | undefined =>
  word.length < 2
    ? undefined
    : CATEGORIES.find((category) => category.startsWith(word.slice(1).toLowerCase()))

/** The task a command names, by its number or a part of its title. */
const named = (tasks: ReadonlyArray<Task>, words: ReadonlyArray<string>) => {
  const text = words.join(" ").toLowerCase()
  if (text === "") return undefined
  return /^#?\d+$/.test(text)
    ? tasks.find((task) => task.code === Number(text.replace("#", "")))
    : tasks.find((task) => task.title.toLowerCase().includes(text))
}

const add = (tide: Tide, words: ReadonlyArray<string>) => {
  let minutes = 30
  let start: number | null = null
  let category: Category = "admin"
  const title: Array<string> = []
  for (const word of words) {
    const length = minutesOf(word)
    const time = timeOf(word)
    const kind = word.startsWith("#") ? categoryOf(word) : undefined
    if (length !== undefined) minutes = length
    else if (time !== undefined) start = time
    else if (kind !== undefined) category = kind
    else title.push(word)
  }
  if (title.length === 0) return no("Name the task: add Call Sam 30m @16:00")
  const gap = start === null ? null : nearestFree(tide.tasks, { id: undefined, minutes }, start)
  tide.save({ title: title.join(" "), category, minutes, start: gap })
  const where = gap === null ? "in the queue" : `at ${clock(gap)}`
  return ok(`Added ${title.join(" ")}, ${span(minutes)}, ${where}`)
}

const move = (tide: Tide, words: ReadonlyArray<string>) => {
  const time = words.map(timeOf).find((entry) => entry !== undefined)
  const task = named(
    tide.tasks,
    words.filter((word) => timeOf(word) === undefined),
  )
  if (task === undefined) return no("Name a task by number: move 5 @13:30")
  if (time === undefined) return no(`Give a time: move ${task.code} @13:30`)
  const start = tide.setAt(task.id, time)
  return start === null
    ? no("The card has no gap that long")
    : ok(`${task.title} punched in at ${clock(start)}`)
}

/** Runs what was typed and says what came of it. */
export const run = (tide: Tide, line: string, show: (view: "day" | "week") => void): Reply => {
  const [verb = "", ...words] = line.trim().split(/\s+/)
  const task = named(tide.tasks, words)
  const missing = no(`No task called ${words.join(" ") || "that"}. Use its number or name.`)
  switch (verb.toLowerCase()) {
    case "add":
      return add(tide, words)
    case "move":
      return move(tide, words)
    case "start": {
      const next = words.length === 0 ? tide.current : task
      if (next === undefined) return missing
      tide.start(next.id)
      return ok(`Running ${next.title}`)
    }
    case "pause":
      if (!tide.running) return no("Nothing is running")
      tide.pause()
      return ok("Paused")
    case "stop":
      if (tide.timer === null) return no("Nothing is running")
      tide.stop()
      return ok("Stopped")
    case "done":
      if (task === undefined) return missing
      tide.complete(task.id, true)
      return ok(`${task.title} is done`)
    case "remove":
      if (task === undefined) return missing
      tide.remove(task.id)
      return ok(`Removed ${task.title}`)
    case "day":
    case "week":
      show(verb.toLowerCase() === "day" ? "day" : "week")
      return ok(`Showing the ${verb.toLowerCase()}`)
    default:
      return no(`No command “${verb}”. Try add, start, stop, done, move, remove, week.`)
  }
}
