import { expect, test } from "bun:test"
import { cp, mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { $ } from "bun"

import "./fixtures.ts"

const dist = join(import.meta.dir, "../../integrations/pi/dist")
const windows = process.platform === "win32"

type Result = { code: number; stdout: string; stderr: string }

const toon = (result: Result, code = 0) => {
  expect(result.code, `${result.stdout}\n${result.stderr}`).toBe(code)
  expect(result.stderr).toBe("")
  expect(result.stdout).not.toBe("")
  expect(result.stdout).not.toContain("\u001b")
  expect(result.stdout).not.toMatch(/[\u007f-\u009f]/)
  return decode(result.stdout)
}

test("the packed npm package installs distinct human and structured agent CLIs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "holyagent npm-"))
  try {
    const git = await $`git rev-parse --show-toplevel`.cwd(directory).quiet().nothrow()
    expect(git.exitCode).toBe(128)

    const staging = join(directory, "package")
    await cp(dist, staging, { recursive: true })
    const stagedManifest = join(staging, "package.json")
    const manifest = (await Bun.file(stagedManifest).json()) as { readonly version: string }
    // The dev publisher stamps the manifest after building the CLI bundles.
    const version = `${manifest.version}-dev.2000-01-01.00-00-00.g1234567`
    await Bun.write(stagedManifest, JSON.stringify({ ...manifest, version }, null, 2))
    await $`bun pm pack --destination ${directory}`.cwd(staging).quiet()
    const archive = `./holyagent-${version}.tgz`
    const env = {
      ...process.env,
      HOME: directory,
      USERPROFILE: directory,
      HOLYAGENT_HOST: "pi",
      HOLYAGENT_HOME: join(directory, "holyagent-home"),
      CODEX_HOME: join(directory, "codex-profile"),
      FORCE_COLOR: "3",
      CLICOLOR_FORCE: "1",
      TERM: "xterm-256color",
      NPM_CONFIG_USERCONFIG: join(directory, "user.npmrc"),
      NPM_CONFIG_GLOBALCONFIG: join(directory, "global.npmrc"),
    }
    const execute = async (argv: string[], timeout = 15_000): Promise<Result> => {
      const child = Bun.spawn(argv, {
        cwd: directory,
        env,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        timeout,
      })
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ])
      return { code, stdout, stderr }
    }
    const npm = windows ? ["cmd.exe", "/d", "/c", "npm.cmd"] : ["npm"]
    // The regular package ships renderer dependencies. A fresh install needs time to
    // acquire them on CI before the separate launcher and state assertions begin.
    const installation = await execute(
      [
        ...npm,
        "install",
        "-g",
        "--prefix",
        "prefix",
        "--cache",
        "cache",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        archive,
      ],
      90_000,
    )
    expect(installation.code, `npm install\n${installation.stdout}\n${installation.stderr}`).toBe(0)
    const modules = join(directory, "prefix", ...(windows ? [] : ["lib"]), "node_modules")
    for (const dependencyRoot of [modules, join(modules, "holyagent", "node_modules")]) {
      const pi = join(dependencyRoot, "@earendil-works", "pi-coding-agent")
      await expect(stat(pi)).rejects.toMatchObject({ code: "ENOENT" })
    }

    // Invoke npm's native Windows shim or the POSIX link to the packaged launcher.
    const command = (name: "holyagent" | "holyagent-cli") =>
      windows
        ? ["cmd.exe", "/d", "/c", `prefix\\${name}.cmd`]
        : [join(directory, "prefix", "bin", name)]
    const installed =
      (name: "holyagent" | "holyagent-cli") =>
      (...args: string[]): Promise<Result> =>
        execute([...command(name), ...args])
    const publicCli = installed("holyagent")
    const agentCli = installed("holyagent-cli")

    // Commands that keep no state start together; what each prints is checked after them.
    const [humanVersion, shortVersion, publicHelp, setupHelp, privateCommand] = await Promise.all([
      publicCli("--version"),
      publicCli("-v"),
      publicCli("--help"),
      publicCli("setup", "--help"),
      publicCli("intent", "list"),
    ])
    expect(humanVersion.code).toBe(0)
    expect(humanVersion.stdout.trim()).toBe(version)
    expect(shortVersion).toEqual(humanVersion)
    expect(publicHelp.code).toBe(0)
    for (const operation of ["install", "setup", "doctor", "update"])
      expect(publicHelp.stdout).toContain(operation)
    expect(publicHelp.stdout).not.toContain("intent create")
    expect(setupHelp.stdout).toContain("T3 Code")
    expect(privateCommand.code).toBe(2)
    expect(privateCommand.stderr).toContain("Unknown command")

    // Project-level Bun startup code must never run before either installed command.
    await Bun.write(join(directory, "bunfig.toml"), 'preload = ["./preload.ts"]\n')
    await Bun.write(join(directory, "preload.ts"), 'console.log("unexpected project preload")\n')
    const [preloadedVersion, help, bareHelp, shortHelp, helpCommand] = await Promise.all([
      publicCli("--version"),
      agentCli("--help"),
      agentCli(),
      agentCli("-h"),
      agentCli("help"),
    ])
    expect(preloadedVersion).toEqual(humanVersion)
    expect(toon(help)).toMatchObject({ usage: expect.any(String), commands: expect.any(Array) })
    expect(help.stdout).toContain("intent create")
    expect(help.stdout).toContain("setup codex cloud [")
    for (const same of [bareHelp, shortHelp, helpCommand]) expect(same).toEqual(help)

    const [agentVersion, shortAgentVersion, subcommand, shortSubcommand, agentSetup] =
      await Promise.all([
        agentCli("--version"),
        agentCli("-v"),
        agentCli("intent", "create", "--help"),
        agentCli("intent", "create", "-h"),
        agentCli("setup"),
      ])
    expect(toon(agentVersion)).toEqual({ version })
    expect(shortAgentVersion).toEqual(agentVersion)
    expect(toon(subcommand)).toMatchObject({ usage: expect.any(String) })
    expect(subcommand.stdout).toContain("--objective")
    expect(subcommand.stdout).not.toContain("--input")
    expect(shortSubcommand).toEqual(subcommand)
    expect(toon(agentSetup)).toMatchObject({
      commands: expect.arrayContaining([
        expect.objectContaining({ usage: expect.stringContaining("setup codex cloud [") }),
        expect.objectContaining({ usage: "setup status" }),
      ]),
    })

    const [missing, ...misused] = await Promise.all([
      agentCli("intent", "create"),
      agentCli("-v", "extra"),
      agentCli("--project"),
      agentCli("intent", "create", "--input", '{"objective":"old payload"}'),
      agentCli("intent", "create", "--objective", "   "),
      agentCli("intent", "close"),
    ])
    expect(toon(missing, 2)).toMatchObject({ error: { code: 2, message: expect.any(String) } })
    expect(missing.stdout).toContain("--objective")
    for (const result of misused) expect(toon(result, 2)).toMatchObject({ error: { code: 2 } })

    const cloud = ["setup", "codex", "cloud"]
    const cloudOutput = ["--output", "candidate.zip"]
    const cloudZip = join(directory, "candidate.zip")
    const [publicCodexHelp, publicCloud, publicInstall, instructions, applyPreview, cloudPreview] =
      await Promise.all([
        publicCli("setup", "codex", "--help"),
        publicCli(...cloud, ...cloudOutput),
        publicCli("install", ...cloud.slice(1), ...cloudOutput),
        agentCli(...cloud),
        agentCli(...cloud, "--apply", "--dry-run"),
        agentCli(...cloud, ...cloudOutput, "--dry-run"),
      ])
    expect(publicCodexHelp.code).toBe(0)
    expect(publicCodexHelp.stdout).not.toContain("setup codex cloud")
    expect(publicHelp.stdout).not.toContain("setup codex cloud")
    expect(publicCloud.code).toBe(2)
    expect(publicInstall.code).toBe(2)
    expect(toon(instructions)).toMatchObject({
      status: "instructions",
      version,
      cloudActivation: "unverified",
    })
    expect(toon(applyPreview)).toMatchObject({
      status: "preview",
      version,
      codexHome: env.CODEX_HOME,
      cloudActivation: "unverified",
      steps: expect.arrayContaining([
        expect.stringContaining("agents/holyagent-light-reader.toml"),
      ]),
    })
    expect(toon(cloudPreview)).toMatchObject({
      status: "preview",
      version,
      cloudActivation: "unverified",
    })
    // Neither the refusals nor the previews wrote a file.
    expect(await Bun.file(cloudZip).exists()).toBe(false)
    await expect(stat(env.CODEX_HOME)).rejects.toMatchObject({ code: "ENOENT" })

    expect(toon(await agentCli(...cloud, ...cloudOutput))).toMatchObject({
      status: "exported",
      version,
      cloudActivation: "unverified",
    })
    const archiveBytes = Buffer.from(await Bun.file(cloudZip).arrayBuffer())
    expect(archiveBytes.readUInt32LE(0)).toBe(0x04034b50)
    expect(archiveBytes.includes(`"version": "${version}"`)).toBe(true)
    expect(archiveBytes.includes("skills/holyagent-workflow/SKILL.md")).toBe(false)
    expect(archiveBytes.includes("skills/hillclimb/SKILL.md")).toBe(true)
    expect(archiveBytes.includes("skills/delivery/SKILL.md")).toBe(true)
    expect(archiveBytes.toString()).not.toMatch(
      /skills\/(babysit-(ci|pr)|ci-watch|hillclimb-iteration)\//,
    )
    expect(archiveBytes.includes("skills/instruction-writing/SKILL.md")).toBe(true)
    expect(archiveBytes.includes("Your final pass decides visual acceptance")).toBe(true)
    expect(toon(await agentCli(...cloud, ...cloudOutput), 4)).toMatchObject({
      error: { tag: "CodexCloudExportFailure", code: 4 },
    })
    expect(Buffer.from(await Bun.file(cloudZip).arrayBuffer())).toEqual(archiveBytes)
    await expect(stat(env.CODEX_HOME)).rejects.toMatchObject({ code: "ENOENT" })

    // Keep redirected stdin open so a regression that tries to read it cannot succeed via EOF.
    const pendingInput = Bun.spawn([...command("holyagent-cli"), "intent", "create"], {
      cwd: directory,
      env,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 10_000,
    })
    try {
      expect(await pendingInput.exited).toBe(missing.code)
    } finally {
      await pendingInput.stdin.end()
    }
    expect(await new Response(pendingInput.stdout).text()).toBe(missing.stdout)
    expect(await new Response(pendingInput.stderr).text()).toBe("")
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 })
  }
}, 180_000)
