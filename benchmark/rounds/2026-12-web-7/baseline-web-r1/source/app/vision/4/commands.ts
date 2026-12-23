import { CATEGORIES, type Category, DAY_START, STEP, type Task } from "../../tide/data"
import { clock, reasonAgainst } from "../../tide/plan"
import type { Tide } from "../../tide/use-tide"

/** The phrases shown beside the card; choosing one puts it on the command line. */
export const EXAMPLES = [
  "add Call the bank 30m at 15:00",
  "start design review",
  "pause",
  "stop",
  "move lunch to 13:00",
  "done lunch",
  "week",
] as const

const slots = (minutes: number) => {
  const count = minutes / STEP
  return `${count} ${count === 1 ? "slot" : "slots"}`
}

const timeOf = (hour: string, minute: string | undefined) =>
  Math.round((Number(hour) * 60 + Number(minute ?? 0)) / STEP) * STEP

/** The task a typed phrase means: one whose title holds the words, unfinished ones first. */
const match = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return undefined
  const named = tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return named.find((task) => !task.done) ?? named[0]
}

const add = (tide: Tide, phrase: string) => {
  let rest = ` ${phrase} `
  const take = (pattern: RegExp) => {
    const found = pattern.exec(rest)
    if (found !== null) rest = rest.replace(found[0], " ")
    return found
  }
  const tag = take(/\s#(\w+)/)?.[1]?.toLowerCase()
  const time = take(/\s(?:at|@)\s*(\d{1,2})(?::(\d{2}))?(?=\s)/i)
  const hours = take(/\s(\d+)\s*h(?:ours?)?(?=[\s\d])/i)
  const minutes = take(/\s(\d+)\s*m(?:in(?:utes)?)?(?=\s)/i)
  const title = rest.replaceAll(/\s+/g, " ").trim()
  if (title === "") return "Name the task: add Call the bank 30m at 15:00"

  const category = CATEGORIES.find((name) => name === tag)
  if (tag !== undefined && category === undefined)
    return `No category #${tag}. Use ${CATEGORIES.map((name) => `#${name}`).join(" ")}`
  const asked = Number(hours?.[1] ?? 0) * 60 + Number(minutes?.[1] ?? 0)
  const length = Math.min(240, Math.max(STEP, Math.round((asked || 30) / STEP) * STEP))
  const start = time === null ? null : timeOf(time[1] ?? "0", time[2])
  const blocked = start === null ? null : reasonAgainst(tide.tasks, undefined, start, length)
  const kind: Category = category ?? "admin"
  const id = tide.add({
    title,
    category: kind,
    minutes: length,
    start: blocked === null ? start : null,
  })
  tide.select(id)
  if (blocked !== null)
    return `Queued ${title}. ${start! < DAY_START ? "The day starts at 06:00" : blocked}`
  return start === null
    ? `Queued ${title}, ${slots(length)}`
    : `Punched in ${title} at ${clock(start)}, ${slots(length)}`
}

/** Runs one typed phrase and gives the line to print under it. */
export const run = (tide: Tide, text: string, show: (view: "day" | "week") => void) => {
  const [verb = "", ...others] = text.trim().split(/\s+/)
  const rest = others.join(" ")
  const about = (act: (task: Task) => string) => {
    const task = match(tide.tasks, rest)
    if (task === undefined)
      return rest === "" ? `Say which task: ${verb} design review` : `No task matches "${rest}"`
    return act(task)
  }
  switch (verb.toLowerCase()) {
    case "":
      return "Type a command, like: start design review"
    case "add":
    case "new":
      return add(tide, rest)
    case "start":
    case "focus":
      if (rest === "" && tide.timer?.status === "paused") {
        tide.resume()
        return "Timer running"
      }
      return about((task) => {
        show("day")
        tide.start(task.id)
        return `Timer running on ${task.title}`
      })
    case "pause":
      if (!tide.running) return "The timer is not running"
      tide.pause()
      return "Timer paused"
    case "stop":
      if (tide.timer === null) return "The timer is not running"
      tide.stop()
      return "Timer stopped"
    case "done":
      return about((task) => {
        if (!task.done) tide.toggleDone(task.id)
        return `${task.title} is done`
      })
    case "remove":
    case "delete":
      return about((task) => {
        tide.remove(task.id)
        return `Removed ${task.title}`
      })
    case "move": {
      const found = /^(.*?)\s+(?:to|at)\s+(\d{1,2})(?::(\d{2}))?$/i.exec(rest)
      if (found === null) return "Say where to: move lunch to 13:00"
      const task = match(tide.tasks, found[1] ?? "")
      if (task === undefined) return `No task matches "${found[1]}"`
      const start = timeOf(found[2] ?? "0", found[3])
      const reason = reasonAgainst(tide.tasks, task.id, start, task.minutes)
      if (reason !== null) return `Not moved. ${reason}`
      tide.place(task.id, start)
      return `${task.title} moved to ${clock(start)}`
    }
    case "week":
      show("week")
      return "Showing last week"
    case "day":
    case "today":
      show("day")
      return "Showing today"
    default:
      return `Unknown command "${verb}". Try add, start, pause, stop, move, done, remove, week, day`
  }
}
