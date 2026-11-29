import { afterEach, beforeEach, expect, test } from "bun:test"
import { link, mkdir, readdir, realpath, stat, symlink } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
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
          usage: "setup codex cloud --output <path.zip> [--dry-run] [--reuse-identical]",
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
    [[], "Missing --output"],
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
    diskArchive: "absent",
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
      expect.stringContaining("Admin console"),
      expect.stringContaining("Sources"),
    ]),
  })
  const archive = Buffer.from(
    await Bun.file(join(fixture.directory, "holyagent.zip")).arrayBuffer(),
  )
  const files = contents(archive)
  expect([...files.keys()]).toEqual(["plugin.json", ...codexSkillFiles.map(({ path }) => path)])
  expect(JSON.parse(files.get("plugin.json") ?? "")).toMatchObject({
    $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
    name: "holyagent",
    version: "0.4.0-dev.test",
  })
  for (const { path, content } of codexSkillFiles) expect(files.get(path)).toBe(content)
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
  for (const args of [
    ["--output", existing],
    ["--output", existing, "--dry-run"],
    ["--output", "not-an-archive.txt"],
    ["--output", "missing/next.zip"],
    ["--output", join(profile, "forbidden.zip")],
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

test("snapshot preparation can verify and reuse only the exact archive without rewriting", async () => {
  const path = join(fixture.directory, "snapshot.zip")
  const args = ["--output", path, "--reuse-identical"]
  const exported = await exportWith(args)
  expect(exported.code).toBe(0)
  const bytes = Buffer.from(await Bun.file(path).arrayBuffer())
  const before = await stat(path)
  const receipt = {
    path: join(await realpath(fixture.directory), "snapshot.zip"),
    version: "0.4.0-dev.test",
    cloudActivation: "unverified",
    sha256: Bun.CryptoHasher.hash("sha256", bytes, "hex"),
    skills: ["holyagent-workflow", "hillclimb-iteration", "instruction-writing"],
  }
  expect(toonOutput(exported)).toMatchObject({
    ...receipt,
    status: "exported",
    diskArchive: "written",
  })
  const repeated = await exportWith(args)
  expect(repeated.code).toBe(0)
  expect(toonOutput(repeated)).toMatchObject({
    ...receipt,
    status: "reused",
    diskArchive: "verified-identical",
  })
  const preview = await exportWith([...args, "--dry-run"])
  expect(preview.code).toBe(0)
  expect(toonOutput(preview)).toMatchObject({
    ...receipt,
    status: "preview",
    diskArchive: "verified-identical",
  })
  expect((await stat(path)).mtimeMs).toBe(before.mtimeMs)

  await Bun.write(path, Buffer.alloc(bytes.length, 0x61))
  const wrong = await exportWith(args)
  expect(wrong.code).toBe(4)
  expect(toonOutput(wrong)).toMatchObject({
    error: { message: expect.stringContaining("does not match") },
  })
  expect(Buffer.from(await Bun.file(path).arrayBuffer())).toEqual(Buffer.alloc(bytes.length, 0x61))
  expect((await exportWith([...args, "--dry-run"])).code).toBe(4)
  expect(await readdir(profile)).toEqual(["config.toml"])
})

test("reuse rejects directories and a hard-link alias", async () => {
  const regular = join(fixture.directory, "exported.zip")
  expect((await exportWith(["--output", regular])).code).toBe(0)
  const alias = join(fixture.directory, "hard-link.zip")
  await link(regular, alias)
  const directory = join(fixture.directory, "directory.zip")
  await mkdir(directory)
  for (const path of [alias, directory]) {
    const result = await exportWith(["--output", path, "--reuse-identical"])
    expect(result.code).toBe(4)
  }
  expect((await stat(regular)).nlink).toBe(2)
  expect(await readdir(directory)).toEqual([])
})

test.skipIf(process.platform === "win32")(
  "refuses a symlink destination and a parent alias to a profile",
  async () => {
    const existing = join(profile, "config.toml")
    await symlink(existing, join(fixture.directory, "symlink.zip"))
    expect((await exportWith(["--output", "symlink.zip"])).code).toBe(4)
    expect((await exportWith(["--output", "symlink.zip", "--reuse-identical"])).code).toBe(4)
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
