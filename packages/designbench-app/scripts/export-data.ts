import { copyFile, mkdir, readdir, rm } from "node:fs/promises"
import { extname, join, relative, resolve } from "node:path"

import { Console, Data, Effect, Schema } from "effect"

import { byRoundName } from "../../../scripts/benchmark/compare.ts"
import { decodeMetrics } from "../../../scripts/benchmark/metrics.ts"
import type { Metrics } from "../../../scripts/benchmark/metrics.ts"
import { planCost } from "../../../scripts/benchmark/plan-value.ts"
import {
  captureType,
  decodeCapture,
  decodeManifest,
  gateResults,
} from "../../../scripts/benchmark/schema.ts"
import type { CaptureReport, Manifest } from "../../../scripts/benchmark/schema.ts"
import {
  ALL_GROUPS,
  criterionMean,
  decodeEvaluation,
  groupMean,
  isByGroup,
  lacksBrief,
  runMean,
  visionMean,
} from "../../../scripts/benchmark/scores.ts"
import type { Evaluation } from "../../../scripts/benchmark/scores.ts"
import { tokenCosts } from "../../../scripts/benchmark/token-cost.ts"
import { Frame } from "../../../scripts/benchmark/types/tui/frames.ts"
import { ARM_CONDITION, CONDITIONS, RUN_CONDITIONS } from "../src/shared/benchmark.ts"
import type { Condition, RunCondition } from "../src/shared/benchmark.ts"
import { VERSION_URL } from "../src/shared/data.ts"
import type {
  CaptureFile,
  GateResult,
  JudgeNoteRow,
  JudgeScoreRow,
  RoundRow,
  RunFile,
  RunOrigin,
  RunRow,
  Verdict,
} from "../src/shared/data.ts"
import { GROUP_IDS } from "../src/shared/groups.ts"
import { CRITERION_IDS } from "../src/shared/rubric.ts"
import { typeInfo } from "../src/shared/types.ts"
import { DEFAULT_MARGIN, readJudgeVerdict, verdictByMargin } from "../src/shared/verdict.ts"
import type { VerdictSource } from "../src/shared/verdict.ts"

/** A file of a recorded round could not be read, decoded or written. */
export class ExportFailed extends Data.TaggedError("ExportFailed")<{
  readonly path: string
  readonly detail: string
}> {}

/** Everything the site reads from the recorded rounds. */
export interface Bundle {
  readonly rounds: ReadonlyArray<RoundRow>
  readonly runs: ReadonlyArray<RunRow>
  readonly judgeScores: ReadonlyArray<JudgeScoreRow>
  readonly judgeNotes: ReadonlyArray<JudgeNoteRow>
  /**
   * Capture files to copy, as `[from, to]` paths relative to the rounds folder and the capture
   * folder.
   */
  readonly files: ReadonlyArray<readonly [from: string, to: string]>
  /** The built site of each run, to serve live: its folder under the rounds folder and its URL base. */
  readonly sites: ReadonlyArray<Site>
}

/** A run's built static site and the path it is served under. */
export interface Site {
  /** The `site/` folder of the run, relative to the rounds folder. */
  readonly from: string
  /** The URL the site is served under, ending in a slash: `/sites/<round>/<condition>/`. */
  readonly base: string
}

/** The URL of the script every served page loads so the evaluate page can annotate it. */
export const AGENT_URL = "/sites/agent.js"

/** The URL base a run's built site is served under. */
export const siteBase = (round: string, condition: RunCondition): string =>
  `/sites/${round}/${condition}/`

const RoundMarker = Schema.Struct({ invalid: Schema.String })

const read = (path: string) =>
  Effect.tryPromise({
    try: () => Bun.file(path).text(),
    catch: () => new ExportFailed({ path, detail: "could not be read" }),
  })

const exists = (path: string) =>
  Effect.tryPromise({
    try: () => Bun.file(path).exists(),
    catch: () => new ExportFailed({ path, detail: "could not be checked" }),
  })

const failed = (path: string) => (error: { readonly message?: string; readonly detail?: string }) =>
  new ExportFailed({ path, detail: error.detail ?? error.message ?? "is not valid" })

const seconds = (start: string, end: string) =>
  Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000))

const captureUrl = (round: string, condition: RunCondition, file: string) =>
  `/captures/${round}/${condition}/${file.replace(/^captures\//, "")}`

/** Whole seconds of a duration in milliseconds, or `null` when it was not measured. */
const toSeconds = (ms: number | null | undefined): number | null =>
  ms === null || ms === undefined ? null : Math.round(ms / 1000)

const hashOf = (value: unknown): string =>
  new Bun.CryptoHasher("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16)

interface LoadedRun {
  readonly manifest: Manifest
  readonly capture: CaptureReport
  readonly metrics: Metrics | undefined
  readonly condition: RunCondition
  /** The run's folder inside the round's. */
  readonly folder: string
}

/** A run folder of a round with repeats: `holyagent-web-r2` is the condition's second run. */
const REPEAT_FOLDER = /^(.+)-[a-z]+-r(\d+)$/

/**
 * The repeats a round's run folders hold, in order: `[1, 2]` for a round that ran each condition
 * twice, and `[undefined]` for one with a single run of each, whose folders carry the condition
 * alone.
 */
const repeatsOf = (folders: ReadonlyArray<string>): ReadonlyArray<number | undefined> => {
  const numbers = new Set(
    folders.flatMap((folder) => {
      const number = REPEAT_FOLDER.exec(folder)?.[2]
      return number === undefined ? [] : [Number(number)]
    }),
  )
  return numbers.size === 0 ? [undefined] : [...numbers].toSorted((a, b) => a - b)
}

/** The folder of a condition's run in one repeat; a condition that ran once serves every repeat. */
const folderOf = (
  folders: ReadonlyArray<string>,
  condition: RunCondition,
  repeat: number | undefined,
): string =>
  folders.find((folder) => {
    const match = REPEAT_FOLDER.exec(folder)
    return match?.[1] === condition && Number(match[2]) === repeat
  }) ?? condition

const listFolders = (path: string) =>
  Effect.tryPromise({
    try: async () =>
      (await readdir(path, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .toSorted(),
    catch: () => new ExportFailed({ path, detail: "could not be listed" }),
  })

const loadRun = (roundDir: string, condition: RunCondition, folder: string) =>
  Effect.gen(function* () {
    const dir = join(roundDir, folder)
    if (!(yield* exists(join(dir, "manifest.json")))) return undefined
    const manifestPath = join(dir, "manifest.json")
    const capturePath = join(dir, "capture.json")
    const manifest = yield* decodeManifest(manifestPath, yield* read(manifestPath)).pipe(
      Effect.mapError(failed(manifestPath)),
    )
    const capture = yield* decodeCapture(capturePath, yield* read(capturePath)).pipe(
      Effect.mapError(failed(capturePath)),
    )
    // Runs recorded before the measurements were kept have no `metrics.json`.
    const metricsPath = join(dir, "metrics.json")
    const metrics = (yield* exists(metricsPath))
      ? yield* decodeMetrics(metricsPath, yield* read(metricsPath)).pipe(
          Effect.mapError(failed(metricsPath)),
        )
      : undefined
    return { manifest, capture, metrics, condition, folder } satisfies LoadedRun
  })

const loadJudge = (roundDir: string) =>
  Effect.gen(function* () {
    const path = join(roundDir, "judge/scores.json")
    if (!(yield* exists(path))) return undefined
    return yield* decodeEvaluation(path, yield* read(path)).pipe(Effect.mapError(failed(path)))
  })

/** A report's gates by id, in the order its type's spec lists them. */
const gatesOf = (capture: CaptureReport): RunRow["gates"] => {
  const reported = gateResults(capture)
  return Object.fromEntries(
    typeInfo(captureType(capture)).gates.flatMap(({ id }) => {
      const gate = reported[id]
      return gate === undefined
        ? []
        : [
            [
              id,
              {
                status: gate.status,
                summary: gate.summary,
                findings: [...gate.findings],
              } satisfies GateResult,
            ],
          ]
    }),
  )
}

/** The size of a typed capture file, in the fields a row keeps. */
const sizeFields = (size: {
  readonly width: number
  readonly height?: number
  readonly unit: "px" | "cell"
}) => ({
  width: size.width,
  ...(size.height === undefined ? {} : { height: size.height }),
  unit: size.unit,
})

/** Reads a terminal frame file, refusing one that is not a frame, so a broken one never ships. */
const checkFrame = (path: string) =>
  read(path).pipe(
    Effect.flatMap((text) =>
      Schema.decodeUnknownEffect(Schema.fromJsonString(Frame), { onExcessProperty: "error" })(
        text,
      ).pipe(Effect.mapError(failed(path))),
    ),
  )

/**
 * What the site shows of a round folder. The site compares one run of each condition, so a round
 * with repeats is shown as one round for each repeat, `<round>-r1`, `<round>-r2`: the runs that
 * were made side by side.
 */
const exportRound = (
  rounds: string,
  name: string,
  folders: ReadonlyArray<string>,
  repeat: number | undefined,
) =>
  Effect.gen(function* () {
    const round = repeat === undefined ? name : `${name}-r${repeat}`
    const roundDir = join(rounds, name)
    const markerPath = join(roundDir, "round.json")
    const marker = (yield* exists(markerPath))
      ? yield* Schema.decodeUnknownEffect(Schema.fromJsonString(RoundMarker), {
          onExcessProperty: "error",
        })(yield* read(markerPath)).pipe(Effect.mapError(failed(markerPath)))
      : undefined
    const loaded = (yield* Effect.forEach(RUN_CONDITIONS, (condition) =>
      loadRun(roundDir, condition, folderOf(folders, condition, repeat)),
    )).filter((run): run is LoadedRun => run !== undefined)
    const judge = yield* loadJudge(roundDir)
    const meanOf = (evaluation: Evaluation | undefined, runId: string) => {
      const run = evaluation?.runs.find((candidate) => candidate.runId === runId)
      return run === undefined ? undefined : run
    }

    const files: Array<readonly [string, string]> = []
    const sites: Array<Site> = []
    for (const { condition, folder } of loaded)
      if (yield* exists(join(roundDir, folder, "site/index.html")))
        sites.push({ from: join(name, folder, "site"), base: siteBase(round, condition) })
    const copy = (folder: string, condition: RunCondition, file: string) => {
      files.push([
        join(name, folder, file),
        `${round}/${condition}/${file.replace(/^captures\//, "")}`,
      ])
    }
    const runs = yield* Effect.forEach(
      loaded,
      ({ manifest, capture, metrics, condition, folder }) =>
        Effect.gen(function* () {
          const scored = meanOf(judge, manifest.runId)
          const gates = gatesOf(capture)
          const captures: Array<CaptureFile> = capture.screenshots.map((shot) => {
            copy(folder, condition, shot.file)
            return {
              vision: shot.vision,
              width: shot.width,
              ...(shot.height === undefined ? {} : { height: shot.height }),
              ...(shot.unit === undefined ? {} : { unit: shot.unit }),
              url: captureUrl(round, condition, shot.file),
            }
          })
          const typed = "files" in capture ? capture.files : []
          const others: Array<RunFile> = []
          for (const file of typed) {
            if (file.kind === "frame") yield* checkFrame(join(roundDir, folder, file.file))
            copy(folder, condition, file.file)
            others.push({
              kind: file.kind,
              ...(file.vision === undefined ? {} : { vision: file.vision }),
              ...(file.size === undefined ? {} : sizeFields(file.size)),
              ...(file.label === undefined ? {} : { label: file.label }),
              url: captureUrl(round, condition, file.file),
            })
          }
          if (capture.video !== undefined) copy(folder, condition, capture.video)
          return {
            id: `${round}/${condition}`,
            type: captureType(capture),
            round,
            condition,
            runId: manifest.runId,
            holyagent: manifest.cell.holyagent,
            model: manifest.cell.model,
            effort: manifest.cell.effort,
            exit: { status: manifest.exit.status, detail: manifest.exit.detail ?? null },
            turns: metrics?.turns ?? manifest.turns,
            tokens: { ...manifest.tokens },
            tokenCosts: metrics === undefined ? null : tokenCosts(metrics.models),
            maxCostUsd: metrics === undefined ? null : planCost(metrics.models, 100),
            ultraCostUsd: metrics === undefined ? null : planCost(metrics.models, 200),
            metrics:
              metrics === undefined
                ? null
                : {
                    wakes: metrics.wakes,
                    subagents: {
                      spawned: metrics.subagents.spawned,
                      failed: metrics.subagents.failed,
                    },
                    idle:
                      metrics.idle === undefined
                        ? null
                        : {
                            gaps: metrics.idle.gaps,
                            seconds: Math.round(metrics.idle.totalMs / 1000),
                          },
                    wallSeconds: toSeconds(metrics.wallMs),
                    // Older records name the summed result duration `durationMs`.
                    activeSeconds: toSeconds(metrics.rootActiveMs ?? metrics.durationMs),
                    waitSeconds: toSeconds(metrics.waitMs),
                    parts: metrics.parts === undefined ? null : metrics.parts.length,
                    calls: metrics.calls === undefined ? null : { ...metrics.calls },
                    denials: metrics.permissionDenials.total,
                    roles:
                      metrics.roles === undefined
                        ? null
                        : Object.entries(metrics.roles)
                            .map(([role, spend]) => ({
                              role,
                              agents: spend.agents,
                              calls: spend.calls,
                              costUsd: spend.costUsd,
                            }))
                            .toSorted(
                              (a, b) =>
                                (b.costUsd ?? -1) - (a.costUsd ?? -1) ||
                                a.role.localeCompare(b.role),
                            ),
                  },
            costUsd: manifest.costUsd,
            render:
              manifest.render === undefined
                ? null
                : {
                    source: manifest.render.source,
                    version: manifest.render.version,
                    headless: manifest.render.headless,
                    detail: manifest.render.detail ?? null,
                  },
            startedAt: manifest.startedAt,
            endedAt: manifest.endedAt,
            durationSeconds: seconds(manifest.startedAt, manifest.endedAt),
            gates,
            gatesPassed: Object.values(gates).filter((gate) => gate.status === "pass").length,
            captures,
            files: others,
            video: capture.video === undefined ? null : captureUrl(round, condition, capture.video),
            site: sites.some((site) => site.base === siteBase(round, condition))
              ? siteBase(round, condition)
              : null,
            judgeMean: scored === undefined ? null : Math.round(runMean(scored)),
            visionMeans:
              scored === undefined
                ? null
                : scored.visions
                    .toSorted((a, b) => a.vision - b.vision)
                    .map((v) => Math.round(visionMean(v))),
            // A judge that scored by group has no score of its own on a criterion.
            criterionMeans:
              scored === undefined || scored.visions.some(isByGroup)
                ? null
                : (Object.fromEntries(
                    // A judge scores every criterion; only a person's file lacks some.
                    CRITERION_IDS.map((id) => [id, Math.round(criterionMean(scored, id) ?? 0)]),
                  ) as RunRow["criterionMeans"]),
            groupMeans:
              scored === undefined
                ? null
                : (Object.fromEntries(
                    GROUP_IDS.map((id) => [id, Math.round(groupMean(scored, id) ?? 0)]),
                  ) as RunRow["groupMeans"]),
          } satisfies RunRow
        }),
    )

    const judgeScores: Array<JudgeScoreRow> = []
    const judgeNotes: Array<JudgeNoteRow> = []
    for (const { manifest, condition } of loaded) {
      const scored = meanOf(judge, manifest.runId)
      if (judge === undefined || scored === undefined) continue
      for (const vision of scored.visions.toSorted((a, b) => a.vision - b.vision)) {
        // The schema refuses a judge's file that leaves out the Brief group; this narrows the type.
        if (lacksBrief(vision)) continue
        // A row for each group a judge scored by group, else for each criterion.
        const entries = isByGroup(vision)
          ? GROUP_IDS.map((id) => [id, vision.groups[id]] as const)
          : CRITERION_IDS.map((id) => [id, vision.criteria[id]] as const)
        for (const [criterion, entry] of entries) {
          judgeScores.push({
            id: `${round}/${condition}/${vision.vision}/${criterion}`,
            round,
            condition,
            runId: manifest.runId,
            evaluator: judge.evaluator.id,
            vision: vision.vision,
            criterion,
            score: entry.score,
            note: entry.note,
          })
        }
        for (const [index, note] of vision.elementNotes.entries()) {
          // The schema refuses a judge's note on every group, which only a person writes.
          if (note.criterion === ALL_GROUPS) continue
          judgeNotes.push({
            id: `${round}/${condition}/${vision.vision}/${note.id ?? `point-${index + 1}`}`,
            round,
            condition,
            runId: manifest.runId,
            evaluator: judge.evaluator.id,
            vision: vision.vision,
            noteId: note.id ?? `point-${index + 1}`,
            element: note.element,
            criterion: note.criterion,
            note: note.note,
            widths: note.widths === undefined ? null : [...note.widths],
            rank: note.rank ?? null,
            optional: note.optional ?? false,
            pattern: note.pattern ?? null,
          })
        }
      }
    }

    const scores = Object.fromEntries(
      CONDITIONS.map((condition) => [
        condition,
        runs.find((run) => run.condition === condition)?.judgeMean ?? null,
      ]),
    ) as RoundRow["scores"]
    // The judge's report is the authority on the verdict: it names a tie when the gap is under
    // the margin it uses. A round whose report records no verdict falls back to the margin rule.
    const reportPath = join(roundDir, "judge/report.md")
    const recorded =
      judge !== undefined && (yield* exists(reportPath))
        ? readJudgeVerdict(
            yield* read(reportPath),
            judge.blinding,
            // The arm has no verdict of its own: a round's verdict is between its two conditions.
            Object.fromEntries(
              loaded
                .filter((run) => run.condition !== ARM_CONDITION)
                .map((run) => [run.condition, run.manifest.runId]),
            ),
          )
        : { verdict: undefined, margin: undefined }
    const margin = recorded.margin ?? DEFAULT_MARGIN
    const byMargin = verdictByMargin(scores, margin)
    const [verdict, verdictSource]: readonly [Verdict, VerdictSource] =
      marker !== undefined
        ? ["invalid", "none"]
        : judge === undefined || byMargin === undefined
          ? ["unjudged", "none"]
          : recorded.verdict !== undefined
            ? [recorded.verdict, "judge"]
            : [byMargin, "margin"]
    const holyRun = loaded.find((run) => run.condition === "holyagent")
    const summaryOf = (condition: Condition) => {
      const run = runs.find((candidate) => candidate.condition === condition)
      return run === undefined
        ? null
        : {
            passed: run.gatesPassed,
            total: typeInfo(run.type).gates.length,
            failed: typeInfo(run.type)
              .gates.filter(({ id }) => run.gates[id]?.status !== "pass")
              .map(({ id }) => id),
          }
    }
    // The baseline has no commit: it names the frontend-design skill by the hash it loaded.
    const origins = loaded.map(({ manifest, condition }): RunOrigin => {
      const built = manifest.cell.holyagent
      return {
        condition,
        version: built === "none" ? null : built.version,
        ref: built === "none" ? (manifest.hashes.frontendDesign ?? null) : built.commit,
      }
    })
    const judgeKit = judge?.judgeKit?.commit ?? null
    const content = { runs, judgeScores, judgeNotes, marker, verdict, margin, judgeKit, origins }
    const row: RoundRow = {
      id: round,
      type: runs[0]?.type ?? "web",
      invalid: marker?.invalid ?? null,
      verdict,
      verdictSource,
      margin,
      judge: judge === undefined ? null : { kind: judge.evaluator.kind, id: judge.evaluator.id },
      scores,
      gates: { baseline: summaryOf("baseline"), holyagent: summaryOf("holyagent") },
      judgeKit,
      origins,
      holyagent:
        holyRun === undefined || holyRun.manifest.cell.holyagent === "none"
          ? null
          : holyRun.manifest.cell.holyagent,
      // A reused baseline run started with the round it came from, not with this one.
      startedAt:
        loaded
          .filter((run) => run.manifest.reusedFrom === undefined)
          .map((run) => run.manifest.startedAt)
          .toSorted()[0] ?? "",
      contentHash: hashOf(content),
    }
    return { row, runs, judgeScores, judgeNotes, files, sites }
  })

/**
 * Reads every round under `rounds` (the folder `benchmark/rounds`) and returns what the site shows.
 * Each file is decoded with the benchmark's own schemas, refusing unknown fields, so a round the
 * benchmark could not read is not shown either. A run's built `site/` is published so its design
 * can be used live; its generated `source/` is never read, so it is never published.
 */
export const buildBundle = (rounds: string): Effect.Effect<Bundle, ExportFailed> =>
  Effect.gen(function* () {
    const exported = (yield* Effect.forEach(
      (yield* listFolders(rounds)).toSorted(byRoundName),
      (name) =>
        Effect.gen(function* () {
          const folders = yield* listFolders(join(rounds, name))
          return yield* Effect.forEach(repeatsOf(folders), (repeat) =>
            exportRound(rounds, name, folders, repeat),
          )
        }),
    )).flat()
    return {
      rounds: exported.map((one) => one.row).toReversed(),
      runs: exported.flatMap((one) => one.runs),
      judgeScores: exported.flatMap((one) => one.judgeScores),
      judgeNotes: exported.flatMap((one) => one.judgeNotes),
      files: exported.flatMap((one) => one.files),
      sites: exported.flatMap((one) => one.sites),
    }
  })

const TEXT = new Set([".html", ".js", ".css", ".txt", ".json", ".map"])

/**
 * One text file of a built site, made to work under its URL base. A static export links its assets
 * and pages from the root (`/_next/...`, `/vision/2`); under `/sites/<round>/<condition>/` those
 * must carry the base. HTML attributes that start at the root get the base, every other mention of
 * `/_next/` (the chunk loader, inline payloads, styles) gets it too, and each page loads the
 * annotation script before anything else. The design's own code is otherwise left as built.
 */
export const rebaseText = (text: string, base: string, html: boolean): string => {
  const assets = text.replaceAll(/(?<![\w/.-])\/_next\//g, `${base}_next/`)
  if (!html) return assets
  return assets
    .replaceAll(
      /(\s(?:src|href|action|poster)=["'])\/(?![/]|sites\/)/g,
      (_match, attribute: string) => `${attribute}${base}`,
    )
    .replace(/<head([^>]*)>/, `<head$1><script src="${AGENT_URL}"></script>`)
}

const walkFiles = (dir: string): Promise<ReadonlyArray<string>> =>
  readdir(dir, { withFileTypes: true, recursive: true }).then((entries) =>
    entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)),
  )

/** Copies one run's built site under its base, rebasing its text files. */
const writeSite = (rounds: string, publicDir: string, site: Site) =>
  Effect.tryPromise({
    try: async () => {
      const from = join(rounds, site.from)
      const to = join(publicDir, site.base)
      for (const file of await walkFiles(from)) {
        const target = join(to, relative(from, file))
        await mkdir(join(target, ".."), { recursive: true })
        const extension = extname(file)
        if (TEXT.has(extension))
          await Bun.write(
            target,
            rebaseText(await Bun.file(file).text(), site.base, extension === ".html"),
          )
        else await copyFile(file, target)
      }
    },
    catch: () => new ExportFailed({ path: site.from, detail: "could not be copied" }),
  })

/** Bundles the annotation script the served pages load. */
const writeAgent = (publicDir: string) =>
  Effect.tryPromise({
    try: async () => {
      const built = await Bun.build({
        entrypoints: [resolve(import.meta.dir, "../src/frame/agent.ts")],
        target: "browser",
        minify: true,
      })
      const [output] = built.outputs
      if (!built.success || output === undefined) throw new Error("the agent did not build")
      await Bun.write(join(publicDir, AGENT_URL), output)
    },
    catch: () => new ExportFailed({ path: "src/frame/agent.ts", detail: "could not be built" }),
  })

/** How many captures or sites are copied at once: every recorded round is copied each time. */
const COPIES = 8

/**
 * Writes a bundle as static assets: the four JSON files under `<publicDir>/data` and the capture
 * files under `<publicDir>/captures`, replacing what an earlier export left there.
 */
export const writeBundle = (bundle: Bundle, rounds: string, publicDir: string) =>
  Effect.gen(function* () {
    yield* Effect.tryPromise({
      try: async () => {
        await rm(join(publicDir, "data"), { recursive: true, force: true })
        await rm(join(publicDir, "captures"), { recursive: true, force: true })
        await rm(join(publicDir, "sites"), { recursive: true, force: true })
        await mkdir(join(publicDir, "data"), { recursive: true })
      },
      catch: () => new ExportFailed({ path: publicDir, detail: "could not be cleared" }),
    })
    const json: ReadonlyArray<readonly [string, unknown]> = [
      ["rounds.json", bundle.rounds],
      ["runs.json", bundle.runs],
      ["judge-scores.json", bundle.judgeScores],
      ["judge-notes.json", bundle.judgeNotes],
    ]
    yield* Effect.forEach(json, ([name, value]) =>
      Effect.tryPromise({
        try: () => Bun.write(join(publicDir, "data", name), JSON.stringify(value)),
        catch: () => new ExportFailed({ path: name, detail: "could not be written" }),
      }),
    )
    yield* Effect.forEach(
      bundle.files,
      ([from, to]) =>
        Effect.tryPromise({
          try: async () => {
            const target = join(publicDir, "captures", to)
            await mkdir(join(target, ".."), { recursive: true })
            await copyFile(join(rounds, from), target)
          },
          catch: () => new ExportFailed({ path: from, detail: "could not be copied" }),
        }),
      { concurrency: COPIES },
    )
    yield* Effect.forEach(bundle.sites, (site) => writeSite(rounds, publicDir, site), {
      concurrency: COPIES,
    })
    yield* writeAgent(publicDir)
  })

/** Names this build, so an open page can tell that a newer one was published. */
const writeVersion = (publicDir: string) =>
  Effect.tryPromise({
    try: () => Bun.write(join(publicDir, VERSION_URL), JSON.stringify({ id: crypto.randomUUID() })),
    catch: () => new ExportFailed({ path: VERSION_URL, detail: "could not be written" }),
  })

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..")
  const rounds = resolve(root, "../../benchmark/rounds")
  const program = Effect.gen(function* () {
    const bundle = yield* buildBundle(rounds)
    yield* writeBundle(bundle, rounds, join(root, "public"))
    yield* writeVersion(join(root, "public"))
    yield* Console.log(
      `exported ${bundle.rounds.length} rounds, ${bundle.runs.length} runs, ${bundle.files.length} capture files and ${bundle.sites.length} sites`,
    )
  })
  await Effect.runPromise(
    program.pipe(
      Effect.catchTag("ExportFailed", (error) =>
        Effect.sync(() => {
          console.error(`${error.path}: ${error.detail}`)
          process.exitCode = 1
        }),
      ),
    ),
  )
}
