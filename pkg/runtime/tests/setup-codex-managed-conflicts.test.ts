import { expect, test } from "bun:test"
import { writeFileSync } from "node:fs"
import { cp, readdir, realpath, rm } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { Effect } from "effect"

import { CODEX_ASSET_VERSION, CODEX_MARKETPLACE, CODEX_PLUGIN } from "../src/setup/codex/assets.ts"
import { type CodexSetupOptions, setupCodex, undoCodex } from "../src/setup/codex/setup.ts"
import { CODEX_STARTUP_MARKETPLACE, codexStartupFiles } from "../src/setup/codex/startup.ts"
import { fakeShell, scratch } from "./setup-fixture.ts"

const roleName = "agents/holyagent-default-reader.toml"

const probe = async (
  directory: string,
  onNativeVersion?: () => void,
  native: { listFails?: boolean } = {},
) => {
  const home = join(await realpath(directory), "profile")
  const sources = await Effect.runPromise(codexStartupFiles(home))
  const sourceRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
  const cache = join(home, "plugins", "cache", CODEX_MARKETPLACE, "holyagent", CODEX_ASSET_VERSION)
  const snapshot = new Map(sources.map(({ path, content }) => [path, content]))
  for (const { path, content } of sources) {
    await Bun.write(join(home, path), content)
    if (path.startsWith(`${sourceRoot}/`) || path.startsWith(`${sourceRoot}\\`))
      await Bun.write(join(cache, path.slice(sourceRoot.length + 1)), content)
  }
  const config = join(home, "config.toml")
  const choices = `${snapshot.get("config.toml")}\n[marketplaces."${CODEX_MARKETPLACE}"]\nsource = ${JSON.stringify(join(home, CODEX_STARTUP_MARKETPLACE))}\nsource_type = "local"\n\n[plugins."${CODEX_PLUGIN}"]\nenabled = true\n`
  await Bun.write(config, choices)
  const hashes = Object.fromEntries(
    sources
      .filter(({ path }) => path !== "config.toml")
      .map(({ path, content }) => [path, Bun.CryptoHasher.hash("sha256", content, "hex")]),
  )
  await Bun.write(
    join(home, "holyagent", "setup-v1.json"),
    JSON.stringify({ version: 1, files: hashes }),
  )
  await Bun.write(join(home, "unrelated.txt"), "User data\n")
  const shell = fakeShell({
    commands: ["codex"],
    respond: (line) => {
      if (line === "codex --version") {
        onNativeVersion?.()
        return { stdout: "codex-cli 0.172.0\n" }
      }
      if (line === "codex plugin marketplace add --help")
        return {
          stdout: "Usage: codex plugin marketplace add [OPTIONS] <SOURCE>\n\n      --json\n",
        }
      if (line === "codex plugin add --help")
        return { stdout: "Usage: codex plugin add [OPTIONS] <PLUGIN>\n\n      --json\n" }
      if (line === "codex plugin list --help")
        return {
          stdout:
            "Usage: codex plugin list [OPTIONS]\n\n      --marketplace <NAME>\n      --json\n",
        }
      if (line.startsWith("codex plugin list") && native.listFails === true) return { exitCode: 23 }
      if (line.startsWith("codex plugin list"))
        return {
          stdout: JSON.stringify({
            installed: [{ pluginId: CODEX_PLUGIN, enabled: true, version: CODEX_ASSET_VERSION }],
          }),
        }
      throw new Error(`Unexpected command ${line}`)
    },
  })
  const setup = (options: Omit<CodexSetupOptions, "home">) => {
    const run = setupCodex({ HOME: directory }, { home, ...options }).pipe(
      Effect.provide(shell.layer),
    )
    return Effect.runPromise(run)
  }
  return {
    home,
    snapshot,
    choices,
    config,
    shell,
    setup,
    backupRoot: join(home, "holyagent", "setup-backups"),
  }
}

test("only confirmed Codex instruction conflicts get a backup and other settings stay byte-for-byte", async () => {
  const fixture = await scratch("holyagent-codex-managed-instructions-")
  try {
    const p = await probe(fixture.directory)
    const originals = new Map([
      ["AGENTS.md", "# HolyAgent\n\nedited root instructions\n"],
      [
        roleName,
        (p.snapshot.get(roleName) ?? "").replace(
          /^developer_instructions = .*$/m,
          'developer_instructions = "edited role instructions"',
        ),
      ],
    ])
    for (const [file, before] of originals) await Bun.write(join(p.home, file), before)
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining("unchanged"),
    })
    await expect(p.setup({ dryRun: true })).rejects.toMatchObject({
      detail: expect.stringContaining("unchanged"),
    })
    await expect(p.setup({ dryRun: false, managedInstructions: "replace" })).rejects.toMatchObject({
      detail: expect.stringContaining("Review the existing Codex AGENTS.md"),
    })
    const preview = await p.setup({
      dryRun: true,
      managedInstructions: "review",
      replaceRootInstructions: true,
    })
    if (!("fingerprint" in preview)) throw new Error("Expected a review fingerprint")
    expect(preview.managedConflicts?.map(({ file }) => file).toSorted()).toEqual(
      [...originals.keys()].map((file) => join(p.home, file)).toSorted(),
    )
    expect(p.shell.calls).toEqual([])
    for (const [file, before] of originals)
      expect(await Bun.file(join(p.home, file)).text()).toBe(before)
    const result = await p.setup({
      dryRun: false,
      managedInstructions: "replace",
      expectedPlan: preview.fingerprint,
      replaceRootInstructions: true,
    })
    expect(result).toMatchObject({ ok: true })
    const [backup] = await readdir(p.backupRoot)
    if (backup === undefined) throw new Error("Expected backup folder")
    for (const [file, before] of originals) {
      expect(await Bun.file(join(p.backupRoot, backup, file)).text()).toBe(before)
      expect(await Bun.file(join(p.home, file)).text()).toBe(p.snapshot.get(file) ?? "")
    }
    expect(await Bun.file(join(p.backupRoot, backup, "config.toml")).exists()).toBe(false)
    // The user's settings stand; setup appends only the host table.
    expect(await Bun.file(p.config).text()).toBe(
      `${p.choices}\n[shell_environment_policy.set]\nHOLYAGENT_HOST = "codex"\n`,
    )
    expect(await Bun.file(join(p.home, "unrelated.txt")).text()).toBe("User data\n")
  } finally {
    await fixture.remove()
  }
})

test("a race before writing leaves the Codex files untouched and has no backup to restore", async () => {
  const fixture = await scratch("holyagent-codex-managed-race-")
  try {
    let role: string | undefined
    const p = await probe(fixture.directory, () => {
      if (role !== undefined) writeFileSync(role, "a newer external edit\n")
    })
    const rootFile = join(p.home, "AGENTS.md")
    role = join(p.home, roleName)
    const original = "reviewed local root instructions\n"
    await Bun.write(rootFile, original)
    const preview = await p.setup({ dryRun: true, managedInstructions: "review" })
    if (!("fingerprint" in preview)) throw new Error("Expected a review fingerprint")
    await expect(
      p.setup({ dryRun: false, managedInstructions: "replace", expectedPlan: preview.fingerprint }),
    ).rejects.toMatchObject({ detail: expect.stringContaining("Profile changed during setup") })
    expect(await Bun.file(rootFile).text()).toBe(original)
    expect(await Bun.file(role).text()).toBe("a newer external edit\n")
    await expect(readdir(p.backupRoot)).rejects.toMatchObject({ code: "ENOENT" })
  } finally {
    await fixture.remove()
  }
})

test("receipt absence, role preferences, and a plugin opt-out never become replaceable", async () => {
  const fixture = await scratch("holyagent-codex-protected-preferences-")
  try {
    const p = await probe(fixture.directory)
    const role = join(p.home, roleName)
    const comment = `# user-maintained policy\n${p.snapshot.get(roleName)}`
    await Bun.write(role, comment)
    await expect(p.setup({ dryRun: true, managedInstructions: "review" })).rejects.toMatchObject({
      detail: expect.stringContaining("Kept modified or unowned"),
    })
    expect(await Bun.file(role).text()).toBe(comment)
    await Bun.write(role, p.snapshot.get(roleName) ?? "")
    const receipt = join(p.home, "holyagent", "setup-v1.json")
    const data = (await Bun.file(receipt).json()) as {
      version: number
      files: Record<string, string>
    }
    delete data.files["AGENTS.md"]
    await Bun.write(receipt, JSON.stringify(data))
    const root = join(p.home, "AGENTS.md")
    await Bun.write(root, "My own startup file\n")
    const preview = await p.setup({ dryRun: true, managedInstructions: "review" })
    expect(preview.managedConflicts).toContainEqual(
      expect.objectContaining({ file: root, rootInstructions: true }),
    )
    expect(await Bun.file(root).text()).toBe("My own startup file\n")
    await Bun.write(p.config, `[features]\nplugins = false\n\n${p.choices}`)
    await expect(p.setup({ dryRun: true, managedInstructions: "review" })).rejects.toMatchObject({
      detail: expect.stringContaining("plugins = false"),
    })
    expect(p.shell.calls).toEqual([])
  } finally {
    await fixture.remove()
  }
})

test("setup replaces the profiles named after a role: an unchanged one goes, an edited or unrecorded one stays and is named", async () => {
  const fixture = await scratch("holyagent-codex-role-profiles-")
  try {
    const p = await probe(fixture.directory)
    const old = 'name = "holyagent-worker-implementation"\nmodel = "gpt-6.3-astra"\n'
    const unchanged = "agents/holyagent-worker-implementation.toml"
    const edited = "agents/holyagent-reviewer-security.toml"
    const unrecorded = "agents/holyagent-explorer-map.toml"
    const receipt = join(p.home, "holyagent", "setup-v1.json")
    const recorded = (await Bun.file(receipt).json()) as { files: Record<string, string> }
    const digest = Bun.CryptoHasher.hash("sha256", old, "hex")
    Object.assign(recorded.files, { [unchanged]: digest, [edited]: digest })
    await Bun.write(receipt, JSON.stringify(recorded))
    const mine = `${old}model_reasoning_effort = "low"\n`
    await Bun.write(join(p.home, unchanged), old)
    await Bun.write(join(p.home, edited), mine)
    await Bun.write(join(p.home, unrecorded), old)
    const about = (lines: ReadonlyArray<string>, path: string) =>
      lines.filter((line) => line.includes(path)).join()

    const preview = await p.setup({ dryRun: true })
    expect(about(preview.lines, unchanged)).toMatch(/^- .*agents\/holyagent-default-writer\.toml/)
    expect(about(preview.lines, edited)).toMatch(/^~ .*agents\/holyagent-heavy-reader\.toml/)
    expect(about(preview.lines, unrecorded)).toMatch(/^~ .*agents\/holyagent-default-reader\.toml/)
    expect(await Bun.file(join(p.home, unchanged)).text()).toBe(old)

    const applied = await p.setup({ dryRun: false })
    expect(about(applied.lines, unchanged)).toBe(about(preview.lines, unchanged))
    expect(await Bun.file(join(p.home, unchanged)).exists()).toBe(false)
    expect(await Bun.file(join(p.home, edited)).text()).toBe(mine)
    expect(await Bun.file(join(p.home, unrecorded)).text()).toBe(old)
    // The kept files are the user's now, so turning Codex off never takes them.
    const next = (await Bun.file(receipt).json()) as { files: Record<string, string> }
    expect(Object.keys(next.files)).not.toContain(edited)
  } finally {
    await fixture.remove()
  }
})

/** The profile as an earlier version left it: its own AGENTS.md and one agent file, both recorded. */
const earlierVersion = async (p: Awaited<ReturnType<typeof probe>>) => {
  const receipt = join(p.home, "holyagent", "setup-v1.json")
  const recorded = (await Bun.file(receipt).json()) as { files: Record<string, string> }
  for (const path of Object.keys(recorded.files))
    if (path.startsWith("agents")) {
      delete recorded.files[path]
      await rm(join(p.home, path))
    }
  const earlier = {
    "AGENTS.md": "# HolyAgent\n\nThe root of an earlier version.\n",
    [join("agents", "holyagent-worker-implementation.toml")]: 'name = "earlier"\n',
  }
  for (const [path, content] of Object.entries(earlier)) {
    await Bun.write(join(p.home, path), content)
    recorded.files[path] = Bun.CryptoHasher.hash("sha256", content, "hex")
  }
  await Bun.write(receipt, JSON.stringify(recorded))
  return {
    earlier,
    receipt,
    agents: async () => (await readdir(join(p.home, "agents"))).toSorted(),
  }
}

test("an upgrade that fails after the profile files leaves every file to its receipt, for a rerun and for turning Codex off", async () => {
  const fixture = await scratch("holyagent-codex-failed-upgrade-")
  try {
    const native = { listFails: true }
    const p = await probe(fixture.directory, undefined, native)
    const shipped = (await readdir(join(p.home, "agents"))).toSorted()
    const { earlier, receipt, agents } = await earlierVersion(p)
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining("Restored the previous AGENTS.md"),
    })
    for (const [path, content] of Object.entries(earlier))
      expect(await Bun.file(join(p.home, path)).text()).toBe(content)
    expect(await agents()).toEqual(expect.arrayContaining(shipped))
    // The new files have the plain names an earlier version looks for when it turns Codex off.
    expect(Object.keys((await Bun.file(receipt).json()).files)).toEqual(
      expect.arrayContaining(shipped.map((name) => join("agents", name))),
    )

    // Turning Codex off instead of trying again takes the files of both versions.
    const off = `${p.home}-off`
    await cp(p.home, off, { recursive: true })
    expect(await Effect.runPromise(undoCodex({ home: off, dryRun: false }))).toMatchObject({
      ok: true,
    })
    expect(await readdir(join(off, "agents"))).toEqual([])
    expect(await Bun.file(join(off, "AGENTS.md")).exists()).toBe(false)

    // A later version ships another text, so what the failed run wrote is not what the rerun wants.
    const current = await Bun.file(join(p.home, roleName)).text()
    const older = `${current}# as another version wrote it\n`
    const hash = (text: string) => Bun.CryptoHasher.hash("sha256", text, "hex")
    await Bun.write(join(p.home, roleName), older)
    await Bun.write(
      receipt,
      (await Bun.file(receipt).text()).replaceAll(hash(current), hash(older)),
    )
    native.listFails = false
    expect(await p.setup({ dryRun: false })).toMatchObject({ ok: true })
    expect(await Bun.file(join(p.home, roleName)).text()).toBe(current)
    expect(await agents()).toEqual(shipped)
    await Effect.runPromise(undoCodex({ home: p.home, dryRun: false }))
    expect(await agents()).toEqual([])
  } finally {
    await fixture.remove()
  }
})

test("an upgrade that stops between two profile files records those it wrote and never takes one a person made", async () => {
  const fixture = await scratch("holyagent-codex-stopped-upgrade-")
  try {
    let own = ""
    const mine = 'name = "my own reader"\n'
    const p = await probe(fixture.directory, () => {
      if (own !== "") writeFileSync(own, mine)
    })
    const shipped = (await readdir(join(p.home, "agents"))).toSorted()
    const { earlier, agents } = await earlierVersion(p)
    // Someone adds the last profile by hand after setup read the folder, which stops the run there.
    const last = [...p.snapshot.keys()].findLast((path) => path.startsWith("agents"))!
    own = join(p.home, last)
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining(own),
    })
    own = ""
    expect((await agents()).length).toBeGreaterThan(Object.keys(earlier).length)

    const off = `${p.home}-off`
    await cp(p.home, off, { recursive: true })
    const report = await Effect.runPromise(undoCodex({ home: off, dryRun: false }))
    expect(await readdir(join(off, "agents"))).toEqual([basename(last)])
    expect(await Bun.file(join(off, last)).text()).toBe(mine)
    expect(report.lines.filter((line) => line.startsWith("~")).join()).toContain(last)

    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining(last),
    })
    expect(await Bun.file(join(p.home, last)).text()).toBe(mine)
    await rm(join(p.home, last))
    expect(await p.setup({ dryRun: false })).toMatchObject({ ok: true })
    expect(await agents()).toEqual(shipped)
  } finally {
    await fixture.remove()
  }
})

test.each([
  ["hillclimb-iteration", "retired-codex-hillclimb"],
  ["ci-watch", "retired-codex-ci-watch"],
  ["holyagent-workflow", "retired-codex-holyagent-workflow"],
  ["user-busy", "retired-codex-user-busy-0.4.0"],
  ["user-busy", "retired-codex-user-busy-0.4.4"],
  ["user-busy", "retired-codex-user-busy-0.5.0"],
])("setup migrates only the matching receipt-backed %s skill of %s", async (name, fixtureName) => {
  const f = await scratch("holyagent-retired-codex-skill-")
  try {
    const p = await probe(f.directory)
    const legacy = join(
      CODEX_STARTUP_MARKETPLACE,
      "plugins",
      "holyagent",
      "skills",
      name,
      "SKILL.md",
    )
    const older = (
      await Bun.file(new URL(`./fixtures/${fixtureName}.md`, import.meta.url)).text()
    ).replaceAll("\r\n", "\n")
    const receiptPath = join(p.home, "holyagent", "setup-v1.json")
    const initial = await Bun.file(receiptPath).text()
    const receipt = JSON.parse(initial) as { files: Record<string, string> }
    await Bun.write(join(p.home, legacy), older)
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining("unowned legacy skill "),
    })
    expect(await Bun.file(join(p.home, legacy)).text()).toBe(older)
    receipt.files[legacy] = Bun.CryptoHasher.hash("sha256", older, "hex")
    await Bun.write(receiptPath, JSON.stringify(receipt))
    await Bun.write(join(p.home, legacy), older + "\nUnowned edit.\n")
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining(`edited or unowned legacy skill ${name}`),
    })
    expect(await Bun.file(join(p.home, legacy)).text()).toContain("Unowned edit.")
    await Bun.write(join(p.home, legacy), older)
    const unrelated = join(p.home, dirname(legacy), "user-extra.md")
    await Bun.write(unrelated, "local notes\n")
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining("Kept unowned entry"),
    })
    expect(await Bun.file(unrelated).text()).toBe("local notes\n")
    expect(await Bun.file(join(p.home, legacy)).text()).toBe(older)
    await rm(unrelated)
    expect(await p.setup({ dryRun: true })).toMatchObject({ ok: true })
    expect(await Bun.file(join(p.home, legacy)).text()).toBe(older)
    expect(await p.setup({ dryRun: false })).toMatchObject({ ok: true })
    const [id] = await readdir(p.backupRoot)
    expect(await Bun.file(join(p.backupRoot, id!, legacy)).text()).toBe(older)
    expect(await Bun.file(join(p.home, legacy)).exists()).toBe(false)
    expect(await Bun.file(join(p.home, "unrelated.txt")).text()).toBe("User data\n")
    expect(await p.setup({ dryRun: false })).toMatchObject({ ok: true })
  } finally {
    await f.remove()
  }
})

test("an update takes away the skill files that an earlier version wrote and this one no longer ships", async () => {
  const f = await scratch("holyagent-dropped-codex-skill-")
  try {
    const p = await probe(f.directory)
    const plugins = join(CODEX_STARTUP_MARKETPLACE, "plugins")
    const dropped = [
      join(plugins, "holyagent", "skills", "babysit", "SKILL.md"),
      join(plugins, "holyagent", "skills", "hillclimb", "references", "earlier.md"),
      join(plugins, "delivery", "skills", "babysit", "SKILL.md"),
    ]
    const receiptPath = join(p.home, "holyagent", "setup-v1.json")
    const receipt = (await Bun.file(receiptPath).json()) as { files: Record<string, string> }
    for (const path of dropped) {
      await Bun.write(join(p.home, path), "earlier\n")
      receipt.files[path] = Bun.CryptoHasher.hash("sha256", "earlier\n", "hex")
    }
    await Bun.write(receiptPath, JSON.stringify(receipt))
    const [edited = ""] = dropped
    await Bun.write(join(p.home, edited), "mine\n")
    await expect(p.setup({ dryRun: false })).rejects.toMatchObject({
      detail: expect.stringContaining(edited),
    })
    expect(await Bun.file(join(p.home, edited)).text()).toBe("mine\n")
    await Bun.write(join(p.home, edited), "earlier\n")
    expect(await p.setup({ dryRun: false })).toMatchObject({ ok: true })
    for (const path of dropped) expect(await Bun.file(join(p.home, path)).exists()).toBe(false)
    expect(await readdir(join(p.home, plugins, "delivery", "skills"))).toEqual([
      "commits-and-pull-requests",
    ])
    expect(await Bun.file(join(p.home, dirname(dropped[1] ?? ""), "..", "SKILL.md")).exists()).toBe(
      true,
    )
    expect(await p.setup({ dryRun: false })).toMatchObject({ ok: true })
  } finally {
    await f.remove()
  }
})
