import type { Task } from "../../tide/data"
import { readTask, readTime } from "../../tide/phrase"
import { conflictOf, type Tide } from "../../tide/store"
import { clampStart, clock } from "../../tide/time"

export type View = "day" | "week"

/** The commands the panel lists, each with a phrase that works as it stands. */
export const COMMANDS = [
  { phrase: "add Call mum 45m 14:45", does: "Add a task, with a time or without" },
  { phrase: "start release", does: "Start the timer on a task" },
  { phrase: "pause", does: "Pause it, start resumes" },
  { phrase: "stop", does: "Stop the timer" },
  { phrase: "move dentist 11:30", does: "Put a task on the card" },
  { phrase: "queue dinner", does: "Take it off the card" },
  { phrase: "done lunch", does: "Finish a task" },
  { phrase: "remove expense", does: "Remove a task" },
  { phrase: "week", does: "Show last week, day goes back" },
] as const

const find = (tide: Tide, words: string): Task | undefined => {
  const wanted = words.toLowerCase()
  const matches = tide.tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return matches.find((task) => !task.done) ?? matches[0]
}

/** Runs one typed phrase. What it did, or why it could not, is said through the planner's notice. */
export const runCommand = (line: string, tide: Tide, show: (view: View) => void) => {
  const [verb = "", ...words] = line.trim().split(/\s+/)
  const phrase = words.join(" ")

  const withTask = (words: string, act: (task: Task) => void) => {
    const task = words === "" ? (tide.selected ?? undefined) : find(tide, words)
    if (task === undefined)
      return tide.say(
        words === "" ? `Say which task: ${verb} lunch` : `No task has "${words}" in its name`,
        "error",
      )
    act(task)
  }

  switch (verb.toLowerCase()) {
    case "":
      return
    case "add": {
      const { at, rest } = readTime(phrase)
      const draft = readTask(rest)
      if (draft.title === "") return tide.say("Name the task: add Call mum 45m", "error")
      if (at === null) return void tide.add(draft)
      const start = clampStart(at, draft.duration)
      const conflict = conflictOf(tide.tasks, null, start, draft.duration)
      if (conflict !== undefined)
        return tide.say(`${clock(start)} is taken by ${conflict.title}`, "error")
      return void tide.add(draft, start)
    }
    case "start":
    case "focus":
    case "resume":
      if (phrase === "" && tide.active !== null) return tide.start(tide.active.id)
      return withTask(phrase, (task) => tide.start(task.id))
    case "pause":
      return tide.running ? tide.pause() : tide.say("Nothing is running", "error")
    case "stop":
      return tide.active === null ? tide.say("Nothing is running", "error") : tide.stop()
    case "move": {
      const { at, rest } = readTime(phrase)
      if (at === null) return tide.say("Say when: move dentist 11:30", "error")
      return withTask(rest, (task) => tide.place(task.id, at))
    }
    case "queue":
      return withTask(phrase, (task) =>
        task.start === null
          ? tide.say(`${task.title} is in the queue already`, "error")
          : tide.unplace(task.id),
      )
    case "done":
      return withTask(phrase, (task) =>
        task.done ? tide.say(`${task.title} is done already`, "error") : tide.toggleDone(task.id),
      )
    case "remove":
      return phrase === ""
        ? tide.say("Name the task to remove: remove expense", "error")
        : withTask(phrase, (task) => tide.remove(task.id))
    case "week":
    case "day":
      show(verb.toLowerCase() === "week" ? "week" : "day")
      return tide.say(verb.toLowerCase() === "week" ? "Last week, seven cards" : "Today's card")
    default:
      return tide.say(`"${verb}" is no command. Try add, start, stop, move or done.`, "error")
  }
}
