import { CATEGORIES } from "../../tide/data"
import {
  type CategoryId,
  clampStart,
  DAY_END,
  DAY_START,
  formatTime,
  MAX_MINUTES,
  STEP,
  type Task,
} from "../../tide/model"
import type { TideStore } from "../../tide/store"

/** What the command line understands: how to write it, what it does and how it begins. */
export const COMMANDS = [
  { form: "add call 30m 15:00", does: "New task", start: "add " },
  { form: "start call", does: "Start timer", start: "start " },
  { form: "pause", does: "Hold timer", start: "pause" },
  { form: "stop", does: "End timer", start: "stop" },
  { form: "done call", does: "Finish task", start: "done " },
  { form: "plan call 16:00", does: "Punch in", start: "plan " },
  { form: "remove call", does: "Remove task", start: "remove " },
  { form: "week", does: "Last week", start: "week" },
] as const

const LENGTH = /(?:^|\s)(?:(\d+)\s?h(?:\s?(\d+)\s?m?)?|(\d+)\s?m(?:in)?)(?=\s|$)/i
const TIME = /(?:^|\s)@?(\d{1,2}):(\d{2})(?=\s|$)/
const CATEGORY = /(?:^|\s)#([a-z]+)(?=\s|$)/i

const minuteOf = (match: RegExpMatchArray) => Number(match[1]) * 60 + Number(match[2])

const matchTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const query = words.trim().toLowerCase()
  if (query === "") return undefined
  const open = tasks.toSorted((a, b) => Number(a.done) - Number(b.done))
  return (
    open.find((task) => task.title.toLowerCase() === query) ??
    open.find((task) => task.title.toLowerCase().includes(query))
  )
}

/** The lines to offer for what has been typed so far. */
export const suggest = (text: string, tasks: ReadonlyArray<Task>): Array<string> => {
  const typed = text.trimStart().replace(/^\//, "").toLowerCase()
  const [verb = "", ...rest] = typed.split(" ")
  if (!typed.includes(" "))
    return COMMANDS.map(({ start }) => start).filter((start) => start.startsWith(typed))
  if (!["start", "done", "plan", "remove"].includes(verb)) return []
  const query = rest.join(" ").trim()
  return tasks
    .filter((task) => verb === "remove" || !task.done)
    .filter((task) => task.title.toLowerCase().includes(query))
    .map((task) => `${verb} ${task.title}${verb === "plan" ? " " : ""}`)
    .slice(0, 8)
}

/**
 * Runs one typed line. Gives a problem to show, `done` when it worked, or `more` when the line only
 * needs finishing.
 */
export const runCommand = (
  store: TideStore,
  text: string,
  show: (view: "day" | "week") => void,
): { readonly error: string } | "done" | "more" => {
  // The slash that brings the keyboard here may be typed again out of habit.
  const line = text.trim().replace(/^\//, "")
  const [first = "", ...rest] = line.split(/\s+/)
  const verb = first.toLowerCase()
  const words = rest.join(" ")
  const { tasks, timer, selectedId } = store.getState()
  const missing = { error: `No task is called “${words}”. Type a part of its name.` }

  switch (verb) {
    case "":
      return "more"
    case "add": {
      if (words === "") return "more"
      const length = words.match(LENGTH)
      const time = words.match(TIME)
      const kind = words.match(CATEGORY)
      const title = words
        .replace(TIME, " ")
        .replace(LENGTH, " ")
        .replace(CATEGORY, " ")
        .replace(/\s+/g, " ")
        .trim()
      if (title === "") return { error: "Give the task a name: add call Sam 30m 15:00" }
      const asked =
        length === null ? 30 : Number(length[1] ?? 0) * 60 + Number(length[2] ?? length[3] ?? 0)
      const minutes = Math.min(MAX_MINUTES, Math.max(STEP, Math.ceil(asked / STEP) * STEP))
      const category: CategoryId =
        CATEGORIES.find(({ id, name }) =>
          [id, name.toLowerCase()].some((option) =>
            option.startsWith((kind?.[1] ?? "?").toLowerCase()),
          ),
        )?.id ?? "admin"
      const start = time === null ? null : clampStart(minuteOf(time), minutes)
      const added = store.add({
        title: `${title.charAt(0).toUpperCase()}${title.slice(1)}`,
        category,
        minutes,
        start,
      })
      return "error" in added ? added : "done"
    }
    case "start": {
      const task =
        words === "" ? tasks.find(({ id }) => id === selectedId) : matchTask(tasks, words)
      if (task === undefined) return missing
      if (task.done) return { error: `${task.title} is already done.` }
      store.start(task.id)
      return "done"
    }
    case "pause":
    case "resume":
      if (timer === null) return { error: "The timer is not running. Type: start" }
      store.toggleTimer()
      return "done"
    case "stop":
      if (timer === null) return { error: "The timer is not running. Type: start" }
      store.stop()
      return "done"
    case "done": {
      const task = words === "" ? undefined : matchTask(tasks, words)
      if (task === undefined) return words === "" ? "more" : missing
      store.setDone(task.id, true)
      return "done"
    }
    case "remove": {
      const task = matchTask(tasks, words)
      if (task === undefined) return words === "" ? "more" : missing
      store.remove(task.id)
      return "done"
    }
    case "plan": {
      const time = words.match(TIME)
      const task = matchTask(tasks, words.replace(TIME, " "))
      if (task === undefined) return words === "" ? "more" : missing
      if (time === null) {
        store.pickUp(task.id, "keys")
        return "done"
      }
      const minute = minuteOf(time)
      if (minute < DAY_START || minute >= DAY_END)
        return { error: `The card runs from ${formatTime(DAY_START)} to 24:00.` }
      show("day")
      return store.place(task.id, clampStart(minute, task.minutes))
        ? "done"
        : { error: `There is no room at ${formatTime(minute)}.` }
    }
    case "week":
    case "day":
      show(verb)
      return "done"
    default:
      return { error: `“${first}” is not a command. Try add, start, stop, done or plan.` }
  }
}
