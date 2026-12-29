import { resolve } from "node:path"

import { intentInUse } from "@holyagent/core/api/context.ts"
import { addNote, type Note, readNotes, removeNote } from "@holyagent/core/state/notes.ts"
import { readOpenState } from "@holyagent/core/state/store.ts"
import { Effect } from "effect"

import { stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import type { Command } from "./types.ts"

/** A time as the clock of this machine shows it. */
const localTime = (at: string) =>
  new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" })

/** A note as the CLI prints it. */
const row = ({ id, text, path, project, intent, at }: Note) => ({
  id,
  text,
  path: path ?? "",
  project,
  intent: intent ?? "",
  written: localTime(at),
})

/** The `note` commands: what only this machine needs to know. */
export const NOTE_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["note", "add"],
    usage: "note add <text> [--path <folder or file>]",
    summary: "Keep a note on this machine for every session that runs here",
    notes: [
      "for what the records must not hold because it means something here only: a folder outside the project the work keeps files in, a program that has to stay open. It is written in the user's own .holyagent folder and never leaves it. The Intent in use is kept with it, and `intent show` prints it",
      "the time it is written is kept and shown with it, so the text needs none",
      "with --path, name the folder or file and say in the text what needs it and until when, because another session reads the note to decide whether it may be removed",
    ],
    flags: { path: "string" },
    positionals: 1,
    state: "peek",
    run: (call) =>
      Effect.gen(function* () {
        const text = call.args.positionals[0]?.trim() ?? ""
        if (text === "")
          return yield* new Usage({
            message: "note add needs the text of the note",
            hint: "Usage: holyagent-cli note add <text> [--path <folder or file>]",
          })
        const path = stringFlag(call.args, "path")
        const intent = yield* readOpenState(call.directory).pipe(
          Effect.map((snapshot) => intentInUse(snapshot)?.id),
          Effect.orElseSucceed(() => undefined),
        )
        return row(
          yield* addNote(call.env, {
            text,
            project: call.root,
            ...(path === undefined ? {} : { path: resolve(call.cwd, path) }),
            ...(intent === undefined ? {} : { intent }),
          }),
        )
      }),
  },
  {
    path: ["note", "list"],
    usage: "note list",
    summary: "List the notes of this machine, of every project",
    notes: [
      "read it before removing files, folders or worktrees outside the project: a note says which of them other work still needs",
    ],
    flags: {},
    positionals: 0,
    stateless: true,
    run: (call) => readNotes(call.env).pipe(Effect.map((notes) => ({ notes: notes.map(row) }))),
  },
  {
    path: ["note", "remove"],
    usage: "note remove <id>",
    summary: "Remove a note that no longer holds",
    flags: {},
    positionals: 1,
    stateless: true,
    run: (call) =>
      Effect.gen(function* () {
        const id = call.args.positionals[0] ?? ""
        if (!(yield* removeNote(call.env, id)))
          return yield* new Usage({
            message: `no note has the id ${id}`,
            hint: "The ids are those of `holyagent-cli note list`.",
          })
        return { removed: id }
      }),
  },
]
