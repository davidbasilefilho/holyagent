/**
 * The ablation's command line (docs/maintain/ablation.md). `arms`, `verify` and `report` need no
 * model; `run` starts real agent sessions on the maintainer's login and is never run by `verify`.
 *
 * Usage: bun scripts/ablation/main.ts arms --ref <git ref> --out <folder outside the repository>
 * bun scripts/ablation/main.ts register --id <id> --ref <git ref> --case <folder> --scratch
 * <folder> --max-cost-usd <n> [options] bun scripts/ablation/main.ts verify --registration <file>
 * [--arms <folder>] [--key <file>] bun scripts/ablation/main.ts run --registration <file> --scratch
 * <folder> bun scripts/ablation/main.ts report --registration <file> [--key <file>]
 */
import { join, relative, resolve } from "node:path"
import { parseArgs } from "node:util"

import { Console, Effect } from "effect"

import { REPOSITORY_ROOT } from "../benchmark/assets.ts"
import { type ArmSpec, buildArms, parseArm, stageOneArms } from "./arms.ts"
import { AblationUsage } from "./errors.ts"
import { writeText } from "./fs.ts"
import { register, verify } from "./register.ts"
import { report } from "./report.ts"
import { run } from "./run.ts"
import type { Registration } from "./schema.ts"

const usage = (detail: string) => new AblationUsage({ detail })

const flag = (name: string, value: string | undefined) =>
  value === undefined || value === ""
    ? Effect.fail(usage(`--${name} is required`))
    : Effect.succeed(value)

const number = (name: string, value: string, minimum: number) =>
  Number.isFinite(Number(value)) && Number(value) >= minimum && value.trim() !== ""
    ? Effect.succeed(Number(value))
    : Effect.fail(usage(`--${name} must be a number of at least ${minimum}`))

/** The options every command takes. */
const COMMON = { repository: { type: "string", default: REPOSITORY_ROOT } } as const

/** The options of the `arms` command. */
export const ARMS_OPTIONS = {
  ...COMMON,
  ref: { type: "string" },
  arm: { type: "string", multiple: true },
  out: { type: "string" },
} as const

/** The options of the `register` command, with the registered defaults. */
export const REGISTER_OPTIONS = {
  ...COMMON,
  id: { type: "string" },
  ref: { type: "string" },
  arm: { type: "string", multiple: true },
  without: { type: "string", multiple: true },
  baseline: { type: "string" },
  case: { type: "string", multiple: true },
  cite: { type: "string", multiple: true },
  repeats: { type: "string", default: "3" },
  delta: { type: "string", default: "10" },
  "max-cost-usd": { type: "string" },
  model: { type: "string" },
  "judge-model": { type: "string" },
  "prune-unit": { type: "string", default: "requirement-id" },
  scratch: { type: "string" },
  seed: { type: "string" },
} as const

const parse = <O extends Record<string, { type: "string" | "boolean"; multiple?: boolean }>>(
  args: ReadonlyArray<string>,
  options: O,
) =>
  Effect.try({
    try: () => parseArgs({ args: [...args], options, strict: true }).values,
    catch: (cause) => usage(String(cause)),
  })

const specsOf = (ref: string | undefined, arms: ReadonlyArray<string> | undefined) =>
  Effect.gen(function* () {
    if (arms !== undefined && arms.length > 0) return yield* Effect.all(arms.map(parseArm))
    return stageOneArms(yield* flag("ref", ref))
  })

const armsCommand = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const values = yield* parse(args, ARMS_OPTIONS)
    const out = resolve(yield* flag("out", values.out))
    const specs = yield* specsOf(values.ref, values.arm)
    const built = yield* buildArms(values.repository, specs, out)
    yield* writeText(
      join(out, "size.json"),
      `${JSON.stringify(
        built.map(({ name, words, files }) => ({ name, words, files })),
        null,
        2,
      )}\n`,
    )
    for (const arm of built)
      yield* Console.log(
        `${arm.name}\t${arm.filter}\t${arm.commit}\t${arm.hash}\t${arm.words} words\t${arm.directory}`,
      )
    yield* Console.log(`per-file words: ${join(out, "size.json")}`)
    return 0
  })

const registerCommand = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const values = yield* parse(args, REGISTER_OPTIONS)
    const without = new Map(
      (values.without ?? []).map((entry) => {
        const at = entry.indexOf("=")
        return [entry.slice(0, at), entry.slice(at + 1)] as const
      }),
    )
    const specs = (yield* specsOf(values.ref, values.arm)).map(
      (spec): ArmSpec & { readonly without?: string } => {
        const rule = without.get(spec.name)
        return rule === undefined ? spec : { ...spec, without: rule }
      },
    )
    const cites = new Map(
      (values.cite ?? []).map((entry) => {
        const at = entry.indexOf("=")
        return [
          entry.slice(0, at),
          entry
            .slice(at + 1)
            .split(",")
            .filter(Boolean),
        ] as const
      }),
    )
    const cases = (values.case ?? []).map((path) => {
      const normal = relative(values.repository, resolve(values.repository, path)).replaceAll(
        "\\",
        "/",
      )
      return { path: normal, cites: cites.get(path) ?? cites.get(normal) ?? [] }
    })
    if (cases.length === 0) return yield* usage("--case is required (a case folder; repeat it)")
    const unit = values["prune-unit"]
    if (unit !== "requirement-id" && unit !== "file-section")
      return yield* usage("--prune-unit is requirement-id or file-section")
    const registered = yield* register({
      repository: values.repository,
      id: yield* flag("id", values.id),
      arms: specs,
      ...(values.baseline === undefined ? {} : { baseline: values.baseline }),
      cases,
      repeats: yield* number("repeats", values.repeats, 1),
      delta: yield* number("delta", values.delta, 0.000001),
      maxCostUsd: yield* number(
        "max-cost-usd",
        yield* flag("max-cost-usd", values["max-cost-usd"]),
        0.000001,
      ),
      ...(values.model === undefined ? {} : { model: values.model }),
      ...(values["judge-model"] === undefined ? {} : { judgeModel: values["judge-model"] }),
      pruneUnit: unit satisfies Registration["pruneUnit"],
      scratch: resolve(yield* flag("scratch", values.scratch)),
      ...(values.seed === undefined ? {} : { seed: values.seed }),
    })
    yield* Console.log(
      `registered ${registered.path}; commit it before any run. The sealed key and the arms are in ${resolve(values.scratch ?? "")}`,
    )
    return 0
  })

const verifyCommand = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const values = yield* parse(args, {
      ...COMMON,
      registration: { type: "string" },
      arms: { type: "string" },
      key: { type: "string" },
    })
    const checked = yield* verify({
      repository: values.repository,
      registration: yield* flag("registration", values.registration),
      ...(values.arms === undefined ? {} : { armsDirectory: resolve(values.arms) }),
      ...(values.key === undefined ? {} : { keyPath: resolve(values.key) }),
    })
    yield* Console.log(
      `registration ${checked.id} holds: ${checked.arms} arms and ${checked.cases} cases as registered`,
    )
    return 0
  })

const runCommand = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const values = yield* parse(args, {
      ...COMMON,
      registration: { type: "string" },
      scratch: { type: "string" },
    })
    const done = yield* run({
      repository: values.repository,
      registration: yield* flag("registration", values.registration),
      scratch: resolve(yield* flag("scratch", values.scratch)),
    })
    yield* Console.log(`wrote ${done.runs} scored runs to ${done.scoresPath}`)
    return 0
  })

const reportCommand = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const values = yield* parse(args, {
      ...COMMON,
      registration: { type: "string" },
      key: { type: "string" },
    })
    const written = yield* report({
      repository: values.repository,
      registration: yield* flag("registration", values.registration),
      ...(values.key === undefined ? {} : { keyPath: resolve(values.key) }),
    })
    yield* Console.log(`wrote ${written.path}`)
    return 0
  })

/** Runs one command of the ablation line with its arguments and returns the exit code. */
export const main = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const [command, ...rest] = argv
    switch (command) {
      case "arms":
        return yield* armsCommand(rest)
      case "register":
        return yield* registerCommand(rest)
      case "verify":
        return yield* verifyCommand(rest)
      case "run":
        return yield* runCommand(rest)
      case "report":
        return yield* reportCommand(rest)
      default:
        return yield* usage(
          "usage: main.ts arms | register | verify | run | report (see docs/maintain/ablation.md)",
        )
    }
  }).pipe(Effect.catch((error) => Console.error(`error: ${error.message}`).pipe(Effect.as(1))))

if (import.meta.main) process.exitCode = await Effect.runPromise(main(Bun.argv.slice(2)))
