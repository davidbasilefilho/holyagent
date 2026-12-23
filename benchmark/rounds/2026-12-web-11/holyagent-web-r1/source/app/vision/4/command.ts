import {
  CATEGORIES,
  type Category,
  clamp,
  conflict,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  STEP,
  taken,
  type Task,
} from "../../tide/model"
import type { Day } from "../../tide/use-day"

/** The commands the list beside the card teaches, each one a phrase that works as it stands. */
export const EXAMPLES = [
  "add water the plants 30 home",
  "add call Ines 15 at 16:30",
  "start proposal",
  "stop",
  "move lunch 13:00",
  "done lunch",
  "week",
] as const

const TIME = /^(\d{1,2})[:.](\d{2})$/

const timeOf = (word: string | undefined) => {
  const match = word === undefined ? null : TIME.exec(word)
  if (match === null) return null
  const minute = Number(match[1]) * 60 + Number(match[2])
  return Math.round(minute / STEP) * STEP
}

const lengthOf = (word: string | undefined) => {
  const match = /^(?:(\d+)h)?(\d+)?(?:m|min)?$/.exec(word ?? "")
  if (match === null || (match[1] === undefined && match[2] === undefined)) return null
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
  return clamp(Math.round(minutes / STEP) * STEP, STEP, MAX_MINUTES)
}

const NO_NAME = "Say which task, by any part of its name."

/** Runs a typed phrase. Gives what went wrong in words, or null when it worked. */
export const runCommand = (
  phrase: string,
  day: Day,
  show: (view: "day" | "week") => void,
): string | null => {
  const words = phrase.trim().split(/\s+/)
  const verb = words.shift()?.toLowerCase()

  const withTask = (name: string, act: (task: Task) => string | null) => {
    if (name === "") return NO_NAME
    const matches = day.tasks.filter((task) =>
      task.title.toLowerCase().includes(name.toLowerCase()),
    )
    const task = matches.find((match) => !match.done) ?? matches[0]
    return task === undefined ? `No task has "${name}" in its name.` : act(task)
  }

  switch (verb) {
    case "add": {
      let start: number | null = null
      let minutes = 30
      let category: Category = "studio"
      // The options come last, in any order, and the rest is the title.
      for (;;) {
        const last = words.at(-1)
        const time = timeOf(last)
        const known = CATEGORIES.find((entry) => entry === last?.toLowerCase())
        const long = lengthOf(last)
        if (time !== null) {
          start = time
          words.pop()
          if (words.at(-1)?.toLowerCase() === "at") words.pop()
        } else if (known !== undefined && words.length > 1) {
          category = known
          words.pop()
        } else if (long !== null && words.length > 1) {
          minutes = long
          words.pop()
        } else break
      }
      const title = words.join(" ")
      if (title === "") return 'Say what to add, such as "add water the plants 30".'
      if (start !== null) {
        if (start < DAY_START || start + minutes > DAY_END)
          return "The card runs from 06:00 to 23:00."
        const other = conflict(day.tasks, start, minutes)
        if (other !== undefined) return `No room. ${taken(other)}`
      }
      day.add({ title: title.charAt(0).toUpperCase() + title.slice(1), category, minutes, start })
      show("day")
      return null
    }
    case "start": {
      const act = (task: Task) => {
        if (task.done) return `${task.title} is done already.`
        day.start(task.id)
        return null
      }
      const name = words.join(" ")
      if (name !== "") return withTask(name, act)
      return day.focus.task === null ? NO_NAME : act(day.focus.task)
    }
    case "pause":
    case "resume":
    case "stop":
      if (!day.focus.active) return "Nothing is running."
      if (verb === "stop") day.focus.stop()
      else if (verb === "pause") day.pause()
      else day.resume()
      return null
    case "done":
      return withTask(words.join(" "), (task) => {
        if (task.done) return `${task.title} is done already.`
        day.toggle(task.id)
        return null
      })
    case "move": {
      const start = timeOf(words.pop())
      if (words.at(-1)?.toLowerCase() === "to") words.pop()
      if (start === null) return 'End with a time, such as "move lunch 13:00".'
      return withTask(words.join(" "), (task) => {
        if (task.done) return `${task.title} is done already.`
        if (start < DAY_START || start + task.minutes > DAY_END)
          return "The card runs from 06:00 to 23:00."
        day.schedule(task.id, start)
        return null
      })
    }
    case "remove":
      return withTask(words.join(" "), (task) => {
        day.remove(task.id)
        return null
      })
    case "undo":
      if (day.notice.undo === undefined) return "There is nothing to bring back."
      day.undo()
      return null
    case "week":
    case "day":
      show(verb)
      day.say(verb === "week" ? "Seven cards on the pile." : "Back to today's card.")
      return null
    default:
      return `"${verb ?? ""}" is not a command. Try add, start, stop, move, done or week.`
  }
}
