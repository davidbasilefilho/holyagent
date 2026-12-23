import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  SLOT,
  snap,
  type Task,
} from "../../tide/model"
import type { Tide } from "../../tide/use-tide"

/** The commands listed beside the card, each with a phrase to try. */
export const COMMANDS: ReadonlyArray<{ readonly phrase: string; readonly does: string }> = [
  { phrase: "add Call Ana 30m at 18:00", does: "Adds a task" },
  { phrase: "start 3", does: "Punches in on a task" },
  { phrase: "stop", does: "Punches out" },
  { phrase: "move 8 to 16:00", does: "Sets its slots" },
  { phrase: "done 3", does: "Finishes a task" },
  { phrase: "week", does: "Shows last week" },
]

export type View = "day" | "week"

interface Desk {
  readonly tide: Tide
  readonly setView: (view: View) => void
  readonly edit: (task: Task) => void
}

/** Reads `16`, `16:30`, `4pm` or `4:30pm` as minutes since midnight. */
const timeOf = (text: string) => {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.trim())
  if (match === null) return null
  const half = match[3]?.toLowerCase()
  const hours = Number(match[1])
  const minutes = Number(match[2] ?? 0)
  if (hours > 24 || minutes > 59) return null
  const hour = half === "pm" && hours < 12 ? hours + 12 : half === "am" && hours === 12 ? 0 : hours
  return snap(hour * 60 + minutes)
}

const TIME = /\s+(?:at|to)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)(?=\s|$)/i
const LENGTH = /\s+(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hr|hour|hours)(?=\s|$)/i
const CATEGORY = /\s+#(\w+)/

const findTask = (tide: Tide, reference: string) => {
  const wanted = reference.trim().toLowerCase().replace(/^#/, "")
  if (wanted === "") return undefined
  return (
    tide.tasks.find((task) => String(task.id) === wanted) ??
    tide.tasks.find((task) => task.title.toLowerCase().includes(wanted))
  )
}

const add = ({ tide }: Desk, rest: string) => {
  const text = ` ${rest}`
  const time = TIME.exec(text)
  const length = LENGTH.exec(text)
  const category = CATEGORY.exec(text)
  const title = text.replace(TIME, " ").replace(LENGTH, " ").replace(CATEGORY, " ")
  const name = title.replaceAll(/\s+/g, " ").trim()
  if (name === "") return tide.say("Say what to add, such as: add Call Ana 30m at 18:00.", "error")
  const amount = Number(length?.[1] ?? 30) * (length?.[2]?.startsWith("h") ? 60 : 1)
  const minutes = Math.min(MAX_MINUTES, Math.max(SLOT, snap(amount)))
  const start = time?.[1] === undefined ? null : timeOf(time[1])
  if (start !== null && (start < DAY_START || start + minutes > DAY_END))
    return tide.say("The card runs from 06:00 to 23:00.", "error")
  const known = CATEGORIES.find(
    ({ id, name: label }) =>
      category?.[1] !== undefined && `${id} ${label.toLowerCase()}`.includes(category[1]),
  )
  const id: CategoryId = known?.id ?? "admin"
  return tide.add({
    title: name.charAt(0).toUpperCase() + name.slice(1),
    category: id,
    minutes,
    start,
  })
}

const move = ({ tide }: Desk, rest: string) => {
  const match = /^(.*?)\s+(?:(?:to|at)\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)$/i.exec(rest)
  const task = match?.[1] === undefined ? undefined : findTask(tide, match[1])
  const start = match?.[2] === undefined ? null : timeOf(match[2])
  if (task === undefined || start === null)
    return tide.say("Say what goes where, such as: move 8 to 16:00.", "error")
  return tide.schedule(task.id, start)
}

/** Carries out a typed phrase. What it did, or why it could not, comes back as a notice. */
export const runCommand = (desk: Desk, input: string) => {
  const { tide } = desk
  const phrase = input.trim()
  const [, word = "", rest = ""] = /^(\S+)\s*(.*)$/.exec(phrase) ?? []
  const verb = word.toLowerCase()

  const withTask = (act: (task: Task) => void, fallback?: Task) => {
    const task = rest === "" ? fallback : findTask(tide, rest)
    if (task === undefined)
      tide.say(
        rest === "" ? `Say which task, such as: ${verb} 3.` : `No task matches "${rest}".`,
        "error",
      )
    else act(task)
  }

  switch (verb) {
    case "":
      return undefined
    case "add":
    case "new":
      return add(desk, rest)
    case "start":
    case "resume":
      return withTask((task) => tide.start(task.id), tide.focusTask)
    case "pause":
      return tide.running ? tide.pause() : tide.say("Nothing is running.", "error")
    case "stop":
      return tide.timer === null ? tide.say("Nothing is running.", "error") : tide.stop()
    case "done":
      return withTask((task) => tide.toggleDone(task.id), tide.timed ?? tide.selected)
    case "move":
      return move(desk, rest)
    case "queue":
      return withTask((task) => tide.unschedule(task.id), tide.selected)
    case "edit":
      return withTask(desk.edit, tide.selected)
    case "remove":
      return withTask((task) => tide.remove(task.id), tide.selected)
    case "undo":
      return tide.notice?.undo === undefined ? tide.say("Nothing to undo.", "error") : tide.undo()
    case "week":
    case "day":
      return desk.setView(verb)
    default:
      return tide.say(
        `"${word}" is no command. Try add, start, stop, move, done, queue, edit, remove or week.`,
        "error",
      )
  }
}
