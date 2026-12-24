import { CATEGORIES, SLOT, type Task } from "../../tide/data"
import type { Planner } from "../../tide/planner"
import { nearestFree } from "../../tide/time"

/** What the command line does besides changing the plan. */
export interface Desk {
  readonly showWeek: (week: boolean) => void
  readonly edit: (id: string) => void
}

/** The phrases on the wall: pressing one types it. */
export const PHRASES = [
  { phrase: "add call mum 30m at 15:00", does: "adds a task" },
  { phrase: "start newsletter", does: "runs the timer" },
  { phrase: "stop", does: "stops it" },
  { phrase: "move lunch to 13:00", does: "moves a task" },
  { phrase: "done receipts", does: "finishes it" },
] as const

/** The verbs that need a task after them, and those that stand alone. */
const ON_TASKS = ["start", "done", "move", "queue", "edit", "remove"] as const
const ALONE = ["pause", "resume", "stop", "undo", "day", "week"] as const

const TIME = /\b(?:at|to)\s+(\d{1,2})(?::(\d{2}))?\s*$/i
const LENGTH = /\b(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes)?)?)?\b/gi
const KIND = /#(\w+)/

const matches = (tasks: ReadonlyArray<Task>, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return tasks
    .filter((task) => words.every((word) => task.title.toLowerCase().includes(word)))
    .toSorted((one, other) => Number(one.done) - Number(other.done))
}

/** What could be meant so far, as whole phrases. */
export const suggest = (input: string, tasks: ReadonlyArray<Task>) => {
  const text = input.trimStart().toLowerCase()
  if (text === "") return []
  const [verb = "", ...rest] = text.split(" ")
  if (rest.length === 0)
    return ["add", ...ON_TASKS, ...ALONE].filter((name) => name.startsWith(verb) && name !== verb)
  if (!ON_TASKS.some((name) => name === verb)) return []
  const query = rest.join(" ")
  return matches(tasks, query)
    .map((task) => `${verb} ${task.title}`)
    .filter((phrase) => phrase.toLowerCase() !== text)
    .slice(0, 6)
}

const minutesOf = (found: RegExpExecArray) => Number(found[1]) * 60 + Number(found[2] ?? 0)

/** The first length named in a phrase, in minutes, and the phrase without it. */
const takeLength = (text: string) => {
  for (const found of text.matchAll(LENGTH)) {
    if (found[1] === undefined && found[2] === undefined) continue
    const minutes = Number(found[1] ?? 0) * 60 + Number(found[2] ?? 0)
    return { minutes, rest: text.replace(found[0], " ") }
  }
  return { minutes: null, rest: text }
}

/** Runs one phrase. Its answer is the planner's notice; false keeps the phrase for a correction. */
export const run = (input: string, planner: Planner, desk: Desk): boolean => {
  const { dispatch, tasks, session, focusTask } = planner
  const [verb = "", ...words] = input.trim().split(/\s+/)
  const rest = words.join(" ")
  const refuse = (text: string) => {
    dispatch({ type: "say", text, tone: "problem" })
    return false
  }
  const name = verb.toLowerCase()

  if (name === "add") {
    const at = TIME.exec(rest)
    const kind = KIND.exec(rest)
    const { minutes, rest: words2 } = takeLength(rest.replace(TIME, " ").replace(KIND, " "))
    const title = words2.replace(/\s+/g, " ").trim()
    if (title === "") return refuse("Name the task: add call mum 30m at 15:00")
    const duration = Math.min(240, Math.max(SLOT, Math.round((minutes ?? 30) / SLOT) * SLOT))
    const category =
      CATEGORIES.find(({ id }) => kind?.[1] !== undefined && id.startsWith(kind[1].toLowerCase()))
        ?.id ?? "work"
    const start = at === null ? null : nearestFree(tasks, null, minutesOf(at), duration)
    dispatch({
      type: "add",
      draft: { title: title.charAt(0).toUpperCase() + title.slice(1), category, duration, start },
    })
    return true
  }

  switch (name) {
    case "pause":
    case "stop":
      if (session === null) return refuse("No timer is running.")
      dispatch({ type: name })
      return true
    case "resume":
      if (session === null) return refuse("No timer is paused.")
      dispatch({ type: "resume" })
      return true
    case "undo":
      dispatch({ type: "undo" })
      return true
    case "day":
    case "week":
      desk.showWeek(name === "week")
      return true
    default:
  }

  if (!ON_TASKS.some((known) => known === name))
    return refuse(`"${verb}" is no command. Try add, start, stop, move, done or week.`)
  const at = name === "move" ? TIME.exec(rest) : null
  const query = name === "move" ? rest.replace(TIME, "").trim() : rest
  const task = query === "" ? focusTask : matches(tasks, query)[0]
  if (task === undefined) return refuse(`No task is called "${query}".`)
  const { id } = task
  switch (name) {
    case "start":
      dispatch({ type: "start", id })
      return true
    case "done":
      if (task.done) return refuse(`${task.title} is done already.`)
      dispatch({ type: "toggleDone", id })
      return true
    case "queue":
      dispatch({ type: "unschedule", id })
      return true
    case "remove":
      dispatch({ type: "remove", id })
      return true
    case "edit":
      desk.edit(id)
      return true
    default: {
      if (at === null) return refuse("Say when: move lunch to 13:00")
      const start = nearestFree(tasks, id, minutesOf(at), task.duration)
      if (start === null) return refuse(`The day has no room for ${task.title}.`)
      dispatch({ type: "schedule", id, start })
      return true
    }
  }
}
