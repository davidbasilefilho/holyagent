import { CATEGORIES, type Category, type Task } from "../../_tide/data"
import { clashAt, nearestFree, snap } from "../../_tide/schedule"
import { clock, DAY_END, DAY_START, duration, span, STEP } from "../../_tide/time"
import type { Tide } from "../../_tide/use-tide"

/** What the command line answers. */
export interface Reply {
  readonly ok: boolean
  readonly text: string
}

/** The commands shown beside the card, each a line that can be run as it is written. */
export const EXAMPLES = [
  { line: "add Pay rent 15m at 16:00", about: "plan a new task" },
  { line: "start Mira", about: "punch in" },
  { line: "pause", about: "hold the timer" },
  { line: "stop", about: "punch out" },
  { line: "done grant", about: "finish a task" },
  { line: "move market 13:00", about: "to another hour" },
] as const

const VERBS = ["add", "start", "pause", "stop", "done", "move", "queue", "remove", "day", "week"]
const TAKES_TASK = new Set(["start", "done", "move", "queue", "remove"])

const ok = (text: string): Reply => ({ ok: true, text })
const no = (text: string): Reply => ({ ok: false, text })

const minutesIn = (text: string) => {
  const found = /^(?:(\d+)h)?(?:(\d+)m?)?$/i.exec(text)
  if (!found || (found[1] === undefined && found[2] === undefined)) return null
  // A bare number is a length only with its unit, so "Read 1984" keeps its name.
  if (found[1] === undefined && !/m$/i.test(text)) return null
  return Number(found[1] ?? 0) * 60 + Number(found[2] ?? 0)
}

const timeIn = (text: string) => {
  const found = /^(\d{1,2})[:.](\d{2})$/.exec(text)
  if (!found) return null
  const minutes = Number(found[1]) * 60 + Number(found[2])
  return minutes >= DAY_START && minutes < DAY_END ? minutes : null
}

const taskFor = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.toLowerCase()
  return (
    tasks.find((task) => task.title.toLowerCase() === wanted) ??
    tasks.find((task) => !task.done && task.title.toLowerCase().includes(wanted)) ??
    tasks.find((task) => task.title.toLowerCase().includes(wanted))
  )
}

/** Where a task can go, or the reply that says why it cannot. */
const slotFor = (tasks: ReadonlyArray<Task>, id: string | null, minutes: number, at: number) => {
  const start = snap(at, minutes)
  const clash = clashAt(tasks, id, start, minutes)
  if (clash === undefined) return { start, refusal: null }
  const near = nearestFree(tasks, id, minutes, start)
  const hint = near === null ? "The card is full" : `Free: ${clock(near)}`
  return { start: null, refusal: no(`${clock(start)} is taken by ${clash.title}. ${hint}`) }
}

const add = (tide: Tide, words: ReadonlyArray<string>): Reply => {
  let minutes = 30
  let category: Category = "work"
  let at: number | null = null
  const name: Array<string> = []
  for (const word of words) {
    const length = minutesIn(word)
    const time = timeIn(word)
    const kind = CATEGORIES.find((one) => `#${one}` === word.toLowerCase())
    if (length !== null) minutes = Math.min(240, Math.max(STEP, Math.ceil(length / STEP) * STEP))
    else if (time !== null) at = time
    else if (kind !== undefined) category = kind
    else name.push(word)
  }
  if (at !== null && name.at(-1)?.toLowerCase() === "at") name.pop()
  const title = name.join(" ").slice(0, 60)
  if (title === "") return no("Name the task: add Call the bank 15m at 16:00")
  if (at === null) {
    tide.add({ title, category, minutes, start: null })
    return ok(`Queued ${title}, ${duration(minutes)}`)
  }
  const { start, refusal } = slotFor(tide.tasks, null, minutes, at)
  if (refusal !== null) return refusal
  tide.add({ title, category, minutes, start })
  return ok(`Added ${title}, ${span(start, minutes)}`)
}

const move = (tide: Tide, task: Task, at: number | null): Reply => {
  if (at === null) return no(`Say when: move ${task.title} 15:00`)
  const { start, refusal } = slotFor(tide.tasks, task.id, task.minutes, at)
  if (refusal !== null) return refusal
  tide.settle(task, start)
  return ok(`Moved ${task.title} to ${span(start, task.minutes)}`)
}

/** Whether a suggested line is only a beginning: a verb without its task, or a move without its time. */
export const isUnfinished = (line: string) => {
  const [verb = "", ...rest] = line.trim().split(/\s+/)
  return verb === "move" || (rest.length === 0 && (verb === "add" || TAKES_TASK.has(verb)))
}

/** Runs one typed line. */
export const run = (tide: Tide, line: string, show: (view: "card" | "week") => void): Reply => {
  const [first = "", ...rest] = line.trim().split(/\s+/)
  const verb = first.toLowerCase()
  if (verb === "") return no("Type a command, such as start grant")
  if (verb === "add") return add(tide, rest)
  if (verb === "day" || verb === "week") {
    show(verb === "day" ? "card" : "week")
    return ok(verb === "day" ? "Today’s card" : "Last week’s cards")
  }
  if (verb === "pause" || verb === "stop") {
    if (tide.active === null) return no("Nothing is running")
    if (verb === "pause" && !tide.running) return no("Already paused")
    const { title } = tide.active
    if (verb === "pause") tide.pause()
    else tide.stop()
    return ok(`${verb === "pause" ? "Paused" : "Stopped"} ${title}`)
  }
  if (!TAKES_TASK.has(verb)) return no(`No command “${first}”. Try ${VERBS.join(", ")}`)
  const at = verb === "move" ? timeIn(rest.at(-1) ?? "") : null
  const words = at === null ? rest : rest.slice(0, rest.at(-2)?.toLowerCase() === "to" ? -2 : -1)
  const named = words.join(" ")
  const task = named === "" ? tide.focus : taskFor(tide.tasks, named)
  if (task === null || task === undefined)
    return no(named === "" ? `Name a task to ${verb}` : `No task matches “${named}”`)
  if (verb === "move") return move(tide, task, at)
  if (verb === "start") {
    tide.start(task)
    return ok(`Started ${task.title}`)
  }
  if (verb === "done") {
    tide.setDone(task, true)
    return ok(`Done: ${task.title}`)
  }
  if (verb === "queue") {
    if (task.start === null) return no(`${task.title} is in the queue already`)
    tide.settle(task, null)
    return ok(`${task.title} is back in the queue`)
  }
  tide.remove(task)
  return ok(`Removed ${task.title}`)
}

/** The lines that could follow what is typed so far. */
export const suggest = (tasks: ReadonlyArray<Task>, text: string): ReadonlyArray<string> => {
  const typed = text.toLowerCase().trimStart()
  const verb = typed.split(/\s+/)[0] ?? ""
  if (typed === "") return []
  if (!typed.includes(" ")) return VERBS.filter((one) => one.startsWith(verb) && one !== typed)
  if (!TAKES_TASK.has(verb)) return []
  const named = typed.slice(verb.length).trim()
  return tasks
    .filter((task) => !task.done && task.title.toLowerCase().includes(named))
    .map((task) => `${verb} ${task.title}`)
    .filter((line) => line.toLowerCase() !== typed)
    .slice(0, 6)
}
