import { existsSync, readFileSync } from "node:fs"
import { join, sep } from "node:path"

import { Effect, Option, Schema } from "effect"

import { inCloudSession } from "../vcs/identity.ts"
import { claudeConfigDirectory, type Env, firstNonEmpty } from "./environment.ts"
import { cachePlace } from "./plugin-copy.ts"
import { hint, pass } from "./report.ts"
import { Shell } from "./shell.ts"

/** The marketplace and the plugin of HolyAgent, as Claude Code names both. */
const HOLYAGENT = "holyagent"

/** How long the channel's repository has to answer before the last copy of it is used. */
const REMOTE_WAIT = "10 seconds"

// Claude Code's own records. Only the keys read here are named, because the files are Claude
// Code's and gain keys with its releases.
const Install = Schema.Struct({
  scope: Schema.String,
  installPath: Schema.String,
  projectPath: Schema.optionalKey(Schema.String),
  gitCommitSha: Schema.optionalKey(Schema.String),
})
type Install = typeof Install.Type
const Installed = Schema.fromJsonString(
  Schema.Struct({ plugins: Schema.Record(Schema.String, Schema.Unknown) }),
)
const Marketplaces = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
const Marketplace = Schema.Struct({
  installLocation: Schema.String,
  source: Schema.Struct({
    repo: Schema.optionalKey(Schema.String),
    url: Schema.optionalKey(Schema.String),
    ref: Schema.optionalKey(Schema.String),
  }),
})

const read = <A>(file: string, schema: Schema.Codec<A, string>): Effect.Effect<A | undefined> =>
  Effect.try(() => readFileSync(file, "utf8")).pipe(
    Effect.map((text) => Option.getOrUndefined(Schema.decodeUnknownOption(schema)(text))),
    Effect.orElseSucceed((): A | undefined => undefined),
  )

/** The installed HolyAgent plugin compared with the channel it was installed from. */
export interface ChannelState {
  /** Whether the channel has moved on from the commit that is installed. */
  readonly behind: boolean
  /** The commit that is installed. */
  readonly installed: string
  /** The commit the channel is at. */
  readonly offered: string
  /** The channel as a person adds it: the repository and, when one is pinned, `#` and the ref. */
  readonly channel: string
  readonly marketplace: string
  readonly plugin: string
  /** The scope the plugin is installed at, which the update command names. */
  readonly scope: string
  /** Whether the channel's repository answered; if not, `offered` is from the copy fetched last. */
  readonly live: boolean
  /** Whether this is a claude.ai cloud session, whose container installs the plugin as it starts. */
  readonly cloud: boolean
}

/** The install that is running, else the user's own, else one of this folder's project. */
const installOf = (
  installs: ReadonlyArray<Install>,
  root: string | undefined,
  cwd: string,
): Install | undefined =>
  installs.find(({ installPath }) => installPath === root) ??
  installs.find(({ scope }) => scope === "user") ??
  installs.find(
    ({ projectPath }) =>
      projectPath !== undefined && (cwd === projectPath || cwd.startsWith(`${projectPath}${sep}`)),
  )

/** The commit a remote lists for `ref`: a branch, or a tag, whose own commit wins over its object. */
const listed = (stdout: string): string | undefined => {
  const lines = stdout.split("\n").map((line) => line.split("\t"))
  const at = (test: (name: string) => boolean) =>
    lines.find(([, name]) => name !== undefined && test(name))?.[0]
  return (
    at((name) => name.startsWith("refs/heads/")) ??
    at((name) => name.endsWith("^{}")) ??
    at((name) => name.startsWith("refs/tags/") || name === "HEAD")
  )
}

/**
 * Compares the installed Claude Code plugin of HolyAgent with the channel it came from (the branch
 * or tag of its marketplace), by commit. Claude Code keeps a clone of the marketplace and never
 * says that an install is behind it. With `ask` the clone's own remote is asked where the channel
 * is now, and the clone answers when that fails; without it only the clone is read, with no
 * network, which finds an install that a refreshed marketplace has left behind.
 *
 * Undefined when there is nothing to compare: no install in Claude Code's records, one with no
 * commit, a marketplace on disk or one hosted without Git. Reads `CLAUDE_CODE_PLUGIN_CACHE_DIR` as
 * Claude Code does, and writes nothing.
 */
export const pluginChannel = (
  env: Env,
  options: { readonly cwd: string; readonly root?: string | undefined; readonly ask: boolean },
): Effect.Effect<ChannelState | undefined, never, Shell> =>
  Effect.gen(function* () {
    const place = cachePlace(options.root)
    const plugins =
      place?.plugins ??
      firstNonEmpty(env.CLAUDE_CODE_PLUGIN_CACHE_DIR) ??
      join(claudeConfigDirectory(env), "plugins")
    const marketplace = place?.marketplace ?? HOLYAGENT
    const plugin = place?.plugin ?? HOLYAGENT
    const records = yield* read(join(plugins, "installed_plugins.json"), Installed)
    const installs = Option.getOrUndefined(
      Schema.decodeUnknownOption(Schema.Array(Install))(
        records?.plugins[`${plugin}@${marketplace}`],
      ),
    )
    const install = installOf(installs ?? [], options.root, options.cwd)
    const known = yield* read(join(plugins, "known_marketplaces.json"), Marketplaces)
    const entry = Option.getOrUndefined(
      Schema.decodeUnknownOption(Marketplace)(known?.[marketplace]),
    )
    const name = entry?.source.repo ?? entry?.source.url
    // Without its own `.git` the folder may lie in a repository of the person's, which Git would use.
    if (
      install?.gitCommitSha === undefined ||
      entry === undefined ||
      name === undefined ||
      !existsSync(join(entry.installLocation, ".git"))
    )
      return undefined
    const { ref } = entry.source
    const shell = yield* Shell
    const git = (...args: ReadonlyArray<string>) =>
      shell
        .run("git", ["-C", entry.installLocation, ...args], {
          cwd: entry.installLocation,
          env: { GIT_TERMINAL_PROMPT: "0" },
          stdin: "closed",
        })
        .pipe(Effect.map(({ exitCode, stdout }) => (exitCode === 0 ? stdout : "")))
    const refs =
      ref === undefined
        ? ["HEAD"]
        : [`refs/heads/${ref}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`]
    const remote = options.ask
      ? yield* git("ls-remote", "origin", ...refs).pipe(
          Effect.timeoutOption(REMOTE_WAIT),
          Effect.map((answer) => listed(Option.getOrElse(answer, () => ""))),
        )
      : undefined
    const offered = remote ?? (yield* git("rev-parse", "HEAD")).trim()
    if (offered === "") return undefined
    return {
      behind: offered !== install.gitCommitSha,
      installed: install.gitCommitSha,
      offered,
      channel: ref === undefined ? name : `${name}#${ref}`,
      marketplace,
      plugin,
      scope: install.scope,
      live: remote !== undefined,
      cloud: inCloudSession(env),
    }
  })

/** A commit as a person reads it. */
const short = (commit: string): string => commit.slice(0, 9)

/**
 * How to bring an install to its channel. The update fetches the marketplace itself. In the cloud a
 * new container does it, and a command run in this one is lost with it.
 */
const howToUpdate = ({ plugin, marketplace, scope, cloud }: ChannelState): string =>
  cloud
    ? "start a new cloud session, which installs it"
    : `run \`claude plugin update ${plugin}@${marketplace} --scope ${scope}\` and start a new session`

/** The doctor's line about the channel. Being behind is no failure: the installed copy still works. */
export const channelLine = (state: ChannelState): string => {
  const { behind, installed, offered, channel, live } = state
  const unasked = live
    ? ""
    : "; the repository did not answer, so this is where it was last fetched"
  return behind
    ? hint(
        `plugin update: commit ${short(installed)} is installed and ${channel} is at ${short(offered)}${unasked}; ${howToUpdate(state)}`,
      )
    : pass("plugin update", `commit ${short(installed)} is where ${channel} is${unasked}`)
}

/**
 * The line a session start adds when the install is behind its channel, or undefined. In the cloud
 * a new session installs the update, so no command is named.
 */
export const channelNotice = (state: ChannelState | undefined): string | undefined =>
  state?.behind === true
    ? [
        `Plugin update available (${short(state.installed)} -> ${short(state.offered)}).`,
        ...(state.cloud
          ? []
          : [
              `Run \`claude plugin update ${state.plugin}@${state.marketplace} --scope ${state.scope}\` when the person asks for the update; until then, tell them it exists.`,
            ]),
      ].join(" ")
    : undefined
