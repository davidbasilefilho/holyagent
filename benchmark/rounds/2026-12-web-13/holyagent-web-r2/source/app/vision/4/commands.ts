import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  MIN_MINUTES,
  STEP,
  type Task,
} from "../../tide/data"
import { clashAt, clockTime } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"

/** The commands the line knows, with what each one looks like in full. */
export const COMMANDS = [
  { verb: "add", example: "add Write notes 45m at 17:00", does: "New task" },
  { verb: "move", example: "move dentist to 16:30", does: "Punch in a slot" },
  { verb: "start", example: "start review", does: "Run the timer" },
  { verb: "stop", example: "stop", does: "End the run" },
  { verb: "done", example: "done review", does: "Tick a task" },
  { verb: "week", example: "week", does: "Last week" },
] as const

const TAKES_TASK = ["start", "done", "move", "queue", "remove", "edit"]
const BARE = ["pause", "resume", "stop", "day", "week", "help"]

/** What the line can do beyond the day itself. */
export interface Desk {
  readonly tide: Tide
  readonly show: (view: "day" | "week") => void
  readonly edit: (task: Task) => void
}

const findTask = (tide: Tide, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return tide.selected
  const named = tide.tasks.map((task) => ({ task, title: task.title.toLowerCase() }))
  return (
    named.find(({ title }) => title === wanted) ??
    named.find(({ title }) => title.startsWith(wanted)) ??
    named.find(({ title }) => title.includes(wanted))
  )?.task
}

/** Minutes since midnight from `14:30`, `14.30` or `14`. */
const readTime = (text: string) => {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(text)
  if (match === null) return null
  const minutes = Number(match[1]) * 60 + Number(match[2] ?? 0)
  return minutes < DAY_START || minutes >= DAY_END ? null : Math.round(minutes / STEP) * STEP
}

/** Takes the length, start and kind out of the words after `add`; what is left is the title. */
const readDraft = (words: string) => {
  let title = ` ${words} `
  let minutes = 30
  let start: number | null = null
  let category: CategoryId = "deep"
  let wrong: string | null = null
  title = title.replace(/ (?:at|to) (\d{1,2}(?:[:.]\d{2})?) /i, (_, time: string) => {
    start = readTime(time)
    if (start === null) wrong = `${time} is not on the card, which runs 06:00 to 24:00`
    return " "
  })
  title = title.replace(/ (\d+)h(\d{2})?m? /i, (_, hours: string, rest: string | undefined) => {
    minutes = Number(hours) * 60 + Number(rest ?? 0)
    return " "
  })
  title = title.replace(/ (\d+) ?m(?:in)? /i, (_, count: string) => {
    minutes = Number(count)
    return " "
  })
  title = title.replace(/ #(\w+) /, (_, kind: string) => {
    const named = CATEGORIES.find(({ name }) => name.toLowerCase().startsWith(kind.toLowerCase()))
    if (named === undefined)
      wrong = `No kind called ${kind}. Try #deep, #meeting, #admin, #health or #home`
    else category = named.id
    return " "
  })
  minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutes / STEP) * STEP))
  return { title: title.trim(), minutes, start: start as number | null, category, wrong }
}

/** Runs one typed phrase. True when it was understood and the line can be cleared. */
export const runCommand = (line: string, { tide, show, edit }: Desk): boolean => {
  const [verb = "", ...rest] = line.trim().split(/\s+/)
  const words = rest.join(" ")
  const no = (text: string) => {
    tide.say(text)
    return false
  }
  switch (verb.toLowerCase()) {
    case "add": {
      const { wrong, ...draft } = readDraft(words)
      if (wrong !== null) return no(wrong)
      if (draft.title === "") return no("Add what? Try: add Write notes 45m at 17:00")
      if (draft.start !== null) {
        const clash = clashAt(tide.tasks, draft.start, draft.minutes)
        if (clash !== undefined)
          return no(`Slot taken at ${clockTime(draft.start)}: ${clash.title} is there`)
        if (draft.start + draft.minutes > DAY_END) return no("That runs past midnight")
      }
      show("day")
      tide.add(draft)
      return true
    }
    case "start":
    case "resume": {
      if (words === "" && tide.timer !== null) {
        tide.resume()
        tide.say("Running")
        return true
      }
      const task = findTask(tide, words)
      if (task === undefined) return no(`No task matches ${words}`)
      if (task.done) return no(`${task.title} is done already`)
      if (!tide.start(task.id)) return false
      if (task.start !== null) tide.say(`${task.title} is running`)
      return true
    }
    case "pause":
      if (!tide.running) return no("Nothing is running")
      tide.pause()
      tide.say("Paused")
      return true
    case "stop":
      if (tide.timer === null) return no("Nothing is running")
      tide.stop()
      return true
    case "done": {
      const task = findTask(tide, words)
      if (task === undefined) return no(`No task matches ${words}`)
      if (task.done) return no(`${task.title} is done already`)
      tide.toggleDone(task.id)
      return true
    }
    case "move": {
      const match = /^(.*?)\s*(?:at|to)\s+(\S+)$/i.exec(words)
      const start = readTime(match?.[2] ?? "")
      const task = findTask(tide, match?.[1] ?? words)
      if (task === undefined) return no(`No task matches ${match?.[1] ?? words}`)
      if (start === null) return no(`Move it where? Try: move ${task.title} to 16:30`)
      if (start + task.minutes > DAY_END) return no("That runs past midnight")
      show("day")
      return tide.place(task.id, start)
    }
    case "queue": {
      const task = findTask(tide, words)
      if (task === undefined) return no(`No task matches ${words}`)
      if (task.start === null) return no(`${task.title} is in the queue already`)
      tide.unschedule(task.id)
      return true
    }
    case "remove": {
      const task = findTask(tide, words)
      if (task === undefined) return no(`No task matches ${words}`)
      tide.remove(task.id)
      return true
    }
    case "edit": {
      const task = findTask(tide, words)
      if (task === undefined) return no(`No task matches ${words}`)
      edit(task)
      return true
    }
    case "week":
      show("week")
      tide.say("Last week, 14 to 20 December")
      return true
    case "day":
      show("day")
      tide.say("Today's card")
      return true
    case "":
      return no("Type a command, or press the down arrow to see them")
    default:
      return no(`No command called ${verb}. Try add, move, start, stop, done or week`)
  }
}

/** What the line offers while a phrase is typed: whole commands, then the tasks they take. */
export const suggest = (line: string, tide: Tide): ReadonlyArray<string> => {
  const typed = line.trimStart().toLowerCase()
  const [verb = "", ...rest] = typed.split(" ")
  if (rest.length > 0 && TAKES_TASK.includes(verb)) {
    const wanted = rest.join(" ")
    return tide.tasks
      .filter((task) => (verb === "start" || verb === "done" ? !task.done : true))
      .filter((task) => verb !== "queue" || task.start !== null)
      .filter((task) => task.title.toLowerCase().includes(wanted))
      .map((task) => `${verb} ${task.title}`)
      .filter((phrase) => phrase.toLowerCase() !== typed)
      .slice(0, 6)
  }
  if (rest.length > 0) return []
  const phrases = [
    ...COMMANDS.map(({ example }) => example),
    ...["queue", "remove", "edit"].map((name) => `${name} `),
    ...BARE.filter((name) => !["stop", "week", "help"].includes(name)),
  ]
  return phrases.filter((phrase) => phrase.startsWith(typed) && phrase !== typed).slice(0, 7)
}
