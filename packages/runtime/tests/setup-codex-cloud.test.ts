import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir, readdir, realpath, symlink } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { OWNED_GUIDANCE } from "../src/instructions/skills.ts"
import { codexSkillFiles } from "../src/setup/codex/assets.ts"
import { decodeRecord } from "../src/toon.ts"
import { scratch } from "./setup-fixture.ts"

let fixture: Awaited<ReturnType<typeof scratch>>
let profile: string
let pkg: string

beforeEach(async () => {
  fixture = await scratch("holyagent-codex-cloud-test-")
  profile = join(fixture.directory, "current codex", "profile")
  pkg = join(fixture.directory, "package")
  await mkdir(profile, { recursive: true })
  await Bun.write(join(profile, "config.toml"), "# Unchanged\n")
  await Bun.write(
    join(pkg, "package.json"),
    JSON.stringify({ name: "holyagent", version: "0.4.0-dev.test" }),
  )
})
afterEach(() => fixture.remove())

const invoke = (
  args: ReadonlyArray<string>,
  surface: "public" | "agent" | "host" = "agent",
  codexHome = profile,
  cwd = fixture.directory,
) =>
  Effect.runPromise(
    run(
      args,
      {
        cwd,
        env: {
          HOME: fixture.directory,
          USERPROFILE: fixture.directory,
          CODEX_HOME: codexHome,
          HOLYAGENT_HOME: join(fixture.directory, "unused"),
        },
        stdin: Effect.die("Cloud export must not read stdin"),
        terminal: { stdin: true, stdout: true },
        t3Workflow: true,
        setupTui: () => Effect.die("Cloud export must not load the TUI"),
        packageManifest: pathToFileURL(join(pkg, "package.json")),
      },
      surface,
    ),
  )

const exportWith = (args: ReadonlyArray<string>, codexHome = profile, cwd = fixture.directory) =>
  invoke(["setup", "codex", "cloud", ...args], "agent", codexHome, cwd)

const toonOutput = ({ stdout, stderr }: Awaited<ReturnType<typeof invoke>>) => {
  expect(stderr).toBe("")
  expect(stdout).not.toContain("\u001b")
  return decodeRecord(stdout)
}

const contents = (zip: Buffer): ReadonlyMap<string, string> => {
  const end = zip.length - 22
  expect(zip.readUInt32LE(end)).toBe(0x06054b50)
  const count = zip.readUInt16LE(end + 10)
  const files = new Map<string, string>()
  let reader = zip.readUInt32LE(end + 16)
  for (let index = 0; index < count; index++) {
    expect(zip.readUInt32LE(reader)).toBe(0x02014b50)
    expect(zip.readUInt16LE(reader + 10)).toBe(0)
    const nameSize = zip.readUInt16LE(reader + 28)
    const name = zip.toString("utf8", reader + 46, reader + 46 + nameSize)
    const local = zip.readUInt32LE(reader + 42)
    expect(zip.readUInt32LE(local)).toBe(0x04034b50)
    const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const data = zip.subarray(dataStart, dataStart + zip.readUInt32LE(reader + 24))
    expect(Bun.hash.crc32(data)).toBe(zip.readUInt32LE(reader + 16))
    files.set(name, data.toString("utf8"))
    reader += 46 + nameSize + zip.readUInt16LE(reader + 30) + zip.readUInt16LE(reader + 32)
  }
  expect(reader).toBe(end)
  return files
}

test("only the agent exposes the Cloud exporter and typed help", async () => {
  for (const args of [
    ["--help"],
    ["setup", "-h"],
    ["setup", "codex", "--help"],
    ["help", "setup", "codex", "cloud"],
    ["setup", "codex", "cloud", "-h"],
  ]) {
    const help = await invoke(args)
    expect(help.code).toBe(0)
    expect(toonOutput(help)).toMatchObject({
      commands: expect.arrayContaining([
        expect.objectContaining({
          usage: "setup codex cloud [--instructions | --apply | --output <path.zip>] [--dry-run]",
        }),
      ]),
    })
    const publicHelp = await invoke(args, "public")
    expect(publicHelp.code).toBe(0)
    expect(publicHelp.stdout).not.toContain("setup codex cloud")
    expect(publicHelp.stdout).not.toContain("skills ZIP")
  }
  const hostHelp = await invoke(["--help"], "host")
  expect(hostHelp.stdout).not.toContain("setup codex cloud")

  for (const verb of ["setup", "install"]) {
    const old = await invoke([verb, "codex", "cloud", "--output", "public.zip"], "public")
    expect(old.code).toBe(2)
    expect(old.stdout).toBe("")
  }
  expect(await Bun.file(join(fixture.directory, "public.zip")).exists()).toBe(false)
  expect(await readdir(profile)).toEqual(["config.toml"])
})

test("internal argument failures and dry-run use TOON without touching the profile or writing a ZIP", async () => {
  for (const [args, message] of [
    [["--apply", "--output", "file.zip"], "Choose one Cloud mode"],
    [["--instructions", "--apply"], "Choose one Cloud mode"],
    [["--dry-run"], "--dry-run requires"],
    [["--output", "preview.zip", "--typo"], "typo"],
    [["--output", "preview.zip", "extra"], "Expected 0 argument"],
  ] as const) {
    const result = await exportWith(args)
    expect(result.code).toBe(2)
    expect(toonOutput(result)).toMatchObject({
      error: { tag: "Usage", code: 2, message: expect.stringContaining(message) },
    })
  }
  const preview = await exportWith(["--output", "preview.zip", "--dry-run"])
  expect(preview.code).toBe(0)
  expect(toonOutput(preview)).toMatchObject({
    status: "preview",
    path: join(await realpath(fixture.directory), "preview.zip"),
    version: "0.4.0-dev.test",
    cloudActivation: "unverified",
  })
  expect(await Bun.file(join(fixture.directory, "preview.zip")).exists()).toBe(false)
  expect(await readdir(profile)).toEqual(["config.toml"])
  expect(await Bun.file(join(profile, "config.toml")).text()).toBe("# Unchanged\n")
})

test("the ZIP is a deterministic portable plugin with bundled skills and no local configuration", async () => {
  const exported = await exportWith(["--output", "holyagent.zip"])
  expect(exported.code).toBe(0)
  expect(toonOutput(exported)).toMatchObject({
    status: "exported",
    path: join(await realpath(fixture.directory), "holyagent.zip"),
    version: "0.4.0-dev.test",
    cloudActivation: "unverified",
    nextSteps: expect.arrayContaining([
      expect.stringContaining("local archive"),
      expect.stringContaining("Install script of the existing personal environment"),
      expect.stringContaining("does not install anything or verify native loading"),
    ]),
  })
  expect(exported.stdout).not.toMatch(
    /admin console|workspace.admin|upload plugin|use plugins|authorized import/i,
  )
  const archive = Buffer.from(
    await Bun.file(join(fixture.directory, "holyagent.zip")).arrayBuffer(),
  )
  const files = contents(archive)
  expect([...files.keys()]).toEqual(["plugin.json", ...codexSkillFiles.map(({ path }) => path)])
  const shipped = [...files.keys()].flatMap(
    (path) => /^skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1] ?? [],
  )
  expect(shipped.sort()).toEqual(OWNED_GUIDANCE.map(({ name }) => name).sort())
  expect(JSON.parse(files.get("plugin.json") ?? "")).toMatchObject({
    $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
    name: "holyagent",
    version: "0.4.0-dev.test",
  })
  for (const { path, content } of codexSkillFiles) expect(files.get(path)).toBe(content)
  const workflow = files.get("skills/holyagent-workflow/SKILL.md")
  expect(workflow).toContain("A mention, suggestion or capability question is not approval")
  expect(workflow).toContain("Answer a direct status or explanation question in that turn")
  expect(workflow).toContain("separate what was verified from what was not verified")
  expect(files.get("skills/instruction-writing/SKILL.md")).toContain(
    "Use `AGENTS.md` as the canonical file",
  )
  expect((await exportWith(["--output", join(fixture.directory, "second.zip")])).code).toBe(0)
  expect(Buffer.from(await Bun.file(join(fixture.directory, "second.zip")).arrayBuffer())).toEqual(
    archive,
  )
  expect(await readdir(profile)).toEqual(["config.toml"])
  const existing = join(fixture.directory, "existing-project")
  await mkdir(existing)
  for (const name of ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md"])
    await Bun.write(join(existing, name), `# User-owned ${name}\n`)
  expect((await exportWith(["--output", "existing.zip"], profile, existing)).code).toBe(0)
  for (const name of ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md"]) {
    expect(await Bun.file(join(fixture.directory, name)).exists()).toBe(false)
    expect(await Bun.file(join(existing, name)).text()).toBe(`# User-owned ${name}\n`)
  }
})

test("invalid or occupied destinations and managed homes are preserved", async () => {
  const existing = join(fixture.directory, "keep.zip")
  await Bun.write(existing, "keep these bytes")
  const formerSetupHome = join(fixture.directory, "unused", "codex")
  await mkdir(formerSetupHome, { recursive: true })
  for (const args of [
    ["--output", existing],
    ["--output", existing, "--dry-run"],
    ["--output", "not-an-archive.txt"],
    ["--output", "missing/next.zip"],
    ["--output", join(profile, "forbidden.zip")],
    ["--output", join(formerSetupHome, "forbidden.zip")],
  ]) {
    const result = await exportWith(args)
    expect(result.code).toBe(4)
    expect(toonOutput(result)).toMatchObject({
      error: { tag: "CodexCloudExportFailure", code: 4 },
    })
  }
  expect(await Bun.file(existing).text()).toBe("keep these bytes")
  expect(await readdir(profile)).toEqual(["config.toml"])
  expect(await Bun.file(join(fixture.directory, "missing", "next.zip")).exists()).toBe(false)
})

test.skipIf(process.platform === "win32")(
  "refuses a symlink destination and a parent alias to a profile",
  async () => {
    const existing = join(profile, "config.toml")
    await symlink(existing, join(fixture.directory, "symlink.zip"))
    expect((await exportWith(["--output", "symlink.zip"])).code).toBe(4)
    expect(await Bun.file(existing).text()).toBe("# Unchanged\n")
    await symlink(profile, join(fixture.directory, "alias"), "dir")
    expect((await exportWith(["--output", "alias/export.zip"])).code).toBe(4)
    expect(await readdir(profile)).toEqual(["config.toml"])
  },
)

test("refuses a not-yet-created Codex home under an aliased parent", async () => {
  const physical = join(fixture.directory, "physical")
  const alias = join(fixture.directory, "profile-alias")
  await mkdir(physical)
  await symlink(physical, alias, process.platform === "win32" ? "junction" : "dir")
  const reserved = join(alias, "future.zip")
  for (const args of [
    ["--output", join(physical, "future.zip")],
    ["--output", join(physical, "future.zip"), "--dry-run"],
  ]) {
    const result = await exportWith(args, reserved)
    expect(result.code).toBe(4)
    expect(toonOutput(result)).toMatchObject({
      error: { message: expect.stringContaining("outside Codex profile directories") },
    })
  }
  expect(await readdir(physical)).toEqual([])
  expect((await exportWith(["--output", "allowed.zip"], reserved)).code).toBe(0)
})

test("concurrent exports cannot overwrite", async () => {
  const results = await Promise.all([
    exportWith(["--output", "race.zip"]),
    exportWith(["--output", "race.zip"]),
  ])
  expect(results.map(({ code }) => code).sort((a, b) => a - b)).toEqual([0, 4])
  expect(
    contents(Buffer.from(await Bun.file(join(fixture.directory, "race.zip")).arrayBuffer())).size,
  ).toBe(1 + codexSkillFiles.length)
})

test("instructions are read-only, and Cloud apply previews the exact environment profile", async () => {
  for (const flags of [[], ["--instructions"]]) {
    const instructions = await exportWith(flags)
    expect(instructions.code).toBe(0)
    expect(toonOutput(instructions)).toMatchObject({
      status: "instructions",
      version: "0.4.0-dev.test",
      cloudActivation: "unverified",
      steps: expect.arrayContaining([expect.stringContaining("Bun first and npm as a fallback")]),
    })
  }
  for (const invalid of ["", "relative-home"]) {
    const missing = await exportWith(["--apply"], invalid)
    expect(missing.code).toBe(2)
    expect(toonOutput(missing)).toMatchObject({
      error: { tag: "Usage", message: expect.stringContaining("absolute CODEX_HOME") },
    })
  }
  const preview = await exportWith(["--apply", "--dry-run"])
  expect(preview.code).toBe(0)
  expect(preview.stdout).not.toContain("npm install -g @openai/codex")
  expect(toonOutput(preview)).toMatchObject({
    status: "preview",
    codexHome: profile,
    cloudActivation: "unverified",
    steps: expect.arrayContaining([
      expect.stringContaining("keeping existing settings"),
      expect.stringContaining("agents/"),
    ]),
  })
  expect(await readdir(profile)).toEqual(["config.toml"])
  expect(await Bun.file(join(profile, "config.toml")).text()).toBe("# Unchanged\n")
})
