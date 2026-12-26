import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Data, Effect, Schema } from "effect"

const Text = Schema.String.check(Schema.isNonEmpty())
const Count = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
const Positive = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))

/** The kinds of history a case is mined from. */
export const SOURCE_KINDS = ["revert", "missed-bug", "review-finding"] as const

const Result = Schema.Struct({
  /** The arm or the commit the case ran against, for example `minimal` or a short sha. */
  ref: Text,
  passed: Count,
  runs: Positive,
}).check(
  Schema.makeFilter((result) =>
    result.passed > result.runs ? "passed is at most the runs" : undefined,
  ),
)

/**
 * The proof that a case tells the instruction apart: it was run against the arm or commit before
 * the fix and again after it, and the pass rate rose. A case that passes without the instruction
 * proves nothing and is not kept.
 */
export const Proof = Schema.Struct({ before: Result, after: Result }).check(
  Schema.makeFilter(({ before, after }) =>
    after.passed / after.runs > before.passed / before.runs
      ? undefined
      : "the pass rate after the fix is higher than before it",
  ),
)
/** The proof that a case fails without its instruction and passes with it. */
export type Proof = typeof Proof.Type

/**
 * `source.json` of a history case: where in the repository's history the case comes from and what
 * instruction should have prevented the failure. `proof` is null until a budgeted run records it.
 */
export const CaseSource = Schema.Struct({
  /** The pull request that fixed the failure by adding or changing the instruction. */
  pr: Positive,
  kind: Schema.Literals(SOURCE_KINDS),
  /** The failure in one line. */
  failure: Text,
  /** The requirement id (`R-...`) whose instruction should prevent it. */
  requirement: Schema.String.check(Schema.isPattern(/^R-[A-Z0-9]+(?:-[A-Z0-9]+)*$/)),
  /** What the agent did before the fix, as the pull request or its review recorded it. */
  observed: Text,
  proof: Schema.NullOr(Proof),
})
/** What `source.json` of a history case holds. */
export type CaseSource = typeof CaseSource.Type

// The vendor's case and front matter files carry fields this repository does not own, so only their
// shape is read and unknown fields are ignored; `source.json` is the repository's own record.
const CaseYaml = Schema.Struct({
  schema_version: Schema.Literal("1.1"),
  name: Text,
  context: Schema.Struct({ scaffold_script: Schema.Literal("setup.sh") }),
})
const GraderHead = Schema.Struct({ type: Text })

/** A case folder could not be read. */
export class CaseUnreadable extends Data.TaggedError("CaseUnreadable")<{
  readonly path: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A file of a case does not hold what its format needs. */
export class CaseInvalid extends Data.TaggedError("CaseInvalid")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

const strict = { onExcessProperty: "error" } as const
const tolerant = { onExcessProperty: "ignore" } as const

/** Decodes `source.json` of a history case, refusing an unknown field. */
export const decodeCaseSource = (text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(CaseSource),
    strict,
  )(text).pipe(Effect.mapError((error) => new CaseInvalid({ detail: error.message })))

// A folder below a home or a temporary directory, or a Windows user folder: a path only one machine
// has. The lookbehind keeps `evals/root/` and `x/tmp/` inside the repository out of it.
const MACHINE_PATH =
  /(?<![\w.-])\/(?:home|Users|tmp|root|var\/folders|private\/var)\/|[A-Za-z]:\\Users\\/

const SOURCES_FIXTURE =
  /^source "\$\(dirname "\$\{BASH_SOURCE\[0\]\}"\)\/\.\.\/\.\.\/lib\/fixture\.sh"$/m

const read = (path: string) =>
  Effect.tryPromise({
    try: () => Bun.file(path).text(),
    catch: (cause) => new CaseUnreadable({ path, cause }),
  })

const list = (path: string) =>
  Effect.tryPromise({
    try: async () =>
      (await readdir(path, { withFileTypes: true })).toSorted((a, b) => (a.name < b.name ? -1 : 1)),
    catch: (cause) => new CaseUnreadable({ path, cause }),
  })

/** The front matter and the body of a Markdown file, or undefined when it has no front matter. */
const frontMatter = (text: string) => {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replaceAll("\r\n", "\n"))
  return match === null ? undefined : { head: match[1] ?? "", body: match[2] ?? "" }
}

const yaml = (text: string) =>
  Effect.try({
    try: () => Bun.YAML.parse(text),
    catch: (cause) => new CaseInvalid({ detail: `not YAML: ${String(cause)}` }),
  })

const yamlAs = <A>(schema: Schema.Codec<A>, text: string) =>
  yaml(text).pipe(
    Effect.flatMap((value) => Schema.decodeUnknownEffect(schema, tolerant)(value)),
    Effect.mapError((error) => new CaseInvalid({ detail: error.message })),
  )

/** The value of `effect`, or undefined with its error recorded as a problem under `label`. */
const settle = <A>(
  effect: Effect.Effect<A, CaseInvalid>,
  problems: string[],
  label: string,
): Effect.Effect<A | undefined> =>
  effect.pipe(
    Effect.catch((error) =>
      Effect.sync(() => {
        problems.push(`${label}: ${error.message}`)
        return undefined
      }),
    ),
  )

/** What a case folder is checked against. */
export interface CaseCheck {
  /** `true` for a case mined from history, which also carries `source.json`. */
  readonly history: boolean
  /** The requirement ids a history case may name. */
  readonly requirements: ReadonlySet<string>
}

/**
 * The problems of one case folder, empty when its shape holds: the case file, a prompt with a body,
 * at least one grader with a type, a scaffold that sources `lib/fixture.sh`, and no home or
 * temporary path in any file. A history case also needs a `source.json` that decodes, names a known
 * requirement id and keeps the root agent out of its settings, so every ablation arm can run it.
 *
 * @example
 *   const problems = await Effect.runPromise(
 *     caseProblems("evals/history/bug-met-on-the-way-is-fixed", { history: true, requirements }),
 *   )
 */
export const caseProblems = (folder: string, check: CaseCheck) =>
  Effect.gen(function* () {
    const slug = folder.split("/").at(-1) ?? folder
    const problems: string[] = []
    const entries = yield* list(folder)
    const names = new Set(entries.map((entry) => entry.name))

    for (const entry of entries.filter((item) => item.isFile())) {
      const text = yield* read(join(folder, entry.name))
      if (MACHINE_PATH.test(text)) problems.push(`${entry.name} names a home or temporary path`)
    }

    if (!names.has("case.yaml")) problems.push("case.yaml is missing")
    else {
      const file = yield* read(join(folder, "case.yaml"))
      const caseYaml = yield* settle(yamlAs(CaseYaml, file), problems, "case.yaml")
      if (caseYaml !== undefined && caseYaml.name !== slug)
        problems.push(`case.yaml names ${caseYaml.name}, not the folder ${slug}`)
    }

    const prompt = names.has("prompt.md")
      ? frontMatter(yield* read(join(folder, "prompt.md")))
      : undefined
    if (prompt === undefined) problems.push("prompt.md is missing or has no front matter")
    else {
      if (prompt.body.trim() === "") problems.push("prompt.md has no prompt")
      const head = yield* settle(yaml(prompt.head), problems, "prompt.md")
      if (check.history && typeof head === "object" && head !== null && "plugins" in head)
        problems.push("prompt.md names a plugin, which would load it in every arm")
    }

    const graders = names.has("graders")
      ? (yield* list(join(folder, "graders"))).filter((entry) => entry.name.endsWith(".md"))
      : []
    if (graders.length === 0) problems.push("graders/ holds no grader")
    for (const grader of graders) {
      const label = `graders/${grader.name}`
      const head = frontMatter(yield* read(join(folder, label)))?.head
      if (head === undefined) problems.push(`${label}: no front matter`)
      else yield* settle(yamlAs(GraderHead, head), problems, label)
    }

    if (!names.has("setup.sh")) problems.push("setup.sh is missing")
    else {
      const setup = yield* read(join(folder, "setup.sh"))
      if (!SOURCES_FIXTURE.test(setup)) problems.push("setup.sh does not source lib/fixture.sh")
      if (check.history && !/^export FIXTURE_ROOT_AGENT=none$/m.test(setup))
        problems.push("setup.sh does not leave the root agent out (export FIXTURE_ROOT_AGENT=none)")
    }

    if (check.history) {
      if (!names.has("source.json")) problems.push("source.json is missing")
      else {
        const text = yield* read(join(folder, "source.json"))
        const source = yield* settle(decodeCaseSource(text), problems, "source.json")
        if (source !== undefined && !check.requirements.has(source.requirement))
          problems.push(`source.json names ${source.requirement}, which coverage.ts does not know`)
      }
    }
    return problems
  })

/** The case folders directly below `directory`, by name. */
export const caseFolders = (directory: string) =>
  list(directory).pipe(
    Effect.map((entries) =>
      entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
    ),
  )
