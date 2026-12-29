import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Layer } from "effect"

import { FileSystem, nodeFileSystem } from "../../core/src/ports/filesystem.ts"
import {
  checkBrowserExecutable,
  discoverBrowsers,
  systemDefaultBrowser,
} from "../../core/src/setup/browser-discovery.ts"
import { Shell } from "../../core/src/setup/shell.ts"
import { scratch, fakeShell } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>
let files: Map<string, string>
let reads: string[]
let directories: Map<string, string[]>

beforeEach(async () => {
  const made = await scratch("holyagent-browser-discovery-")
  home = made.directory
  remove = made.remove
  files = new Map()
  reads = []
  directories = new Map()
})
afterEach(() => remove())

const fixturePath = (file: string) => {
  reads.push(file)
  return files.get(file) ?? join(home, "missing")
}

const filesystem = () =>
  Layer.succeed(
    FileSystem,
    FileSystem.of({
      ...nodeFileSystem,
      stat: ((file: string) =>
        nodeFileSystem.stat(fixturePath(file))) as typeof nodeFileSystem.stat,
      readFile: ((file: string, encoding?: string) =>
        encoding === "utf8"
          ? nodeFileSystem.readFile(fixturePath(file), "utf8")
          : nodeFileSystem.readFile(fixturePath(file))) as typeof nodeFileSystem.readFile,
      accessSync: (file, mode) => nodeFileSystem.accessSync(fixturePath(String(file)), mode),
      readdirSync: ((dir: string) =>
        directories.get(dir) ?? []) as typeof nodeFileSystem.readdirSync,
    }),
  )

const touch = async (file: string, contents = "fixture", mode = 0o755) => {
  const materialized = join(home, String(files.size + 1))
  await writeFile(materialized, contents, { mode })
  files.set(file, materialized)
}

describe("read-only discovery of installed browsers", () => {
  test("Linux queries the desktop per scheme, then XDG MIME if that query is unavailable", async () => {
    const env = { HOME: "/fixture", PATH: "/fixture/bin", WAYLAND_DISPLAY: "wayland-0" }
    const apps = "/fixture/.local/share/applications"
    const system = "/usr/local/share/applications"
    const helium = "/fixture/bin/helium"
    const edge = "/fixture/bin/microsoft-edge"
    const firefox = "/fixture/bin/firefox"
    for (const file of [helium, edge, firefox]) await touch(file)
    const registration = (executable: string) =>
      `[Desktop Entry]\nType=Application\nName=Fixture Browser\nCategories=WebBrowser;\nExec="${executable}" %U\n`
    await touch(`${apps}/vendor-helium.desktop`, registration(helium))
    await touch(`${apps}/microsoft-edge.desktop`, registration(edge))
    await touch(`${apps}/firefox.desktop`, registration(firefox))
    // The lower priority copy must not undo the desktop's per-user ID override.
    await touch(`${system}/vendor-helium.desktop`, registration(edge))
    const found = await Effect.runPromise(
      discoverBrowsers(env, "linux").pipe(
        Effect.provide(fakeShell({ commands: [] }).layer),
        Effect.provide(filesystem()),
      ),
    )
    const query = async ({
      http = "vendor-helium.desktop",
      https = "vendor-helium.desktop",
      fallback = false,
      headless = false,
    } = {}) => {
      const shell = fakeShell({
        commands: ["xdg-settings", "xdg-mime"],
        respond: (line) =>
          !fallback && line.includes("xdg-settings")
            ? { stdout: line.endsWith(" https") ? https : http }
            : line.includes("xdg-mime")
              ? { stdout: line.endsWith("/https") ? https : http }
              : { exitCode: 1 },
      })
      const chosen = await Effect.runPromise(
        systemDefaultBrowser(
          headless ? { ...env, WAYLAND_DISPLAY: undefined, WSL_DISTRO_NAME: "Ubuntu" } : env,
          "/fixture",
          found,
          "linux",
        ).pipe(Effect.provide(shell.layer), Effect.provide(filesystem())),
      )
      expect(shell.calls).toHaveLength(headless ? 0 : fallback ? 4 : 2)
      for (const call of shell.calls) {
        expect(call.command).toBe("/usr/bin/env")
        expect(call.args.slice(0, 2)).toEqual([
          "-i",
          "PATH=/usr/bin:/bin:/usr/local/bin:/run/current-system/sw/bin",
        ])
        expect(call.args).toContain("WAYLAND_DISPLAY=wayland-0")
        expect(call.args).not.toContain("PATH=/fixture/bin")
      }
      expect(shell.lines()).not.toContain(expect.stringContaining("default-web-browser"))
      return chosen
    }
    expect(await query()).toBe("helium")
    expect(await query({ fallback: true })).toBe("helium")
    expect(await query({ https: "microsoft-edge.desktop" })).toBeUndefined()
    expect(await query({ https: "firefox.desktop" })).toBeUndefined()
    expect(await query({ https: "" })).toBeUndefined()
    expect(await query({ https: "vendor-helium.desktop\nmicrosoft-edge.desktop" })).toBeUndefined()
    expect(await query({ https: "unknown.desktop" })).toBeUndefined()
    expect(await query({ headless: true })).toBeUndefined()
  })

  test("limited PATH and standard macOS bundle lookup distinguish Chromium and Gecko", async () => {
    await touch("/fixture/bin/helium")
    await touch("/fixture/bin/librewolf")
    await touch("/Applications/Firefox.app/Contents/MacOS/firefox")
    const shell = fakeShell({ commands: [] })
    const read = (platform: string) =>
      Effect.runPromise(
        discoverBrowsers({ HOME: "/fixture", PATH: "/fixture/bin:relative" }, platform).pipe(
          Effect.provide(shell.layer),
          Effect.provide(filesystem()),
        ),
      )
    expect(await read("linux")).toMatchObject([
      {
        id: "helium",
        source: "path",
        executable: "/fixture/bin/helium",
        browseCompatibility: "supported",
      },
      { id: "librewolf", source: "path", family: "gecko", browseCompatibility: "unsupported" },
    ])
    expect(await read("darwin")).toMatchObject([
      { id: "helium", source: "path", browseCompatibility: "supported" },
      { id: "firefox", source: "known-path", family: "gecko", browseCompatibility: "unsupported" },
      { id: "librewolf", source: "path", family: "gecko", browseCompatibility: "unsupported" },
    ])
    expect(shell.calls).toEqual([])
  })

  test("macOS recognizes a vendor Chromium bundle but selects the verified LaunchServices default only when supported", async () => {
    directories.set("/Applications", [
      "Aurora Browser.app",
      "Google Chrome.app",
      "Desktop Client.app",
    ])
    directories.set("/Applications/Aurora Browser.app/Contents/Frameworks", [
      "Aurora Browser Framework.framework",
    ])
    directories.set("/Applications/Desktop Client.app/Contents/Frameworks", [
      "Electron Framework.framework",
    ])
    await touch("/Applications/Aurora Browser.app/Contents/MacOS/Aurora Browser")
    await touch(
      "/Applications/Aurora Browser.app/Contents/Frameworks/Aurora Browser Framework.framework/Versions/Current/Helpers/chrome_crashpad_handler",
    )
    await touch("/Applications/Desktop Client.app/Contents/MacOS/Desktop Client")
    await touch(
      "/Applications/Desktop Client.app/Contents/Frameworks/Electron Framework.framework/Versions/Current/Helpers/chrome_crashpad_handler",
    )
    await touch("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    await touch("/usr/bin/osascript")
    const env = { HOME: "/fixture" }
    const shell = fakeShell({ commands: [] })
    const found = await Effect.runPromise(
      discoverBrowsers(env, "darwin").pipe(
        Effect.provide(shell.layer),
        Effect.provide(filesystem()),
      ),
    )
    expect(found).toMatchObject([
      { id: "chrome", family: "chromium", browseCompatibility: "supported" },
      { id: "app-aurora-browser", family: "chromium", browseCompatibility: "unverified" },
    ])
    expect(shell.calls).toEqual([])
    const query = async (name: string, httpsName = name, httpsId = httpsName) => {
      const handler = (bundle: string, identity: string) => ({
        path: `/Applications/${bundle}.app`,
        id: `test.${identity.replaceAll(" ", "-").toLowerCase()}`,
      })
      const shell = fakeShell({
        commands: [],
        respond: () => ({
          stdout: JSON.stringify({ http: handler(name, name), https: handler(httpsName, httpsId) }),
        }),
      })
      const selected = await Effect.runPromise(
        systemDefaultBrowser(env, "/fixture", found, "darwin").pipe(
          Effect.provide(shell.layer),
          Effect.provide(filesystem()),
        ),
      )
      expect(shell.calls).toHaveLength(1)
      expect(shell.calls[0]).toMatchObject({
        command: "/usr/bin/osascript",
        args: ["-l", "JavaScript", "-e", expect.stringContaining("URLForApplicationToOpenURL")],
      })
      return selected
    }
    expect(await query("Google Chrome")).toBe("chrome")
    expect(await query("Aurora Browser")).toBe("app-aurora-browser")
    expect(await query("Aurora Browser", "Google Chrome")).toBeUndefined()
    expect(await query("Aurora Browser", "Desktop Client", "Aurora Browser")).toBeUndefined()
    expect(await query("Safari")).toBeUndefined()
  })

  test("portable manual choice checks one absolute executable and cannot claim Browse support", async () => {
    const portable = "/opt/portable-helium/browser"
    const helium = "/usr/bin/helium"
    await touch(portable)
    await touch(helium)
    const env = { HOME: "/fixture", PATH: "/usr/bin" }
    const check = (path: string) =>
      Effect.runPromise(
        checkBrowserExecutable(env, path, "linux").pipe(Effect.provide(filesystem())),
      )
    expect(await check(portable)).toMatchObject({
      id: "manual",
      source: "manual",
      family: "unknown",
      executable: portable,
      browseCompatibility: "unverified",
    })
    expect([...new Set(reads)]).toEqual([portable])
    expect(await check(helium)).toMatchObject({
      id: "helium",
      source: "manual",
      browseCompatibility: "supported",
    })
    for (const file of ["relative", "./browser", "/not-installed"])
      expect(await check(file)).toBeUndefined()
  })
})

test.skipIf(
  process.platform !== "linux" ||
    Bun.which("xdg-settings") === null ||
    Bun.which("xdg-mime") === null,
)(
  "native XDG prefers Omarchy's Helium handlers to the BROWSER wrapper without launch",
  async () => {
    const data = join(home, "data")
    const config = join(home, "config")
    const exe = join(home, "helium")
    const marker = join(home, "launched")
    const env = {
      HOME: home,
      PATH: `${home}:/usr/bin:/bin`,
      BROWSER: "omarchy-launch-browser",
      DISPLAY: ":91",
      XDG_CURRENT_DESKTOP: "X-Generic",
      XDG_CONFIG_HOME: config,
      XDG_CONFIG_DIRS: config,
      XDG_DATA_HOME: data,
      XDG_DATA_DIRS: data,
    }
    await mkdir(config)
    await mkdir(join(data, "applications"), { recursive: true })
    await writeFile(exe, `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o700 })
    await writeFile(join(home, env.BROWSER), `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o700 })
    await writeFile(
      join(data, "applications", "helium.desktop"),
      `[Desktop Entry]\nType=Application\nName=Helium\nExec="${exe}" %U\nMimeType=x-scheme-handler/http;x-scheme-handler/https;\n`,
    )
    await writeFile(
      join(config, "mimeapps.list"),
      "[Default Applications]\nx-scheme-handler/http=helium.desktop;\nx-scheme-handler/https=helium.desktop;\n",
    )
    expect(
      await Effect.runPromise(
        systemDefaultBrowser(
          env,
          home,
          [
            {
              id: "helium",
              name: "Helium",
              family: "chromium",
              browseCompatibility: "supported",
              source: "known-path",
              executable: exe,
            },
          ],
          "linux",
        ).pipe(Effect.provide(Shell.live(env))),
      ),
    ).toBe("helium")
    expect(await Bun.file(marker).exists()).toBe(false)
  },
)
