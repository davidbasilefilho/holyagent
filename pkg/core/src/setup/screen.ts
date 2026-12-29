import { accessSync, constants, readdirSync, readFileSync, statSync } from "node:fs"
import { posix } from "node:path"

import { Option, Schema } from "effect"

import { type Env, firstNonEmpty, nativeUserHome } from "./environment.ts"
import { hasDisplay } from "./form.ts"
import { findCommand } from "./shell.ts"

// The same lookup as `pkg/machine/screen.blood`, for the places the program cannot be counted on,
// such as the setup and doctor of an npm install. `pkg/machine/tests/both.test.ts` holds them equal.

// A screen the system gives agents.
type SystemScreen =
  | {
      /** The tools of an MCP server in the settings of these agents. */
      readonly kind: "server"
      readonly name: string
      readonly command: string
      readonly args: ReadonlyArray<string>
      readonly agents: ReadonlyArray<string>
    }
  | {
      /** Commands in a shell. */
      readonly kind: "command"
      readonly command: string
    }

/** Which screen agents can use here; one the system gives comes before the person's desktop. */
export type Screen = SystemScreen | { readonly kind: "desktop" | "none" }

// The MCP server by which a system, such as T3 OS, gives agents a screen.
const SYSTEM_SCREEN_SERVER = "desktop"

// Systems with a screen for agents whose skills do not say so yet in `agent-screen`.
const KNOWN = [
  ["t1omarchy", "t1omarchy screen"],
  ["omarchy-agent-computer", "omarchy agent computer"],
] as const

const Server = Schema.Struct({
  command: Schema.String,
  args: Schema.optionalKey(Schema.Array(Schema.String)),
})
type Server = typeof Server.Type

const claudeServerIn = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ mcpServers: Schema.Struct({ [SYSTEM_SCREEN_SERVER]: Server }) }),
  ),
)
const textIn = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String))
const wordsIn = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))

/** The text of a regular file of at most `most` bytes; nothing else is opened, so none can hang. */
const textOf = (path: string, most: number): string | undefined => {
  try {
    const found = statSync(path)
    return found.isFile() && found.size <= most ? readFileSync(path, "utf8") : undefined
  } catch {
    return undefined
  }
}

const namesIn = (folder: string): ReadonlyArray<string> => {
  try {
    return readdirSync(folder).toSorted()
  } catch {
    return []
  }
}

const claudeServer = (env: Env): Server | undefined => {
  const folder = firstNonEmpty(env["CLAUDE_CONFIG_DIR"]) ?? nativeUserHome(env)
  const text = textOf(posix.join(folder, ".claude.json"), 64 * 1024 * 1024)
  return Option.getOrUndefined(claudeServerIn(text))?.mcpServers[SYSTEM_SCREEN_SERVER]
}

// The table is read line by line, as its own keys are plain and no TOML reader is at hand in Node.
const codexServer = (env: Env): Server | undefined => {
  const folder = firstNonEmpty(env["CODEX_HOME"]) ?? posix.join(nativeUserHome(env), ".codex")
  const header = `[mcp_servers.${SYSTEM_SCREEN_SERVER}]`
  let inside = false
  let command: string | undefined
  let args: ReadonlyArray<string> = []
  for (const line of (textOf(posix.join(folder, "config.toml"), 4 * 1024 * 1024) ?? "").split(
    "\n",
  )) {
    const start = line.trim()
    if (start.startsWith("[")) {
      inside = start === header || start.startsWith(`${header} `) || start.startsWith(`${header}#`)
      continue
    }
    const end = start.indexOf("=")
    if (!inside || end < 0) continue
    const key = start.slice(0, end).trim()
    const value = start.slice(end + 1).trim()
    if (key === "enabled" && value.startsWith("false")) return undefined
    if (key === "command") command = Option.getOrUndefined(textIn(value))
    if (key === "args") args = Option.getOrElse(wordsIn(value), () => [])
  }
  return command === undefined ? undefined : { command, args }
}

const isProgram = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Whether the machine has a program, with none counted that the project of `cwd` brings. */
const has = (env: Env, cwd: string, program: string): boolean => {
  if (posix.isAbsolute(program)) return isProgram(program)
  if (program === "" || program.includes("/")) return false
  // The home folder and the root are no project, though a strict lookup would exclude all in them.
  const strict = cwd !== "/" && cwd !== nativeUserHome(env)
  const found = findCommand(
    env,
    program,
    strict ? { strict: { cwd, excludeCheckout: true } } : undefined,
  )
  return Option.isSome(found) && posix.isAbsolute(found.value)
}

const serverScreen = (env: Env, cwd: string): SystemScreen | undefined => {
  const found = [
    { agent: "codex", server: codexServer(env) },
    { agent: "claude", server: claudeServer(env) },
  ].flatMap(({ agent, server }) =>
    server !== undefined && has(env, cwd, server.command) ? [{ agent, server }] : [],
  )
  const last = found.at(-1)
  return last === undefined
    ? undefined
    : {
        kind: "server",
        name: SYSTEM_SCREEN_SERVER,
        command: last.server.command,
        args: last.server.args ?? [],
        agents: found.map(({ agent }) => agent),
      }
}

/** The command that the header of a skill names in `agent-screen: <command>`. */
const commandIn = (skill: string): string | undefined => {
  const [first, ...lines] = skill.split("\n").map((line) => line.trim())
  const end = lines.indexOf("---")
  if (first !== "---") return undefined
  const named = lines
    .slice(0, end < 0 ? undefined : end)
    .find((line) => line.startsWith("agent-screen:"))
  const command = named
    ?.slice("agent-screen:".length)
    .trim()
    .replace(/^["']+|["']+$/g, "")
  return command === "" ? undefined : command
}

const commandScreen = (env: Env, cwd: string): SystemScreen | undefined => {
  for (const agent of [".agents", ".claude"]) {
    const folder = posix.join(nativeUserHome(env), agent, "skills")
    for (const name of namesIn(folder)) {
      const command = commandIn(textOf(posix.join(folder, name, "SKILL.md"), 1024 * 1024) ?? "")
      if (command !== undefined && has(env, cwd, command.split(/\s+/)[0] ?? ""))
        return { kind: "command", command }
    }
  }
  const known = KNOWN.find(([program]) => has(env, cwd, program))
  return known === undefined ? undefined : { kind: "command", command: known[1] }
}

// The screen the system gives agents, which needs no display in their environment.
const systemScreen = (env: Env, cwd: string = process.cwd()): SystemScreen | undefined =>
  serverScreen(env, cwd) ?? commandScreen(env, cwd)

/** The screen agents can use here. It reads settings and looks for programs, and starts none. */
export const agentScreen = (env: Env, cwd: string = process.cwd()): Screen =>
  systemScreen(env, cwd) ?? { kind: hasDisplay(env) ? "desktop" : "none" }

/** Which screen agents use, for a person or an agent to read. */
export const describeScreen = (screen: Screen): string => {
  switch (screen.kind) {
    case "server":
      return `the MCP server ${screen.name} of this system (${screen.agents.join(", ")})`
    case "command":
      return `the commands of \`${screen.command}\``
    case "desktop":
      return "the desktop of the person"
    case "none":
      return "none"
  }
}
