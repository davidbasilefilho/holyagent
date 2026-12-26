import { CATEGORIES, type CategoryId, type Task } from "../../tide/data"
import type { Tide } from "../../tide/store"
import {
  clamp,
  clashOf,
  clock,
  DAY_END,
  DAY_START,
  length,
  snap,
  span,
  STEP,
} from "../../tide/time"

/** The commands the list shows, each an example that can be run as it is. */
export const COMMANDS = [
  "add pack bags 30m at 20:00",
  "start sprint planning",
  "pause",
  "stop",
  "move cook dinner to 19:00",
  "done call the accountant",
] as const

/** The commands that take the name of a task. */
const NAMED = ["start", "done", "move", "queue", "remove"] as const

const TIME = /(?:^|\s)(?:at|to|@)\s*(\d{1,2})(?:[:.]?(\d{2}))?(?=\s|$)/i
const LENGTH = /(?:^|\s)(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hour|hours)(?=\s|$)/i
const KIND = /(?:^|\s)#(\w+)/

const timeIn = (text: string) => {
  const match = TIME.exec(text)
  return match === null ? undefined : Number(match[1]) * 60 + Number(match[2] ?? 0)
}

const minutesIn = (text: string) => {
  const match = LENGTH.exec(text)
  if (match === null) return 30
  const value = Number(match[1]) * (match[2]?.toLowerCase().startsWith("h") === true ? 60 : 1)
  return clamp(Math.round(value / STEP) * STEP, STEP, 240)
}

const kindIn = (text: string): CategoryId => {
  const word = KIND.exec(text)?.[1]?.toLowerCase()
  return (
    CATEGORIES.find(
      ({ id, label }) => word !== undefined && `${id} ${label}`.toLowerCase().includes(word),
    )?.id ?? "deep"
  )
}

const without = (text: string, ...patterns: ReadonlyArray<RegExp>) =>
  patterns
    .reduce((rest, pattern) => rest.replace(pattern, " "), text)
    .replace(/\s+/g, " ")
    .trim()

/** What a typed line completes to: a command, or the name of a task after one. */
export const suggestionsFor = (text: string, tide: Tide): ReadonlyArray<string> => {
  const typed = text.trimStart().toLowerCase()
  const verb = NAMED.find((name) => typed.startsWith(`${name} `))
  if (verb !== undefined) {
    const name = typed.slice(verb.length + 1).trim()
    return tide.tasks
      .filter((task) => !task.done && task.title.toLowerCase().includes(name))
      .filter((task) => task.title.toLowerCase() !== name)
      .slice(0, 6)
      .map((task) => `${verb} ${task.title.toLowerCase()}`)
  }
  return COMMANDS.filter((example) => example.startsWith(typed) && example !== typed)
}

/** Runs a typed line and says what came of it. */
export const runCommand = (text: string, tide: Tide, show: (view: "card" | "week") => void) => {
  const [word = "", ...others] = text.trim().split(/\s+/)
  const verb = word.toLowerCase()
  const rest = others.join(" ")

  const named = (run: (task: Task) => string) => {
    const name = without(rest, TIME).toLowerCase()
    const found = tide.tasks.filter((task) => task.title.toLowerCase().includes(name))
    const task = found.find((item) => !item.done) ?? found[0]
    if (name === "") return `Which task? Type ${verb} and its name.`
    return task === undefined ? `No task is called "${name}".` : run(task)
  }

  switch (verb) {
    case "add": {
      const title = without(rest, TIME, LENGTH, KIND)
      if (title === "") return "Type add and a name, for example: add call Ana 15m at 16:00"
      const minutes = minutesIn(rest)
      const at = timeIn(rest)
      const start = at === undefined ? null : snap(at, minutes)
      if (at !== undefined && (at < DAY_START || at >= DAY_END))
        return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}.`
      const clash = start === null ? undefined : clashOf(tide.tasks, start, minutes)
      if (clash !== undefined) return `No room: ${clash.title} is on ${clock(clash.start ?? 0)}.`
      const name = title.charAt(0).toUpperCase() + title.slice(1)
      tide.add({ title: name, minutes, start, category: kindIn(rest) })
      return start === null
        ? `Added ${name}, ${length(minutes)}, to the queue.`
        : `Punched in ${name}, ${span(start, minutes)}.`
    }
    case "start":
    case "resume": {
      const run = (task: Task) => {
        tide.start(task)
        return `Started ${task.title}.`
      }
      if (rest !== "") return named(run)
      return tide.focusTask === undefined ? "There is no task to start." : run(tide.focusTask)
    }
    case "pause":
      if (tide.phase !== "running") return "The timer is not running."
      tide.pause()
      return "Paused."
    case "stop":
      if (tide.phase === "idle") return "The timer is not running."
      tide.stop()
      return "Stopped. The punched slots stay."
    case "done":
      return named((task) => {
        if (!task.done) tide.toggleDone(task)
        return `${task.title} is done.`
      })
    case "move":
      return named((task) => {
        const at = timeIn(rest)
        if (at === undefined || at < DAY_START || at >= DAY_END)
          return `Move ${task.title} when? Add a time, such as: to 16:00`
        const start = snap(at, task.minutes)
        const clash = clashOf(tide.tasks, start, task.minutes, task.id)
        if (clash !== undefined) return `No room: ${clash.title} is on ${clock(clash.start ?? 0)}.`
        tide.place(task, start)
        return `Moved ${task.title} to ${clock(start)}.`
      })
    case "queue":
      return named((task) => {
        tide.unschedule(task)
        return `${task.title} is back in the queue.`
      })
    case "remove":
      return named((task) => {
        tide.remove(task)
        return `Removed ${task.title}.`
      })
    case "week":
      show("week")
      return "This is the past week."
    case "day":
    case "card":
      show("card")
      return "This is today."
    default:
      return `"${word}" is not a command. Try add, start, pause, stop, move, done, queue, remove or week.`
  }
}
