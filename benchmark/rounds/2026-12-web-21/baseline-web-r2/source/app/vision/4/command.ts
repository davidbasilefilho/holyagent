import {
  blockerAt,
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  SLOT,
  spanText,
  type Task,
} from "../../lib/tide"
import type { Tide } from "../../lib/use-tide"

/** What the command line understands, for the list beside the card. */
export const COMMANDS = [
  {
    phrase: "add Call the bank 30m at 16:00 #admin",
    does: "Adds a task. Time and #category are optional.",
  },
  { phrase: "start tide tables", does: "Runs the timer on a task." },
  { phrase: "pause", does: "Holds the timer." },
  { phrase: "stop", does: "Ends the session." },
  { phrase: "move dinner to 19:00", does: "Puts a task at a time." },
  { phrase: "done lunch", does: "Marks a task done." },
  { phrase: "remove dentist", does: "Takes a task away." },
  { phrase: "week", does: "Shows the week. Type day to come back." },
] as const

const LENGTH = /\b(?:(\d+(?:\.5)?)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes)?)?)?\b/i
const TIME = /\b(?:at|to)\s+(\d{1,2})(?::(\d{2}))?\b/i
const TAG = /#(\w+)/

const readTime = (text: string) => {
  const match = TIME.exec(text)
  if (match === null) return null
  return Number(match[1]) * 60 + Number(match[2] ?? 0)
}

const readLength = (text: string) => {
  for (const match of text.matchAll(new RegExp(LENGTH.source, "gi"))) {
    if (match[1] === undefined && match[2] === undefined) continue
    return {
      text: match[0].trim(),
      minutes: Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0),
    }
  }
  return null
}

const readCategory = (text: string): CategoryId | null => {
  const word = TAG.exec(text)?.[1]?.toLowerCase()
  if (word === undefined) return null
  return (
    CATEGORIES.find(
      (category) => category.id.startsWith(word) || category.name.toLowerCase().startsWith(word),
    )?.id ?? null
  )
}

const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return null
  const hits = tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return hits.find((task) => !task.done) ?? hits[0] ?? null
}

const timeProblem = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) => {
  if (start % SLOT !== 0) return "Times go by the quarter hour: 16:00, 16:15, 16:30 or 16:45."
  if (start < DAY_START || start + minutes > DAY_END) return "The card runs from 06:00 to 24:00."
  const blocker = blockerAt(tasks, start, minutes, exceptId)
  if (blocker === null) return null
  return `Those slots are taken by ${blocker.title}, ${spanText(blocker.start ?? 0, blocker.minutes)}.`
}

/** Runs a typed phrase against the planner. Says what is wrong when it cannot. Returns if it ran. */
export const runCommand = (
  phrase: string,
  tide: Tide,
  show: (view: "day" | "week") => void,
): boolean => {
  const [verb = "", ...others] = phrase.trim().split(/\s+/)
  const rest = others.join(" ")
  const fail = (text: string) => {
    tide.say(text)
    return false
  }
  const named = () => (rest === "" ? tide.focusTask : findTask(tide.tasks, rest))
  const missing = () =>
    fail(rest === "" ? "Say which task: a part of its name will do." : `No task matches “${rest}”.`)

  switch (verb.toLowerCase()) {
    case "":
      return fail("Type a command first, such as: start tide tables")
    case "add": {
      const start = readTime(rest)
      const length = readLength(rest.replace(TIME, " "))
      const category = readCategory(rest)
      const title = rest
        .replace(TIME, " ")
        .replace(TAG, " ")
        .replace(length?.text ?? "\u0000", " ")
        .replace(/\s+/g, " ")
        .trim()
      if (title === "") return fail("Name the task: add Call the bank 30m at 16:00")
      const minutes = Math.min(
        180,
        Math.max(SLOT, Math.round((length?.minutes ?? 30) / SLOT) * SLOT),
      )
      const problem = start === null ? null : timeProblem(tide.tasks, start, minutes)
      if (problem !== null) return fail(problem)
      tide.add({ title, minutes, start, category: category ?? "admin" })
      show("day")
      return true
    }
    case "start": {
      const task = named()
      if (task === null) return missing()
      if (task.done) return fail(`${task.title} is already done.`)
      if (task.focused >= task.minutes * 60)
        return fail(`Every slot of ${task.title} is punched. Edit it to add time.`)
      tide.start(task.id)
      show("day")
      return true
    }
    case "pause":
    case "stop":
      if (tide.timer === null) return fail("The timer is not running.")
      if (verb.toLowerCase() === "pause") tide.pause()
      else tide.stop()
      return true
    case "done":
    case "remove": {
      const task = named()
      if (task === null) return missing()
      if (verb.toLowerCase() === "remove") tide.remove(task.id)
      else if (task.done) return fail(`${task.title} is already done.`)
      else tide.toggleDone(task.id)
      return true
    }
    case "move": {
      const start = readTime(rest)
      const words = rest.replace(TIME, " ").trim()
      const task = findTask(tide.tasks, words)
      if (task === null) return fail(`No task matches “${words}”.`)
      if (start === null) return fail(`Say when: move ${words} to 16:00`)
      const problem = timeProblem(tide.tasks, start, task.minutes, task.id)
      if (problem !== null) return fail(problem)
      tide.schedule(task.id, start)
      show("day")
      return true
    }
    case "day":
    case "week":
      show(verb.toLowerCase() === "day" ? "day" : "week")
      return true
    default:
      return fail(`“${verb}” is not a command. Try add, start, pause, stop, move, done or remove.`)
  }
}
