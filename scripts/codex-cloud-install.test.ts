import { expect, test } from "bun:test"
import { mkdtemp, mkdir, readdir, readlink, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, dirname, join } from "node:path"

import { $ } from "bun"

const script = await Bun.file(new URL("./codex-cloud-install.mjs", import.meta.url)).arrayBuffer()
const installerModule = new URL("./codex-cloud-install.mjs", import.meta.url).href
const contextVersion = "0.13.1"
const evidence = (stdout: string) =>
  stdout.split("\n").flatMap((line) => {
    const prefix = "HolyAgent evidence "
    if (!line.startsWith(prefix)) return []
    return [JSON.parse(line.slice(prefix.length)) as Record<string, unknown>]
  })
const fakeContext7 = String.raw`#!/usr/bin/env node
const fs = require("node:fs")
const { config, log, version } = FIXTURE
const fixture = JSON.parse(fs.readFileSync(config, "utf8"))
const args = process.argv.slice(2)
fs.appendFileSync(log, JSON.stringify({args, cwd: process.cwd(), env: process.env}) + "\n")
if (args[0] === "--version") console.log(version)
else if (args[0] === "library") {
  if (fixture.libraryFailure) {
    console.error(fixture.libraryFailure)
    process.exit(1)
  }
  console.log(JSON.stringify(fixture.libraries ?? [{id: "/reactjs/react.dev"}]))
}
else if (args[0] === "docs") {
  if (fixture.docsFailure) {
    console.error("private fake upstream response")
    process.exit(29)
  }
  console.log(JSON.stringify(fixture.docs ?? { codeSnippets: [{ codeList: [{ code: "useState(0)" }] }] }))
} else process.exit(92)
`
const fakeNpm = String.raw`#!/usr/bin/env node
const fs = require("node:fs")
const path = require("node:path")
const bun = path.basename(process.argv[1]) === "bun"
const args = process.argv.slice(2).filter((arg) => arg !== "--no-env-file" && !arg.startsWith("--config="))
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixture.json"), "utf8"))
fs.appendFileSync(path.join(__dirname, bun ? "bun.jsonl" : "commands.jsonl"), JSON.stringify({args, cwd: process.cwd(), env: process.env}) + "\n")
if (args[0] === "--version") console.log(bun ? "1.4.5" : "11.0.0")
else if ((args[0] === "view" || args[0] === "info")) console.log(JSON.stringify(args[1] === "ctx7@latest" ? fixture.contextReply : fixture.reply))
else if (args[0] === "install" || args[0] === "add") {
  if (fixture.failedInstall || (bun && !fixture.bunInstall)) {
    console.error("private synthetic failure details")
    process.exit(19)
  }
  if (!args.includes("--global") || !args.includes("--ignore-scripts")) process.exit(94)
  const prefix = bun ? process.env.BUN_INSTALL : args.find((arg) => arg.startsWith("--prefix=")).slice(9)
  const modules = bun ? path.join(prefix, "install", "global", "node_modules") : path.join(prefix, "lib", "node_modules")
  const pkg = path.join(modules, "holyagent")
  const bin = path.join(prefix, "bin")
  const names = ["holyagent", "holyagent-cli"]
  const candidate = args.find((arg) => arg.endsWith("/candidate.tgz"))
  const version = candidate
    ? JSON.parse(fs.readFileSync(candidate, "utf8")).version
    : args.find((arg) => arg.startsWith("holyagent@")).slice("holyagent@".length)
  fs.mkdirSync(path.join(pkg, "scripts"), {recursive: true})
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({
    name: "holyagent", version, bin: Object.fromEntries(names.map((name) => [name, "scripts/" + name + ".js"])),
  }))
  for (const name of names) {
    const target = path.join(pkg, "scripts", name + ".js")
    const report = name === "holyagent-cli"
      ? fixture.wrongAgent ? "unverified" : "version: " + version
      : version
    const fixtureDir = JSON.stringify(__dirname)
    const apply =
      'const fs = require("node:fs"), path = require("node:path");' +
      'if (process.argv.slice(2).join(" ") === "setup codex cloud --apply") {' +
      'fs.appendFileSync(path.join(' + fixtureDir + ', "profiles.jsonl"), JSON.stringify({' +
      'args: process.argv.slice(2), cwd: process.cwd(), env: process.env, version: ' + JSON.stringify(version) + '}) + "\\n");' +
      'console.log("status: profile-configured\\ncloudActivation: unverified"); process.exit(0); }'
    fs.writeFileSync(target, "#!/usr/bin/env node\n" +
      (name === "holyagent-cli" && fixture.supportsApply ? apply : "") +
      "console.log(" + JSON.stringify(report) + ")\n", {mode: 0o755})
    fs.symlinkSync(path.relative(bin, target), path.join(bin, name))
  }
  const context = args.find((entry) => entry.startsWith("ctx7@"))
  if (context) {
    const contextPkg = path.join(modules, "ctx7")
    const contextVersion = context.slice("ctx7@".length)
    fs.mkdirSync(contextPkg)
    fs.writeFileSync(path.join(contextPkg, "package.json"), JSON.stringify({
      name: "ctx7", version: contextVersion, bin: { ctx7: "index.js" },
    }))
    const target = path.join(contextPkg, "index.js")
    fs.copyFileSync(path.join(__dirname, "ctx7-fixture"), target)
    fs.chmodSync(target, 0o755)
    fs.symlinkSync(path.relative(bin, target), path.join(bin, "ctx7"))
  }
} else process.exit(91)
`

/**
 * Declares a test of the installer, which runs on Linux. The tests run at the same time: each has a
 * folder of its own and spends its time waiting for the processes the installer starts.
 */
const installTest = test.concurrent.skipIf(process.platform !== "linux")

const fixture = async (configuration: {
  readonly reply: unknown
  readonly wrongAgent?: boolean
  readonly bunInstall?: boolean
  readonly noNpm?: boolean
  readonly supportsApply?: boolean
  readonly failedInstall?: boolean
  readonly externalContext?: boolean
  readonly contextReply?: unknown
  readonly libraries?: unknown
  readonly libraryFailure?: string
  readonly docs?: unknown
  readonly docsFailure?: boolean
  readonly transport?: Readonly<Record<string, string>>
}) => {
  const node = Bun.which("node", { PATH: process.env.PATH ?? "" })
  if (node === null) throw new Error("The installer fixture requires Node")
  const scratch = await mkdtemp(join(tmpdir(), "holyagent-cloud-install-"))
  const bin = join(scratch, "bin")
  const root = join(scratch, "releases")
  const config = join(bin, "fixture.json")
  const contextLog = join(bin, "context-commands.jsonl")
  const set = (other?: Partial<typeof configuration>) =>
    writeFile(
      config,
      JSON.stringify({
        contextReply: contextVersion,
        ...configuration,
        ...other,
      }),
    )
  await mkdir(bin)
  // The folder of Node on this machine may hold a HolyAgent of its own.
  const nodeAlone = join(scratch, "node-alone")
  await mkdir(nodeAlone)
  await symlink(node, join(nodeAlone, "node"))
  await set()
  if (!configuration.noNpm) await writeFile(join(bin, "npm"), fakeNpm, { mode: 0o755 })
  await writeFile(join(bin, "bun"), fakeNpm, { mode: 0o755 })
  await writeFile(join(bin, "codex"), "#!/bin/sh\nexit 95\n", { mode: 0o755 })
  const externalContext = join(bin, "ctx7")
  const executable = configuration.externalContext ? externalContext : join(bin, "ctx7-fixture")
  await writeFile(
    executable,
    fakeContext7.replace(
      "FIXTURE",
      JSON.stringify({ config, log: contextLog, version: contextVersion }),
    ),
    { mode: 0o755 },
  )
  const run = async (
    selection?: string,
    withBun = true,
    invocation?: { readonly cwd: string; readonly prepend: ReadonlyArray<string> },
    profileEnv?: Readonly<Record<string, string>>,
    candidate?: {
      readonly revision: string
      readonly version: string
      readonly sha256: string
      readonly path: string
    },
  ) => {
    const input =
      candidate === undefined
        ? script
        : `import { prepareCloud } from ${JSON.stringify(installerModule)}
try { prepareCloud(process.env, ${JSON.stringify(candidate)}) }
catch (error) { console.error(error.message); process.exitCode = 1 }
`
    const result = await $`${node} --input-type=module < ${new Response(input)}`
      .cwd(invocation?.cwd ?? scratch)
      .env({
        PATH: withBun
          ? [
              ...(invocation?.prepend ?? []),
              bin,
              ...(configuration.noNpm ? [] : [dirname(node)]),
            ].join(delimiter)
          : "",
        HOLYAGENT_CLOUD_PREFIX: root,
        NPM_CONFIG_REGISTRY: "https://example.invalid/",
        NPM_TOKEN: "synthetic-not-for-the-child",
        CONTEXT7_API_KEY: "synthetic-not-for-the-child",
        CONTEXT7_BASE_URL: "https://synthetic.invalid/",
        XDG_CONFIG_HOME: join(scratch, "personal-context-config"),
        XDG_STATE_HOME: join(scratch, "personal-context-state"),
        ...configuration.transport,
        ...profileEnv,
        ...(selection === undefined ? {} : { HOLYAGENT_CLOUD_VERSION: selection }),
      })
      .nothrow()
      .quiet()
    return {
      code: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    }
  }
  const calls = async (filename: string) => {
    const file = Bun.file(filename)
    return (await file.exists())
      ? (await file.text())
          .trim()
          .split("\n")
          .map(
            (line) =>
              JSON.parse(line) as {
                args: string[]
                cwd: string
                env: Record<string, string>
              },
          )
      : []
  }
  return {
    scratch,
    root,
    run,
    set,
    externalContext,
    commands: () => calls(join(bin, "commands.jsonl")),
    bun: () => calls(join(bin, "bun.jsonl")),
    profiles: () => calls(join(bin, "profiles.jsonl")),
    runByName: (prefix: string) =>
      Bun.spawnSync(["/bin/sh", "-c", "exec holyagent-cli --version"], {
        env: { PATH: [prefix, nodeAlone].join(delimiter) },
      }),
    context: () => calls(contextLog),
    cleanup: () => rm(scratch, { recursive: true, force: true }),
  }
}

installTest(
  "candidate prep uses a digest-pinned local tarball and records its revision without querying HolyAgent tags",
  async () => {
    const fixtureRoot = await fixture({ reply: "9.2.3", bunInstall: true })
    try {
      const version = "0.4.0"
      const revision = "a".repeat(40)
      const path = join(fixtureRoot.scratch, "test-candidate.tgz")
      const contents = JSON.stringify({ version, fixture: "first" })
      await writeFile(path, contents)
      const sha256 = new Bun.CryptoHasher("sha256").update(contents).digest("hex")
      const candidate = { path, revision, version, sha256 }
      const stage = (value = candidate, selection?: string) =>
        fixtureRoot.run(selection, true, undefined, undefined, value)

      expect((await stage({ ...candidate, sha256: "0".repeat(64) })).stderr).toContain(
        "digest changed",
      )
      expect((await stage(candidate, "dev")).stderr).toContain("not a registry version override")
      expect(await fixtureRoot.bun()).toEqual([])
      const prepared = await stage()
      expect(prepared.code, prepared.stderr).toBe(0)
      expect(prepared.stdout).toContain(`Candidate commit: ${revision}`)
      const receipt = join(
        fixtureRoot.root,
        "candidates",
        revision,
        version,
        "install-receipt.json",
      )
      expect(await Bun.file(receipt).json()).toMatchObject({
        candidate: { revision, sha256 },
        version,
        nativeActivation: "unverified",
      })
      const calls = [...(await fixtureRoot.commands()), ...(await fixtureRoot.bun())]
      expect(calls.some(({ args }) => args.some((arg) => arg.startsWith("holyagent@")))).toBe(false)
      expect(calls.some(({ args }) => args.some((arg) => arg.endsWith("/candidate.tgz")))).toBe(
        true,
      )
      expect((await stage()).stdout).toContain("reused and verified")
      const changed = JSON.stringify({ version, fixture: "different" })
      await writeFile(path, changed)
      const revised = new Bun.CryptoHasher("sha256").update(changed).digest("hex")
      expect((await stage({ ...candidate, sha256: revised })).stderr).toContain(
        "different ready receipt",
      )
      expect(await Bun.file(receipt).json()).toMatchObject({ candidate: { revision, sha256 } })
    } finally {
      await fixtureRoot.cleanup()
    }
  },
)

installTest(
  "links a stable user bin only on explicit opt-in, then selects later releases without editing PATH",
  async () => {
    const f = await fixture({ reply: "1.2.3", bunInstall: true })
    try {
      const userBin = join(f.scratch, ".local", "bin")
      const selection = join(f.root, "task-release")
      const options = { HOLYAGENT_CLOUD_LINK_TASK_BIN: "1", HOME: f.scratch }
      const stage = { cwd: f.scratch, prepend: [userBin] }
      const initialPath = [userBin, "/usr/bin", "/bin"].join(delimiter)
      const bare = () =>
        Bun.spawnSync(
          ["/bin/sh", "-c", "command -v holyagent-cli && exec holyagent-cli --version"],
          {
            env: { PATH: initialPath, HOME: f.scratch },
            cwd: f.scratch,
            stderr: "ignore",
          },
        )
      expect((await f.run("latest", true, stage)).code).toBe(0)
      expect(bare().exitCode).not.toBe(0)
      const opted = await f.run("latest", true, stage, options)
      expect(opted.code, opted.stderr).toBe(0)
      expect(await readlink(selection)).toBe(join(f.root, "1.2.3"))
      expect(bare().stdout.toString().trim().split("\n")).toEqual([
        join(userBin, "holyagent-cli"),
        "version: 1.2.3",
      ])
      const original = await Bun.file(join(userBin, "holyagent-cli")).text()
      await f.set({ reply: "1.2.4" })
      const next = await f.run("latest", true, stage, options)
      expect(next.code, next.stderr).toBe(0)
      expect(await readlink(selection)).toBe(join(f.root, "1.2.4"))
      expect(await Bun.file(join(userBin, "holyagent-cli")).text()).toBe(original)
      expect(bare().stdout.toString()).toContain("version: 1.2.4")
      expect((await f.run("latest", true, stage, options)).code).toBe(0)
      expect((await readdir(userBin)).sort()).toEqual(["holyagent", "holyagent-cli"])
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "does not rewrite a conflicting user launcher or execute a shadowed command",
  async () => {
    const f = await fixture({ reply: "1.2.3", bunInstall: true })
    try {
      const userBin = join(f.scratch, ".local", "bin")
      const shadow = join(f.scratch, "shadow")
      const options = { HOLYAGENT_CLOUD_LINK_TASK_BIN: "1", HOME: f.scratch }
      await mkdir(userBin, { recursive: true })
      await mkdir(shadow)
      const shadowed = join(shadow, "holyagent")
      const touched = join(f.scratch, "ran")
      await writeFile(shadowed, `#!/bin/sh\ntouch '${touched}'\n`, { mode: 0o755 })
      expect((await f.run("latest", true, undefined, options)).stderr).toContain(
        "must already be on PATH",
      )
      const result = await f.run(
        "latest",
        true,
        { cwd: f.scratch, prepend: [shadow, userBin] },
        options,
      )
      expect(result.stderr).toContain("PATH already resolves holyagent elsewhere")
      expect(await Bun.file(touched).exists()).toBe(false)
      const previous = join(userBin, "holyagent-cli")
      await writeFile(previous, "# leave my launcher alone\n")
      const conflict = await f.run("latest", true, { cwd: f.scratch, prepend: [userBin] }, options)
      expect(conflict.stderr).toContain("unmanaged holyagent-cli launcher")
      expect(await Bun.file(previous).text()).toBe("# leave my launcher alone\n")
      expect(await readdir(userBin)).toEqual(["holyagent-cli"])
      await rm(previous)
      const lowerPriority = await f.run(
        "latest",
        true,
        { cwd: f.scratch, prepend: [userBin, shadow] },
        options,
      )
      expect(lowerPriority.code, lowerPriority.stderr).toBe(0)
      expect(await Bun.file(touched).exists()).toBe(false)
      expect(await Bun.file(shadowed).text()).toContain("touch")
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "skips temporary and checkout-controlled ctx7 launchers including aliases",
  async () => {
    const f = await fixture({ reply: "1.2.3", externalContext: true })
    try {
      const checkout = join(f.scratch, "checkout")
      const local = join(checkout, "bin")
      const temporary = join(f.scratch, "bunx-1000", "node_modules", ".bin")
      const alias = join(f.scratch, "aliases")
      for (const dir of [local, temporary, alias]) await mkdir(dir, { recursive: true })
      await writeFile(join(checkout, ".git"), "gitdir: fixture\n")
      const blocked = join(local, "ctx7")
      const unexpected = "#!/usr/bin/env node\nprocess.exit(93)\n"
      await writeFile(blocked, unexpected, { mode: 0o755 })
      await writeFile(join(temporary, "ctx7"), unexpected, { mode: 0o755 })
      await symlink(blocked, join(alias, "ctx7"))
      const result = await f.run("latest", true, {
        cwd: f.scratch,
        prepend: [temporary, alias, local],
      })
      expect(result.code, result.stderr).toBe(0)
      const receipt = await Bun.file(join(f.root, "1.2.3", "install-receipt.json")).json()
      expect(receipt.context7).toMatchObject({ launcher: f.externalContext, origin: "on-path" })
      expect((await f.context()).map(({ args }) => args[0])).toEqual([
        "--version",
        "library",
        "docs",
      ])
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "runs from Node stdin, pins a tag once, isolates npm and reuses without rewriting the receipt",
  async () => {
    const f = await fixture({ reply: "1.2.3" })
    try {
      const result = await f.run()
      expect(result.code, result.stderr).toBe(0)
      const prefix = join(f.root, "1.2.3")
      const receipt = join(prefix, "install-receipt.json")
      const publicCli = join(prefix, "bin/holyagent")
      const agentCli = join(prefix, "bin/holyagent-cli")
      expect(result.stdout).toContain("installed and verified at 1.2.3")
      expect(result.stdout).toContain("Global manager: npm (Bun global failed)")
      const nameCheck = f.runByName(join(prefix, "bin"))
      expect(nameCheck.exitCode).toBe(0)
      expect(nameCheck.stdout.toString()).toContain("version: 1.2.3")
      expect(result.stdout).toContain(`Receipt: ${receipt}`)
      expect(result.stdout).toContain("Snapshot marker: holyagent-codex-cloud-install/v2")
      expect(result.stdout).toContain(`'${publicCli}' --version`)
      expect(result.stdout).toContain(`'${agentCli}' --version`)
      expect(result.stdout).toContain(
        `Context7 ${contextVersion} anonymous public library + docs verified.`,
      )
      expect(result.stdout).toContain(
        "Native plugin installation, loading and activation were not verified.",
      )
      const original = await Bun.file(receipt).text()
      expect(JSON.parse(original)).toEqual({
        schemaVersion: 2,
        snapshotMarker: "holyagent-codex-cloud-install/v2",
        package: "holyagent",
        selected: "latest",
        version: "1.2.3",
        manager: "npm",
        globalPrefix: prefix,
        binDirectory: join(prefix, "bin"),
        launchers: { holyagent: publicCli, "holyagent-cli": agentCli },
        nativeActivation: "unverified",
        context7: {
          version: contextVersion,
          launcher: join(prefix, "bin/ctx7"),
          origin: "installed",
          anonymousDocs: "verified",
        },
      })
      const calls = await f.commands()
      expect(calls.map(({ args }) => args[0])).toEqual(["view", "view", "install"])
      expect(calls[0]?.args.slice(0, 4)).toEqual(["view", "holyagent@latest", "version", "--json"])
      expect(calls[1]?.args.slice(0, 4)).toEqual(["view", "ctx7@latest", "version", "--json"])
      expect(calls[2]?.args.slice(1, 3)).toEqual(["holyagent@1.2.3", `ctx7@${contextVersion}`])
      for (const item of calls) {
        expect(item.args).toContain("--registry=https://registry.npmjs.org/")
        expect(item.args).toContain("--ignore-scripts")
        expect(item.env.NPM_TOKEN).toBeUndefined()
        expect(item.env.NPM_CONFIG_REGISTRY).toBeUndefined()
        expect(item.env.HOME).toStartWith(f.root)
        expect(item.cwd).toStartWith(f.root)
      }
      expect(
        (await f.commands()).filter(({ args }) => args[1] === "holyagent@latest"),
      ).toHaveLength(1)
      expect((await f.context()).map(({ args }) => args[0])).toEqual([
        "--version",
        "library",
        "docs",
      ])
      const reused = await f.run("1.2.3")
      expect(reused.stdout).toContain("reused and verified at 1.2.3")
      expect(reused.code, reused.stderr).toBe(0)
      expect((await f.commands()).filter(({ args }) => args[0] === "install")).toHaveLength(1)
      expect((await f.context()).map(({ args }) => args[0])).toEqual([
        "--version",
        "library",
        "docs",
        "--version",
        "library",
        "docs",
      ])
      expect(await Bun.file(receipt).text()).toBe(original)
      expect(await readdir(f.root)).toEqual(["1.2.3"])
    } finally {
      await f.cleanup()
    }
  },
)

installTest("dev uses only the dev prerelease, without requiring an exporter", async () => {
  const f = await fixture({ reply: "1.2.3-dev.2026-01-01.gabc" })
  try {
    const result = await f.run("dev")
    expect(result.code, result.stderr).toBe(0)
    const calls = await f.commands()
    expect(calls[0]?.args[1]).toBe("holyagent@dev")
    expect(calls[2]?.args[1]).toBe("holyagent@1.2.3-dev.2026-01-01.gabc")
  } finally {
    await f.cleanup()
  }
})

installTest("reads the list of one version that npm 12 answers with", async () => {
  const f = await fixture({ reply: ["1.2.3"] })
  try {
    const result = await f.run("latest")
    expect(result.code, result.stderr).toBe(0)
  } finally {
    await f.cleanup()
  }
})

installTest(
  "refuses nonexact, ambiguous, wrong-channel and missing-prerequisite requests",
  async () => {
    const bad = [
      { selection: "latest", reply: ["1.2.3", "1.2.4"] },
      { selection: "latest", reply: "1.2.3-dev.1" },
      { selection: "dev", reply: "1.2.3" },
      { selection: "dev", reply: "1.2.3-pr.12" },
      { selection: "next", reply: "1.2.3" },
      { selection: "^1.2.3", reply: "1.2.3" },
    ] as const
    for (const { selection, reply } of bad) {
      const f = await fixture({ reply })
      try {
        expect((await f.run(selection)).code).not.toBe(0)
        expect((await f.commands()).filter(({ args }) => args[0] === "install")).toHaveLength(0)
        expect((await f.run(undefined, false)).stderr).toContain(
          "Bun is required to run HolyAgent even when npm is the package manager",
        )
      } finally {
        await f.cleanup()
      }
    }
  },
)

installTest(
  "failed install and wrong binary version leave no ready receipt or release",
  async () => {
    for (const failure of [{ failedInstall: true }, { wrongAgent: true }]) {
      const f = await fixture({ reply: "1.2.3", ...failure })
      try {
        const result = await f.run()
        expect(result.code).not.toBe(0)
        expect(result.stdout).not.toContain("installed and verified")
        expect(result.stderr).not.toContain("private synthetic failure details")
        expect(await readdir(f.root)).toEqual([])
      } finally {
        await f.cleanup()
      }
    }
  },
)

installTest(
  "reuses available ctx7 only after anonymous public library and docs checks",
  async () => {
    const f = await fixture({ reply: "1.2.3", externalContext: true })
    try {
      const result = await f.run()
      expect(result.code, result.stderr).toBe(0)
      const receipt = Bun.file(join(f.root, "1.2.3", "install-receipt.json"))
      expect((await receipt.json()).context7).toEqual({
        version: contextVersion,
        launcher: f.externalContext,
        origin: "on-path",
        anonymousDocs: "verified",
      })
      expect(
        (await f.commands()).flatMap(({ args }) => args).some((arg) => arg.startsWith("ctx7@")),
      ).toBe(false)
      const calls = await f.context()
      expect(calls.map(({ args }) => args)).toEqual([
        ["--version"],
        ["library", "react", "useState React 19 API", "--json"],
        ["docs", "/reactjs/react.dev", "React useState initial state", "--json"],
      ])
      for (const call of calls) {
        expect(call.env.CONTEXT7_API_KEY).toBeUndefined()
        expect(call.env.CONTEXT7_BASE_URL).toBeUndefined()
        expect(call.env.CTX7_TELEMETRY_DISABLED).toBe("1")
        expect(call.env.HOME).toStartWith(f.root)
        expect(call.env.XDG_CONFIG_HOME).toBe(join(call.env.HOME ?? "", ".config"))
        expect(call.env.XDG_STATE_HOME).toBe(join(call.env.HOME ?? "", ".local", "state"))
        expect(call.cwd).toStartWith(f.root)
      }
      expect(result.stdout).not.toContain("useState")
      const originalReceipt = await receipt.text()
      await f.set({ docsFailure: true })
      const reuse = await f.run("1.2.3")
      expect(reuse.code).not.toBe(0)
      expect(reuse.stdout).not.toContain("reused and verified")
      expect(reuse.stderr).toContain("anonymous documentation is blocked")
      expect(reuse.stderr).not.toContain("private fake upstream response")
      expect(await receipt.text()).toBe(originalReceipt)
      expect((await f.commands()).filter(({ args }) => args[0] === "install")).toHaveLength(1)
      await rm(f.externalContext)
      expect((await f.run("1.2.3")).stderr).toContain(
        "previously verified Context7 launcher is not on PATH",
      )
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "fails closed on anonymous errors, unrelated library IDs, or empty snippets",
  async () => {
    for (const sample of [
      { docsFailure: true },
      { docs: { error: "not anonymous", codeSnippets: [{ codeList: [{ code: "useState(0)" }] }] } },
      { docs: { codeSnippets: [{ codeList: [{ code: "" }] }] } },
      { libraries: [{ id: "--base-url=https://example.invalid/" }] },
    ]) {
      const f = await fixture({ reply: "1.2.3", ...sample })
      try {
        const result = await f.run()
        expect(result.code).not.toBe(0)
        expect(result.stderr).toContain("anonymous documentation is blocked")
        expect(result.stderr).not.toContain("private fake upstream response")
        expect(result.stdout).not.toContain("Receipt:")
        expect(await readdir(f.root)).toEqual([])
        const executed = (await f.context()).map(({ args }) => args[0])
        expect(executed).toEqual(
          "libraries" in sample ? ["--version", "library"] : ["--version", "library", "docs"],
        )
      } finally {
        await f.cleanup()
      }
    }
  },
)

installTest(
  "preserves anonymous routing without importing authenticated proxy or TLS settings",
  async () => {
    const f = await fixture({
      reply: "1.2.3",
      transport: {
        HTTPS_PROXY: "http://approved.synthetic.invalid:8080/",
        https_proxy: "http://user:synthetic-not-for-the-child@proxy.synthetic.invalid:8080",
        HTTP_PROXY: "https://proxy.synthetic.invalid/path?credential=synthetic-not-for-the-child",
        NO_PROXY: "localhost,.example.invalid,[::1]",
        NODE_TLS_REJECT_UNAUTHORIZED: "0",
        NODE_EXTRA_CA_CERTS: "/synthetic-unrelated-config",
      },
    })
    try {
      const result = await f.run()
      expect(result.code, result.stderr).toBe(0)
      for (const { env } of [...(await f.commands()), ...(await f.context())]) {
        expect(env.HTTPS_PROXY).toBe("http://approved.synthetic.invalid:8080")
        expect(env.https_proxy).toBeUndefined()
        expect(env.HTTP_PROXY).toBeUndefined()
        expect(env.NO_PROXY).toBe("localhost,.example.invalid,[::1]")
        expect(env.NODE_USE_ENV_PROXY).toBe("1")
        expect(env.NODE_USE_SYSTEM_CA).toBe("1")
        expect(env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined()
        expect(env.NODE_EXTRA_CA_CERTS).toBeUndefined()
      }
      expect(result.stdout).not.toContain("proxy")
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "preserves existing directories and rejects an escaping launcher on reuse",
  async () => {
    const f = await fixture({ reply: "1.2.3" })
    try {
      const prefix = join(f.root, "1.2.3")
      await mkdir(prefix, { recursive: true })
      await writeFile(join(prefix, "keep.txt"), "unowned")
      expect((await f.run()).stderr).toContain("left unchanged")
      expect(await Bun.file(join(prefix, "keep.txt")).text()).toBe("unowned")
      await rm(prefix, { recursive: true })
      expect((await f.run()).code).toBe(0)
      const launcher = join(prefix, "bin/holyagent")
      await rm(launcher)
      await symlink("/bin/false", launcher)
      expect((await f.run()).stderr).toContain("did not resolve to the exact local package")
      expect((await f.commands()).filter(({ args }) => args[0] === "install")).toHaveLength(1)
    } finally {
      await f.cleanup()
    }
  },
)

installTest("prefers Bun global, verifies a new PATH process, and works with no npm", async () => {
  const f = await fixture({ reply: "1.2.3-dev.1", bunInstall: true, noNpm: true })
  try {
    const result = await f.run("dev")
    expect(result.code, result.stderr).toBe(0)
    expect(result.stdout).toContain("Global manager: bun")
    expect(await f.commands()).toEqual([])
    const manager = await f.bun()
    expect(manager.map(({ args }) => args[0])).toEqual(["--version", "info", "info", "add"])
    const prefix = join(f.root, "1.2.3-dev.1")
    expect(manager.at(-1)?.env.BUN_INSTALL).toBe(prefix)
    expect(manager.at(-1)?.env.NPM_TOKEN).toBeUndefined()
    expect(manager.at(-1)?.args).toContain("holyagent@1.2.3-dev.1")
    expect(
      await Bun.file(
        join(prefix, "install", "global", "node_modules", "holyagent", "package.json"),
      ).exists(),
    ).toBe(true)
    expect(f.runByName(join(prefix, "bin")).stdout.toString()).toContain("1.2.3-dev.1")
    expect(f.runByName(join(prefix, "missing")).exitCode).toBe(127)
    expect((await f.run("dev")).stdout).toContain("reused and verified")
    expect((await f.bun()).filter(({ args }) => args[0] === "add")).toHaveLength(1)
  } finally {
    await f.cleanup()
  }
})

installTest(
  "updates the explicit profile using the exact current global package, without applying by default",
  async () => {
    const f = await fixture({ reply: "1.2.3", bunInstall: true, supportsApply: true })
    try {
      const profile = join(f.scratch, "managed-profile")
      const optIn = { HOLYAGENT_CLOUD_CONFIGURE_CODEX: "1", CODEX_HOME: profile, HOME: f.scratch }
      expect(
        (await f.run("latest", true, undefined, { ...optIn, CODEX_HOME: "relative" })).stderr,
      ).toContain("requires absolute CODEX_HOME")
      expect(await f.bun()).toEqual([])
      expect((await f.run()).code).toBe(0)
      expect(await f.profiles()).toEqual([])
      const applied = await f.run("latest", true, undefined, optIn)
      expect(applied.code, applied.stderr).toBe(0)
      expect(applied.stdout).toContain("Managed activation is unverified")
      const events = evidence(applied.stdout)
      const profileId = events[0]?.profileId
      expect(profileId).toMatch(/^[a-f\d]{64}$/)
      expect(events.map(({ phase, state }) => [phase, state])).toEqual([
        ["profile-resolution", "selected"],
        ["context7-anonymous", "started"],
        ["context7-anonymous", "verified"],
        ["context7-anonymous", "started"],
        ["context7-anonymous", "verified"],
        ["install-receipt", "verified"],
        ["profile-apply", "started"],
        ["profile-apply", "configured"],
      ])
      expect(events.at(-1)).toMatchObject({ profileId, cloudActivation: "unverified" })
      expect(applied.stdout).not.toContain(profile)
      await f.set({ reply: "1.2.4" })
      expect((await f.run("latest", true, undefined, optIn)).code).toBe(0)
      const calls = await f.profiles()
      expect(calls).toHaveLength(2)
      for (const [index, call] of calls.entries()) {
        expect(call.args).toEqual(["setup", "codex", "cloud", "--apply"])
        expect(call.cwd).toBe(f.scratch)
        expect(call.env.CODEX_HOME).toBe(profile)
        expect(call.env.PATH).toContain(join(f.root, index === 0 ? "1.2.3" : "1.2.4", "bin"))
        expect(call.env.NPM_TOKEN).toBeUndefined()
        expect(call.env.CONTEXT7_API_KEY).toBeUndefined()
      }
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "the profile gate is separate and an older CLI cannot claim apply from its package receipt",
  async () => {
    const f = await fixture({ reply: "1.2.3", bunInstall: true })
    try {
      const result = await f.run("latest", true, undefined, {
        HOLYAGENT_CLOUD_CONFIGURE_CODEX: "1",
        CODEX_HOME: join(f.scratch, "managed-profile"),
        HOME: f.scratch,
      })
      expect(result.code).not.toBe(0)
      expect(result.stderr).toContain("did not confirm native profile setup")
      expect(result.stdout).not.toContain("Codex profile configured")
      expect(evidence(result.stdout).at(-1)).toMatchObject({
        phase: "profile-apply",
        state: "unverified",
      })
      expect(await Bun.file(join(f.root, "1.2.3", "install-receipt.json")).exists()).toBe(true)
    } finally {
      await f.cleanup()
    }
  },
)

installTest(
  "retains a comparable profile identity when anonymous Context7 stops the install before apply",
  async () => {
    const privateMarker = "do-not-log-this-synthetic-value"
    const f = await fixture({
      reply: "1.2.3",
      bunInstall: true,
      supportsApply: true,
      libraryFailure: `CONNECT tunnel failed, response 403 ${privateMarker}`,
    })
    try {
      const real = join(f.scratch, "physical")
      const alias = join(f.scratch, "alias")
      await mkdir(real)
      await symlink(real, alias)
      const profile = join(alias, privateMarker)
      const result = await f.run("latest", true, undefined, {
        HOLYAGENT_CLOUD_CONFIGURE_CODEX: "1",
        CODEX_HOME: profile,
        HOME: f.scratch,
      })
      expect(result.code).toBe(1)
      expect(result.stdout + result.stderr).not.toContain(privateMarker)
      expect(result.stdout + result.stderr).not.toContain("CONNECT tunnel failed")
      expect(result.stdout).not.toContain("Receipt:")
      expect(result.stderr).toContain("anonymous library lookup failed (exit 1)")
      const events = evidence(result.stdout)
      const profileId = events[0]?.profileId
      expect(profileId).toMatch(/^[a-f\d]{64}$/)
      expect(events.map(({ phase, state }) => [phase, state])).toEqual([
        ["profile-resolution", "selected"],
        ["context7-anonymous", "started"],
        ["context7-anonymous", "failed"],
        ["install-receipt", "not-verified"],
        ["profile-apply", "not-run"],
      ])
      expect(events[2]).toMatchObject({
        check: "library",
        version: contextVersion,
        expectedHost: "context7.com",
        endpoint: "/api/v2/libs/search",
        reason: "proxy-tunnel-reported",
        exit: 1,
      })
      expect(events.at(-1)).toMatchObject({ profileId, reason: "installation-not-verified" })
      expect(await f.profiles()).toEqual([])
      expect(await readdir(f.root)).toEqual([])
      const node = Bun.which("node", { PATH: process.env.PATH ?? "" })!
      const installer = new URL(installerModule).pathname
      const identify = (path: string) => {
        const readOnly = Bun.spawnSync([node, installer, "--profile-id", path], {
          cwd: f.scratch,
          env: { PATH: "" },
          stdout: "pipe",
          stderr: "pipe",
        })
        expect(readOnly.exitCode, readOnly.stderr.toString()).toBe(0)
        expect(readOnly.stdout.toString()).not.toContain(privateMarker)
        return evidence(readOnly.stdout.toString())[0]
      }
      expect(identify(join(real, privateMarker))).toMatchObject({
        phase: "provided-profile",
        profileId,
      })
      expect(identify(join(real, "other"))?.profileId).not.toBe(profileId)
      expect(await readdir(real)).toEqual([])

      const noOptIn = await f.run("latest", true, undefined, {
        CODEX_HOME: profile,
        HOME: f.scratch,
      })
      expect(evidence(noOptIn.stdout)[0]).toMatchObject({
        phase: "profile-resolution",
        state: "not-requested",
        installProfile: "observed",
        observedProfileId: profileId,
      })
      expect(await f.profiles()).toEqual([])
    } finally {
      await f.cleanup()
    }
  },
)
