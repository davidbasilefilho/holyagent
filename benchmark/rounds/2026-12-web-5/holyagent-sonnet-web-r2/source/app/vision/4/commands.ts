import { CATEGORIES, CATEGORY_IDS, DAY_END, DAY_START, SLOT, type Task } from "../../tide/data"
import { blockerAt } from "../../tide/planner"
import { clock, length } from "../../tide/time"
import type { Planner } from "../../tide/use-planner"

/** The answer to a typed command, and whether it did what was asked. */
export interface Answer {
  readonly ok: boolean
  readonly text: string
}

export const EXAMPLES: ReadonlyArray<{ readonly command: string; readonly does: string }> = [
  { command: "add plants 15m at 20:00", does: "new" },
  { command: "start poster", does: "run timer" },
  { command: "stop", does: "stop timer" },
  { command: "move brake to 17:00", does: "move" },
  { command: "done lunch", does: "tick it off" },
  { command: "week", does: "last week" },
]

const HELP = "add, start, pause, resume, stop, move, queue, done, remove, week, day"

const yes = (text: string): Answer => ({ ok: true, text })
const no = (text: string): Answer => ({ ok: false, text })

const snap = (minutes: number) => Math.round(minutes / SLOT) * SLOT

const TIME = /\b(?:at|to)\s+(\d{1,2})(?::(\d{2}))?\s*$/i
const LENGTH = /\b(\d+(?:\.\d+)?)\s*(m|min|minutes|h|hour|hours)\b/i
const CATEGORY = /#(\w+)/

const timeIn = (text: string) => {
  const match = TIME.exec(text)
  if (match === null) return null
  return snap(Number(match[1]) * 60 + Number(match[2] ?? 0))
}

/** The open task whose name holds the words, else a done one. */
const match = (planner: Planner, words: string): Task | undefined => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return planner.selected
  const found = planner.tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return found.find((task) => !task.done) ?? found[0]
}

/** Why a task cannot take a start, or null when it can. */
const refusal = (planner: Planner, id: string | null, start: number, duration: number) => {
  if (start < DAY_START || start + duration > DAY_END)
    return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}.`
  const blocker = blockerAt(planner.tasks, id, start, duration)
  return blocker === undefined ? null : `${clock(start)} is taken by “${blocker.title}”.`
}

const add = (planner: Planner, words: string): Answer => {
  // The length and the category may stand anywhere, so they go first and leave the time at the end.
  const tag = CATEGORY.exec(words)?.[1]?.toLowerCase()
  const untagged = words.replace(CATEGORY, "").trim()
  const size = LENGTH.exec(untagged)
  const rest = untagged.replace(LENGTH, "").trim()
  const start = timeIn(rest)
  const category =
    tag === undefined
      ? "admin"
      : CATEGORY_IDS.find((id) => id === tag || CATEGORIES[id].toLowerCase().startsWith(tag))
  if (category === undefined) return no(`No category #${tag}. Try #${CATEGORY_IDS.join(" #")}`)
  const title = rest.replace(TIME, "").replace(/\s+/g, " ").trim()
  if (title === "") return no("Name the task: add plants 15m")
  const amount = size === null ? 30 : Number(size[1]) * (/^h/i.test(size[2] ?? "") ? 60 : 1)
  const duration = Math.min(240, Math.max(SLOT, snap(amount)))
  const reason = start === null ? null : refusal(planner, null, start, duration)
  if (reason !== null) return no(reason)
  planner.add({
    title: title.charAt(0).toUpperCase() + title.slice(1),
    category,
    duration,
    start,
  })
  return yes(
    `Added “${title}”, ${length(duration)}${start === null ? ", to the queue" : ` at ${clock(start)}`}`,
  )
}

const move = (planner: Planner, rest: string): Answer => {
  const start = timeIn(rest)
  if (start === null) return no("Give a time: move brake to 17:00")
  const words = rest.replace(TIME, "")
  const task = match(planner, words)
  if (task === undefined) return no(`No task matches “${words.trim()}”.`)
  const reason = refusal(planner, task.id, start, task.duration)
  if (reason !== null) return no(reason)
  planner.place(task, start)
  return yes(`“${task.title}” punched in at ${clock(start)}`)
}

/** Runs one typed line against the plan. */
export const run = (
  planner: Planner,
  line: string,
  show: (view: "day" | "week") => void,
): Answer => {
  const [verb = "", ...words] = line.trim().split(/\s+/)
  const rest = words.join(" ")
  const { timer } = planner

  /** Finds the task a command names, then acts on it. */
  const on = (act: (task: Task) => string): Answer => {
    const task = match(planner, rest)
    if (task === undefined)
      return no(rest === "" ? `Name a task: ${verb} poster` : `No task matches “${rest}”.`)
    return yes(act(task))
  }

  switch (verb.toLowerCase()) {
    case "":
      return no(`Type a command: ${HELP}`)
    case "add":
      return add(planner, rest)
    case "move":
    case "place":
      return move(planner, rest)
    case "start":
      if (rest === "" && timer?.status === "paused") {
        planner.resume()
        return yes("Timer running")
      }
      return on((task) => {
        planner.focus(task)
        return `Punching “${task.title}”`
      })
    case "pause":
      if (timer?.status !== "running") return no("No timer is running.")
      planner.pause()
      return yes("Timer paused")
    case "resume":
      if (timer?.status !== "paused") return no("No timer is paused.")
      planner.resume()
      return yes("Timer running")
    case "stop":
      if (timer === null) return no("No timer is running.")
      planner.stop()
      return yes("Timer stopped")
    case "done":
      return on((task) => {
        planner.toggleDone(task)
        return task.done ? `“${task.title}” is open again` : `“${task.title}” is done`
      })
    case "queue":
      return on((task) => {
        if (task.start !== null) planner.unschedule(task)
        return `“${task.title}” is in the queue`
      })
    case "remove":
      return on((task) => {
        planner.remove(task)
        return `Removed “${task.title}”`
      })
    case "week":
    case "day":
      show(verb.toLowerCase() === "week" ? "week" : "day")
      return yes(verb.toLowerCase() === "week" ? "Last week’s cards" : "Today’s card")
    case "help":
      return yes(HELP)
    default:
      return no(`“${verb}” is not a command. Use ${HELP}`)
  }
}
