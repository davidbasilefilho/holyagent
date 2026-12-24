import { CATEGORY_IDS, CATEGORY_NAMES, type CategoryId, type Task } from "../../tide/data"
import { conflict, nearestFit, remaining, type Tide } from "../../tide/store"
import { clamp, clock, DAY_END, DAY_START, SLOT, snap, span } from "../../tide/time"

/** What a typed command answered, and whether it was understood. */
export interface Answer {
  readonly text: string
  readonly isError: boolean
}

/** The commands with what each one takes, in the order the card lists them. */
export const COMMANDS = [
  { verb: "add", form: "add call Ana 30m at 14:00" },
  { verb: "start", form: "start call Ana" },
  { verb: "pause", form: "pause" },
  { verb: "stop", form: "stop" },
  { verb: "done", form: "done call Ana" },
  { verb: "move", form: "move call Ana 16:15" },
  { verb: "remove", form: "remove call Ana" },
] as const

/** The commands that take a task by its name. */
const NAMED = new Set(["start", "done", "move", "remove"])

const ok = (text: string): Answer => ({ text, isError: false })
const no = (text: string): Answer => ({ text, isError: true })

const TIME = /(?:^|\s)(?:at\s+|to\s+)?(\d{1,2})[:.](\d{2})\b|(?:^|\s)(?:at|to)\s+(\d{1,2})\b/i
const LENGTH =
  /(?:^|\s)(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes)?)?)?(?=\s|$)/gi
const KIND = /(?:^|\s)#(\w+)/

/** Takes a clock time out of a phrase. */
const takeTime = (phrase: string) => {
  const found = TIME.exec(phrase)
  if (found === null) return { rest: phrase, minute: null }
  const minute = Number(found[1] ?? found[3]) * 60 + Number(found[2] ?? 0)
  return { rest: phrase.replace(found[0], " ").trim(), minute }
}

/** Takes a length such as `30m`, `1h` or `1h 30m` out of a phrase. */
const takeLength = (phrase: string) => {
  const found = [...phrase.matchAll(LENGTH)].find(
    ([, hours, minutes]) => hours !== undefined || minutes !== undefined,
  )
  if (found === undefined) return { rest: phrase, minutes: 30 }
  const minutes = Number(found[1] ?? 0) * 60 + Number(found[2] ?? 0)
  return {
    rest: phrase.replace(found[0], " ").trim(),
    minutes: clamp(snap(minutes), SLOT, 240),
  }
}

const takeKind = (phrase: string): { rest: string; category: CategoryId } => {
  const found = KIND.exec(phrase)
  const word = found?.[1]?.toLowerCase() ?? ""
  const category = CATEGORY_IDS.find(
    (id) =>
      word !== "" && (id.startsWith(word) || CATEGORY_NAMES[id].toLowerCase().startsWith(word)),
  )
  return {
    rest: found === null ? phrase : phrase.replace(found[0], " ").trim(),
    category: category ?? "admin",
  }
}

/** The task a name means: the one it is, starts or is part of, open ones first. */
const findTask = (tide: Tide, name: string): Task | undefined => {
  const wanted = name.trim().toLowerCase()
  if (wanted === "") return undefined
  const ranked = [...tide.scheduled, ...tide.waiting].toSorted(
    (a, b) => Number(a.done) - Number(b.done),
  )
  const title = (task: Task) => task.title.toLowerCase()
  return (
    ranked.find((task) => title(task) === wanted) ??
    ranked.find((task) => title(task).startsWith(wanted)) ??
    ranked.find((task) => title(task).includes(wanted))
  )
}

const isInDay = (minute: number) => minute >= DAY_START && minute < DAY_END

const add = (tide: Tide, phrase: string): Answer => {
  const time = takeTime(phrase)
  const kind = takeKind(time.rest)
  const length = takeLength(kind.rest)
  const title = length.rest.replaceAll(/\s+/g, " ").replaceAll(/^["“]|["”]$/g, "")
  if (title === "") return no("Name the task: add call Ana 30m at 14:00")
  const draft = {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    category: kind.category,
    minutes: length.minutes,
  }
  if (time.minute === null) {
    tide.add(draft)
    return ok(`Queued ${draft.title}, ${draft.minutes} min`)
  }
  if (!isInDay(time.minute)) return no("The card runs from 06:00 to 24:00")
  const start = nearestFit(tide.tasks, time.minute, draft.minutes)
  if (start === null) return no(`No free ${draft.minutes} minutes are left today`)
  tide.add(draft, start)
  const isMoved = start !== snap(time.minute)
  return ok(
    `Punched in ${draft.title} ${span(start, draft.minutes)}${isMoved ? ", the nearest free slots" : ""}`,
  )
}

const move = (tide: Tide, phrase: string): Answer => {
  const { rest, minute } = takeTime(phrase)
  const task = findTask(tide, rest)
  if (task === undefined) return no(`No task is called “${rest}”`)
  if (minute === null) return no(`Say when: move ${task.title} 16:15`)
  const start = snap(minute)
  if (!isInDay(start) || start + task.minutes > DAY_END) {
    return no("The card runs from 06:00 to 24:00")
  }
  const blocker = conflict(tide.tasks, start, task.minutes, task.id)
  if (blocker !== undefined) return no(`${clock(start)} is taken by ${blocker.title}`)
  tide.schedule(task, start)
  return ok(`Moved ${task.title} to ${span(start, task.minutes)}`)
}

/** Runs a typed phrase on the day and answers it. */
export const runCommand = (
  tide: Tide,
  text: string,
  open: (view: "card" | "week") => void,
): Answer => {
  const [verb = "", ...words] = text.trim().split(/\s+/)
  const phrase = words.join(" ")
  switch (verb.toLowerCase()) {
    case "":
      return no("Type a command, such as add call Ana 30m at 14:00")
    case "add":
      return add(tide, phrase)
    case "start":
    case "resume": {
      const task = phrase === "" ? tide.timerTask : findTask(tide, phrase)
      if (task === undefined) return no(`No task is called “${phrase}”`)
      if (task.done) return no(`${task.title} is done already`)
      if (remaining(task) === 0) return no(`The time of ${task.title} is used up`)
      if (task.start === null && nearestFit(tide.tasks, tide.minute, task.minutes) === null) {
        return no(`No free ${task.minutes} minutes are left today`)
      }
      tide.start(task)
      return ok(`Running ${task.title}`)
    }
    case "pause":
      if (tide.focus?.running !== true) return no("Nothing is running")
      tide.pause()
      return ok("Paused")
    case "stop":
      if (tide.focus === null) return no("Nothing is running")
      tide.stop()
      return ok("Stopped, the punched slots stay")
    case "done": {
      const task = phrase === "" ? tide.timerTask : findTask(tide, phrase)
      if (task === undefined) return no(`No task is called “${phrase}”`)
      if (task.done) return no(`${task.title} is done already`)
      tide.toggleDone(task)
      return ok(`Done: ${task.title}`)
    }
    case "move":
      return move(tide, phrase)
    case "remove": {
      const task = findTask(tide, phrase)
      if (task === undefined) return no(`No task is called “${phrase}”`)
      tide.remove(task)
      return ok(`Removed ${task.title}`)
    }
    case "week":
      open("week")
      return ok("The past seven days")
    case "card":
    case "today":
      open("card")
      return ok("Today’s card")
    default:
      return no(`“${verb}” is no command. Try add, start, pause, stop, done, move, remove or week`)
  }
}

/** The phrases that would complete what is typed so far. */
export const suggest = (tide: Tide, text: string): ReadonlyArray<string> => {
  const typed = text.trimStart().toLowerCase()
  const [verb = ""] = typed.split(/\s+/)
  if (NAMED.has(verb) && typed.includes(" ")) {
    const name = typed.slice(verb.length).trim()
    return [...tide.scheduled, ...tide.waiting]
      .filter((task) => !task.done && task.title.toLowerCase().includes(name))
      .slice(0, 6)
      .map((task) => `${verb} ${task.title}`)
      .filter((phrase) => phrase.toLowerCase() !== typed)
  }
  if (typed.includes(" ")) return []
  return ["add ", "start ", "pause", "stop", "done ", "move ", "remove ", "week", "card"].filter(
    (phrase) => phrase.startsWith(typed) && phrase.trim() !== typed,
  )
}
