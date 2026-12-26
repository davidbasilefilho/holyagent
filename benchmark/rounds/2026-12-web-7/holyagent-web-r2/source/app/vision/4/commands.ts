import { CATEGORY_IDS, DAY_END, DAY_START, MAX_MINUTES, SLOT, type Task } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { clashAt, clock, nearestFree, snap } from "../../tide/time"

/** The commands shown beside the card, each a line that works as it stands. */
export const EXAMPLES = [
  { line: "add Water the plants 15m at 16:30 #home", does: "Add a task" },
  { line: "start swim", does: "Focus on a task" },
  { line: "stop", does: "Stop the timer" },
  { line: "move swim at 19:00", does: "Give it another time" },
  { line: "week", does: "See the week" },
] as const

const HELP = "Try: add, start, pause, stop, done, move, queue, remove, day or week."

const LENGTH = /(?:^|\s)(?:(\d+)\s?h(?:\s?(\d+)\s?m?)?|(\d+)\s?m(?:in)?)(?=\s|$)/i
const TIME = /(?:^|\s)(?:at\s|@)\s?(\d{1,2})(?:[:.](\d{2}))?(?=\s|$)/i
const TAG = /(?:^|\s)#(\w+)/

const cut = (text: string, pattern: RegExp) => ({
  found: pattern.exec(text),
  rest: text.replace(pattern, " ").replace(/\s+/g, " ").trim(),
})

const startOf = (match: RegExpExecArray | null) =>
  match === null ? null : snap(Number(match[1]) * 60 + Number(match[2] ?? 0))

const minutesOf = (match: RegExpExecArray | null) => {
  if (match === null) return 30
  const minutes =
    match[3] === undefined ? Number(match[1]) * 60 + Number(match[2] ?? 0) : Number(match[3])
  return Math.min(MAX_MINUTES, Math.max(SLOT, Math.ceil(minutes / SLOT) * SLOT))
}

/** The task a few typed letters mean: open ones first, and those that begin with them. */
const taskFor = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.toLowerCase()
  const score = (task: Task) =>
    (task.done ? 0 : 2) + (task.title.toLowerCase().startsWith(wanted) ? 1 : 0)
  return (
    tasks
      .filter((task) => wanted !== "" && task.title.toLowerCase().includes(wanted))
      .toSorted((a, b) => score(b) - score(a))[0] ?? null
  )
}

/** Why a start does not work, with the nearest one that does, or null when it is free. */
const problemWith = (tide: Tide, start: number, minutes: number, ignoreId?: string) => {
  if (start < DAY_START || start + minutes > DAY_END)
    return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}.`
  const clash = clashAt(tide.tasks, start, minutes, ignoreId)
  if (clash === null) return null
  const free = nearestFree(tide.tasks, start, minutes, ignoreId)
  return `${clock(start)} is taken by “${clash.title}”.${free === null ? "" : ` ${clock(free)} is free.`}`
}

/** Runs a typed line. Gives what went wrong, or null when it did what it says. */
export const run = (
  tide: Tide,
  line: string,
  show: (view: "day" | "week") => void,
): string | null => {
  const [verb = "", ...words] = line.trim().split(/\s+/)
  const text = words.join(" ")
  const command = verb.toLowerCase()

  if (command === "" || command === "help") return HELP
  if (command === "day" || command === "week") {
    show(command)
    return null
  }
  if (command === "pause" || command === "stop") {
    if (tide.timer === null) return "The timer is not on a task."
    if (command === "pause") tide.pause()
    else tide.stop()
    return null
  }
  if (command === "add") {
    const tag = cut(text, TAG)
    const time = cut(tag.rest, TIME)
    const size = cut(time.rest, LENGTH)
    const category = CATEGORY_IDS.find((id) => tag.found?.[1]?.toLowerCase().startsWith(id))
    const start = startOf(time.found)
    const minutes = minutesOf(size.found)
    if (size.rest === "") return "Name the task: add Water the plants 15m at 16:30."
    const problem = start === null ? null : problemWith(tide, start, minutes)
    if (problem !== null) return problem
    tide.add({ title: size.rest, category: category ?? "home", minutes, start })
    return null
  }

  const time = cut(text, TIME)
  const words2 = command === "move" ? time.rest : text
  const task =
    words2 === "" && ["start", "done"].includes(command) ? tide.focus : taskFor(tide.tasks, words2)
  if (!["start", "done", "move", "queue", "remove"].includes(command))
    return `“${verb}” is no command. ${HELP}`
  if (task === null) return words2 === "" ? "Name the task." : `No task matches “${words2}”.`

  if (command === "start") tide.start(task.id)
  if (command === "done") tide.toggleDone(task.id)
  if (command === "queue") tide.unplace(task.id)
  if (command === "remove") tide.remove(task.id)
  if (command === "move") {
    const start = startOf(time.found)
    if (start === null) return `Say when: move ${task.title} at 15:00.`
    const problem = problemWith(tide, start, task.minutes, task.id)
    if (problem !== null) return problem
    tide.place(task.id, start)
  }
  return null
}
