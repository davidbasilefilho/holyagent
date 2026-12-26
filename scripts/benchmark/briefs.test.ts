import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { hashText, loadPrompt, PINNED_HASHES, REPOSITORY_ROOT } from "./assets.ts"
import {
  BRIEFS_DIRECTORY,
  BRIEFS_MARKER,
  composePrompt,
  generateBriefs,
  GENERATION_PROMPT_HASHES,
  GENERATION_PROMPT_VERSION,
  loadBriefSet,
  loadComposedPrompt,
  PINS_FILE,
  readPins,
  renderBriefs,
  requirePublished,
} from "./briefs.ts"
import { neutralViolations } from "./conditions.ts"
import type { BriefsFailed, BriefsPublished } from "./errors.ts"
import type { Finished, Harness, HarnessInput, HarnessOutcome } from "./harness.ts"
import { decodeManifest } from "./schema.ts"
import { GROUPS } from "./scores.ts"
import { aMetrics } from "./testing.ts"
import { TYPES, typeSpec } from "./types/registry.ts"

const brief = (n: number) => ({
  name: `Brief name ${n}`,
  concept: `Concept ${n}: a distinct idea for the whole product.`,
  layout: `Layout ${n}.`,
  typography: `Typography ${n}.`,
  colour: `Colour ${n}.`,
  motion: `Motion ${n}.`,
})

const draft = (count = 5) => ({ briefs: Array.from({ length: count }, (_, i) => brief(i + 1)) })

const NEUTRAL_LOADED = { skills: ["update-config", "simplify"], plugins: [], agents: [] }

const finished = (overrides: Partial<Finished> = {}): Finished => ({
  _tag: "Finished",
  status: "completed",
  exitCode: 0,
  turns: 4,
  tokens: { input: 1, output: 2, cacheCreation: 3, cacheRead: 4 },
  costUsd: 0.5,
  loaded: NEUTRAL_LOADED,
  metrics: aMetrics(),
  phases: [],
  startedAtMs: undefined,
  detail: undefined,
  ...overrides,
})

const failure = <E extends { readonly _tag: string }>(effect: Effect.Effect<unknown, E>) =>
  Effect.runPromise(Effect.flip(effect))

interface Rig {
  /** The folder of brief sets under test, with an empty pin file. */
  readonly directory: string
  /** Where the neutral step's work folder goes. */
  readonly out: string
  readonly sessions: Array<HarnessInput>
}

/** A scratch set folder and a fake harness whose `script` stands in for the neutral session. */
const withRig = async (use: (rig: Rig) => Promise<void>) => {
  const root = await mkdtemp(join(tmpdir(), "benchmark-briefs-"))
  const directory = join(root, "briefs")
  await mkdir(directory)
  await writeFile(join(directory, PINS_FILE), "{}\n")
  try {
    await use({ directory, out: join(root, "out"), sessions: [] })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

const harnessOf = (
  rig: Rig,
  script: (input: HarnessInput) => HarnessOutcome = () => finished(),
  write: (input: HarnessInput) => Promise<void> = (input) =>
    writeFile(join(input.cwd, "briefs.json"), JSON.stringify(draft())),
): Harness => ({
  name: "claude-code",
  version: Effect.succeed("2.1.346"),
  run: (input) =>
    Effect.promise(async () => {
      rig.sessions.push(input)
      await write(input)
      return script(input)
    }),
})

const generate = (rig: Rig, harness: Harness, version = "visions-v9") =>
  generateBriefs(
    {
      version,
      model: "opus",
      effort: "high",
      out: rig.out,
      briefsDirectory: rig.directory,
      timeoutMs: 1000,
      toolchainDirs: [],
    },
    { harness, now: () => new Date("2026-12-17T10:00:00Z") },
  )

const pins = async (rig: Rig) =>
  JSON.parse(await readFile(join(rig.directory, PINS_FILE), "utf8")) as Record<string, string>

describe("the committed brief set", () => {
  test("every set in the folder is pinned to its file's hash, so none was edited after it was published, and holds five briefs with different names", async () => {
    const versions = (await readdir(BRIEFS_DIRECTORY))
      .filter((file) => file.endsWith(".json") && file !== PINS_FILE)
      .map((file) => file.replace(/\.json$/, ""))
      .toSorted()
    expect(versions).toContain("visions-v1")
    expect(versions).toContain("visions-v2")
    expect(versions).toContain("visions-v3")
    expect(versions).toContain("visions-v4")
    expect(Object.keys(await Effect.runPromise(readPins())).toSorted()).toEqual(versions)
    for (const version of versions) {
      const loaded = await Effect.runPromise(loadBriefSet(version))
      expect(loaded.placeholder).toBe(false)
      expect(new Set(loaded.set.briefs.map((entry) => entry.name)).size).toBe(5)
    }
  })
})

describe("reading a brief set", () => {
  const put = async (rig: Rig, version: string, value: unknown, pin = true) => {
    const text = `${JSON.stringify(value, undefined, 2)}\n`
    await writeFile(join(rig.directory, `${version}.json`), text)
    if (pin)
      await writeFile(join(rig.directory, PINS_FILE), JSON.stringify({ [version]: hashText(text) }))
  }
  const set = (extra: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    version: "visions-v9",
    placeholder: true,
    ...draft(),
    ...extra,
  })

  test("a set edited after it was pinned is refused, and so is one that was never pinned", async () => {
    await withRig(async (rig) => {
      await put(rig, "visions-v9", set())
      const text = await readFile(join(rig.directory, "visions-v9.json"), "utf8")
      await writeFile(
        join(rig.directory, "visions-v9.json"),
        text.replace("Layout 1.", "Layout one."),
      )
      const changed = await failure(loadBriefSet("visions-v9", rig.directory))
      expect(changed._tag).toBe("BriefsFailed")
      expect(changed.message).toContain("changed after it was pinned")
      await writeFile(join(rig.directory, PINS_FILE), "{}\n")
      expect((await failure(loadBriefSet("visions-v9", rig.directory))).message).toContain(
        "not pinned",
      )
    })
  })

  const names = draft().briefs.map((entry) => entry.name)
  const derived = (sources: ReadonlyArray<string>) => ({
    kind: "derived",
    round: "2026-12-web-3",
    sources: sources.map((name, index) => ({ brief: name, vision: `holyagent/${index + 1}` })),
    refinement: "Taken from earlier visions and rewritten.",
  })

  const bad: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ["four briefs", { briefs: draft(4).briefs }],
    ["six briefs", { briefs: draft(6).briefs }],
    [
      "a field that is not part of a brief",
      { briefs: [{ ...brief(1), code: "x" }, ...draft(4).briefs] },
    ],
    ["an empty part", { briefs: [{ ...brief(1), motion: "" }, ...draft(4).briefs] }],
    ["a repeated name", { briefs: [brief(1), ...draft(4).briefs.map(() => brief(1))] }],
    ["an unknown top-level field", { extra: 1 }],
    ["a version that is not the file's", { version: "visions-v8" }],
    [
      "a derived set whose sources are not its briefs, in order",
      { placeholder: undefined, provenance: derived(["Other", ...names.slice(1)]) },
    ],
    [
      "a derived set with the fields of a generated one",
      { placeholder: undefined, provenance: { ...derived(names), promptHash: "a".repeat(64) } },
    ],
    ["a set that is neither placeholder nor records its provenance", { placeholder: undefined }],
  ]
  for (const [name, change] of bad)
    test(`refuses ${name}`, async () => {
      await withRig(async (rig) => {
        await put(rig, "visions-v9", set(change))
        expect((await failure(loadBriefSet("visions-v9", rig.directory)))._tag).toBe("BriefsFailed")
      })
    })

  test("a placeholder is refused for a round, a published set is not", async () => {
    await withRig(async (rig) => {
      await put(rig, "visions-v9", set())
      const placeholder = await Effect.runPromise(loadBriefSet("visions-v9", rig.directory))
      const refused = await failure(requirePublished(placeholder))
      expect(refused._tag).toBe("BriefsFailed")
      expect(refused.message).toContain("placeholder")
      const published = await Effect.runPromise(
        generate(rig, harnessOf(rig), "visions-v8").pipe(
          Effect.flatMap(() => loadBriefSet("visions-v8", rig.directory)),
        ),
      )
      expect(published.placeholder).toBe(false)
      await Effect.runPromise(requirePublished(published))
    })
  })
})

describe("composing a prompt with the briefs", () => {
  const loaded = async () => {
    const rig = await mkdtemp(join(tmpdir(), "benchmark-briefs-compose-"))
    try {
      const text = `${JSON.stringify({ schemaVersion: 1, version: "visions-v9", placeholder: true, ...draft() }, undefined, 2)}\n`
      await writeFile(join(rig, "visions-v9.json"), text)
      await writeFile(join(rig, PINS_FILE), JSON.stringify({ "visions-v9": hashText(text) }))
      return await Effect.runPromise(loadBriefSet("visions-v9", rig))
    } finally {
      await rm(rig, { recursive: true, force: true })
    }
  }

  test("renders each brief under its number with its five parts, in order", async () => {
    const text = renderBriefs((await loaded()).set)
    const positions = [1, 2, 3, 4, 5].map((n) => text.indexOf(`Brief ${n}: Brief name ${n}`))
    expect(positions.every((at) => at >= 0)).toBe(true)
    expect(positions).toEqual(positions.toSorted((a, b) => a - b))
    for (const part of ["Layout", "Typography", "Colour", "Motion"])
      expect(text).toContain(`- ${part}: ${part} 3.`)
    expect(text).toContain("Concept 5: a distinct idea for the whole product.")
  })

  test("puts the briefs where the marker is and refuses a template without exactly one", async () => {
    const briefs = await loaded()
    const text = await Effect.runPromise(
      composePrompt(`Intro\n\n${BRIEFS_MARKER}\n\nEnd\n`, briefs),
    )
    expect(text).toBe(`Intro\n\n${renderBriefs(briefs.set)}\n\nEnd\n`)
    expect((await failure(composePrompt("no marker", briefs)))._tag).toBe("BriefsFailed")
    expect(
      (await failure(composePrompt(`${BRIEFS_MARKER} and ${BRIEFS_MARKER}`, briefs)))._tag,
    ).toBe("BriefsFailed")
  })

  test("a type's task prompt is the same text for every condition and its hash is that of the text", async () => {
    for (const id of TYPES) {
      const spec = typeSpec(id)
      const first = await Effect.runPromise(
        loadComposedPrompt(spec.promptVersion, spec.briefsVersion),
      )
      const second = await Effect.runPromise(
        loadComposedPrompt(spec.promptVersion, spec.briefsVersion),
      )
      expect(first.text).toBe(second.text)
      expect(first.hash).toBe(hashText(first.text))
      expect(first.text).not.toContain(BRIEFS_MARKER)
      expect(first.briefs.version).toBe(spec.briefsVersion)
      const set = await Effect.runPromise(loadBriefSet(spec.briefsVersion))
      expect(first.briefs.hash).toBe(set.hash)
      expect(first.text).toContain(renderBriefs(set.set))
      const judge = await Effect.runPromise(
        loadComposedPrompt(spec.judgePromptVersion, spec.briefsVersion),
      )
      expect(judge.text).toContain(renderBriefs(set.set))
      expect(judge.text).toContain(spec.rubric.render(GROUPS))
    }
  })
})

describe("the generation prompt", () => {
  test("hashes to what its version pinned", async () => {
    const prompt = await Effect.runPromise(loadPrompt(GENERATION_PROMPT_VERSION))
    expect(prompt.hash).toBe(GENERATION_PROMPT_HASHES[GENERATION_PROMPT_VERSION] ?? "")
  })
})

describe("rounds recorded before the briefs", () => {
  test("keep the prompt version they ran with: its file still loads and hashes to what the run recorded and the version pinned", async () => {
    const rounds = join(REPOSITORY_ROOT, "benchmark", "rounds")
    let seen = 0
    for (const round of await readdir(rounds)) {
      // A round with repeats names its run folders for the run, not for the condition alone.
      const runs = (await readdir(join(rounds, round))).filter((folder) =>
        /^(?:holyagent|baseline)/.test(folder),
      )
      expect(runs.length).toBeGreaterThanOrEqual(2)
      for (const run of runs) {
        const path = join(rounds, round, run, "manifest.json")
        const manifest = await Effect.runPromise(decodeManifest(path, await readFile(path, "utf8")))
        // A round run with the briefs records their set and a composed prompt hash instead.
        if (manifest.cell.briefsVersion !== undefined) continue
        const prompt = await Effect.runPromise(loadPrompt(manifest.cell.promptVersion))
        expect(manifest.hashes.prompt).toBe(prompt.hash)
        expect(prompt.hash).toBe(PINNED_HASHES[manifest.cell.promptVersion] ?? "")
        seen += 1
      }
    }
    expect(seen).toBe(6)
  })
})

describe("the neutral step's isolation", () => {
  test("a session that reports a plugin, HolyAgent, a plugin skill or nothing breaks it", () => {
    expect(neutralViolations(NEUTRAL_LOADED)).toEqual([])
    expect(neutralViolations({ ...NEUTRAL_LOADED, builtin: ["cc-plugin-verbs"] })).toEqual([])
    expect(neutralViolations(undefined)).toHaveLength(1)
    for (const loaded of [
      { ...NEUTRAL_LOADED, plugins: ["holyagent"] },
      { ...NEUTRAL_LOADED, plugins: ["frontend-design"] },
      { ...NEUTRAL_LOADED, skills: ["holyagent:web-design"] },
      { ...NEUTRAL_LOADED, skills: ["frontend-design:frontend-design"] },
      { ...NEUTRAL_LOADED, agents: ["holyagent:reviewer"] },
      { ...NEUTRAL_LOADED, builtin: ["holyagent"] },
    ])
      expect(neutralViolations(loaded).length).toBeGreaterThan(0)
  })
})

describe("writing a new brief set", () => {
  test("runs the committed generation prompt in an empty folder, with nothing loaded, and writes the set, its pin and how it was made", async () => {
    await withRig(async (rig) => {
      const result = await Effect.runPromise(generate(rig, harnessOf(rig)))
      expect(rig.sessions).toHaveLength(1)
      const session = rig.sessions[0] as HarnessInput
      const prompt = await Effect.runPromise(loadPrompt(GENERATION_PROMPT_VERSION))
      expect(await readFile(session.promptFile, "utf8")).toBe(prompt.text)
      expect(session.setup.pluginDirs).toEqual([])
      expect(session.cwd.startsWith(REPOSITORY_ROOT)).toBe(false)
      expect(JSON.parse(await readFile(session.settingsFile, "utf8")).sandbox.enabled).toBe(true)

      const loaded = await Effect.runPromise(loadBriefSet("visions-v9", rig.directory))
      expect(loaded.hash).toBe(result.hash)
      expect((await pins(rig))["visions-v9"]).toBe(result.hash)
      expect(loaded.placeholder).toBe(false)
      expect(loaded.set.briefs.map((entry) => entry.name)).toEqual(
        draft().briefs.map((entry) => entry.name),
      )
      expect(loaded.set.provenance).toEqual({
        promptVersion: GENERATION_PROMPT_VERSION,
        promptHash: prompt.hash,
        model: "opus",
        effort: "high",
        harnessVersion: "2.1.346",
        generatedAt: "2026-12-17T10:00:00Z",
        loaded: NEUTRAL_LOADED,
        turns: 4,
        costUsd: 0.5,
      })
    })
  })

  test("refuses to overwrite a published version, before any session starts, and leaves it as it was", async () => {
    await withRig(async (rig) => {
      await Effect.runPromise(generate(rig, harnessOf(rig)))
      const before = await readFile(join(rig.directory, "visions-v9.json"), "utf8")
      const pinned = await pins(rig)
      const refused = await failure(generate(rig, harnessOf(rig)))
      expect(refused._tag).toBe("BriefsPublished")
      expect((refused as BriefsPublished).version).toBe("visions-v9")
      expect(rig.sessions).toHaveLength(1)
      expect(await readFile(join(rig.directory, "visions-v9.json"), "utf8")).toBe(before)
      expect(await pins(rig)).toEqual(pinned)
    })
  })

  test("refuses a version that is pinned although its file is gone", async () => {
    await withRig(async (rig) => {
      await writeFile(
        join(rig.directory, PINS_FILE),
        JSON.stringify({ "visions-v9": "a".repeat(64) }),
      )
      expect((await failure(generate(rig, harnessOf(rig))))._tag).toBe("BriefsPublished")
      expect(rig.sessions).toHaveLength(0)
    })
  })

  test("replaces a placeholder, which is not a published version, and pins the new hash", async () => {
    await withRig(async (rig) => {
      const text = `${JSON.stringify({ schemaVersion: 1, version: "visions-v9", placeholder: true, ...draft() })}\n`
      await writeFile(join(rig.directory, "visions-v9.json"), text)
      await writeFile(
        join(rig.directory, PINS_FILE),
        JSON.stringify({ "visions-v9": hashText(text) }),
      )
      const result = await Effect.runPromise(generate(rig, harnessOf(rig)))
      expect(result.hash).not.toBe(hashText(text))
      expect((await pins(rig))["visions-v9"]).toBe(result.hash)
      expect((await Effect.runPromise(loadBriefSet("visions-v9", rig.directory))).placeholder).toBe(
        false,
      )
    })
  })

  const nothingWritten = async (rig: Rig) => {
    expect(await readdir(rig.directory)).toEqual([PINS_FILE])
    expect(await pins(rig)).toEqual({})
  }

  test("writes nothing when the session loaded a plugin or HolyAgent", async () => {
    await withRig(async (rig) => {
      const error = await failure(
        generate(
          rig,
          harnessOf(rig, () => finished({ loaded: { ...NEUTRAL_LOADED, plugins: ["holyagent"] } })),
        ),
      )
      expect(error._tag).toBe("BriefsFailed")
      expect(error.message).toContain("holyagent")
      await nothingWritten(rig)
    })
  })

  test("writes nothing when the session reported no start, failed, or hit a limit", async () => {
    for (const outcome of [
      finished({ loaded: undefined }),
      finished({ status: "failed", detail: "boom" }),
      { _tag: "RateLimited" as const, retryAfterMs: undefined, detail: "busy" },
      { _tag: "PlanLimit" as const, resetsAt: undefined, detail: "used up" },
    ])
      await withRig(async (rig) => {
        expect(
          (
            await failure(
              generate(
                rig,
                harnessOf(rig, () => outcome),
              ),
            )
          )._tag,
        ).toBe("BriefsFailed")
        await nothingWritten(rig)
      })
  })

  test("writes nothing when briefs.json is missing, is not five briefs or has a field of its own", async () => {
    const files: ReadonlyArray<readonly [string, (input: HarnessInput) => Promise<void>]> = [
      ["missing", async () => undefined],
      ["not json", (input) => writeFile(join(input.cwd, "briefs.json"), "{")],
      ["four", (input) => writeFile(join(input.cwd, "briefs.json"), JSON.stringify(draft(4)))],
      [
        "extra field",
        (input) =>
          writeFile(join(input.cwd, "briefs.json"), JSON.stringify({ ...draft(), note: "x" })),
      ],
    ]
    for (const [, write] of files)
      await withRig(async (rig) => {
        const error = (await failure(
          generate(rig, harnessOf(rig, undefined, write)),
        )) as BriefsFailed
        expect(error._tag).toBe("BriefsFailed")
        await nothingWritten(rig)
      })
  })

  test("a version name that is not visions-v<n> is refused before anything runs", async () => {
    await withRig(async (rig) => {
      expect((await failure(generate(rig, harnessOf(rig), "../x")))._tag).toBe("BriefsFailed")
      expect(rig.sessions).toHaveLength(0)
    })
  })
})
