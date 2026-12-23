import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { dirname, join, sep } from "node:path"

import {
  BROWSE_EXTENSION_IDS,
  BROWSE_RANGE,
  BROWSE_SPECIFIER,
  browsePairingFile,
  browserDirectories,
  browseVersionAccepted,
} from "@holyagent/core/setup/browse.ts"
import { chooseForm } from "@holyagent/core/setup/form.ts"
import { Effect, Layer } from "effect"

import { FileSystem, nodeFileSystem } from "../../core/src/ports/filesystem.ts"
import { type BrowsePair, configureBrowse, planBrowse } from "../src/setup/browse-setup.ts"
import { capabilityOffers, runInteractive } from "../src/setup/tui/session.ts"
import type { Choices, SetupTuiModule, TuiInput } from "../src/setup/tui/types.ts"
import { fakeShell, scratch } from "./setup-fixture.ts"
import { mount, type Mounted } from "./setup-tui-harness.ts"

let home: string
let remove: () => Promise<void>
let open: Mounted | undefined
const TOKEN = "O".repeat(43)
const PIN = `@opencode/browse@${BROWSE_SPECIFIER}`
/**
 * The release a runner resolves for the range: a later patch of the line's first release, which
 * `browse --version` prints, so the receipt must hold it and not the range.
 */
const RESOLVED = (() => {
  const [major = 0, minor = 0, patch = 0] = BROWSE_RANGE.slice(1).split(".").map(Number)
  return `${major}.${minor}.${patch + 7}`
})()
const pkg = (prefix = "/tmp/bunx-12345678-holyagent@dev") => `${prefix}/node_modules/holyagent`
const env = () => ({
  HOME: home,
  LOCALAPPDATA: join(home, "local"),
  APPDATA: join(home, "app"),
  DISPLAY: ":0",
  HOLYAGENT_HOST: "pi",
  XDG_DATA_DIRS: join(home, "system-data"),
})
const receipt = () => join(home, ".holyagent", "browse-setup.json")
const selectionFile = () => join(home, ".holyagent", "browse-selection.json")
const terminal = { stdin: true, stdout: true }
const NORMAL = { form: "normal", source: "flag", reason: "--form normal" } as const

beforeEach(async () => {
  const made = await scratch("holyagent-public-browse-")
  home = made.directory
  remove = made.remove
})
afterEach(async () => {
  open?.destroy()
  open = undefined
  await remove()
})

const json = async (file: string, content: unknown) => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(content))
}

const profiles = async () => {
  const chrome = browserDirectories(env())[0]
  if (chrome === undefined) throw new Error("no supported fixture browser")
  await json(join(chrome.directory, "Local State"), {
    profile: { info_cache: { "Profile 1": {}, "Profile 2": {}, "Profile 3": {} } },
  })
  const prefs = (setting: unknown) => ({
    extensions: { settings: { [BROWSE_EXTENSION_IDS[0] ?? ""]: setting } },
  })
  await json(join(chrome.directory, "Profile 1", "Preferences"), prefs({}))
  await json(join(chrome.directory, "Profile 2", "Preferences"), {})
  await json(join(chrome.directory, "Profile 3", "Preferences"), prefs({ disable_reasons: [1] }))
  return chrome.name
}

const paired = (pairedAt = Date.now()) =>
  json(browsePairingFile(env()), {
    local: { token: TOKEN, name: "Chrome fixture", pairedAt, lastSeen: Date.now() },
  })
const fixtureShell = (version = RESOLVED, exitCode = 0) =>
  fakeShell({
    commands: ["pi"],
    respond: () => ({ stdout: `${version}\n`, exitCode }),
  })
const offer = (root?: string) => Effect.runPromise(planBrowse(env(), root ?? pkg()))

const installedChromium = async () => {
  const files =
    process.platform === "win32"
      ? [
          "local/Google/Chrome/Application/chrome.exe",
          "local/Microsoft/Edge/Application/msedge.exe",
        ]
      : ["bin/google-chrome", "bin/microsoft-edge"]
  for (const file of files) {
    const path = join(home, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, "#!/bin/sh\nexit 1\n", { mode: 0o700 })
  }
}

const desktopRegistration = async (id: string, executable: string) => {
  const directory = join(home, "system-data", "applications")
  await mkdir(directory, { recursive: true })
  await writeFile(
    join(directory, id),
    `[Desktop Entry]\nType=Application\nName=Fixture Browser\nCategories=WebBrowser;\nExec="${join(home, "bin", executable)}" %U\n`,
  )
}

const choiceSession = async (options: {
  readonly select?: boolean
  readonly profile?: number
  readonly browserIds?: ReadonlyArray<string>
  readonly useInitial?: boolean
  readonly defaultDesktop?: string
  readonly defaultHttpsDesktop?: string
  readonly beforeApply?: () => Promise<void>
  readonly browserUseEnabled?: boolean
  readonly scope?: "user" | "project"
  readonly dryRun?: boolean
  readonly cancel?: boolean
  readonly noTui?: boolean
  readonly headless?: boolean
  readonly pairExit?: number
  readonly pairWrites?: boolean
  readonly pairedAt?: number
  readonly combined?: boolean
  readonly profileOnly?: boolean
}) => {
  if (options.profileOnly !== true) await installedChromium()
  const shell =
    options.defaultDesktop === undefined
      ? fixtureShell()
      : fakeShell({
          commands: ["pi", "xdg-settings"],
          respond: (line) => ({
            stdout: line.includes("xdg-settings get")
              ? `${line.endsWith(" https") ? (options.defaultHttpsDesktop ?? options.defaultDesktop) : options.defaultDesktop}\n`
              : `${RESOLVED}\n`,
          }),
        })
  const bin = join(home, "bin")
  // Host browsers must not shadow the same browser ID in the fixture's PATH.
  const filesystem = Layer.succeed(
    FileSystem,
    FileSystem.of({
      ...nodeFileSystem,
      stat: (async (path: string) => {
        if (!path.startsWith(home + sep))
          throw Object.assign(new Error("outside browser fixture"), { code: "ENOENT" })
        return nodeFileSystem.stat(path)
      }) as typeof nodeFileSystem.stat,
    }),
  )
  const calls: Array<string> = []
  const started: Array<number> = []
  const notices: Array<string> = []
  let review: ReadonlyArray<string> | undefined
  let displayed = false
  let initialBrowserIds: ReadonlyArray<string> | undefined
  let offeredBrowserIds: ReadonlyArray<string> | undefined
  let closed = false
  const pair: BrowsePair = (command, args, { cwd, env: childEnv }) =>
    Effect.gen(function* () {
      if (!closed) return yield* Effect.die("pairing started before terminal restored")
      const exit = options.pairExit ?? 0
      started.push(Date.now())
      if (options.pairWrites !== false && exit === 0)
        yield* Effect.promise(() =>
          (options.browserIds?.length ?? 0) < 2
            ? paired(options.pairedAt)
            : json(
                browsePairingFile(env()),
                Object.fromEntries(
                  Array.from({ length: calls.length + 1 }, (_, index) => [
                    `profile-${index}`,
                    {
                      token: TOKEN,
                      name: `Browser fixture ${index}`,
                      pairedAt: started[index],
                      lastSeen: Date.now(),
                    },
                  ]),
                ),
              ),
        )
      calls.push([command, ...args].join(" "))
      expect(cwd).toBe(home)
      expect(childEnv["OPENCODE_BROWSER_AUTO_UPDATE"]).toBe("off")
      return exit
    })
  const apply = () => Effect.succeed({ ok: true, lines: ["= Pi fixture configured"] })
  const drive: SetupTuiModule["runSetupTui"] = async (input: TuiInput) => {
    displayed = true
    initialBrowserIds = input.initial.browseBrowserIds
    offeredBrowserIds = input.offer.browse?.browsers?.map(({ id }) => id)
    const choices: Choices = {
      ...input.initial,
      ...(options.browserUseEnabled === undefined
        ? {}
        : {
            capabilities: { ...input.initial.capabilities, browserUse: options.browserUseEnabled },
          }),
      piProviders: { providers: ["kimi-coding-global"] },
      ...(options.select === undefined ? {} : { browseSetup: options.select }),
      ...(options.profile === undefined ? {} : { browseProfile: options.profile }),
      ...(options.useInitial === true
        ? {}
        : { browseBrowserIds: options.browserIds ?? (options.select === false ? [] : ["chrome"]) }),
    }
    review = (await input.review(choices)).browse
    if (options.cancel === true) return { _tag: "Cancelled" }
    await options.beforeApply?.()
    const applied = await input.apply(choices, new AbortController().signal)
    expect(calls).toEqual([])
    closed = true
    return { _tag: "Applied", applied }
  }
  const result = await Effect.runPromise(
    runInteractive({
      env: { ...env(), PATH: bin },
      cwd: home,
      scope: options.scope ?? "user",
      undo: false,
      dryRun: options.dryRun ?? false,
      terminal,
      noTui: options.noTui ?? false,
      choiceFlag: false,
      t3Workflow: true,
      form: options.headless === true ? chooseForm({}, "headless") : NORMAL,
      browse: { packageRoot: pkg(), pair },
      load: () => Effect.succeed({ runSetupTui: drive }),
      notify: (line) => Effect.sync(() => void notices.push(line)),
      apply,
      previewPi: apply,
      ...(options.combined === true ? { combined: { run: apply } } : {}),
    }).pipe(Effect.provide(Layer.merge(shell.layer, filesystem))),
  )
  return {
    result,
    calls,
    review,
    displayed,
    notices,
    initialBrowserIds,
    offeredBrowserIds,
    defaultQueries: shell.lines().filter((line) => line.includes("xdg-settings")),
    versions: shell.lines().filter((line) => line.includes("browse --version")),
  }
}

describe("public setup's OpenCode Browse choice", () => {
  test.skipIf(process.platform !== "win32")(
    "selected Helium Default pairs only when opening a new pairing cannot replace an existing record",
    async () => {
      const browser = browserDirectories(env(), "win32").find(({ name }) => name === "Helium")
      if (browser === undefined) throw new Error("missing synthetic Helium browser")
      const executable = join(env().LOCALAPPDATA, "imput", "Helium", "Application", "chrome.exe")
      await mkdir(dirname(executable), { recursive: true })
      await writeFile(executable, "synthetic executable; never run")
      await json(join(browser.directory, "Local State"), {
        profile: { info_cache: { Default: {} } },
      })
      await json(join(browser.directory, "Default", "Preferences"), {
        extensions: { settings: { [BROWSE_EXTENSION_IDS[0]!]: {} } },
      })
      await paired(1)
      const before = await readFile(browsePairingFile(env()), "utf8")
      const pending = await choiceSession({ select: true, browserIds: ["helium"], combined: true })
      expect(pending.offeredBrowserIds).toContain("helium")
      expect(pending.calls).toEqual([])
      expect(JSON.stringify(pending.result)).toContain("Helium, Default: pending")
      expect(JSON.stringify(pending.result)).toContain("connection not verified for this profile")
      expect(await readFile(browsePairingFile(env()), "utf8")).toBe(before)

      await rm(browsePairingFile(env()))
      await rm(receipt(), { force: true })
      const fresh = await choiceSession({ select: true, browserIds: ["helium"], combined: true })
      expect(fresh.calls).toEqual([`bunx --package ${PIN} browse pair`])
      expect(JSON.stringify(fresh.result)).toContain("a new connection was seen")
      expect(JSON.stringify(fresh.result)).toContain("did not verify the local profile identity")
    },
  )

  test.skipIf(process.platform !== "linux")(
    "named Codex opens the official store if needed only after reviewed apply and terminal restore",
    async () => {
      const bin = join(home, "bin")
      await mkdir(bin)
      const helium = join(bin, "helium")
      await writeFile(helium, "#!/bin/sh\nexit 1\n", { mode: 0o700 })
      let closed = false
      const shell = fakeShell({
        commands: ["chatgpt"],
        respond: (command) => {
          if (command.startsWith("/usr/bin/dpkg-query "))
            return { stdout: "installed 26.1109.1905-1" }
          return undefined
        },
      })
      const calls: Array<[string, boolean]> = []
      const opened: Array<[string, readonly string[]]> = []
      const result = await Effect.runPromise(
        runInteractive({
          env: { HOME: home, PATH: bin, DISPLAY: ":0" },
          cwd: home,
          scope: "user",
          undo: false,
          dryRun: false,
          terminal,
          noTui: false,
          choiceFlag: false,
          t3Workflow: true,
          form: NORMAL,
          combined: {
            codexHome: join(home, "codex"),
            onlyCodex: true,
            run: (target, _choices, _capabilities, dryRun) =>
              Effect.sync(() => {
                calls.push([target, dryRun])
                return { ok: true, lines: ["= test profile"] }
              }),
          },
          codexBrowserOpen: (executable, args) =>
            Effect.sync(() => {
              expect(closed).toBe(true)
              opened.push([executable, args])
            }),
          notify: () => Effect.void,
          apply: () => Effect.die("named Codex must not run another harness"),
          load: () =>
            Effect.succeed({
              runSetupTui: async (input) => {
                expect(input.offer.harnesses?.onlyCodex).toBe(true)
                expect(input.initial.harnesses).toEqual({ pi: false, claude: false, codex: true })
                expect(input.offer.harnesses?.codexDesktop?.extensionBrowsers).toContainEqual({
                  id: "helium",
                  name: "Helium",
                })
                const choices = { ...input.initial, codexBrowserHandoff: "helium" }
                const review = await input.review(choices)
                expect(review.harnesses?.[0]?.lines.join("\n")).toContain(
                  "check Helium after closing",
                )
                const applied = await input.apply(choices, new AbortController().signal)
                expect(shell.calls.map(({ command }) => command)).toEqual(["/usr/bin/dpkg-query"])
                closed = true
                return { _tag: "Applied", applied }
              },
            }),
        }).pipe(Effect.provide(shell.layer)),
      )
      expect(calls).toEqual([
        ["codex", true],
        ["codex", false],
      ])
      expect(opened).toEqual([
        [
          helium,
          ["https://chromewebstore.google.com/detail/chatgpt/hehggadaopoacecdllhhajmbjkdcmajg"],
        ],
      ])
      expect(result).toMatchObject({
        kind: "applied",
        report: {
          ok: true,
          lines: expect.arrayContaining([expect.stringContaining("pending in Helium")]),
        },
      })
    },
  )

  test.each([false, true])(
    "reviews selected browser/profile and uses official pair after renderer closes (combined %j)",
    async (combined) => {
      const chrome = await profiles()
      const run = await choiceSession({ combined })
      expect(run.review?.join("\n")).toContain(`${chrome}, Profile 1: enter its own one-time code`)
      expect(run.review?.join("\n")).not.toContain(`${chrome}, Profile 2: enter`)
      expect(run.review?.join("\n")).toContain(`Configure ${PIN} with bunx`)
      expect(run.calls).toEqual([`bunx --package ${PIN} browse pair`])
      expect(run.versions).toEqual([`bunx --package ${PIN} browse --version`])
      expect(run.result).toMatchObject({ kind: "applied", report: { ok: true } })
      expect(JSON.stringify(run.result)).not.toContain(TOKEN)
      expect(browseVersionAccepted(RESOLVED)).toBe(true)
      expect(await Bun.file(receipt()).json()).toEqual({ version: RESOLVED })
      expect(await offer()).toMatchObject({ next: "none" })
      const repeated = await choiceSession({ select: true })
      expect(repeated.calls).toEqual([])
      expect(repeated.versions).toEqual([])
    },
  )

  test("a profile without the extension gets installation guidance rather than pairing a different profile", async () => {
    const chrome = await profiles()
    const run = await choiceSession({ select: true, profile: 1 })
    expect(run.review?.join("\n")).toContain(
      `${chrome}, Profile 2: add the official Browse extension`,
    )
    expect(run.calls).toEqual([])
    expect(run.versions).toEqual([`bunx --package ${PIN} browse --version`])
    expect(await Bun.file(receipt()).exists()).toBe(false)
    expect(JSON.stringify(run.result)).toContain("then review setup again")
  })

  test.skipIf(process.platform !== "linux")(
    "stale profile-only Chromium is not selectable and an ambiguous installed browser never guesses a profile",
    async () => {
      const helium = browserDirectories(env()).find(({ name }) => name === "Helium")
      if (helium === undefined) throw new Error("missing fixture Helium profile root")
      const prefs = { extensions: { settings: { [BROWSE_EXTENSION_IDS[0] ?? ""]: {} } } }
      await json(join(helium.directory, "Default", "Preferences"), prefs)
      await json(selectionFile(), { browsers: ["helium"] })
      const missing = await choiceSession({ useInitial: true, profileOnly: true, select: true })
      expect(missing.offeredBrowserIds).not.toContain("helium")
      expect(missing.initialBrowserIds).toEqual(["helium"])
      expect(missing.calls).toEqual([])
      expect(missing.versions).toEqual([])
      expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["helium"] })

      const binary = join(home, "bin", "helium")
      await mkdir(dirname(binary), { recursive: true })
      await writeFile(binary, "#!/bin/sh\nexit 1\n", { mode: 0o700 })
      await json(join(helium.directory, "Local State"), {
        profile: { info_cache: { Default: {}, "Profile 1": {} } },
      })
      await json(join(helium.directory, "Profile 1", "Preferences"), prefs)
      const ambiguous = await choiceSession({ useInitial: true, select: true })
      expect(ambiguous.offeredBrowserIds).toContain("helium")
      expect(ambiguous.review?.join("\n")).toContain("more than one profile is possible")
      expect(ambiguous.calls).toEqual([])
      expect(ambiguous.versions).toEqual([])
      expect(await Bun.file(receipt()).exists()).toBe(false)
    },
  )

  test("only the first selected profile gets a code; subsequent profiles are pending", async () => {
    const chrome = await profiles()
    const edge = browserDirectories(env()).find(({ name }) => name === "Microsoft Edge")
    if (edge === undefined) throw new Error("Microsoft Edge fixture root missing")
    await json(join(edge.directory, "Default", "Preferences"), {
      extensions: { settings: { [BROWSE_EXTENSION_IDS[0] ?? ""]: {} } },
    })
    const browserIds = ["chrome", "edge"]
    const run = await choiceSession({ browserIds })
    expect(run.review?.join("\n")).toContain(`${chrome}, Profile 1: enter its own one-time code`)
    expect(run.review?.join("\n")).toContain(
      "Microsoft Edge, Default: left pending to protect existing pairings",
    )
    expect(run.notices.filter((line) => line.includes("Enter this one-time code"))).toEqual([
      `OpenCode Browse: ${chrome}, Profile 1. Enter this one-time code in that profile only.`,
    ])
    expect(run.calls).toEqual([`bunx --package ${PIN} browse pair`])
    expect(run.versions).toEqual([`bunx --package ${PIN} browse --version`])
    expect(run.result).toMatchObject({ kind: "applied", report: { ok: true } })
    expect(JSON.stringify(run.result)).toContain("No second code was requested")
    const file = browsePairingFile(env())
    const stored = await readFile(file, "utf8")
    expect(Object.keys(JSON.parse(stored))).toEqual(["profile-0"])
    const repeated = await choiceSession({ browserIds })
    expect(repeated.calls).toEqual([])
    expect(repeated.review?.join("\n")).toContain("connection not verified for this profile")
    expect(await readFile(file, "utf8")).toBe(stored)
  })

  test.skipIf(process.platform !== "linux")(
    "an old global pairing is not evidence for either selected profile, even when the CLI pin is verified",
    async () => {
      const helium = browserDirectories(env()).find(({ name }) => name === "Helium")
      const edge = browserDirectories(env()).find(({ name }) => name === "Microsoft Edge")
      if (helium === undefined || edge === undefined) throw new Error("missing fixture profiles")
      await mkdir(join(home, "bin"), { recursive: true })
      await writeFile(join(home, "bin", "helium"), "#!/bin/sh\nexit 1\n", { mode: 0o700 })
      await json(join(helium.directory, "Default", "Preferences"), {
        extensions: { settings: { [BROWSE_EXTENSION_IDS[0] ?? ""]: {} } },
      })
      await json(join(edge.directory, "Default", "Preferences"), {})
      const lastSeen = Date.now() - 2 * 86_400_000
      await json(browsePairingFile(env()), {
        global: { token: TOKEN, name: "Chrome on this computer", pairedAt: lastSeen, lastSeen },
      })
      await json(receipt(), { version: RESOLVED })
      const result = await choiceSession({ browserIds: ["helium", "edge"], combined: true })
      expect(result.calls).toEqual([])
      expect(result.versions).toEqual([])
      expect(result.result).toMatchObject({
        kind: "applied",
        report: {
          ok: true,
          lines: expect.arrayContaining([
            expect.stringContaining(
              "Helium, Default: pending: connection not verified for this profile",
            ),
            expect.stringContaining("Microsoft Edge, Default: add the official Browse extension"),
          ]),
        },
      })
    },
  )

  test("skipping, cancelling, dry-run, headless and unattended never invoke Browse", async () => {
    await profiles()
    const skip = await choiceSession({ select: false })
    expect(skip.review?.join("\n")).toContain("no browser selected")
    const cancel = await choiceSession({ select: true, cancel: true })
    const dry = await choiceSession({ select: true, dryRun: true })
    const unattended = await choiceSession({ select: true, noTui: true })
    const headless = await choiceSession({ select: true, headless: true })
    expect(unattended.displayed).toBe(false)
    for (const result of [skip, cancel, dry, unattended, headless]) {
      expect(result.calls).toEqual([])
      expect(result.versions).toEqual([])
    }
    expect(await Bun.file(receipt()).exists()).toBe(false)
    expect(await Bun.file(browsePairingFile(env())).exists()).toBe(false)
  })

  test("a child success without verified pairing and a pair timeout leave no setup receipt", async () => {
    await profiles()
    const unverified = await choiceSession({ select: true, pairWrites: false })
    expect(unverified.result).toMatchObject({ kind: "applied", report: { ok: false } })
    expect(JSON.stringify(unverified.result)).toContain(
      "no single fresh Browse connection was confirmed",
    )
    const timedOut = await choiceSession({ select: true, pairExit: 1, pairWrites: false })

    expect(timedOut.result).toMatchObject({ kind: "applied", report: { ok: false } })
    expect(JSON.stringify(timedOut.result)).toContain("pairing was not confirmed (exit 1)")
    const stale = await choiceSession({ select: true, pairedAt: Date.now() - 86_400_000 })
    expect(stale.result).toMatchObject({ kind: "applied", report: { ok: false } })
    expect(JSON.stringify(stale.result)).toContain("no single fresh Browse connection")
    expect(await Bun.file(receipt()).exists()).toBe(false)
  })

  test("exact-version failure retains prior managed receipt and pairing; update replaces only the receipt", async () => {
    await paired()
    await json(receipt(), { version: "0.1.4" })
    const pairingBefore = await readFile(browsePairingFile(env()), "utf8")
    const oldLauncher = join(home, ".local", "bin", "browse")
    const otherMcp = join(home, ".config", "opencode", "opencode.json")
    await json(oldLauncher, { external: true })
    await json(otherMcp, { mcp: { unrelated: {} } })
    const plan = await offer()
    expect(plan).toMatchObject({ action: "Update", next: "paired" })
    const pair = () => Effect.die("an existing pairing must not trigger a new one")
    const failed = await Effect.runPromise(
      configureBrowse(env(), plan, pair).pipe(Effect.provide(fixtureShell("0.1.4").layer)),
    )
    expect(failed.ok).toBe(false)
    // A release outside the range is refused, and the receipt of the earlier setup stays.
    expect(failed.lines.join("\n")).toContain(
      `did not resolve a CLI version inside ${BROWSE_SPECIFIER}`,
    )
    expect(browseVersionAccepted("0.1.4")).toBe(false)
    expect(await Bun.file(receipt()).json()).toEqual({ version: "0.1.4" })
    const done = await Effect.runPromise(
      configureBrowse(env(), plan, pair).pipe(Effect.provide(fixtureShell().layer)),
    )
    expect(done.ok).toBe(true)
    // The receipt holds the release the runner resolved, which is inside the range.
    expect(await Bun.file(receipt()).json()).toEqual({ version: RESOLVED })
    expect(await readFile(browsePairingFile(env()), "utf8")).toBe(pairingBefore)
    expect(await Bun.file(oldLauncher).json()).toEqual({ external: true })
    expect(await Bun.file(otherMcp).json()).toEqual({ mcp: { unrelated: {} } })
  })

  test.each([
    [pkg("/user/.npm/_npx/abcd"), `npm exec --yes --package=${PIN} -- browse --version`],
    [
      pkg("/user/mise/installs/npm-holyagent/0.4.0/lib"),
      `mise exec npm:${PIN} -- browse --version`,
    ],
  ])("recognizes %s and verifies through its runner", async (root, command) => {
    await paired()
    const shell = fixtureShell()
    await Effect.runPromise(
      configureBrowse(env(), await offer(root), () => Effect.die("already paired")).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(shell.lines()).toEqual([command])
  })

  test("the main row only navigates; one page toggles the feature and independent browser checkboxes", async () => {
    open = await mount({
      width: 64,
      height: 21,
      env: { TERM: "vt100", LC_ALL: "C" },
      t3: false,
      browserUseEnabled: false,
      browserIds: [],
      browse: {
        ...(await offer()),
        browsers: [
          { id: "helium", name: "Helium" },
          { id: "registered-aurora", name: "Aurora Browser" },
        ],
      },
      capabilities: capabilityOffers(NORMAL).filter(({ feature }) => feature === "browserUse"),
    })
    const screen = open
    const text = () => screen.lines().join("\n")
    const click = async (label: string) => {
      const y = screen.lines().findIndex((line) => line.includes(label))
      expect(y).toBeGreaterThan(0)
      await screen.click(4, y)
    }
    expect(screen.lines().find((line) => line.includes("browser-use"))).not.toContain("[")
    await screen.keys("enter")
    expect(text()).toContain("Enable browser-use")
    expect(text()).not.toContain("Helium")
    expect(text()).not.toContain("Aurora Browser")
    await screen.keys("escape")
    await click("browser-use")
    expect(text()).toContain("Enable browser-use")
    expect(screen.reviews).toHaveLength(0)

    await screen.keys("enter")
    expect(text()).toContain("Disable browser-use")
    expect(text()).toContain("[ ] Helium")
    expect(text()).toContain("[ ] Aurora Browser")
    expect(text()).not.toMatch(
      /automatic profile|select browsers|browser profile|Firefox|Internet Explorer|compatibility unverified|not supported/i,
    )
    await screen.keys("down", "enter")
    await click("Aurora Browser")
    expect(text()).toContain("[x] Helium")
    expect(text()).toContain("[x] Aurora Browser")
    await screen.keys("escape")
    await click("browser-use")
    expect(text()).toContain("[x] Helium")
    expect(text()).toContain("[x] Aurora Browser")
    await click("Helium")
    expect(text()).toContain("[ ] Helium")
    expect(text()).toContain("[x] Aurora Browser")
    await screen.keys("escape", "end", "enter")
    expect(screen.reviews[0]).toMatchObject({
      capabilities: { browserUse: true },
      browseBrowserIds: ["registered-aurora"],
    })
    expect(screen.applies).toEqual([])
    await click("Back")
    await click("browser-use")
    await screen.keys("enter")
    expect(text()).toContain("Enable browser-use")
    expect(text()).not.toContain("Helium")
    expect(text()).not.toContain("Aurora Browser")
    await screen.keys("escape", "end", "enter")
    expect(screen.reviews.at(-1)).toMatchObject({
      capabilities: { browserUse: false },
      browseBrowserIds: ["registered-aurora"],
    })
  })

  test("Codex extension settings permit separate reviewed choices of two Chromium targets", async () => {
    open = await mount({
      width: 90,
      height: 30,
      t3: false,
      combined: true,
      onlyCodex: true,
      codexHome: "/tmp/fixture-codex",
      codexDesktop: {
        name: "ChatGPT",
        extensionBrowsers: [
          { id: "helium", name: "Helium" },
          { id: "registered-aurora", name: "Aurora Browser" },
        ],
      },
    })
    const screen = open
    const text = () => screen.lines().join("\n")
    const click = async (label: string) => {
      const y = screen.lines().findIndex((line) => line.includes(label))
      expect(y).toBeGreaterThan(0)
      await screen.click(4, y)
    }
    expect(text()).toContain("Codex In-App Browser")
    await click("ChatGPT browser extension")
    expect(text()).toContain("Open store in Helium")
    expect(text()).toContain("Open store in Aurora Browser")
    expect(text()).not.toMatch(/Firefox|Internet Explorer|not supported|compatibility unverified/i)
    await click("Open store in Aurora Browser")
    expect(text()).toContain("Open store in Aurora Browser (selected)")
    await click("Open store in Helium")
    expect(text()).toContain("Open store in Helium (selected)")
    expect(text()).not.toContain("Open store in Aurora Browser (selected)")
    expect(text()).toMatch(/opens the official\s+store if needed/)
    await screen.keys("escape", "end", "enter")
    expect(screen.reviews[0]).toMatchObject({ codexBrowserHandoff: "helium" })
    expect(screen.applies).toEqual([])
  })

  test("an eligible Codex desktop with no Chromium executable keeps In-App Browser only", async () => {
    open = await mount({
      width: 80,
      height: 21,
      t3: false,
      combined: true,
      onlyCodex: true,
      codexHome: "/tmp/fixture-codex",
      codexDesktop: { name: "ChatGPT" },
    })
    const screen = open
    expect(screen.lines().join("\n")).toContain("Codex In-App Browser")
    expect(screen.lines().join("\n")).not.toContain("ChatGPT browser extension")
    expect(screen.reviews).toEqual([])
  })

  test.skipIf(process.platform !== "linux")(
    "defaults once from the detected supported OS browser and restores the saved list including empty",
    async () => {
      await profiles()
      const bin = join(home, "bin")
      await mkdir(bin)
      for (const name of ["google-chrome", "microsoft-edge", "firefox"])
        await writeFile(join(bin, name), "#!/bin/sh\nexit 1\n", { mode: 0o700 })

      await desktopRegistration("microsoft-edge.desktop", "microsoft-edge")
      await desktopRegistration("google-chrome.desktop", "google-chrome")
      await desktopRegistration("firefox.desktop", "firefox")
      const first = await choiceSession({
        useInitial: true,
        defaultDesktop: "microsoft-edge.desktop",
        cancel: true,
      })
      expect(first.initialBrowserIds).toEqual(["edge"])
      expect(first.defaultQueries).toHaveLength(2)
      expect(await Bun.file(selectionFile()).exists()).toBe(false)
      const notDetected = await choiceSession({
        useInitial: true,
        defaultDesktop: "brave-browser.desktop",
        cancel: true,
      })
      expect(notDetected.initialBrowserIds).toEqual([])
      const incompatible = await choiceSession({
        useInitial: true,
        defaultDesktop: "firefox.desktop",
        cancel: true,
      })
      expect(incompatible.initialBrowserIds).toEqual([])
      const split = await choiceSession({
        useInitial: true,
        defaultDesktop: "microsoft-edge.desktop",
        defaultHttpsDesktop: "google-chrome.desktop",
        cancel: true,
      })
      expect(split.initialBrowserIds).toEqual([])
      await choiceSession({
        useInitial: true,
        defaultDesktop: "brave-browser.desktop",
        browserUseEnabled: false,
      })
      expect(await Bun.file(selectionFile()).exists()).toBe(false)
      await choiceSession({
        useInitial: true,
        defaultDesktop: "brave-browser.desktop",
        scope: "project",
      })
      expect(await Bun.file(selectionFile()).exists()).toBe(false)

      const firstEmpty = await choiceSession({
        useInitial: true,
        defaultDesktop: "brave-browser.desktop",
      })
      expect(firstEmpty.initialBrowserIds).toEqual([])
      expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: [] })
      const retainedEmpty = await choiceSession({
        useInitial: true,
        defaultDesktop: "microsoft-edge.desktop",
        cancel: true,
      })
      expect(retainedEmpty.initialBrowserIds).toEqual([])
      expect(retainedEmpty.defaultQueries).toEqual([])
      await rm(selectionFile())

      const unchanged = await choiceSession({
        useInitial: true,
        defaultDesktop: "microsoft-edge.desktop",
        select: false,
      })
      expect(unchanged.initialBrowserIds).toEqual(["edge"])
      expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["edge"] })
      const retainedDefault = await choiceSession({
        useInitial: true,
        defaultDesktop: "google-chrome.desktop",
        cancel: true,
      })
      expect(retainedDefault.initialBrowserIds).toEqual(["edge"])
      expect(retainedDefault.defaultQueries).toEqual([])

      await choiceSession({ browserIds: ["chrome", "edge"], select: false })
      expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["chrome", "edge"] })
      const restored = await choiceSession({
        useInitial: true,
        defaultDesktop: "microsoft-edge.desktop",
        cancel: true,
      })
      expect(restored.initialBrowserIds).toEqual(["chrome", "edge"])
      expect(restored.defaultQueries).toEqual([])
      const dryRun = await choiceSession({ browserIds: [], dryRun: true })
      expect(dryRun.result).toMatchObject({ kind: "applied", report: { ok: true } })
      expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["chrome", "edge"] })
      await choiceSession({ browserIds: [] })
      const empty = await choiceSession({
        useInitial: true,
        defaultDesktop: "microsoft-edge.desktop",
        cancel: true,
      })
      expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: [] })
      expect(empty.initialBrowserIds).toEqual([])
      expect(empty.defaultQueries).toEqual([])
    },
  )

  test("an edit between selection review and Apply keeps the other writer's saved selection", async () => {
    await profiles()
    await json(selectionFile(), { browsers: ["chrome"] })
    const raced = await choiceSession({
      browserIds: [],
      beforeApply: () => json(selectionFile(), { browsers: ["chrome", "edge"] }),
    })
    expect(raced.result).toMatchObject({ kind: "applied", report: { ok: false } })
    expect(raced.calls).toEqual([])
    expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["chrome", "edge"] })
  })
})

test.skipIf(process.platform !== "linux")(
  "matches an OS default launcher alias only to the same detected Chromium installation",
  async () => {
    const bin = join(home, "bin")
    const links = join(home, "links")
    const apps = join(home, "system-data", "applications")
    for (const path of [bin, links, apps]) await mkdir(path, { recursive: true })
    const helium = join(bin, "helium")
    const launcher = join(links, "helium-stable")
    const other = join(links, "different-browser")
    await writeFile(helium, "#!/bin/sh\nexit 1\n", { mode: 0o700 })
    await writeFile(other, "#!/bin/sh\nexit 1\n", { mode: 0o700 })
    await symlink(helium, launcher)
    const entry = (path: string) =>
      writeFile(
        join(apps, "helium.desktop"),
        `[Desktop Entry]\nType=Application\nName=Helium\nCategories=WebBrowser;\nExec="${path}" %U\n`,
      )
    await entry(launcher)
    const aliased = await choiceSession({
      useInitial: true,
      defaultDesktop: "helium.desktop",
      cancel: true,
    })
    expect(aliased.offeredBrowserIds).toContain("helium")
    expect(aliased.initialBrowserIds).toEqual(["helium"])

    await entry(other)
    const different = await choiceSession({
      useInitial: true,
      defaultDesktop: "helium.desktop",
      cancel: true,
    })
    expect(different.offeredBrowserIds).toContain("helium")
    expect(different.initialBrowserIds).toEqual([])
    expect(await Bun.file(selectionFile()).exists()).toBe(false)
  },
)

test.skipIf(process.platform !== "linux")(
  "real Browse discovery offers both known and new Chromium engines and stores an unprofiled OS default",
  async () => {
    const bin = join(home, "bin")
    const vendor = join(home, "vendor")
    const apps = join(home, ".local", "share", "applications")
    for (const path of [bin, vendor, apps]) await mkdir(path, { recursive: true })
    for (const command of ["helium", "firefox"])
      await writeFile(join(bin, command), "#!/bin/sh\nexit 1\n", { mode: 0o700 })
    const browser = join(vendor, "another chromium")
    await writeFile(browser, "#!/bin/sh\nexit 1\n", { mode: 0o700 })
    await writeFile(join(vendor, "resources.pak"), "fixture")
    await writeFile(join(vendor, "chrome-sandbox"), "fixture")
    await writeFile(
      join(apps, "aurora.desktop"),
      '[Desktop Entry]\nType=Application\nName=Aurora Browser\nCategories=WebBrowser;\nExec="' +
        browser +
        '" %U\n',
    )
    const first = await choiceSession({ useInitial: true, defaultDesktop: "aurora.desktop" })
    expect(first.offeredBrowserIds).toContain("helium")
    expect(first.offeredBrowserIds).toContain("desktop-aurora")
    expect(first.offeredBrowserIds).not.toContain("firefox")
    expect(first.initialBrowserIds).toEqual(["desktop-aurora"])
    expect(first.review?.join("\n")).toContain(
      "Aurora Browser: open the official Browse extension store",
    )
    expect(first.calls).toEqual([])
    expect(first.versions).toEqual([])
    expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["desktop-aurora"] })

    await choiceSession({ browserIds: ["helium", "desktop-aurora"] })
    const reopened = await choiceSession({
      useInitial: true,
      defaultDesktop: "firefox.desktop",
      cancel: true,
    })
    expect(reopened.initialBrowserIds).toEqual(["helium", "desktop-aurora"])
    expect(reopened.defaultQueries).toEqual([])
    expect(reopened.calls).toEqual([])
    expect(reopened.review?.join("\n")).toContain("Helium, Aurora Browser")
    await json(selectionFile(), { browsers: ["firefox", "helium"] })
    const hidden = await choiceSession({
      useInitial: true,
      defaultDesktop: "aurora.desktop",
      cancel: true,
    })
    expect(hidden.offeredBrowserIds).not.toContain("firefox")
    expect(hidden.initialBrowserIds).toEqual(["firefox", "helium"])
    expect(await Bun.file(selectionFile()).json()).toEqual({ browsers: ["firefox", "helium"] })
  },
)
