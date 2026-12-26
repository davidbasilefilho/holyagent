import { CATEGORIES, categoryName, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { conflictAt, type Tide } from "../../tide/store"
import { clockTime, length } from "../../tide/time"

/** What a typed phrase would do: a sentence about it, and the deed unless it cannot be done. */
export interface Reading {
  readonly says: string
  readonly run?: () => string
}

export interface CommandHelp {
  readonly name: string
  readonly rest: string
  /** What pressing it writes on the command line. */
  readonly writes: string
}

export const COMMANDS: ReadonlyArray<CommandHelp> = [
  { name: "add", rest: "name 45m at 14:00 #home", writes: "add " },
  { name: "start", rest: "name", writes: "start " },
  { name: "pause", rest: "", writes: "pause" },
  { name: "stop", rest: "", writes: "stop" },
  { name: "done", rest: "name", writes: "done " },
  { name: "move", rest: "name 16:30", writes: "move " },
  { name: "remove", rest: "name", writes: "remove " },
  { name: "week", rest: "or day", writes: "week" },
]

const TIME = /(?:^|\s)(?:at\s+|@)?(\d{1,2}):(\d{2})(?=\s|$)/i
const LENGTH = /(?:^|\s)(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?(?=\s|$)/gi
const TAG = /(?:^|\s)#(\w+)/

/** Takes the time out of a phrase: the minute it names, and the words that are left. */
const takeTime = (words: string) => {
  const match = TIME.exec(words)
  if (match === null) return { minute: null, rest: words }
  const minute = Number(match[1]) * 60 + Number(match[2])
  return {
    minute: Math.round(minute / STEP) * STEP,
    rest: `${words.slice(0, match.index)} ${words.slice(match.index + match[0].length)}`,
  }
}

const takeLength = (words: string) => {
  for (const match of words.matchAll(LENGTH)) {
    if (match[1] === undefined && match[2] === undefined) continue
    const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
    return {
      minutes: Math.min(240, Math.max(STEP, Math.round(minutes / STEP) * STEP)),
      rest: `${words.slice(0, match.index)} ${words.slice(match.index + match[0].length)}`,
    }
  }
  return { minutes: 30, rest: words }
}

const takeCategory = (words: string) => {
  const tag = TAG.exec(words)?.[1]?.toLowerCase()
  const found = CATEGORIES.find(
    (category) =>
      tag !== undefined && (category.id === tag || category.name.toLowerCase().startsWith(tag)),
  )
  return { category: found?.id ?? ("deep" as const), rest: words.replace(TAG, " ") }
}

const tidy = (words: string) => words.trim().replace(/\s+/g, " ")

/** Why a task cannot take its slots at `minute`, or null when it can. */
const obstacle = (tasks: ReadonlyArray<Task>, id: string | null, minute: number, long: number) => {
  if (minute < DAY_START || minute + long > DAY_END) return "The card runs from 06:00 to 24:00"
  const taken = conflictAt(tasks, id, minute, long)
  return taken === undefined ? null : `Slots taken at ${clockTime(minute)} by ${taken.title}`
}

const VERBS = ["add", "start", "pause", "stop", "done", "move", "remove", "week", "day"]

/** Reads a phrase such as `add Swim 45m at 17:00 #movement`, `start swim` or `stop`. */
export const readCommand = (
  line: string,
  tide: Tide,
  show: (view: "day" | "week") => void,
): Reading => {
  const [verb = "", ...others] = tidy(line).split(" ")
  const words = others.join(" ")
  const command = verb.toLowerCase()
  if (command === "") return { says: "Type a command" }
  if (!VERBS.includes(command))
    return {
      says: VERBS.some((known) => known.startsWith(command))
        ? "Type a command"
        : `No command called ${verb}`,
    }

  const find = (name: string): Task | undefined => {
    const wanted = tidy(name).toLowerCase()
    if (wanted === "") return tide.selected
    const titled = tide.tasks.map((task) => ({ task, title: task.title.toLowerCase() }))
    return (
      titled.find(({ title }) => title.startsWith(wanted)) ??
      titled.find(({ title }) => title.includes(wanted))
    )?.task
  }
  const missing = (name: string): Reading => ({
    says: tidy(name) === "" ? "Name a task" : `No task called ${tidy(name)}`,
  })

  switch (command) {
    case "add": {
      const time = takeTime(` ${words}`)
      const long = takeLength(time.rest)
      const kind = takeCategory(long.rest)
      const title = tidy(kind.rest)
      if (title === "") return { says: "Add what? For example: add Swim 45m at 17:00" }
      const reason =
        time.minute === null ? null : obstacle(tide.tasks, null, time.minute, long.minutes)
      if (reason !== null) return { says: reason }
      const where = time.minute === null ? "in the queue" : `at ${clockTime(time.minute)}`
      const says = `${title}, ${length(long.minutes)}, ${categoryName(kind.category)}, ${where}`
      return {
        says: `Add ${says}`,
        run: () => {
          tide.add({
            title: title.charAt(0).toUpperCase() + title.slice(1),
            category: kind.category,
            duration: long.minutes,
            start: time.minute,
          })
          return `Added ${says}`
        },
      }
    }
    case "start": {
      const task = find(words)
      if (task === undefined) return missing(words)
      return {
        says: `Start the timer on ${task.title}`,
        run: () => {
          tide.start(task)
          return `Punching ${task.title}`
        },
      }
    }
    case "pause":
    case "stop":
      if (tide.timer === null) return { says: "No timer is on" }
      return {
        says: command === "pause" ? "Pause the timer" : "Stop the timer and log the time",
        run: () => {
          if (command === "pause") tide.pause()
          else tide.stop()
          return command === "pause" ? "Timer paused" : "Timer stopped"
        },
      }
    case "done": {
      const task = find(words)
      if (task === undefined) return missing(words)
      return {
        says: `Mark ${task.title} ${task.done ? "open again" : "done"}`,
        run: () => {
          tide.toggle(task)
          return `${task.title} is ${task.done ? "open again" : "done"}`
        },
      }
    }
    case "move": {
      const { minute, rest } = takeTime(` ${words}`)
      const task = find(rest)
      if (task === undefined) return missing(rest)
      if (minute === null) return { says: `Move ${task.title} to what time?` }
      const reason = obstacle(tide.tasks, task.id, minute, task.duration)
      if (reason !== null) return { says: reason }
      return {
        says: `Move ${task.title} to ${clockTime(minute)}`,
        run: () => {
          tide.place(task, minute)
          return `Moved ${task.title} to ${clockTime(minute)}`
        },
      }
    }
    case "remove": {
      const task = find(words)
      if (task === undefined) return missing(words)
      return {
        says: `Remove ${task.title}`,
        run: () => {
          tide.remove(task)
          return `Removed ${task.title}`
        },
      }
    }
    default: {
      const view = command === "week" ? "week" : "day"
      return {
        says: view === "week" ? "Show last week" : "Show today's card",
        run: () => {
          show(view)
          return view === "week" ? "Last week" : "Today's card"
        },
      }
    }
  }
}
