import { CATEGORY_IDS, CATEGORY_NAMES, MAX_MINUTES, SLOT, type Task } from "../../tide/data"
import { conflictAt, inDay, type Planner } from "../../tide/planner"
import { clockTime } from "../../tide/time"

/** The commands the line understands, as examples a person can click to try. */
export const EXAMPLES = [
  "add call the bank 30m",
  "place jonas at 14:00",
  "start chapter three",
  "pause",
  "stop",
  "done labels",
  "queue soup",
  "remove bike",
] as const

const TIME = /^([01]?\d|2[0-3])(?::([0-5]\d))?$/
const LENGTH = /^(\d+)(m|min|h)$/

const readTime = (word: string | undefined) => {
  const match = TIME.exec(word ?? "")
  if (match === null) return undefined
  return Number(match[1]) * 60 + Math.round(Number(match[2] ?? 0) / SLOT) * SLOT
}

/** The task a few typed words mean: the first open one whose name holds them all. */
const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = tasks.filter((task) =>
    parts.every((part) => task.title.toLowerCase().includes(part)),
  )
  return parts.length === 0 ? undefined : (matches.find((task) => !task.done) ?? matches[0])
}

/** Splits `… at 14:00` into the words before it and the time after it. */
const splitTime = (words: ReadonlyArray<string>) => {
  const index = words.lastIndexOf("at")
  const time = index >= 0 && index === words.length - 2 ? readTime(words[index + 1]) : undefined
  return time === undefined ? { rest: words, time } : { rest: words.slice(0, index), time }
}

/**
 * Runs one typed phrase. Gives true when it did something, so the line can be cleared; otherwise
 * the planner says what was wrong and the phrase stays to be corrected.
 */
export const runCommand = (
  phrase: string,
  planner: Planner,
  open: (view: "day" | "week") => void,
): boolean => {
  const words = phrase.trim().split(/\s+/).filter(Boolean)
  const verb = words[0]?.toLowerCase()
  const rest = words.slice(1)
  const fail = (text: string) => {
    planner.say(text)
    return false
  }
  const withTask = (act: (task: Task) => void, fallback?: Task) => {
    const task = rest.length === 0 ? fallback : findTask(planner.tasks, rest.join(" "))
    if (task === undefined)
      return fail(
        rest.length === 0
          ? `Say which task: ${verb} soup.`
          : `No task matches "${rest.join(" ")}".`,
      )
    act(task)
    return true
  }
  const fits = (task: Pick<Task, "title" | "minutes">, start: number, id?: string) => {
    if (!inDay(start, task.minutes))
      return fail(
        `${task.title} does not fit at ${clockTime(start)}: the card runs 06:00 to 24:00.`,
      )
    const conflict = conflictAt(planner.tasks, start, task.minutes, id)
    return conflict === undefined
      ? true
      : fail(`${task.title} does not fit at ${clockTime(start)}: ${conflict.title} is there.`)
  }

  switch (verb) {
    case undefined:
      return fail("Type a command, such as add call the bank 30m.")
    case "add": {
      const { rest: before, time } = splitTime(rest)
      let minutes = 30
      let category: Task["category"] = "admin"
      const name = before.filter((word) => {
        const length = LENGTH.exec(word.toLowerCase())
        if (length !== null) {
          const value = Number(length[1]) * (length[2] === "h" ? 60 : 1)
          minutes = Math.min(MAX_MINUTES, Math.max(SLOT, Math.ceil(value / SLOT) * SLOT))
          return false
        }
        const tag = CATEGORY_IDS.find((id) => `#${id}` === word.toLowerCase())
        if (tag !== undefined) category = tag
        return tag === undefined
      })
      const typed = name.join(" ")
      if (typed === "") return fail("Say what to add: add call the bank 30m.")
      const title = typed.charAt(0).toUpperCase() + typed.slice(1)
      if (time !== undefined && !fits({ title, minutes }, time)) return false
      planner.add({ title, category, minutes, start: time ?? null })
      return true
    }
    case "place":
    case "move": {
      const { rest: before, time } = splitTime(rest)
      const task = findTask(planner.tasks, before.join(" "))
      if (time === undefined) return fail(`Say when: ${verb} jonas at 14:00.`)
      if (task === undefined) return fail(`No task matches "${before.join(" ")}".`)
      if (!fits(task, time, task.id)) return false
      planner.schedule(task.id, time)
      return true
    }
    case "start":
      return withTask(
        (task) =>
          task.done
            ? planner.say(`${task.title} is done already.`)
            : planner.remaining(task) <= 0
              ? planner.say(`${task.title} has no time left. Edit it to add some.`)
              : planner.start(task.id),
        planner.active ?? planner.selected,
      )
    case "pause":
      if (!planner.running) return fail("Nothing is running.")
      planner.pause()
      return true
    case "stop":
      if (planner.active === undefined) return fail("Nothing is running.")
      planner.stop()
      return true
    case "done":
      return withTask((task) => planner.toggle(task.id), planner.active ?? planner.selected)
    case "queue":
      return withTask(
        (task) =>
          task.start === null
            ? planner.say(`${task.title} is in the queue already.`)
            : planner.unschedule(task.id),
        planner.selected,
      )
    case "remove":
      return withTask((task) => planner.remove(task.id))
    case "undo":
      if (planner.removedId === undefined) return fail("There is nothing to bring back.")
      planner.undo()
      return true
    case "day":
    case "week":
      open(verb)
      return true
    default:
      return fail(
        `"${verb}" is not a command. Try add, place, start, pause, stop, done, queue or remove.`,
      )
  }
}

/** The categories as the tags the add command takes. */
export const TAGS = CATEGORY_IDS.map((id) => ({ tag: `#${id}`, name: CATEGORY_NAMES[id] }))
