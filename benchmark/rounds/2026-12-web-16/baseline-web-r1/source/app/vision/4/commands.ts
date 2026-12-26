import { CATEGORIES, type CategoryId, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { conflictAt, type Tide } from "../../tide/store"
import { clock, length } from "../../tide/time"

/** The commands shown beside the card. Each one works as it stands on the example day. */
export const EXAMPLES = [
  "add swim 45m at 17:00",
  "start draft",
  "pause",
  "stop",
  "done walk",
  "move printer 13:30",
  "queue layout",
  "remove plants",
  "undo",
  "week",
] as const

interface Views {
  readonly setView: (view: "day" | "week") => void
}

const quarter = (minutes: number) => Math.round(minutes / STEP) * STEP

/** Reads a time such as 17:00, 9.30 or 9, and takes it out of the text. */
const takeTime = (text: string) => {
  const found =
    /(?:^|\s)(?:at\s+|to\s+)(\d{1,2})(?:[:.](\d{2}))?(?=\s|$)|(?:^|\s)(\d{1,2})[:.](\d{2})(?=\s|$)/.exec(
      text,
    )
  if (found === null) return { rest: text, start: null }
  const hours = Number(found[1] ?? found[3])
  const minutes = Number(found[2] ?? found[4] ?? 0)
  return { rest: text.replace(found[0], " "), start: quarter(hours * 60 + minutes) }
}

/** Reads a length such as 45m, 1h or 1h30, and takes it out of the text. */
const takeLength = (text: string) => {
  const found =
    /(?:^|\s)(?:(\d+)\s?h(?:ours?)?(?:\s?(\d{1,2})\s?m?(?:in)?)?|(\d+)\s?m(?:in(?:utes)?)?)(?=\s|$)/.exec(
      text,
    )
  if (found === null) return { rest: text, minutes: null }
  const minutes = Number(found[1] ?? 0) * 60 + Number(found[2] ?? found[3] ?? 0)
  return {
    rest: text.replace(found[0], " "),
    minutes: Math.min(4 * 60, Math.max(STEP, quarter(minutes))),
  }
}

const takeCategory = (text: string): { rest: string; category: CategoryId } => {
  const found = /(?:^|\s)#(\w+)/.exec(text)
  const wanted = found?.[1] ?? ""
  const category = CATEGORIES.find(
    (option) => wanted !== "" && option.name.toLowerCase().startsWith(wanted),
  )
  return {
    rest: found === null ? text : text.replace(found[0], " "),
    category: category?.id ?? "deep",
  }
}

const findTask = (tasks: ReadonlyArray<Task>, query: string) => {
  const wanted = query.trim()
  if (wanted === "") return undefined
  const matches = tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return matches.find((task) => !task.done) ?? matches[0]
}

/** Carries out a typed phrase. Says what happened, or what to type instead. */
export const run = (typed: string, tide: Tide, { setView }: Views) => {
  const text = typed.trim().toLowerCase().replaceAll(/\s+/g, " ")
  const [verb = "", ...words] = text.split(" ")
  const rest = words.join(" ")
  if (verb === "") return

  const named = (act: (task: Task) => void) => {
    const task = findTask(tide.tasks, rest)
    if (rest === "") tide.say(`Name a task after “${verb}”, such as “${verb} dentist”.`)
    else if (task === undefined) tide.say(`No task has “${rest}” in its name.`)
    else act(task)
  }

  switch (verb) {
    case "add":
    case "new": {
      const time = takeTime(rest)
      const size = takeLength(time.rest)
      const kind = takeCategory(size.rest)
      const name = kind.rest.trim().replaceAll(/\s+/g, " ")
      const minutes = size.minutes ?? 30
      const { start } = time
      if (name === "") {
        tide.say("Name the task, such as “add swim 45m at 17:00”.")
        return
      }
      if (start !== null && (start < DAY_START || start + minutes > DAY_END)) {
        tide.say(
          `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}. ${length(minutes)} does not fit at ${clock(start)}.`,
        )
        return
      }
      const blocker = start === null ? undefined : conflictAt(tide.tasks, start, minutes)
      if (blocker !== undefined) {
        tide.say(`Those slots are taken by “${blocker.title}”. Nothing was added.`)
        return
      }
      tide.add({
        title: name.charAt(0).toUpperCase() + name.slice(1),
        category: kind.category,
        minutes,
        start,
      })
      return
    }
    case "start":
    case "focus":
    case "resume":
      if (rest !== "") named((task) => tide.start(task.id))
      else if (tide.focus === undefined) tide.say("There is no task to start.")
      else tide.start(tide.focus.id)
      return
    case "pause":
      if (tide.running) tide.pause()
      else tide.say("Nothing is running.")
      return
    case "stop":
      if (tide.timed === undefined) tide.say("Nothing is on the timer.")
      else tide.stop()
      return
    case "done":
    case "finish":
      named((task) => {
        if (task.done) tide.say(`“${task.title}” is done already.`)
        else tide.toggle(task.id)
      })
      return
    case "reopen":
      named((task) => {
        if (task.done) tide.toggle(task.id)
        else tide.say(`“${task.title}” is open already.`)
      })
      return
    case "move":
    case "punch": {
      const time = takeTime(rest)
      const task = findTask(tide.tasks, time.rest)
      if (task === undefined || time.start === null)
        tide.say("Name a task and a time, such as “move printer 13:30”.")
      else if (time.start < DAY_START || time.start + task.minutes > DAY_END)
        tide.say(`“${task.title}” does not fit on the card at ${clock(time.start)}.`)
      else if (task.start === time.start) tide.say(`“${task.title}” is there already.`)
      else tide.place(task.id, time.start)
      return
    }
    case "queue":
      named((task) => {
        if (task.start === null) tide.say(`“${task.title}” is in the queue already.`)
        else tide.unschedule(task.id)
      })
      return
    case "remove":
    case "delete":
      named((task) => tide.remove(task.id))
      return
    case "undo":
      if (tide.notice?.undo == null) tide.say("There is nothing to undo.")
      else tide.undo()
      return
    case "day":
    case "week":
      setView(verb)
      tide.say(verb === "week" ? "The past seven cards." : "Back to today’s card.")
      return
    default:
      tide.say(
        `“${verb}” is not a command. Try add, start, pause, stop, done, move, queue or remove.`,
      )
  }
}
