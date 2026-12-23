import { CATEGORIES, type Category, type Task } from "../../tide/data"
import { fitsAt, type Tide } from "../../tide/planner"
import { clamp, clockText, DAY_END, DAY_START, STEP } from "../../tide/time"

/** A command the line understands, with an example that can be put on it. */
export interface CommandHelp {
  readonly phrase: string
  readonly does: string
  /** What is typed onto the line when it is picked from the list. */
  readonly fill: string
}

export const COMMANDS: ReadonlyArray<CommandHelp> = [
  { phrase: "add name 30m @14:00", does: "Add a task", fill: "add " },
  { phrase: "start name", does: "Start focus", fill: "start " },
  { phrase: "pause", does: "Pause focus", fill: "pause" },
  { phrase: "stop", does: "Stop focus", fill: "stop" },
  { phrase: "done name", does: "Mark done", fill: "done " },
  { phrase: "move name 14:00", does: "Punch into the card", fill: "move " },
  { phrase: "queue name", does: "Take off the card", fill: "queue " },
  { phrase: "remove name", does: "Remove", fill: "remove " },
  { phrase: "week", does: "Show the week", fill: "week" },
]

const TIME = /(?:^|\s)@?(\d{1,2}):(\d{2})\b/
const LENGTH = /(?:^|\s)(\d{1,3})\s?(m|min|h)\b/i
const KIND = /(?:^|\s)#(\w+)\b/

const timeIn = (words: string) => {
  const found = TIME.exec(words)
  return found === null
    ? null
    : Math.round((Number(found[1]) * 60 + Number(found[2])) / STEP) * STEP
}

/** The tasks whose name holds `words`, an exact name first. */
const matching = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return []
  const exact = tasks.filter((task) => task.title.toLowerCase() === wanted)
  return exact.length > 0
    ? exact
    : tasks.filter((task) => task.title.toLowerCase().includes(wanted))
}

/** Runs one typed phrase. Gives whether it was understood, so a wrong one stays on the line. */
export const runCommand = (
  phrase: string,
  tide: Tide,
  show: (view: "day" | "week") => void,
): boolean => {
  const [verb = "", ...others] = phrase.trim().split(/\s+/)
  const rest = others.join(" ")
  const refuse = (text: string) => {
    tide.say(text, true)
    return false
  }
  /** Runs `then` on the one task `words` names, or on the subject when none is named. */
  const withTask = (words: string, then: (task: Task) => void) => {
    if (words.trim() === "") {
      if (tide.subject === null) return refuse(`Name a task, such as “${verb} swim”.`)
      then(tide.subject)
      return true
    }
    const found = matching(tide.tasks, words)
    const [task] = found
    if (task === undefined) return refuse(`No task is called “${words.trim()}”.`)
    if (found.length > 1)
      return refuse(`“${words.trim()}” is in ${found.length} names. Type more of the one you mean.`)
    then(task)
    return true
  }

  switch (verb.toLowerCase()) {
    case "":
      return false
    case "add": {
      const start = timeIn(rest)
      const length = LENGTH.exec(rest)
      const kind = KIND.exec(rest)?.[1]?.toLowerCase()
      const title = rest.replace(TIME, "").replace(LENGTH, "").replace(KIND, "").trim()
      if (title === "") return refuse("Name the task, such as “add water the plants 15m”.")
      const minutes =
        length === null ? 30 : Number(length[1]) * (length[2]?.toLowerCase() === "h" ? 60 : 1)
      const duration = clamp(Math.ceil(minutes / STEP) * STEP, STEP, 240)
      const category: Category = CATEGORIES.find((candidate) => candidate === kind) ?? "admin"
      if (start !== null && !fitsAt(tide.tasks, null, start, duration))
        return refuse(
          `${duration} min at ${clockText(start)} is taken or outside ${clockText(DAY_START)} to ${clockText(DAY_END)}.`,
        )
      tide.add({ title, category, duration, start })
      return true
    }
    case "start":
      return withTask(rest, (task) => tide.start(task.id))
    case "pause":
      if (!tide.running) return refuse("Nothing is running.")
      tide.pause()
      return true
    case "stop":
      if (tide.focus === null) return refuse("Nothing is running.")
      tide.stop()
      return true
    case "done":
      return withTask(rest, (task) => tide.toggleDone(task.id))
    case "move": {
      const start = timeIn(rest)
      if (start === null) return refuse("Say when, such as “move swim 17:00”.")
      return withTask(rest.replace(TIME, ""), (task) => tide.place(task.id, start))
    }
    case "queue":
      return withTask(rest, (task) => tide.shelve(task.id))
    case "remove":
      return withTask(rest, (task) => tide.remove(task.id))
    case "week":
    case "day":
      show(verb.toLowerCase() === "week" ? "week" : "day")
      return true
    default:
      return refuse(`“${verb}” is not a command. The list on the left has all of them.`)
  }
}
