import { type Context, vcs } from "@holyagent/core"
import { DEFAULT_CONFIG } from "@holyagent/core/domain/directive.ts"
import { IDENTITY_USAGE } from "@holyagent/core/vcs/author.ts"
import { Effect } from "effect"

import { type FlagShape, readFlags } from "../cli/args.ts"
import { agentHostOf } from "../cli/config.ts"
import { Usage } from "../cli/errors.ts"
import { type Call, type Command } from "../cli/types.ts"
import { present } from "../cli/views.ts"
import { requiredValue, valueOf } from "./arguments.ts"

/**
 * The folder that holds the config file: `.holyagent` of the work tree. The config file is the
 * project's settings, not state, so it is never read from the state worktree.
 */
const coreContext = (call: Call) =>
  agentHostOf(call.env).pipe(
    Effect.map((host): Context => ({
      cwd: call.cwd,
      env: call.env,
      host,
      execution: DEFAULT_CONFIG,
      authorize: () => true,
    })),
  )

/** Reads the raw arguments of a command against its flags, refusing more positionals than it takes. */
const arguments_ = (
  call: Call,
  usage: string,
  spec: Readonly<Record<string, FlagShape>>,
  positionals: number | "any",
) =>
  readFlags(call.args.positionals, spec, usage).pipe(
    Effect.filterOrFail(
      (args) => positionals === "any" || args.positionals.length === positionals,
      (args) =>
        new Usage({
          message: `Expected ${positionals} argument(s), got ${args.positionals.length}`,
          hint: `Usage: holyagent ${usage}`,
        }),
    ),
  )

const short = (sha: string) => sha.slice(0, 7)

const COMMIT_USAGE = "vcs commit -m <headline> [-m <body>] -- <paths…>"
const PR_USAGE =
  "vcs pr --base <b> --title <t> [--body <text> | --body-file <f>] [--update <n>] [--repo <owner/name>]"

/**
 * The `vcs` commands: the steps that carry a rule of their own. Branches, pushes, merges and CI are
 * plain git and gh.
 */
export const VCS_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["vcs", "commit"],
    usage: COMMIT_USAGE,
    summary:
      "Commit the named paths with the configured Git identity and record the commit on the active Intent",
    notes: [
      "state mode (holyagent-cli state mode; with none chosen it is local): in branch, Intent state is committed on the state branch as it changes and a path under .holyagent/ is refused; in local it is in no commit and such a path is refused; in work the changed state files (not config.json unless named) are staged with the named paths; .holyagent/config.json, the project's settings, may be named in every mode",
      "a notice field appears when the commit carries a change of stateMode or stateBranch in .holyagent/config.json against the default branch; it says how to decide",
      "the message is cleaned of agent attribution and refused when it talks about the user or the agent; an identity that is exactly an agent's own (the email noreply@anthropic.com or noreply@openai.com, or the name Claude, Claude Code or Codex) is refused; in a claude.ai cloud session (CLAUDE_CODE_REMOTE=true) it is the author that is checked, and the committer is left as the platform set it",
      "Git runs the repository's commit-msg hook when configured",
    ],
    flags: {},
    raw: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const args = yield* arguments_(
          call,
          COMMIT_USAGE,
          { message: { kind: "many", short: "m" } },
          "any",
        )
        const messages = args.values["message"] ?? []
        if (messages.length === 0 || args.positionals.length === 0)
          return yield* new Usage({
            message:
              messages.length === 0 ? "Missing -m <headline>" : "Name the paths to commit after --",
            hint: `Usage: holyagent ${COMMIT_USAGE}`,
          })
        const done = yield* vcs.commit(yield* coreContext(call), call.root, call, {
          messages,
          paths: args.positionals,
        })
        return present({
          branch: done.branch,
          commit: short(done.commit),
          files: done.files,
          ...("notice" in done ? { notice: done.notice } : {}),
          ...("intent" in done
            ? { intent: done.intent }
            : "unrecorded" in done
              ? { unrecorded: done.unrecorded }
              : {}),
        })
      }).pipe(Effect.provide(call.vcs)),
  },
  {
    path: ["vcs", "identity"],
    hosts: ["claude"],
    usage: IDENTITY_USAGE,
    summary:
      "Set the commit author of this clone in its local git config (author.name and author.email), so a commit has the user as author and keeps the committer",
    notes: [
      "for a claude.ai cloud session: take the name, id and login from the GitHub connector's get_me, and pass the email as <id>+<login>@users.noreply.github.com",
      "it writes only those two keys of .git/config, never a file of the repository, and refuses an identity that is exactly an agent's own (the email noreply@anthropic.com or noreply@openai.com, or the name Claude, Claude Code or Codex)",
    ],
    flags: {},
    raw: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const args = yield* arguments_(
          call,
          IDENTITY_USAGE,
          { name: { kind: "one" }, email: { kind: "one" } },
          0,
        )
        const author = yield* vcs.identity(yield* coreContext(call), {
          name: yield* requiredValue(args, "name", IDENTITY_USAGE),
          email: yield* requiredValue(args, "email", IDENTITY_USAGE),
        })
        return present({ author: `${author.name} <${author.email}>`, scope: "local git config" })
      }).pipe(Effect.provide(call.vcs)),
  },
  {
    path: ["vcs", "pr"],
    usage: PR_USAGE,
    summary:
      "Create a pull request from the current branch, or update one, through the REST API, and record it on the Intent in use",
    notes: [
      "the title and body get the same message check as a commit",
      "from a fork, --repo names the original project, so the pull request opens there from the branch of origin; its base is a branch of the original",
      "--body takes the text itself, line breaks included, so no file has to be written; in a shell, single-quote it, so that backticks and $ stay text; --body-file reads one inside the project that Git does not ignore",
      "a notice field appears when the new pull request's branch changes stateMode or stateBranch in .holyagent/config.json against the default branch; it says how to decide",
    ],
    flags: {},
    raw: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const args = yield* arguments_(
          call,
          PR_USAGE,
          {
            base: { kind: "one" },
            title: { kind: "one" },
            body: { kind: "one" },
            "body-file": { kind: "one" },
            update: { kind: "one" },
            repo: { kind: "one" },
          },
          0,
        )
        const updating = valueOf(args, "update")
        const update = updating === undefined ? undefined : Number(updating)
        if (updating !== undefined && !/^[1-9]\d*$/.test(updating))
          return yield* new Usage({
            message: `--update needs a pull request number, not "${updating}"`,
            hint: `Usage: holyagent ${PR_USAGE}`,
          })
        if (update === undefined) {
          yield* requiredValue(args, "base", PR_USAGE)
          yield* requiredValue(args, "title", PR_USAGE)
        }
        const base = valueOf(args, "base")
        const repo = valueOf(args, "repo")
        const title = valueOf(args, "title")
        const body = valueOf(args, "body")
        const bodyFile = valueOf(args, "body-file")
        return yield* vcs.pr(yield* coreContext(call), call.root, call, {
          ...(repo === undefined ? {} : { repo }),
          ...(base === undefined ? {} : { base }),
          ...(title === undefined ? {} : { title }),
          ...(body === undefined ? {} : { body }),
          ...(bodyFile === undefined ? {} : { bodyFile }),
          ...(update === undefined ? {} : { update }),
        })
      }).pipe(Effect.provide(call.vcs)),
  },
]
