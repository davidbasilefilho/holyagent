import { CATEGORY_IDS, type CategoryId, DAY_END, DAY_START, SLOT, type Task } from "../../tide/data"
import { clampStart, conflictOf, nearestFree, timeOf } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"

/** What the command line understands, each with an example to try. */
export const COMMANDS = [
  { example: "add Call Ana 30m at 16:00", does: "add a task" },
  { example: "start poster", does: "run the timer" },
  { example: "stop", does: "stop it" },
  { example: "done report", does: "mark it done" },
  { example: "move lunch 13:00", does: "change its time" },
  { example: "queue swim", does: "take it off the card" },
  { example: "week", does: "last week's cards" },
] as const

const LENGTH = /\b(?:(\d+)\s?h(?:ours?)?\s?(?:(\d+)\s?m?(?:in)?)?|(\d+)\s?m(?:in(?:utes)?)?)\b/i
const TIME = /\b(?:at\s+)?(\d{1,2}):(\d{2})\b|\bat\s+(\d{1,2})\b/i
const CATEGORY = /#(\w+)/

const minutesOf = (text: string) => {
  const match = TIME.exec(text)
  if (match === null) return null
  return Number(match[1] ?? match[3]) * 60 + Number(match[2] ?? 0)
}

const lengthIn = (text: string) => {
  const match = LENGTH.exec(text)
  if (match === null) return 30
  const minutes =
    match[3] === undefined ? Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) : Number(match[3])
  return Math.max(SLOT, Math.min(240, Math.ceil(minutes / SLOT) * SLOT))
}

const categoryIn = (text: string): CategoryId =>
  CATEGORY_IDS.find((id) => id === CATEGORY.exec(text)?.[1]?.toLowerCase()) ?? "admin"

/** The open task a few letters of a name stand for: one on the card before one in the queue. */
const matching = (tasks: ReadonlyArray<Task>, name: string) => {
  const words = name.toLowerCase().split(/\s+/).filter(Boolean)
  return tasks
    .filter(({ title }) => words.every((word) => title.toLowerCase().includes(word)))
    .toSorted(
      (a, b) =>
        Number(a.done) - Number(b.done) || Number(b.start !== null) - Number(a.start !== null),
    )[0]
}

interface Desk {
  readonly tide: Tide
  /** The task a command without a name is about. */
  readonly selected: Task | undefined
  readonly select: (id: string) => void
  readonly show: (view: "day" | "week") => void
}

const add = (rest: string, { tide }: Desk) => {
  const start = minutesOf(rest)
  const minutes = lengthIn(rest)
  const title = rest
    .replace(TIME, "")
    .replace(LENGTH, "")
    .replace(CATEGORY, "")
    .replace(/\s+/g, " ")
    .trim()
  if (title === "") return tide.say("Name the task: add Call Ana 30m at 16:00", true)
  if (start === null) return tide.add({ title, minutes, category: categoryIn(rest), start })
  if (start < DAY_START || start + minutes > DAY_END)
    return tide.say(`The card runs from ${timeOf(DAY_START)} to ${timeOf(DAY_END)}.`, true)
  const at = clampStart(start, minutes)
  const conflict = conflictOf(tide.tasks, undefined, at, minutes)
  if (conflict !== undefined) {
    const free = nearestFree(tide.tasks, undefined, at, minutes)
    return tide.say(
      `${conflict.title} holds ${timeOf(at)}.${free === null ? "" : ` ${timeOf(free)} is free.`}`,
      true,
    )
  }
  return tide.add({ title, minutes, category: categoryIn(rest), start: at })
}

/** Runs one typed phrase. What happened, or what was wrong with it, is said by the tide. */
export const run = (phrase: string, desk: Desk) => {
  const { tide, selected, select, show } = desk
  const [verb = "", ...words] = phrase.trim().replace(/^\//, "").split(/\s+/)
  const rest = words.join(" ")
  const on = (act: (task: Task) => void, name = rest) => {
    const task = name.trim() === "" ? selected : matching(tide.tasks, name)
    if (task === undefined)
      return tide.say(
        name.trim() === "" ? "Name a task." : `No task matches "${name.trim()}".`,
        true,
      )
    select(task.id)
    return act(task)
  }
  switch (verb.toLowerCase()) {
    case "":
      return undefined
    case "add":
      return add(rest, desk)
    case "start":
    case "focus":
      return on((task) => tide.start(task.id))
    case "pause":
      return tide.pause()
    case "stop":
      return tide.stop()
    case "done":
      return on((task) => tide.complete(task.id, true))
    case "reopen":
      return on((task) => tide.complete(task.id, false))
    case "move": {
      const time = minutesOf(rest)
      return time === null
        ? tide.say("Give a time: move lunch 13:00", true)
        : on((task) => tide.schedule(task.id, time), rest.replace(TIME, ""))
    }
    case "queue":
      return on((task) => tide.shelve(task.id))
    case "remove":
      return on((task) => tide.remove(task.id))
    case "undo":
      return tide.restore()
    case "week":
    case "day":
      return show(verb.toLowerCase() === "week" ? "week" : "day")
    default:
      return tide.say(`"${verb}" is not a command. Try add, start, stop, done, move or week.`, true)
  }
}
