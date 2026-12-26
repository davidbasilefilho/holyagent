import { CATEGORIES, type CategoryId, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { clashAt, nearestFree } from "../../tide/state"
import type { Tide } from "../../tide/store"
import { clock, length } from "../../tide/time"

// The command line of the punch card: what can be typed, what it suggests and what it does.

/** The commands shown in the list, as they are typed. */
export const COMMANDS = [
  "add Buy milk 15m 17:00",
  "start <task>",
  "pause",
  "stop",
  "done <task>",
  "move <task> 16:30",
  "queue <task>",
  "remove <task>",
  "week",
] as const

const ABOUT_A_TASK = ["start", "done", "move", "queue", "remove"]
const ALONE = ["pause", "stop", "week", "card"]

/** What the line offers while it is being typed. */
export const suggest = (typed: string, tasks: ReadonlyArray<Task>) => {
  const text = typed.trimStart().toLowerCase()
  const word = text.split(" ")[0] ?? ""
  if (!text.includes(" "))
    return [...ABOUT_A_TASK, "add", ...ALONE]
      .filter((name) => name.startsWith(word))
      .map((name) => (ALONE.includes(name) ? name : `${name} `))
  if (!ABOUT_A_TASK.includes(word)) return []
  const rest = text.slice(word.length).trim()
  return tasks
    .filter(
      (task) =>
        task.title.toLowerCase().includes(rest) &&
        (word === "remove" || !task.done) &&
        (word !== "queue" || task.start !== null),
    )
    .slice(0, 6)
    .map((task) => `${word} ${task.title}`)
}

const TIME = /\b([01]?\d|2[0-3]):([0-5]\d)\b/
const LENGTH = /\b(?:(\d+)\s?h(?:\s?(\d+)\s?m?)?|(\d+)\s?m(?:in)?)\b/i
const TAG = /#(\w+)/

/** The minute a typed clock time means, on the nearest quarter of an hour. */
const timeIn = (text: string) => {
  const found = TIME.exec(text)
  if (found === null) return null
  return Math.round((Number(found[1]) * 60 + Number(found[2])) / STEP) * STEP
}

const lengthIn = (text: string) => {
  const found = LENGTH.exec(text)
  if (found === null) return 30
  const minutes = Number(found[1] ?? 0) * 60 + Number(found[2] ?? found[3] ?? 0)
  return Math.min(240, Math.max(STEP, Math.round(minutes / STEP) * STEP))
}

const categoryIn = (text: string): CategoryId => {
  const tag = TAG.exec(text)?.[1]?.toLowerCase()
  return (
    CATEGORIES.find(({ id, name }) => id === tag || name.toLowerCase().startsWith(tag ?? "?"))
      ?.id ?? "admin"
  )
}

const bare = (text: string) =>
  text.replace(TIME, "").replace(LENGTH, "").replace(TAG, "").replaceAll(/\s+/g, " ").trim()

/** Runs a typed line and says what came of it. */
export const run = (tide: Tide, line: string): { readonly ok: boolean; readonly text: string } => {
  const typed = line.trim()
  const word = (typed.split(" ")[0] ?? "").toLowerCase()
  const rest = typed.slice(word.length).trim()
  const no = (text: string) => ({ ok: false, text })
  const yes = (text: string) => ({ ok: true, text })

  /** Why a slot cannot be taken, or null when it is free. */
  const refusal = (id: string | null, start: number, minutes: number) => {
    if (start < DAY_START || start + minutes > DAY_END)
      return "The card runs from 06:00 to 24:00. Choose a time inside it."
    const clash = clashAt(tide.tasks, id, start, minutes)
    if (clash === undefined) return null
    const free = nearestFree(tide.tasks, id, minutes, start)
    return `“${clash.title}” is punched there.${free === null ? "" : ` ${clock(free)} is free.`}`
  }

  if (word === "") return no("Type a command, such as “start chapter”.")
  if (word === "add") {
    const title = bare(rest)
    if (title === "") return no("Add what? Type “add Buy milk 15m 17:00”.")
    const minutes = lengthIn(rest)
    const start = timeIn(rest)
    const reason = start === null ? null : refusal(null, start, minutes)
    if (reason !== null) return no(reason)
    tide.save(null, { title, minutes, start, category: categoryIn(rest) })
    return yes(
      `Added “${title}”, ${length(minutes)}, ${start === null ? "to the queue" : `at ${clock(start)}`}.`,
    )
  }
  if (word === "week" || word === "card") {
    tide.setView(word === "card" ? "card" : "week")
    return yes(word === "card" ? "Today’s card." : "The past week.")
  }
  if (word === "pause" || word === "stop") {
    if (tide.timed === undefined) return no("No timer is running. Type “start” and a task.")
    if (word === "pause") tide.pause()
    else tide.stop()
    return yes(`${word === "pause" ? "Paused" : "Stopped"} “${tide.timed.title}”.`)
  }
  if (!ABOUT_A_TASK.includes(word))
    return no(`“${word}” is no command. Try add, start, stop, done, move, queue, remove or week.`)

  const wanted = (word === "move" ? bare(rest) : rest).toLowerCase()
  const matches = tide.tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  const task =
    wanted === ""
      ? tide.focus
      : (matches.find((one) => !one.done || word === "remove") ?? matches[0])
  if (task === undefined) return no(`No task matches “${rest}”.`)

  if (word === "start") {
    tide.start(task.id)
    return yes(`Running “${task.title}”.`)
  }
  if (word === "done") {
    if (task.done) return no(`“${task.title}” is done already.`)
    tide.toggle(task.id)
    return yes(`Done: “${task.title}”.`)
  }
  if (word === "remove") {
    tide.remove(task.id)
    return yes(`Removed “${task.title}”.`)
  }
  if (word === "queue") {
    if (task.start === null) return no(`“${task.title}” is in the queue already.`)
    tide.unschedule(task.id)
    return yes(`“${task.title}” is back in the queue.`)
  }
  const start = timeIn(rest)
  if (start === null) return no(`Move it when? Type “move ${task.title} 16:30”.`)
  const reason = refusal(task.id, start, task.minutes)
  if (reason !== null) return no(reason)
  tide.save(task.id, {
    title: task.title,
    category: task.category,
    minutes: task.minutes,
    start,
  })
  return yes(`“${task.title}” is punched in at ${clock(start)}.`)
}
