import { CATEGORIES, type Category, type Task } from "../../tide/data"
import { clamp, clock, DAY_END, DAY_START, SLOT } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"

/** What the command line understands, with an example of each that runs as it stands. */
export const COMMANDS: ReadonlyArray<{ readonly example: string; readonly what: string }> = [
  { example: "add water plants 15m @16:00 #home", what: "Add a task" },
  { example: "start interview", what: "Start the timer" },
  { example: "pause", what: "Hold it, or stop" },
  { example: "move lunch 13:00", what: "Give a time" },
  { example: "queue lunch", what: "Take off the card" },
  { example: "done budget", what: "Finish a task" },
  { example: "drop invoices", what: "Remove a task" },
  { example: "week", what: "Or day, or now" },
]

const TIME = /^@?(\d{1,2})[:.](\d{2})$/
const LENGTH = /^(?:(\d+)h)?(?:(\d+)m(?:in)?)?$/

const timeOf = (word: string) => {
  const match = TIME.exec(word)
  if (!match) return undefined
  return Math.round((Number(match[1]) * 60 + Number(match[2])) / SLOT) * SLOT
}

const lengthOf = (word: string) => {
  const match = LENGTH.exec(word)
  if (!match || word === "") return undefined
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
  return clamp(Math.round(minutes / SLOT) * SLOT, SLOT, 240)
}

const categoryOf = (word: string): Category | undefined =>
  word.startsWith("#")
    ? CATEGORIES.find(({ id, name }) => {
        const wanted = word.slice(1)
        return id.startsWith(wanted) || name.toLowerCase().startsWith(wanted)
      })?.id
    : undefined

/** What a typed line asks of the page around the day itself. */
export interface Page {
  readonly showWeek: (week: boolean) => void
  readonly showNow: () => void
}

/** Runs one line. What came of it is said through the day's own messages. */
export const runCommand = (line: string, tide: Tide, page: Page) => {
  const [verb = "", ...words] = line.trim().toLowerCase().split(/\s+/)
  const given = line.trim().split(/\s+/).slice(1)

  /** The task the words name: one still open before one that is done. */
  const named = (names: ReadonlyArray<string>): Task | undefined => {
    if (names.length === 0) return tide.focus
    const wanted = names.join(" ")
    const found = tide.tasks.filter((task) => task.title.toLowerCase().includes(wanted))
    return found.find((task) => !task.done) ?? found[0]
  }
  const withTask = (names: ReadonlyArray<string>, run: (task: Task) => void) => {
    const task = named(names)
    if (task) run(task)
    else tide.say(`No task has “${names.join(" ")}” in its name.`)
  }
  const place = (task: Task, wanted: number) => {
    const start = clamp(wanted, DAY_START, DAY_END - task.minutes)
    const blocker = tide.overlap(task.id, start, task.minutes)
    if (blocker) tide.say(`${clock(start)} is taken by “${blocker.title}”.`)
    else tide.schedule(task.id, start)
  }

  switch (verb) {
    case "":
      return
    case "add": {
      let minutes = 30
      let start: number | null = null
      let category: Category = "admin"
      const title: Array<string> = []
      for (const word of given) {
        const lower = word.toLowerCase()
        const time = timeOf(lower)
        const length = lengthOf(lower)
        const kind = categoryOf(lower)
        if (time !== undefined) start = time
        else if (length !== undefined) minutes = length
        else if (kind) category = kind
        else title.push(word)
      }
      const name = title.join(" ")
      if (name === "") return tide.say("Say what to add, such as: add water plants 15m")
      if (start !== null) {
        start = clamp(start, DAY_START, DAY_END - minutes)
        const blocker = tide.overlap(null, start, minutes)
        if (blocker) return tide.say(`${clock(start)} is taken by “${blocker.title}”.`)
      }
      tide.add({
        title: `${name.charAt(0).toUpperCase()}${name.slice(1)}`,
        category,
        minutes,
        start,
      })
      return
    }
    case "start":
    case "resume":
      return withTask(words, (task) => {
        tide.start(task.id)
      })
    case "pause":
      return tide.phase === "running" ? tide.pause() : tide.say("Nothing is running.")
    case "stop":
      return tide.timer ? tide.stop() : tide.say("Nothing is running.")
    case "done":
      return withTask(words, (task) => tide.setDone(task.id, true))
    case "move": {
      const time = timeOf(words.at(-1) ?? "")
      if (time === undefined) return tide.say("Say when, such as: move lunch 13:00")
      return withTask(words.slice(0, -1), (task) => place(task, time))
    }
    case "queue":
      return withTask(words, (task) => tide.unschedule(task.id))
    case "drop":
    case "remove":
      return withTask(words, (task) => tide.remove(task.id))
    case "week":
      return page.showWeek(true)
    case "day":
      return page.showWeek(false)
    case "now":
      page.showWeek(false)
      return page.showNow()
    default:
      return tide.say(`“${verb}” is not a command. The list is beside the card.`)
  }
}
