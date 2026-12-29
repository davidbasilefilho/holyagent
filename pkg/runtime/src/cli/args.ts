import { Effect, Schema } from "effect"

import { Usage } from "./errors.ts"

/** The flag that passes a command's JSON payload inline instead of on stdin. */
export const INPUT_FLAG = "input"

/** The kind of value a flag takes. */
export type FlagKind = "string" | "boolean"

/** Flags a command accepts, by name without the leading dashes. */
export type FlagSpec = Readonly<Record<string, FlagKind>>

/** Positional arguments and flag values of one command line. */
export interface Parsed {
  readonly positionals: ReadonlyArray<string>
  readonly flags: Readonly<Record<string, string | boolean>>
}

/** How a flag takes its value: once, repeated, or not at all (a switch). */
export interface FlagShape {
  readonly kind: "one" | "many" | "switch"
  /** The one-letter form, written `-m`. */
  readonly short?: string
}

/** The command line after its flags were read; values are in the order given. */
export interface FlagArgs {
  readonly positionals: ReadonlyArray<string>
  readonly values: Readonly<Record<string, ReadonlyArray<string>>>
  readonly switches: ReadonlySet<string>
}

/**
 * Reads arguments as {@link readFlags} does and lists every problem found instead of stopping at the
 * first, for a caller that adds its own before it refuses.
 */
export const scanFlags = (
  args: ReadonlyArray<string>,
  spec: Readonly<Record<string, FlagShape>>,
  renamed: Readonly<Record<string, string>> = {},
): FlagArgs & { readonly problems: ReadonlyArray<string> } => {
  const positionals: Array<string> = []
  const values: Record<string, Array<string>> = {}
  const switches = new Set<string>()
  const problems: Array<string> = []
  const lookup = (flag: string) =>
    Object.entries(spec).find(([name, shape]) =>
      flag.startsWith("--")
        ? flag.slice(2) === name
        : shape.short !== undefined && flag === `-${shape.short}`,
    )
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? ""
    if (arg === "--") {
      positionals.push(...args.slice(index + 1))
      break
    }
    if (!arg.startsWith("-") || arg === "-") {
      positionals.push(arg)
      continue
    }
    const equals = arg.startsWith("--") ? arg.indexOf("=") : -1
    const flag = equals === -1 ? arg : arg.slice(0, equals)
    const next = args[index + 1]
    const found = lookup(flag)
    if (found === undefined) {
      const now = renamed[flag.slice(2)]
      problems.push(now === undefined ? `Unknown flag ${flag}` : `${flag} is now ${now}`)
      // What follows is most likely its value, so it is not read as a stray argument too.
      if (equals === -1 && next !== undefined && !next.startsWith("-")) index += 1
      continue
    }
    const [name, shape] = found
    if (shape.kind === "switch") {
      if (equals === -1) switches.add(name)
      else problems.push(`Flag ${flag} takes no value`)
      continue
    }
    const value =
      equals === -1 ? (next?.startsWith("--") ? undefined : next) : arg.slice(equals + 1)
    if (equals === -1 && value !== undefined) index += 1
    if (value === undefined) problems.push(`Flag ${flag} needs a value`)
    else if (shape.kind === "one" && values[name] !== undefined)
      problems.push(`Flag ${flag} was given twice`)
    else (values[name] ??= []).push(value)
  }
  return { positionals, values, switches, problems }
}

/**
 * Reads `--name value`, `--name=value`, a declared short `-m value`, repeated flags and `--`, after
 * which every argument is a positional (a path may start with a dash). A value that starts like a
 * flag is a forgotten value; `--name=--text` passes one on purpose. An unknown flag, a switch given
 * a value, a flag without its value and a single-value flag given twice are refused with the usage.
 * A flag in `renamed` (old name without dashes to the new spelling) is refused by its new name.
 */
export const readFlags = (
  args: ReadonlyArray<string>,
  spec: Readonly<Record<string, FlagShape>>,
  usage: string,
  renamed: Readonly<Record<string, string>> = {},
): Effect.Effect<FlagArgs, Usage> => {
  const { problems, ...read } = scanFlags(args, spec, renamed)
  return problems.length === 0
    ? Effect.succeed(read)
    : Effect.fail(new Usage({ message: problems.join("; "), hint: `Usage: holyagent ${usage}` }))
}

/** Splits arguments into positionals and flags, accepting `--name value` and `--name=value`. */
export const parseArgs = (
  args: ReadonlyArray<string>,
  spec: FlagSpec,
  usage: string,
  shortFlags: Readonly<Record<string, string>> = {},
  renamed: Readonly<Record<string, string>> = {},
) =>
  readFlags(
    args,
    Object.fromEntries(
      Object.entries(spec).map(([name, kind]): [string, FlagShape] => [
        name,
        {
          kind: kind === "boolean" ? "switch" : "one",
          ...(shortFlags[name] === undefined ? {} : { short: shortFlags[name] }),
        },
      ]),
    ),
    usage,
    renamed,
  ).pipe(
    Effect.map(({ positionals, values, switches }): Parsed => ({
      positionals,
      flags: {
        ...Object.fromEntries(Object.entries(values).map(([name, list]) => [name, list[0] ?? ""])),
        ...Object.fromEntries([...switches].map((name) => [name, true])),
      },
    })),
  )

/** The value of a string flag, or undefined when it was not given. */
export const stringFlag = (parsed: Parsed, name: string): string | undefined => {
  const value = parsed.flags[name]
  return typeof value === "string" ? value : undefined
}

/**
 * The user's own words from `--user-answer`, trimmed; undefined when the flag is missing or blank.
 * A command that acts only with the user's approval refuses to run without them.
 */
export const userAnswerFlag = (parsed: Parsed): string | undefined => {
  const answer = stringFlag(parsed, "user-answer")?.trim()
  return answer === "" ? undefined : answer
}

/** True when a boolean flag was given. */
export const booleanFlag = (parsed: Parsed, name: string): boolean => parsed.flags[name] === true

/** The value of a string flag the command cannot run without. */
export const requiredFlag = (parsed: Parsed, name: string, usage: string) => {
  const value = stringFlag(parsed, name)
  return value === undefined
    ? Effect.fail(new Usage({ message: `Missing --${name}`, hint: `Usage: holyagent ${usage}` }))
    : Effect.succeed(value)
}

/** Decodes a flag value that must be one of a closed set, such as an outcome or a state. */
export const choiceFlag = <S extends Schema.Decoder<unknown>>(
  schema: S,
  name: string,
  value: unknown,
  usage: string,
) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(
    Effect.mapError(
      () =>
        new Usage({
          message: `Invalid value for --${name}: ${String(value)}`,
          hint: `Usage: holyagent ${usage}`,
        }),
    ),
  )
