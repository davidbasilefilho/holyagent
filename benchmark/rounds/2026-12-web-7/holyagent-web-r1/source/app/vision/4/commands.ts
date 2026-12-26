import { CATEGORIES, type Category, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { conflictMessage, findConflict, snap } from "../../tide/plan"
import { clock } from "../../tide/time"
import type { Planner } from "../../tide/use-planner"

/** Phrases that work, listed on the page. Pressing one puts it on the command line. */
export const EXAMPLES = [
  { phrase: "add Buy milk 15m", use: "new task" },
  { phrase: "start guide", use: "run timer" },
  { phrase: "stop", use: "end timer" },
  { phrase: "move lunch 13:00", use: "new slots" },
  { phrase: "done dentist", use: "tick off" },
  { phrase: "remove herbs", use: "bin it" },
  { phrase: "week", use: "the pile" },
] as const

export type CardView = "day" | "week"

const TIME = /^@?(\d{1,2})(?::(\d{2}))?$/
const LENGTH = /^(?:(\d+)h)?(?:(\d+)m?)?$/

const readTime = (word: string | undefined) => {
  const match = TIME.exec(word ?? "")
  if (!match) return null
  return snap(Number(match[1]) * 60 + Number(match[2] ?? 0))
}

const readLength = (word: string) => {
  const match = LENGTH.exec(word)
  if (!match || (match[1] === undefined && !word.endsWith("m"))) return null
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
  return Math.min(240, Math.max(STEP, Math.ceil(minutes / STEP) * STEP))
}

const readCategory = (word: string): Category | undefined =>
  word.startsWith("#")
    ? CATEGORIES.find((category) => category.startsWith(word.slice(1).toLowerCase()))
    : undefined

/** Finds the one task a typed name means, or says why there is none. */
const findTask = (planner: Planner, name: string): Task | string => {
  if (name === "") return planner.focusTask ?? "Name a task, such as start guide."
  const wanted = name.toLowerCase()
  const found = planner.tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  const open = found.filter((task) => !task.done)
  const matches = open.length > 0 ? open : found
  const [first] = matches
  if (!first) return `No task is called "${name}". Type part of a name on the card or in the queue.`
  if (matches.length > 1) return `${matches.length} tasks match "${name}". Type more of the name.`
  return first
}

const slotProblem = (
  planner: Planner,
  id: string | null,
  start: number,
  minutes: number,
): string | null => {
  if (start < DAY_START || start + minutes > DAY_END)
    return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}.`
  const conflict = findConflict(planner.tasks, id, start, minutes)
  return conflict ? conflictMessage(conflict) : null
}

const add = (planner: Planner, words: ReadonlyArray<string>) => {
  let minutes = 30
  let start: number | null = null
  let category: Category = "admin"
  const title: Array<string> = []
  words.forEach((word, index) => {
    const length = readLength(word)
    const time = words[index - 1] === "at" || word.startsWith("@") ? readTime(word) : null
    const named = readCategory(word)
    if (time !== null) start = time
    else if (length !== null) minutes = length
    else if (named) category = named
    else if (word !== "at" || readTime(words[index + 1]) === null) title.push(word)
  })
  if (title.length === 0) return "Name the task, such as add Water the plants 30m."
  if (start !== null) {
    const problem = slotProblem(planner, null, start, minutes)
    if (problem !== null) return problem
  }
  planner.select(planner.save(null, { title: title.join(" "), category, minutes, start }))
  return null
}

const move = (planner: Planner, words: ReadonlyArray<string>) => {
  const time = readTime(words.at(-1))
  if (time === null) return "Say when, such as move lunch 13:00."
  const task = findTask(
    planner,
    words
      .slice(0, -1)
      .filter((word) => word !== "to" && word !== "at")
      .join(" "),
  )
  if (typeof task === "string") return task
  const problem = slotProblem(planner, task.id, time, task.minutes)
  if (problem !== null) return problem
  planner.schedule(task, time)
  planner.select(task.id)
  return null
}

/** Runs a typed phrase. Gives null when it worked, or what to type instead. */
export const runCommand = (
  phrase: string,
  planner: Planner,
  show: (view: CardView) => void,
): string | null => {
  const [verb = "", ...words] = phrase.trim().split(/\s+/)
  const onTask = (act: (task: Task) => void) => {
    const task = findTask(planner, words.join(" "))
    if (typeof task === "string") return task
    act(task)
    return null
  }
  switch (verb.toLowerCase()) {
    case "add":
      return add(planner, words)
    case "start":
    case "resume":
      return onTask(planner.start)
    case "pause":
      if (!planner.running) return "The timer is not running."
      planner.pause()
      return null
    case "stop":
      if (!planner.active) return "The timer is not running."
      planner.stop()
      return null
    case "done":
      return onTask((task) => planner.complete(task, true))
    case "move":
      return move(planner, words)
    case "queue":
      return onTask((task) => {
        if (task.start !== null) planner.unschedule(task)
      })
    case "remove":
      return onTask(planner.remove)
    case "edit":
      return onTask(planner.openEditor)
    case "day":
    case "week":
      show(verb.toLowerCase() === "week" ? "week" : "day")
      return null
    case "":
      return "Type a command, such as start guide."
    default:
      return `"${verb}" is not a command. Try add, start, stop, move, done or week.`
  }
}
