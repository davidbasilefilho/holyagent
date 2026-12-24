import { CATEGORIES, type Task } from "../../tide/content"
import type { TaskFields } from "../../tide/plan"
import { STEP } from "../../tide/time"

// The command line: short typed phrases that drive the whole day.

export type Command =
  | { readonly verb: "add"; readonly fields: TaskFields }
  | { readonly verb: "start" | "done" | "queue" | "drop"; readonly task: Task }
  | { readonly verb: "move"; readonly task: Task; readonly start: number }
  | { readonly verb: "stop" | "pause" | "week" | "card" }
  | { readonly verb: "wrong"; readonly reason: string }

/** The commands as the list on the page shows them. */
export const COMMANDS = [
  ["add", "write report 45m at 14:00"],
  ["start", "a task"],
  ["pause", ""],
  ["stop", ""],
  ["done", "a task"],
  ["move", "a task to 15:30"],
  ["queue", "a task"],
  ["drop", "a task"],
  ["week", ""],
  ["card", ""],
] as const

const NEEDS_TASK = new Set(["start", "done", "move", "queue", "drop"])

const wrong = (reason: string): Command => ({ verb: "wrong", reason })

const TIME = /\b(?:at |to )?([01]?\d|2[0-3])[:.]([0-5]\d)\b/i
const LENGTH = /\b(\d+(?:\.\d+)?)\s?(h|hours?|m|min|minutes?)\b/i
const TAG = /#(\w+)/

const minuteOf = (match: RegExpExecArray | null) =>
  match === null ? null : Number(match[1]) * 60 + Math.round(Number(match[2]) / STEP) * STEP

const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.toLowerCase()
  const open = tasks.toSorted((one, other) => Number(one.done) - Number(other.done))
  return (
    open.find((task) => task.title.toLowerCase().startsWith(wanted)) ??
    open.find((task) => task.title.toLowerCase().includes(wanted)) ??
    null
  )
}

const readAdd = (rest: string): Command => {
  const start = minuteOf(TIME.exec(rest))
  const bare = rest.replace(TIME, " ")
  const length = LENGTH.exec(bare)
  const tag = TAG.exec(bare)
  const title = bare.replace(LENGTH, " ").replace(TAG, " ").replaceAll(/\s+/g, " ").trim()
  if (title === "") return wrong("Say what to add: add write report 45m at 14:00")
  const category =
    tag === null
      ? "admin"
      : CATEGORIES.find(({ id }) => id.startsWith((tag[1] ?? "").toLowerCase()))?.id
  if (category === undefined)
    return wrong(`Use one of ${CATEGORIES.map(({ id }) => `#${id}`).join(" ")}`)
  const amount = Number(length?.[1] ?? 30) * (length?.[2]?.toLowerCase().startsWith("h") ? 60 : 1)
  return {
    verb: "add",
    fields: {
      title: `${title.charAt(0).toUpperCase()}${title.slice(1)}`,
      category,
      minutes: Math.min(240, Math.max(STEP, Math.round(amount / STEP) * STEP)),
      start,
    },
  }
}

export const readCommand = (text: string, tasks: ReadonlyArray<Task>): Command => {
  const [verb = "", ...words] = text.trim().split(/\s+/)
  const rest = words.join(" ")
  switch (verb.toLowerCase()) {
    case "":
      return wrong("Type a command, such as: start release notes")
    case "add":
      return readAdd(rest)
    case "pause":
    case "stop":
    case "week":
    case "card":
      return { verb: verb.toLowerCase() as "pause" | "stop" | "week" | "card" }
    case "start":
    case "done":
    case "queue":
    case "drop":
    case "move": {
      const name = verb.toLowerCase() as "start" | "done" | "queue" | "drop" | "move"
      const time = name === "move" ? minuteOf(TIME.exec(rest)) : null
      const wanted = (name === "move" ? rest.replace(TIME, " ") : rest).trim()
      if (wanted === "") return wrong(`Name the task: ${name} release notes`)
      const task = findTask(tasks, wanted)
      if (task === null) return wrong(`No task is called ${wanted}`)
      if (name !== "move") return { verb: name, task }
      return time === null
        ? wrong(`Say when: move ${wanted} to 15:30`)
        : { verb: "move", task, start: time }
    }
    default:
      return wrong(`${verb} is not a command. Try add, start, stop, done or move`)
  }
}

/** What the phrase typed so far could become. */
export const completions = (text: string, tasks: ReadonlyArray<Task>) => {
  const typed = text.trimStart().toLowerCase()
  const [verb = "", ...words] = typed.split(/\s+/)
  if (!typed.includes(" "))
    return COMMANDS.map(([name]) => name).filter((name) => name.startsWith(typed))
  if (!NEEDS_TASK.has(verb)) return []
  const wanted = words.join(" ")
  return tasks
    .filter((task) => !task.done && (verb !== "queue" || task.start !== null))
    .map((task) => `${verb} ${task.title}`)
    .filter((phrase) => phrase.toLowerCase().includes(wanted) && phrase.toLowerCase() !== typed)
    .slice(0, 6)
}
