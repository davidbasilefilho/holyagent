/**
 * The vision briefs (docs/maintain/benchmark.md, "The vision briefs"): five fixed, versioned
 * briefs, one for each vision, written by a neutral session that has no HolyAgent. Every type's
 * prompt and judge prompt carry them (`{{briefs}}` in the template), so each vision is given the
 * same brief in both conditions and in every round of a series, and a round compares like with
 * like.
 *
 * A set is `briefs/<version>.json`. Its SHA-256 is pinned in `briefs/pins.json`, which the command
 * that writes a set updates, so a set edited after it was published fails to load. A published set
 * is never overwritten; a new set takes a new version.
 */
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { BENCHMARK_DIRECTORY, hashText, loadPrompt } from "./assets.ts"
import { neutralSetup, neutralViolations, sessionSettingsText } from "./conditions.ts"
import { BriefsFailed, BriefsPublished } from "./errors.ts"
import type { Harness } from "./harness.ts"
import { EFFORTS, Loaded, VISION_COUNT } from "./schema.ts"
import {
  CACHE_DIR,
  ensureDirectory,
  readTextIfExists,
  removePath,
  SESSION_FILE,
  SETTINGS_FILE,
  writeOnce,
  writeText,
} from "./store.ts"

/** The folder of the brief sets and their pin file. */
export const BRIEFS_DIRECTORY = join(BENCHMARK_DIRECTORY, "briefs")

/** The file of the pins, in the folder of the sets: each version's hash, written with the set. */
export const PINS_FILE = "pins.json"

/** Where a template puts the rendered briefs; a prompt that carries briefs has exactly one. */
export const BRIEFS_MARKER = "{{briefs}}"

/** The version of the prompt that writes a brief set (`prompts/<version>.md`). */
export const GENERATION_PROMPT_VERSION = "briefs-v1"

/**
 * What each generation prompt hashed to when its version was set. A set records the hash of the
 * prompt that wrote it, so a prompt edited without a new version would leave sets that name text
 * they were not written from; the briefs test fails on it.
 */
export const GENERATION_PROMPT_HASHES: Readonly<Record<string, string>> = {
  "briefs-v1": "5be754335a24a1df3f6748f7b2db2b4a3783d23aa13251c81c3e9d3396129cfb",
}

/** The file the neutral session writes the briefs to, in its work folder. */
export const DRAFT_FILE = "briefs.json"

const SET_VERSION = /^visions-v\d+$/
const Sha256 = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))
const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const Text = Schema.String.check(Schema.isNonEmpty())
const Count = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
/** A text of one line with something in it: a brief's parts are rendered into a list. */
const Line = Schema.String.check(Schema.isPattern(/^[^\r\n]*\S[^\r\n]*$/))

/** One brief: the concept of a vision and its direction for the four parts of its design. */
export const Brief = Schema.Struct({
  name: Line,
  concept: Line,
  layout: Line,
  typography: Line,
  colour: Line,
  motion: Line,
})
/** One brief. */
export type Brief = typeof Brief.Type

const Briefs = Schema.Array(Brief).check(
  Schema.isMinLength(VISION_COUNT),
  Schema.isMaxLength(VISION_COUNT),
)

/**
 * What the neutral session writes to {@link DRAFT_FILE}: the five briefs, in the order of their
 * numbers.
 */
export const Draft = Schema.Struct({ briefs: Briefs })

/** How a generated set was made: the prompt and the session that wrote it. */
export const Provenance = Schema.Struct({
  promptVersion: Name,
  promptHash: Sha256,
  model: Text,
  effort: Schema.Literals(EFFORTS),
  harnessVersion: Text,
  generatedAt: Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/)),
  /** What the session reported loading at its start: the proof it ran with nothing of HolyAgent. */
  loaded: Loaded,
  turns: Count,
  costUsd: Schema.NullOr(Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))),
})
/** How a generated set was made. */
export type Provenance = typeof Provenance.Type

/**
 * How a set that no brief session wrote was made: taken from the visions of an earlier round and
 * refined by hand. It names no prompt, model or session, since none ran, and lists the vision each
 * brief comes from, in the order of the briefs.
 */
export const DerivedProvenance = Schema.Struct({
  kind: Schema.Literal("derived"),
  /** The round whose visions the briefs are taken from. */
  round: Name,
  /** The vision each brief comes from, as `<condition>/<number>` with its name in that round. */
  sources: Schema.Array(Schema.Struct({ brief: Line, vision: Line })).check(
    Schema.isMinLength(VISION_COUNT),
    Schema.isMaxLength(VISION_COUNT),
  ),
  /** What was changed from the visions so the five briefs are mutually distinct. */
  refinement: Line,
})
/** How a derived set was made. */
export type DerivedProvenance = typeof DerivedProvenance.Type

/**
 * A brief set, the file `briefs/<version>.json`. A set that was written by the neutral session
 * records how in `provenance`, as a set derived from an earlier round's visions does; the one
 * committed before that step has run is marked `placeholder`, may be replaced once, and is refused
 * by a round.
 */
export const BriefSet = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  version: Name,
  placeholder: Schema.optionalKey(Schema.Literal(true)),
  briefs: Briefs,
  provenance: Schema.optionalKey(Schema.Union([Provenance, DerivedProvenance])),
}).check(
  Schema.makeFilter((set) => {
    if (set.placeholder === true && set.provenance !== undefined)
      return "a placeholder was written by no session, so it records no provenance"
    if (set.placeholder !== true && set.provenance === undefined)
      return "a published set records how it was made (provenance)"
    if (new Set(set.briefs.map((brief) => brief.name)).size !== set.briefs.length)
      return "the five briefs have different names"
    if (
      set.provenance !== undefined &&
      "kind" in set.provenance &&
      set.provenance.sources.some((source, index) => source.brief !== set.briefs[index]?.name)
    )
      return "a derived set names, in order, the source of each of its briefs"
    return undefined
  }),
)
/** A brief set. */
export type BriefSet = typeof BriefSet.Type

const Pins = Schema.Record(Schema.String, Sha256)
const STRICT = { onExcessProperty: "error" } as const

const failed = (detail: string) => new BriefsFailed({ detail })

/** Decodes a brief set from JSON text, refusing an unknown field. */
export const decodeBriefSet = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(BriefSet),
    STRICT,
  )(text).pipe(Effect.mapError((error) => failed(`${path}: ${error.message}`)))

const decodePins = (path: string, text: string) =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(Pins),
    STRICT,
  )(text).pipe(Effect.mapError((error) => failed(`${path}: ${error.message}`)))

/** The file of a set. */
export const briefSetFile = (version: string, directory: string = BRIEFS_DIRECTORY) =>
  join(directory, `${version}.json`)

/** The pinned hashes of the sets of a folder; empty when there is no pin file yet. */
export const readPins = (directory: string = BRIEFS_DIRECTORY) =>
  Effect.gen(function* () {
    const path = join(directory, PINS_FILE)
    const text = yield* readTextIfExists(path)
    const pins: Readonly<Record<string, string>> =
      text === undefined ? {} : yield* decodePins(path, text)
    return pins
  })

/** A brief set that was read, checked against its pin and decoded. */
export interface LoadedBriefs {
  readonly version: string
  readonly file: string
  readonly set: BriefSet
  /** The hash of the file's text, the one the pin holds. */
  readonly hash: string
  /** Whether it is the placeholder committed before the neutral step has written the real set. */
  readonly placeholder: boolean
}

/**
 * Reads a brief set: it must decode, carry its own version and hash to the pin of its version, so a
 * set edited after it was published, or never pinned, is refused.
 */
export const loadBriefSet = (version: string, directory: string = BRIEFS_DIRECTORY) =>
  Effect.gen(function* () {
    const file = briefSetFile(version, directory)
    const text = yield* readTextIfExists(file)
    if (text === undefined) return yield* failed(`there is no brief set ${version} (${file})`)
    const set = yield* decodeBriefSet(file, text)
    if (set.version !== version)
      return yield* failed(`${file} is the set ${set.version}, not ${version}`)
    const hash = hashText(text)
    const pinned = (yield* readPins(directory))[version]
    if (pinned === undefined) return yield* failed(`the brief set ${version} is not pinned`)
    if (pinned !== hash)
      return yield* failed(
        `the brief set ${version} changed after it was pinned (${hash} is not ${pinned}): a published set is never edited, write a new version`,
      )
    return {
      version,
      file,
      set,
      hash,
      placeholder: set.placeholder === true,
    } satisfies LoadedBriefs
  })

/** Fails for the placeholder set, which no round runs with; a published set passes. */
export const requirePublished = (briefs: LoadedBriefs) =>
  briefs.placeholder
    ? Effect.fail(
        failed(
          `the brief set ${briefs.version} is a placeholder: write the real one first with "bun scripts/benchmark/main.ts briefs --version ${briefs.version} --model <model> --effort <level>"`,
        ),
      )
    : Effect.void

/** The text a prompt carries for a set: each brief under its number, its parts as a list. */
export const renderBriefs = (set: BriefSet) =>
  set.briefs
    .map((brief, index) =>
      [
        `### Brief ${index + 1}: ${brief.name}`,
        "",
        brief.concept,
        "",
        `- Layout: ${brief.layout}`,
        `- Typography: ${brief.typography}`,
        `- Colour: ${brief.colour}`,
        `- Motion: ${brief.motion}`,
      ].join("\n"),
    )
    .join("\n\n")

/** A template with the rendered briefs put where its marker is; it must carry exactly one. */
export const composePrompt = (template: string, briefs: LoadedBriefs) =>
  template.split(BRIEFS_MARKER).length === 2
    ? Effect.succeed(template.replace(BRIEFS_MARKER, () => renderBriefs(briefs.set)))
    : Effect.fail(failed(`a prompt that carries briefs has exactly one ${BRIEFS_MARKER}`))

/** A prompt with its briefs composed in: the text a session reads and its hash. */
export interface ComposedPrompt {
  readonly version: string
  readonly text: string
  /** The hash of {@link ComposedPrompt.text}, the briefs included. */
  readonly hash: string
  readonly briefs: { readonly version: string; readonly hash: string }
}

/**
 * Loads a prompt template (a task prompt or a judge prompt) and composes a brief set into it. The
 * text is the one both conditions are given, byte for byte.
 */
export const loadComposedPrompt = (
  version: string,
  briefsVersion: string,
  directory: string = BRIEFS_DIRECTORY,
) =>
  Effect.gen(function* () {
    const template = yield* loadPrompt(version)
    const briefs = yield* loadBriefSet(briefsVersion, directory)
    const text = yield* composePrompt(template.text, briefs)
    return {
      version,
      text,
      hash: hashText(text),
      briefs: { version: briefs.version, hash: briefs.hash },
    } satisfies ComposedPrompt
  })

/** What writing a brief set needs. */
export interface GenerateOptions {
  /** The version to write, `visions-v<n>`. */
  readonly version: string
  readonly model: string
  readonly effort: (typeof EFFORTS)[number]
  /** The folder the session's work folder, prompt copy, settings and stream go in. */
  readonly out: string
  readonly briefsDirectory?: string
  readonly timeoutMs: number
  /** The directories of the binaries the session's commands run (see `toolchainDirectories`). */
  readonly toolchainDirs: ReadonlyArray<string>
}

/** The effects writing a set needs; tests replace them. */
export interface GenerateDeps {
  readonly harness: Harness
  readonly now: () => Date
}

/**
 * Refuses a version that is published: its file is there and is not the placeholder, or a pin names
 * it. Checked before any session starts, so a refusal costs nothing. Returns whether a placeholder
 * is there to replace.
 */
const checkNotPublished = (version: string, directory: string) =>
  Effect.gen(function* () {
    const file = briefSetFile(version, directory)
    const text = yield* readTextIfExists(file)
    if (text === undefined) {
      if ((yield* readPins(directory))[version] !== undefined)
        return yield* new BriefsPublished({ version })
      return false
    }
    const existing = yield* decodeBriefSet(file, text).pipe(
      Effect.mapError((error) =>
        failed(`${file} exists and cannot be read, so it is not overwritten: ${error.message}`),
      ),
    )
    if (existing.placeholder !== true) return yield* new BriefsPublished({ version })
    return true
  })

const timestamp = (date: Date) => date.toISOString().replace(/\.\d+Z$/, "Z")

/**
 * Writes a new brief set: runs the committed generation prompt in a session isolated like the
 * baseline condition, with nothing loaded (no HolyAgent, no plugin, none of the maintainer's user
 * settings; see {@link neutralSetup}), in an empty folder of its own, and takes the five briefs it
 * wrote. The set is written with how it was made and its hash is pinned. A published version is
 * refused first, and nothing is written when the session breaks its isolation, fails or writes
 * briefs that do not decode. This runs a model session: only the person who runs the command does
 * so.
 */
export const generateBriefs = (options: GenerateOptions, deps: GenerateDeps) =>
  Effect.gen(function* () {
    const directory = options.briefsDirectory ?? BRIEFS_DIRECTORY
    if (!SET_VERSION.test(options.version))
      return yield* failed(`the version is visions-v<n>, not ${options.version}`)
    const replacing = yield* checkNotPublished(options.version, directory)

    const prompt = yield* loadPrompt(GENERATION_PROMPT_VERSION)
    if (prompt.hash !== GENERATION_PROMPT_HASHES[GENERATION_PROMPT_VERSION])
      return yield* failed(
        `the generation prompt ${GENERATION_PROMPT_VERSION} changed since its version was set: give it a new version`,
      )

    const dir = join(options.out, `briefs-${options.version}`)
    const workspace = join(dir, "workspace")
    const cache = join(dir, CACHE_DIR)
    yield* removePath(dir)
    yield* ensureDirectory(workspace)
    yield* ensureDirectory(cache)
    const promptFile = join(dir, "prompt.md")
    const settingsFile = join(dir, SETTINGS_FILE)
    yield* writeText(promptFile, prompt.text)
    const setup = neutralSetup()
    yield* writeText(settingsFile, sessionSettingsText(cache, options.toolchainDirs, setup))

    const outcome = yield* deps.harness.run({
      cwd: workspace,
      promptFile,
      sessionLog: join(dir, SESSION_FILE),
      model: options.model,
      effort: options.effort,
      setup,
      timeoutMs: options.timeoutMs,
      settingsFile,
    })
    if (outcome._tag !== "Finished")
      return yield* failed(
        `the session was stopped (${outcome._tag}): ${outcome.detail}. Run the command again later; nothing was written`,
      )
    if (outcome.status !== "completed")
      return yield* failed(
        `the session ${outcome.status}${outcome.detail === undefined ? "" : `: ${outcome.detail}`}; nothing was written`,
      )
    const broken = neutralViolations(outcome.loaded)
    if (broken.length > 0 || outcome.loaded === undefined)
      return yield* failed(`the session broke its isolation: ${broken.join("; ")}`)

    const draftFile = join(workspace, DRAFT_FILE)
    const text = yield* readTextIfExists(draftFile)
    if (text === undefined)
      return yield* failed(`the session wrote no ${DRAFT_FILE}; nothing was written`)
    const draft = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(Draft),
      STRICT,
    )(text).pipe(Effect.mapError((error) => failed(`${draftFile}: ${error.message}`)))

    const harnessVersion = yield* deps.harness.version
    const set = {
      schemaVersion: 1,
      version: options.version,
      briefs: draft.briefs,
      provenance: {
        promptVersion: GENERATION_PROMPT_VERSION,
        promptHash: prompt.hash,
        model: options.model,
        effort: options.effort,
        harnessVersion,
        generatedAt: timestamp(deps.now()),
        loaded: outcome.loaded,
        turns: outcome.turns,
        costUsd: outcome.costUsd,
      },
    } satisfies BriefSet
    const setText = `${JSON.stringify(set, undefined, 2)}\n`
    const file = briefSetFile(options.version, directory)
    // A set that does not decode (a repeated name, say) is refused before anything is written.
    yield* decodeBriefSet(file, setText)

    if (replacing) yield* writeText(file, setText)
    else
      yield* writeOnce(file, setText).pipe(
        Effect.catchTag("RecordExists", () =>
          Effect.fail(new BriefsPublished({ version: options.version })),
        ),
      )
    const hash = hashText(setText)
    const pins = yield* readPins(directory)
    const pinned = Object.fromEntries(
      Object.entries({ ...pins, [options.version]: hash }).toSorted(([a], [b]) =>
        a.localeCompare(b),
      ),
    )
    yield* writeText(join(directory, PINS_FILE), `${JSON.stringify(pinned, undefined, 2)}\n`)
    return { file, hash, sessionDirectory: dir }
  })
