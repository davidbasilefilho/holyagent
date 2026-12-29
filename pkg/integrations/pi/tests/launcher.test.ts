import { describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { NATIVE, nativeApproval, programFile } from "../../../runtime/src/native/aot.ts"
import { PROCESS_TIMEOUT_MS } from "../../../runtime/tests/fixtures.ts"
import packageJson from "../package.json" with { type: "json" }
import { DIST_DIRECTORY, REPOSITORY } from "../src/files.ts"
import { manifest } from "../src/generate.ts"
import { NODE_FLOOR, nodeSupported } from "../src/launcher.js"
import { PLUGIN_DATA } from "../src/program.ts"
import { removeTemporary } from "./temp-folder.ts"

const scripts = join(REPOSITORY, DIST_DIRECTORY, "scripts")

/**
 * Runs a launcher under Node with no Bun on `PATH` and an empty `BUN_INSTALL`, so neither the
 * lookup by name nor the install-folder fallback finds Bun and the launcher falls back to Node.
 */
const withoutBun = async (launcher: string) => {
  const node = Bun.which("node", { PATH: process.env.PATH ?? "" })
  if (node === null) return undefined
  const empty = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
  try {
    const child = Bun.spawn([node, join(scripts, launcher), "--version"], {
      env: { PATH: empty, BUN_INSTALL: empty },
      stdout: "pipe",
      stderr: "pipe",
    })
    return {
      stdout: await new Response(child.stdout).text(),
      stderr: await new Response(child.stderr).text(),
      code: await child.exited,
    }
  } finally {
    await removeTemporary(empty)
  }
}

describe("the package launchers without a Bun runtime", () => {
  test(
    "the agent CLI runs its bundle on Node and answers as it does on Bun",
    async () => {
      const run = await withoutBun("holyagent-cli-bin.js")
      if (run === undefined) return
      expect(run).toEqual({ stdout: `version: ${packageJson.version}\n`, stderr: "", code: 0 })
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "the public CLI runs its bundle on Node and answers as it does on Bun",
    async () => {
      const run = await withoutBun("holyagent-public-bin.js")
      if (run === undefined) return
      expect(run).toEqual({ stdout: `${packageJson.version}\n`, stderr: "", code: 0 })
    },
    PROCESS_TIMEOUT_MS,
  )
})

describe("the program in Blood of the build", () => {
  test(
    "answers `setup claude` once it is ready, and gets the bundle for the rest",
    async () => {
      const found = Bun.which("node")
      if (found === null) return
      // The shim of a version manager needs the home folder that this test replaces.
      const node = Bun.spawnSync([found, "-p", "process.execPath"]).stdout.toString().trim()
      const root = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
      const stub = async (path: string, text: string) => {
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, `#!/bin/sh\n${text}\n`)
        await chmod(path, 0o755)
      }
      const run = async (words: ReadonlyArray<string>, env: Record<string, string> = {}) => {
        const child = Bun.spawn([node, join(scripts, "holyagent-public-bin.js"), ...words], {
          env: { HOME: root, PATH: join(root, "bin"), ...env },
          stdout: "pipe",
          stderr: "pipe",
        })
        return (await new Response(child.stdout).text()).trim()
      }
      try {
        const bundled = await readFile(join(scripts, "holyagent.js"), "utf8")
        const text = await readFile(join(scripts, "launcher.js"), "utf8")
        const own = /aot\/(.+)\.\{system\}/.exec(text)?.[1] ?? ""
        expect(bundled).toContain(own)
        expect(own).not.toBe("")
        await stub(join(root, "bin/bun"), "echo bun")
        const program = programFile(join(root, ".claude", PLUGIN_DATA, "aot"), own, NATIVE)
        await stub(program, 'echo "$@"')
        expect(await run(["setup", "claude"])).toBe("bun")
        await writeFile(nativeApproval(program), "")
        expect(await run(["setup", "claude", "--undo"])).toBe(
          `public ${join(root, "bin/bun")} --no-env-file --no-install --config=${join(scripts, "empty-bunfig.toml")} ${join(scripts, "holyagent-public.js")} -- setup claude --undo`,
        )
        expect(await run(["setup", "claude"], { HOLYAGENT_AOT: " Off " })).toBe("bun")
        expect(await run(["setup", "pi"])).toBe("bun")
        expect(await run(["doctor"])).toBe("bun")
      } finally {
        await removeTemporary(root)
      }
    },
    PROCESS_TIMEOUT_MS,
  )
})

const sources = join(import.meta.dir, "..", "src")

/** Runs a launcher from the source folder under Node, with `PATH` and `BUN_INSTALL` as given. */
const fromSource = async (
  bin: string,
  env: Record<string, string>,
  preload?: string,
): Promise<{ stdout: string; stderr: string; code: number } | undefined> => {
  const node = Bun.which("node", { PATH: process.env.PATH ?? "" })
  if (node === null) return undefined
  const child = Bun.spawn(
    [
      node,
      ...(preload === undefined ? [] : ["--import", preload]),
      join(sources, bin),
      "--version",
    ],
    {
      env: env,
      stdout: "pipe",
      stderr: "pipe",
    },
  )
  return {
    stdout: await new Response(child.stdout).text(),
    stderr: await new Response(child.stderr).text(),
    code: await child.exited,
  }
}

describe("the launcher's choice of runtime", () => {
  test(
    "a Bun that is not on PATH is found in BUN_INSTALL/bin before the launcher falls back to Node",
    async () => {
      const root = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
      try {
        await mkdir(join(root, "install", "bin"), { recursive: true })
        await mkdir(join(root, "empty"))
        const fake = join(root, "install", "bin", "bun")
        await writeFile(fake, '#!/bin/sh\necho "fake-bun $1"\n')
        await chmod(fake, 0o755)
        const run = await fromSource("public-bin.js", {
          PATH: join(root, "empty"),
          BUN_INSTALL: join(root, "install"),
        })
        if (run === undefined) return
        expect(run).toEqual({ stdout: "fake-bun --no-env-file\n", stderr: "", code: 0 })
      } finally {
        await removeTemporary(root)
      }
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "the commands run where mise refuses to start its shims",
    async () => {
      const found = Bun.which("node")
      if (found === null) return
      const node = Bun.spawnSync([found, "-p", "process.execPath"]).stdout.toString().trim()
      const root = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
      try {
        const mise = join(root, "mise")
        await writeFile(
          mise,
          `#!/bin/sh\ncase "$*" in "-C / which node") echo '${node}' ;; "-C / which bun") echo '${process.execPath}' ;; *) exit 1 ;; esac\n`,
        )
        await chmod(mise, 0o755)
        await mkdir(join(root, "shims"))
        for (const name of ["node", "bun"]) await symlink(mise, join(root, "shims", name))
        const { stdout } = Bun.spawnSync([join(scripts, "holyagent-public-bin.js"), "--version"], {
          env: { PATH: `${join(root, "shims")}:/usr/bin:/bin`, BUN_INSTALL: root },
        })
        expect(stdout.toString()).toBe(`${packageJson.version}\n`)
      } finally {
        await removeTemporary(root)
      }
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a signal that ends the launcher ends the bundle it started",
    async () => {
      const node = Bun.which("node", { PATH: process.env.PATH ?? "" })
      if (node === null) return
      const root = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
      try {
        const fake = join(root, "bun")
        await writeFile(
          fake,
          `#!/bin/sh\ntrap 'echo stopped; exit 7' TERM\necho ready\nwhile :; do /bin/sleep 0.05; done\n`,
        )
        await chmod(fake, 0o755)
        const child = Bun.spawn([node, join(sources, "public-bin.js")], {
          env: { PATH: root },
          stdout: "pipe",
        })
        let output = ""
        // The output ends only when the bundle does, because it holds the same pipe.
        for await (const chunk of child.stdout.pipeThrough(new TextDecoderStream())) {
          output += chunk
          if (output === "ready\n") child.kill("SIGTERM")
        }
        expect({ output, code: await child.exited }).toEqual({
          output: "ready\nstopped\n",
          code: 7,
        })
      } finally {
        await removeTemporary(root)
      }
    },
    PROCESS_TIMEOUT_MS,
  )

  test("the Node floor is the one the package declares in engines, and a version is judged against it", () => {
    const engines = (JSON.parse(manifest().content) as { engines: { node: string } }).engines
    expect(engines.node).toBe(`>=${NODE_FLOOR.join(".")}.0`)
    expect(NODE_FLOOR).toEqual([22, 13])
    for (const version of ["22.13.0", "22.23.5", "23.0.0", "24.2.1", "100.0.0"])
      expect(nodeSupported(version)).toBe(true)
    for (const version of ["22.12.9", "22.5.0", "20.19.0", "18.20.4", "0.0.0"])
      expect(nodeSupported(version)).toBe(false)
  })

  test(
    "a Node below the floor with no Bun is refused with a readable message, on both surfaces, before the bundle runs",
    async () => {
      const root = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
      try {
        const preload = join(root, "old-node.mjs")
        await writeFile(
          preload,
          'Object.defineProperty(process.versions, "node", { value: "20.19.0" })\n',
        )
        const env = { PATH: root, BUN_INSTALL: root }
        const agent = await fromSource("agent-bin.js", env, preload)
        if (agent === undefined) return
        expect(agent.code).toBe(4)
        expect(agent.stdout).toContain("tag: RuntimeUnavailable")
        expect(agent.stdout).toContain("needs Node 22.13 or later, and this is Node 20.19.0")
        const human = await fromSource("public-bin.js", env, preload)
        expect(human?.code).toBe(4)
        expect(human?.stderr).toContain("needs Node 22.13 or later, and this is Node 20.19.0")
        expect(human?.stderr).toContain("Install Bun (https://bun.sh) or a newer Node")
      } finally {
        await removeTemporary(root)
      }
    },
    PROCESS_TIMEOUT_MS,
  )
})
