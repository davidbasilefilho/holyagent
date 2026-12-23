// The command line: turns a short typed phrase into a change of the day, and answers in a line.

import {
  CATEGORIES,
  DAY_END,
  DAY_START,
  MAX_LENGTH,
  STEP,
  type CategoryId,
  type Task,
} from "../../tide/data"
import type { Planner } from "../../tide/planner"
import { blockedText, blockerOf, snap } from "../../tide/store"
import { clock, length } from "../../tide/time"

export interface CommandHelp {
  readonly name: string
  readonly example: string
  readonly says: string
}

export const COMMANDS: ReadonlyArray<CommandHelp> = [
  { name: "add", example: "add Call the bank 30m at 16:00", says: "New task" },
  { name: "start", example: "start 3", says: "Run the timer" },
  { name: "pause", example: "pause", says: "Hold the timer" },
  { name: "stop", example: "stop", says: "End the timer" },
  { name: "place", example: "place 7 at 17:00", says: "Punch into the card" },
  { name: "drop", example: "drop 4", says: "Back to the queue" },
  { name: "done", example: "done 3", says: "Tick it off" },
  { name: "week", example: "week", says: "Show the pile" },
]

export interface Reply {
  readonly text: string
  readonly ok: boolean
}

const no = (text: string): Reply => ({ text, ok: false })
const yes = (text: string): Reply => ({ text, ok: true })

/** `14:30`, `14` or `2:30pm` as minutes, or undefined when it is no time of day. */
const timeOf = (text: string) => {
  const match = /^(\d{1,2})(?::?(\d{2}))?(am|pm)?$/i.exec(text)
  if (match === null) return undefined
  const hour =
    (Number(match[1]) % (match[3] ? 12 : 25)) + (match[3]?.toLowerCase() === "pm" ? 12 : 0)
  const minutes = snap(hour * 60 + Number(match[2] ?? 0))
  return minutes >= DAY_START && minutes < DAY_END ? minutes : undefined
}

/** `45m`, `1h`, `1h30` or `1.5h` as minutes. */
const lengthOf = (text: string) => {
  const match = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m?)?$/i.exec(text)
  if (match === null || (match[1] === undefined && match[2] === undefined)) return undefined
  return Math.min(
    MAX_LENGTH,
    Math.max(STEP, snap(Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0))),
  )
}

/** A task by the number shown beside it, or by a part of its name. */
const taskOf = (planner: Planner, text: string): Task | undefined => {
  const words = text.trim().toLowerCase()
  if (words === "") return undefined
  if (/^\d+$/.test(words)) return planner.tasks[Number(words) - 1]
  return planner.tasks.find((task) => task.title.toLowerCase().includes(words))
}

const missing = (text: string) =>
  no(
    text === ""
      ? "Which task? Give its number or a part of its name."
      : `No task matches “${text}”.`,
  )

const add = (planner: Planner, rest: string): Reply => {
  const words = rest.split(/\s+/).filter(Boolean)
  let start: number | null = null
  let minutes = 30
  let category: CategoryId = "admin"
  const title: Array<string> = []
  for (const [index, word] of words.entries()) {
    const time = words[index - 1]?.toLowerCase() === "at" ? timeOf(word) : undefined
    const long = /\d(h|m)|\dh\d/i.test(word) ? lengthOf(word) : undefined
    const kind = word.startsWith("#")
      ? CATEGORIES.find((item) => item.id.startsWith(word.slice(1).toLowerCase()))
      : undefined
    if (time !== undefined) {
      start = time
      title.pop()
    } else if (long !== undefined) minutes = long
    else if (kind !== undefined) category = kind.id
    else title.push(word)
  }
  const name = title.join(" ")
  if (name === "") return no("Give the task a name, as in: add Call the bank 30m at 16:00")
  if (start !== null) {
    if (start + minutes > DAY_END)
      return no(`The card ends at ${clock(DAY_END)}. Pick an earlier time.`)
    const blocker = blockerOf(planner.tasks, null, start, minutes)
    if (blocker !== undefined) return no(`${blockedText(blocker)}. Pick another time.`)
  }
  planner.add({ title: name.charAt(0).toUpperCase() + name.slice(1), category, minutes, start })
  return yes(
    `Added “${name}”, ${length(minutes)}${start === null ? ", in the queue" : ` at ${clock(start)}`}`,
  )
}

const place = (planner: Planner, rest: string): Reply => {
  const match = /^(.*?)\s+(?:at\s+)?(\S+)$/i.exec(rest)
  const time = match?.[2] === undefined ? undefined : timeOf(match[2])
  if (match === null || time === undefined) return no("Say when, as in: place 7 at 17:00")
  const task = taskOf(planner, match[1] ?? "")
  if (task === undefined) return missing(match[1] ?? "")
  if (time + task.minutes > DAY_END)
    return no(`The card ends at ${clock(DAY_END)}. Pick an earlier time.`)
  const blocker = blockerOf(planner.tasks, task.id, time, task.minutes)
  if (blocker !== undefined) return no(`${blockedText(blocker)}. Pick another time.`)
  planner.place(task.id, time)
  return yes(`“${task.title}” punched in at ${clock(time)}`)
}

/** Runs one line and says what came of it. */
export const run = (
  planner: Planner,
  line: string,
  show: (view: "day" | "week") => void,
): Reply => {
  const [word = "", ...others] = line.trim().split(/\s+/)
  const rest = others.join(" ")
  switch (word.toLowerCase()) {
    case "add":
      return add(planner, rest)
    case "place":
    case "move":
      return place(planner, rest)
    case "start": {
      const task = rest === "" ? planner.focusTask : taskOf(planner, rest)
      if (task === undefined) return missing(rest)
      planner.start(task.id)
      return yes(`Running “${task.title}”`)
    }
    case "pause":
      if (planner.status !== "running") return no("Nothing is running.")
      planner.pause()
      return yes("Held. Type start to go on.")
    case "stop":
      if (planner.status === "idle") return no("Nothing is running.")
      planner.stop()
      return yes("Stopped")
    case "drop": {
      const task = taskOf(planner, rest)
      if (task === undefined) return missing(rest)
      if (task.start === null) return no(`“${task.title}” is already in the queue.`)
      planner.unplace(task.id)
      return yes(`“${task.title}” is back in the queue`)
    }
    case "done": {
      const task = rest === "" ? planner.focusTask : taskOf(planner, rest)
      if (task === undefined) return missing(rest)
      planner.toggle(task.id)
      return yes(task.done ? `“${task.title}” is open again` : `“${task.title}” is done`)
    }
    case "remove": {
      const task = taskOf(planner, rest)
      if (task === undefined) return missing(rest)
      planner.remove(task.id)
      return yes(`Removed “${task.title}”`)
    }
    case "week":
    case "day":
      show(word.toLowerCase() === "week" ? "week" : "day")
      return yes(word.toLowerCase() === "week" ? "Last week’s cards" : "Today’s card")
    default:
      return no(
        `Unknown command “${word}”. Try add, start, pause, stop, place, drop, done or week.`,
      )
  }
}
