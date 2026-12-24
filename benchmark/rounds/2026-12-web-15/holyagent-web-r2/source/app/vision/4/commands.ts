import { CATEGORIES, type Category, SLOT, type Task } from "../../tide/data"
import { byStart, clashAt, type Planner, type PlannerState, waitingOf } from "../../tide/planner"

export type View = "card" | "queue" | "timer" | "week"

/** The commands with an example of each, as the list beside the card shows them. */
export const COMMANDS = [
  { verb: "add", example: "add nap 30m 16:00 #health" },
  { verb: "start", example: "start draft" },
  { verb: "pause", example: "pause" },
  { verb: "stop", example: "stop" },
  { verb: "done", example: "done draft" },
  { verb: "move", example: "move groceries 19:00" },
  { verb: "queue", example: "queue dentist" },
  { verb: "remove", example: "remove dentist" },
  { verb: "week", example: "week" },
  { verb: "card", example: "card" },
] as const

/** The commands that act on a task, whose name follows. */
const ON_TASK = ["start", "done", "move", "queue", "remove"]

/** The lines that would finish what is typed: a verb first, then the name of a task. */
export const suggest = (typed: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const text = typed.trimStart().toLowerCase()
  if (text === "") return []
  const [verb = "", ...rest] = text.split(/\s+/)
  if (!text.includes(" "))
    return COMMANDS.map((command) => command.verb as string)
      .filter((name) => name.startsWith(verb) && name !== verb)
      .map((name) => (name === "add" || ON_TASK.includes(name) ? `${name} ` : name))
  if (!ON_TASK.includes(verb)) return []
  const name = rest.join(" ").trim()
  const pool = verb === "queue" ? byStart(tasks) : [...waitingOf(tasks), ...byStart(tasks)]
  return pool
    .filter((task) => task.title.toLowerCase().includes(name) && !(verb === "start" && task.done))
    .map((task) => `${verb} ${task.title}${verb === "move" ? " " : ""}`)
    .filter((line) => line.trim().toLowerCase() !== text.trim())
    .slice(0, 6)
}

const TIME = /(?:\s(?:at|to))?\s([01]?\d|2[0-3]):([0-5]\d)\s*$/i
const LENGTH = /\s(?:(\d+)\s*h(?:\s*(\d+)\s*(?:m|min)?)?|(\d+)\s*(?:m|min))(?=\s|$)/i
const KIND = /\s#(\w+)/

/** Takes a pattern out of a line: what matched, and the line without it. */
const take = (line: string, pattern: RegExp) => {
  const match = pattern.exec(line)
  return { match, rest: match === null ? line : line.replace(pattern, " ").trimEnd() }
}

/**
 * Runs a typed line. It answers with a message when nothing could be done; what was done, the
 * planner says itself.
 */
export const run = (
  line: string,
  planner: Planner,
  state: PlannerState,
  show: (view: View) => void,
): string | null => {
  const text = line.trim().replace(/\s+/g, " ")
  const verb = text.split(" ")[0]?.toLowerCase() ?? ""
  const rest = text.slice(verb.length)
  const find = (name: string) => {
    const wanted = name.trim().toLowerCase()
    if (wanted === "") return undefined
    const names = state.tasks.map((task) => ({ task, title: task.title.toLowerCase() }))
    return (
      names.find(({ title }) => title === wanted) ??
      names.find(({ title, task }) => !task.done && title.includes(wanted)) ??
      names.find(({ title }) => title.includes(wanted))
    )?.task
  }
  const unknown = (name: string) =>
    name.trim() === "" ? `Name a task: ${verb} draft` : `No task matches "${name.trim()}".`

  switch (verb) {
    case "add": {
      const kind = take(rest, KIND)
      const time = take(kind.rest, TIME)
      const length = take(time.rest, LENGTH)
      const title = length.rest.trim()
      if (title === "") return "Name the task: add call mum 30m at 16:00"
      const [, hours, extra, only] = length.match ?? []
      const asked =
        length.match === null
          ? 30
          : Number(hours ?? 0) * 60 + Number(extra ?? 0) + Number(only ?? 0)
      const minutes = Math.min(240, Math.max(SLOT, Math.round(asked / SLOT) * SLOT))
      const start =
        time.match === null
          ? null
          : Math.round((Number(time.match[1]) * 60 + Number(time.match[2])) / SLOT) * SLOT
      if (start !== null && (start < 360 || start + minutes > 1440))
        return "The card runs from 06:00 to 24:00."
      const clash = start === null ? null : clashAt(state.tasks, null, start, minutes)
      if (clash !== null) return `Those slots are taken by ${clash.title}.`
      const named = kind.match?.[1]?.toLowerCase()
      const category: Category = CATEGORIES.find((entry) => entry === named) ?? "admin"
      planner.add({
        title: `${title[0]?.toUpperCase()}${title.slice(1)}`,
        category,
        minutes,
        start,
      })
      return null
    }
    case "start": {
      const task = rest.trim() === "" ? undefined : find(rest)
      const resumed = state.timer?.taskId ?? state.selected
      if (task === undefined && (rest.trim() !== "" || resumed === null)) return unknown(rest)
      planner.startFocus(task?.id ?? resumed ?? "")
      return null
    }
    case "pause":
      if (state.timer?.running !== true) return "Nothing is running."
      planner.pause()
      return null
    case "stop":
      if (state.timer === null) return "Nothing is running."
      planner.stop()
      return null
    case "move": {
      const time = take(rest, TIME)
      const task = find(time.rest)
      if (task === undefined) return unknown(time.rest)
      if (time.match === null) {
        planner.beginPlacing(task.id)
        show("card")
        return null
      }
      planner.schedule(task.id, Number(time.match[1]) * 60 + Number(time.match[2]))
      return null
    }
    case "done":
    case "queue":
    case "remove": {
      const task = find(rest)
      if (task === undefined) return unknown(rest)
      if (verb === "remove") planner.remove(task.id)
      else if (verb === "queue") {
        if (task.start === null) return `${task.title} is in the queue already.`
        planner.unschedule(task.id)
      } else if (task.done) return `${task.title} is done already.`
      else planner.toggleDone(task.id)
      return null
    }
    case "week":
    case "card":
      show(verb)
      return null
    default:
      return `"${verb}" is no command. Try add, start, stop, done or move.`
  }
}
