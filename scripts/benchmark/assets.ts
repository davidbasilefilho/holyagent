import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, relative } from "node:path"

import { $ } from "bun"
import { Effect, Schema } from "effect"

import { pluginVersion } from "../../packages/core/src/setup/plugin-copy.ts"
import { AssetFailed } from "./errors.ts"
import type { BuildIdentity } from "./schema.ts"
import { typeSpecs } from "./types/registry.ts"
import { web } from "./types/web/spec.ts"

/** The folder of the benchmark's own inputs: `prompts/`, `starters/` and `fixtures/`. */
export const BENCHMARK_DIRECTORY = import.meta.dir

/** The repository this benchmark lives in. */
export const REPOSITORY_ROOT = join(BENCHMARK_DIRECTORY, "..", "..")

/** The web type's versioned prompt; every type names its own in its spec (`types/<id>/spec.ts`). */
export const PROMPT_VERSION = web.promptVersion

/** The web type's versioned starter. Change the folder and its version together. */
export const STARTER_VERSION = web.starterVersion

/**
 * The web type's versioned prompt of the blind judge. It embeds the rubric it names
 * (`rubrics/web-v7.ts` for `judge-web-v9`), so the rubric is frozen with it; the earlier judge
 * prompts and rubrics stay for the rounds judged on them.
 */
export const JUDGE_PROMPT_VERSION = web.judgePromptVersion

/**
 * What every registered type's prompt, starter and judge prompt hashed to when their version was
 * set, by version: the union of the types' own `pinnedHashes`. A change to any of them made without
 * a new version would silently compare runs or scores of different inputs; the assets test fails on
 * it.
 */
export const PINNED_HASHES: Readonly<Record<string, string>> = Object.fromEntries(
  typeSpecs().flatMap((spec) => Object.entries(spec.pinnedHashes)),
)

/** The file of a prompt version. */
export const promptFile = (version: string) => join(BENCHMARK_DIRECTORY, "prompts", `${version}.md`)

/**
 * The folder of a starter version. A type's current starter is `starters/<type>` (`starters/web`
 * for `web-v3`, `starters/tui` for `tui-v1`); an earlier one stays as it was in a folder of its own
 * named for the version (`starters/web-v1`, `starters/web-v2`), so a round that ran it still loads
 * and hashes it.
 */
export const starterDirectory = (version: string) =>
  join(
    BENCHMARK_DIRECTORY,
    "starters",
    typeSpecs().some((spec) => spec.starterVersion === version)
      ? version.replace(/-v\d+$/, "")
      : version,
  )

/** Names a copy or a hash of a folder leaves out: what an install or a build makes. */
const GENERATED = new Set(["node_modules", "dist", "out", ".next", ".git"])

/** Whether a path inside a starter is generated and so is neither copied nor hashed. */
export const isGenerated = (relativePath: string) =>
  relativePath.split(/[\\/]/).some((part) => GENERATED.has(part))

/** The SHA-256 of bytes, in hex. */
export const sha256 = (data: string | Uint8Array) => {
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update(data)
  return hasher.digest("hex")
}

/**
 * The hash of a text with its line endings made `\n`, so a checkout with other line endings hashes
 * as the committed file does.
 */
export const hashText = (text: string) => sha256(text.replaceAll("\r\n", "\n"))

/**
 * The hash of a folder: every file but the generated ones, in path order, each as its relative path
 * and its content, so a renamed, added, removed or edited file changes it.
 */
export const hashDirectory = (dir: string) =>
  Effect.tryPromise({
    try: async () => {
      const entries = await readdir(dir, { recursive: true, withFileTypes: true })
      const files = entries
        .filter((entry) => entry.isFile())
        .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
        .filter((path) => !isGenerated(path))
        .toSorted()
      const hasher = new Bun.CryptoHasher("sha256")
      for (const path of files) {
        hasher.update(`${path}\n${hashText(await readFile(join(dir, path), "utf8"))}\n`)
      }
      return hasher.digest("hex")
    },
    catch: (cause) => new AssetFailed({ detail: `cannot hash ${dir}: ${String(cause)}` }),
  })

/** The text of a prompt version and its hash. */
export const loadPrompt = (version: string) =>
  Effect.tryPromise({
    try: async () => {
      const text = await readFile(promptFile(version), "utf8")
      return { version, text, hash: hashText(text) }
    },
    catch: (cause) => new AssetFailed({ detail: `no prompt ${version}: ${String(cause)}` }),
  })

/** The copy of the starter a round uses, with its hash. */
export const loadStarter = (version: string) =>
  hashDirectory(starterDirectory(version)).pipe(
    Effect.map((hash) => ({ version, dir: starterDirectory(version), hash })),
  )

/**
 * Anthropic's frontend-design skill, as published in `anthropics/skills` (Apache-2.0). The baseline
 * condition loads it as a plugin of its own; each run records the hash of the text it loaded, since
 * the branch it is fetched from moves.
 */
export const FRONTEND_DESIGN_URL =
  "https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design"

/** A plugin folder that holds the frontend-design skill, with the hash of its `SKILL.md`. */
export interface FrontendDesign {
  readonly dir: string
  readonly hash: string
}

const FRONTEND_DESIGN_PLUGIN = JSON.stringify(
  {
    name: "frontend-design",
    version: "0.0.0",
    description: "Anthropic's frontend-design skill, as published in anthropics/skills.",
    license: "Apache-2.0",
  },
  null,
  2,
)

/** Reads the hash of the skill in a plugin folder, failing when the folder holds no skill. */
export const frontendDesignAt = (dir: string) =>
  Effect.tryPromise({
    try: async () => ({
      dir,
      hash: hashText(await readFile(join(dir, "skills", "frontend-design", "SKILL.md"), "utf8")),
    }),
    catch: () =>
      new AssetFailed({
        detail: `${dir} holds no skills/frontend-design/SKILL.md; point --frontend-design at a plugin folder that does`,
      }),
  })

const download = (url: string) =>
  Effect.tryPromise({
    try: async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
      return await response.text()
    },
    catch: (cause) => new AssetFailed({ detail: `cannot download ${url}: ${String(cause)}` }),
  })

/**
 * The frontend-design plugin folder under `assets`: reused when it is there, else downloaded from
 * {@link FRONTEND_DESIGN_URL} (the skill and its license) into a plugin layout.
 */
export const ensureFrontendDesign = (assets: string, fetchText = download) =>
  Effect.gen(function* () {
    const dir = join(assets, "frontend-design")
    const skill = join(dir, "skills", "frontend-design")
    const present = yield* frontendDesignAt(dir).pipe(Effect.option)
    if (present._tag === "Some") return present.value
    const [text, license] = yield* Effect.all([
      fetchText(`${FRONTEND_DESIGN_URL}/SKILL.md`),
      fetchText(`${FRONTEND_DESIGN_URL}/LICENSE.txt`),
    ])
    yield* Effect.tryPromise({
      try: async () => {
        await mkdir(skill, { recursive: true })
        await mkdir(join(dir, ".claude-plugin"), { recursive: true })
        await writeFile(join(skill, "SKILL.md"), text)
        await writeFile(join(skill, "LICENSE.txt"), license)
        await writeFile(join(dir, ".claude-plugin", "plugin.json"), FRONTEND_DESIGN_PLUGIN)
      },
      catch: (cause) => new AssetFailed({ detail: `cannot save the skill: ${String(cause)}` }),
    })
    return yield* frontendDesignAt(dir)
  })

/** The built Claude Code plugin of HolyAgent, as the repository commits it. */
export const HOLYAGENT_PLUGIN_PATH = "packages/integrations/claude/dist/holyagent"

/** HolyAgent at one commit: the plugin folder to load and what the cell records. */
export interface HolyAgentBuild {
  readonly pluginDir: string
  readonly version: string
  readonly commit: string
  /** The git ref the round was asked to run. */
  readonly ref: string
  /** The hash of the extracted plugin folder. */
  readonly pluginHash: string
  /**
   * Whether the commit is the one the release tag of its version (`holyagent-<version>`) names. A
   * dev commit carries the version it is heading for, so the version alone cannot tell.
   */
  readonly released: boolean
}

/**
 * What identifies the HolyAgent build of a run in its telemetry: the version, the commit, the ref
 * asked for, the channel (a release only when the commit is the one its version's release tag
 * names, so a dev commit carrying the next version and a `-dev.` prerelease are development
 * builds), where the plugin was taken from and the hash of the plugin as extracted.
 */
export const buildIdentity = (build: HolyAgentBuild): BuildIdentity => ({
  version: build.version,
  commit: build.commit,
  ref: build.ref,
  channel: build.released && !/-dev\./.test(build.version) ? "release" : "development",
  source: HOLYAGENT_PLUGIN_PATH,
  pluginHash: build.pluginHash,
})

// Up to 0.5.1's first builds the manifest named the version, which rounds of those commits still read.
const PluginManifest = Schema.Struct({ version: Schema.optionalKey(Schema.String) })

/**
 * The full commit the repository at `repository` has checked out, which the judge kit records so
 * judged scores name the code that judged them.
 */
export const headCommit = (repository: string) =>
  Effect.tryPromise({
    try: async () => (await $`git -C ${repository} rev-parse HEAD`.quiet().text()).trim(),
    catch: () => new AssetFailed({ detail: `${repository} has no commit checked out` }),
  })

/**
 * The HolyAgent plugin of `ref` in the repository at `repository`, extracted with `git archive`
 * into `assets` (one folder for each commit, reused afterwards). The working tree is never read, so
 * the run measures the named commit and not what happens to be checked out.
 */
export const ensureHolyAgent = (repository: string, ref: string, assets: string) =>
  Effect.gen(function* () {
    const resolved = yield* Effect.tryPromise({
      try: async () =>
        (
          await $`git -C ${repository} rev-parse --verify ${`${ref}^{commit}`}`.quiet().text()
        ).trim(),
      catch: () => new AssetFailed({ detail: `${ref} is not a commit of ${repository}` }),
    })
    const root = join(assets, `holyagent-${resolved}`)
    const pluginDir = join(root, HOLYAGENT_PLUGIN_PATH)
    const manifestPath = join(pluginDir, ".claude-plugin", "plugin.json")
    const read = Effect.tryPromise({
      try: async () => readFile(manifestPath, "utf8"),
      catch: () =>
        new AssetFailed({
          detail: `commit ${resolved} does not commit the plugin at ${HOLYAGENT_PLUGIN_PATH}`,
        }),
    })
    const existing = yield* read.pipe(Effect.option)
    if (existing._tag === "None") {
      yield* Effect.tryPromise({
        try: async () => {
          await mkdir(root, { recursive: true })
          const archive =
            await $`git -C ${repository} archive --format=tar ${resolved} ${HOLYAGENT_PLUGIN_PATH}`
              .quiet()
              .arrayBuffer()
          const result = await $`tar -x -C ${root} < ${new Response(archive)}`.quiet().nothrow()
          if (result.exitCode !== 0) throw new Error(result.stderr.toString())
        },
        catch: (cause) =>
          new AssetFailed({ detail: `cannot extract the plugin of ${resolved}: ${String(cause)}` }),
      })
    }
    const text = yield* read
    const manifest = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(PluginManifest))(
      text,
    ).pipe(Effect.mapError((error) => new AssetFailed({ detail: error.message })))
    const version = (yield* pluginVersion(pluginDir)) ?? manifest.version
    if (version === undefined)
      return yield* new AssetFailed({ detail: `the plugin of ${resolved} names no version` })
    const pluginHash = yield* hashDirectory(pluginDir)
    const tagged = yield* Effect.promise(() =>
      $`git -C ${repository} rev-parse --verify --quiet ${`refs/tags/holyagent-${version}^{commit}`}`
        .quiet()
        .nothrow()
        .text(),
    )
    const released = tagged.trim() === resolved
    return {
      pluginDir,
      version,
      commit: resolved,
      ref,
      pluginHash,
      released,
    } satisfies HolyAgentBuild
  })

/** Copies a starter into a new folder, leaving out what an install or a build made. */
export const copyStarter = (from: string, to: string) =>
  Effect.tryPromise({
    try: async () => {
      await mkdir(dirname(to), { recursive: true })
      await cp(from, to, {
        recursive: true,
        filter: (source) => !isGenerated(relative(from, source)),
      })
    },
    catch: (cause) => new AssetFailed({ detail: `cannot copy ${from}: ${String(cause)}` }),
  })
