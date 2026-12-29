import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, rm, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, parse } from "node:path"

import { Effect } from "effect"

import { hostSearchFolders, scanHostPrograms } from "../../src/pi/bash/hosts.ts"
import { programKind, trampoline } from "../../src/pi/bash/programs.ts"
import type { ShellFrame } from "../../src/pi/bash/protocol.ts"
import { planCommands, runShell, SHELL_PATH } from "../../src/pi/bash/shell.ts"
import { PROCESS_TIMEOUT_MS } from "../fixtures.ts"

// A host program that exists on every system the tests run on: the Bun that runs them.
const HOST_DIR = dirname(process.execPath)
const HOST = parse(process.execPath).name

let work: string

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), "holyagent-bash-"))
})

afterAll(async () => {
  await rm(work, { recursive: true, force: true })
})

interface Outcome {
  readonly output: Buffer
  readonly text: string
  readonly exitCode: number
  readonly cwd: string
  readonly changes: { readonly set: Record<string, string>; readonly unset: ReadonlyArray<string> }
  readonly frames: ReadonlyArray<ShellFrame>
}

/** Runs one command in the shell, in this process, and gathers what it wrote. */
const shell = async (
  command: string,
  options: { cwd?: string; path?: string; env?: Record<string, string> } = {},
): Promise<Outcome> => {
  const frames: Array<ShellFrame> = []
  await Effect.runPromise(
    runShell(
      {
        command,
        cwd: options.cwd ?? work,
        env: { PATH: options.path ?? HOST_DIR, HOME: work, ...options.env },
      },
      { emit: (frame) => void frames.push(frame) },
    ),
  )
  const output = Buffer.concat(
    frames.flatMap((frame) => (frame.type === "data" ? [Buffer.from(frame.data, "base64")] : [])),
  )
  const end = frames.find((frame) => frame.type === "end")
  if (end === undefined || end.type !== "end") throw new Error("the run wrote no end frame")
  return {
    output,
    text: output.toString("utf8"),
    exitCode: end.exitCode,
    cwd: end.cwd,
    changes: end.changes,
    frames,
  }
}

describe("which command runs: just-bash's built-in, or the host's program", () => {
  const hosts = new Map([
    ["git", "/h/git"],
    ["rg", "/h/rg"],
    ["cat", "/h/cat"],
    ["node", "/h/node"],
    ["sqlite3", "/h/sqlite3"],
  ])
  const builtins = ["rg", "cat", "grep", "node", "js-exec", "sqlite3"]

  test("node, which only prints a refusal, and sqlite3, which cannot run in the bundle, give way to the host", () => {
    const plan = planCommands(hosts, builtins)
    expect(plan.passthrough.get("node")).toBe("/h/node")
    expect(plan.passthrough.get("sqlite3")).toBe("/h/sqlite3")
    expect(plan.builtins.has("node")).toBe(false)
    const without = planCommands(new Map(), builtins)
    expect(without.builtins.has("node")).toBe(true)
    expect(without.builtins.has("sqlite3")).toBe(false)
  })
})

describe("where host programs are looked for", () => {
  test("the call's PATH first, then the places a launcher's PATH may leave out, each once", () => {
    const folders = hostSearchFolders({
      PATH: ["/a", "/usr/local/bin", "relative", "", "/b"].join(":"),
      HOME: "/home/me",
    })
    expect(folders.slice(0, 3)).toEqual(["/a", "/usr/local/bin", "/b"])
    expect(folders).toContain("/home/me/.bun/bin")
    expect(folders).toContain("/home/me/.local/bin")
    expect(folders).toContain("/home/me/.local/share/mise/shims")
    expect(folders).toContain("/opt/homebrew/bin")
    expect(folders.filter((folder) => folder === "/usr/local/bin")).toHaveLength(1)
    expect(folders).not.toContain("relative")
  })

  test("the extra folders are rooted too: a relative HOME or BUN_INSTALL names no folder", () => {
    const folders = hostSearchFolders({
      PATH: "/a",
      HOME: "home",
      BUN_INSTALL: ".",
      MISE_DATA_DIR: "mise",
    })
    expect(folders.filter((folder) => !folder.startsWith("/"))).toEqual([])
    expect(folders).not.toContain("bin")
    expect(folders).toContain("/usr/local/bin")
  })

  test("finds executable files, skips the others, and the first folder keeps a name", async () => {
    const first = join(work, "scan-first")
    const second = join(work, "scan-second")
    await mkdir(first, { recursive: true })
    await mkdir(second, { recursive: true })
    for (const [folder, name, mode] of [
      [first, "tool", 0o755],
      [first, "plain", 0o644],
      [second, "tool", 0o755],
      [second, "other", 0o755],
    ] as const) {
      await writeFile(join(folder, name), "#!/bin/sh\n")
      await chmod(join(folder, name), mode)
    }
    const found = await Effect.runPromise(scanHostPrograms([first, second, join(work, "no")]))
    expect(found.get("tool")).toBe(join(first, "tool"))
    expect(found.get("other")).toBe(join(second, "other"))
    expect(found.has("plain")).toBe(false)
  })
})

describe("the shell runs commands", () => {
  test(
    "a command just-bash lacks runs the host's program, with its exit code and output",
    async () => {
      const version = await shell(`${HOST} --version`)
      expect(version.text.trim()).toBe(Bun.version)
      expect(version.exitCode).toBe(0)
      const failing = await shell(`${HOST} -e "process.exit(7)"`)
      expect(failing.exitCode).toBe(7)
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a host program sits in a pipeline with the built-ins, in both directions",
    async () => {
      const out = await shell(`${HOST} --version | tr -d '\\n' | wc -c`)
      expect(out.text.trim()).toBe(String(Bun.version.length))
      const input = await shell(
        `echo piped | ${HOST} -e "console.log((await Bun.stdin.text()).trim().toUpperCase())"`,
      )
      expect(input.text.trim()).toBe("PIPED")
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "the host program gets the real PATH, and the shell's own PATH is its two folders and then the call's",
    async () => {
      const seen = await shell(`${HOST} -e "console.log(process.env.PATH)"`)
      expect(seen.text.split(delimiter)).toContain(HOST_DIR)
      expect(seen.text.trim().startsWith(SHELL_PATH)).toBe(false)
      expect((await shell("echo $PATH")).text.trim()).toBe(`${SHELL_PATH}:${HOST_DIR}`)
      // The call's env is only PATH and HOME, so the one host program certain to be found is the
      // Bun that runs the tests, which sits in the call's PATH.
      expect((await shell(`which ${HOST.toLowerCase()} cat`)).text).toBe(
        `/usr/bin/${HOST.toLowerCase()}\n/usr/bin/cat\n`,
      )
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "binary output of a host program reaches Pi byte for byte",
    async () => {
      const out = await shell(
        `${HOST} -e "process.stdout.write(Buffer.from([0, 255, 128, 10, 13]))"`,
      )
      expect([...out.output]).toEqual([0, 255, 128, 10, 13])
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a program the built-ins shadow is the shell's own, and host-<name> runs the machine's",
    async () => {
      const bin = join(work, "shadow-bin")
      await mkdir(bin, { recursive: true })
      for (const [name, text] of [
        ["cat", "HOST-CAT"],
        ["node", "HOST-NODE"],
      ] as const) {
        await writeFile(join(bin, name), `#!/bin/sh\necho ${text}\n`)
        await chmod(join(bin, name), 0o755)
      }
      const path = [bin, HOST_DIR].join(delimiter)
      expect((await shell("echo shell | cat", { path })).text).toBe("shell\n")
      expect((await shell("host-cat", { path })).text).toBe("HOST-CAT\n")
      // `node` is not implemented by just-bash, so the machine's program runs.
      expect((await shell("node", { path })).text).toBe("HOST-NODE\n")
    },
    PROCESS_TIMEOUT_MS,
  )

  test("a program found through a symlink in PATH runs", async () => {
    const bin = join(work, "link-bin")
    await mkdir(bin, { recursive: true })
    await symlink(process.execPath, join(bin, "linked-bun"))
    const out = await shell("linked-bun --version", { path: bin })
    expect(out.text.trim()).toBe(Bun.version)
  })

  test("js-exec runs TypeScript: inline, on standard input and from a .ts file", async () => {
    expect((await shell("js-exec -c 'const n: number = 2; console.log(n * 21)'")).text).toBe("42\n")
    expect((await shell("echo 'enum E { A, B }; console.log(E.B as number)' | js-exec")).text).toBe(
      "1\n",
    )
    await writeFile(join(work, "typed.ts"), "const who: string = 'ts'\nconsole.log(who)\n")
    expect((await shell("js-exec typed.ts")).text).toBe("ts\n")
  })

  test("a file of the host is the same file in the shell, read and written", async () => {
    await writeFile(join(work, "in.txt"), "line\n")
    const out = await shell("cat in.txt > out.txt && echo more >> out.txt && cat out.txt")
    expect(out.text).toBe("line\nmore\n")
    expect(await Bun.file(join(work, "out.txt")).text()).toBe("line\nmore\n")
  })

  test("the folder and the exported variables a call leaves are reported, also after a failure", async () => {
    await mkdir(join(work, "sub"), { recursive: true })
    const out = await shell("cd sub && export KEPT=1 && false")
    expect(out.exitCode).toBe(1)
    expect(out.cwd).toBe(join(work, "sub"))
    expect(out.changes.set).toEqual({ KEPT: "1" })
    const removed = await shell("unset REMOVED", { env: { REMOVED: "x" } })
    expect(removed.changes.unset).toEqual(["REMOVED"])
  })
})

describe("what the shell can read as a script and what only the machine can run", () => {
  test("a shell script is the shell's, a binary and a script for another interpreter are the machine's", async () => {
    const files: ReadonlyArray<
      readonly [string, Uint8Array | string, number, "native" | "script" | undefined]
    > = [
      ["kind-sh", "#!/bin/sh\necho hi\n", 0o755, "script"],
      ["kind-bash", "#!/usr/bin/env bash\necho hi\n", 0o755, "script"],
      ["kind-env-split", "#!/usr/bin/env -S bash -e\necho hi\n", 0o755, "script"],
      ["kind-flag", "#! /bin/sh -e\necho hi\n", 0o755, "script"],
      ["kind-bare", "echo hi\n", 0o755, "script"],
      ["kind-node", "#!/usr/bin/env node\nconsole.log(1)\n", 0o755, "native"],
      ["kind-zsh", "#!/bin/zsh\necho hi\n", 0o755, "native"],
      ["kind-elf", Uint8Array.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]), 0o755, "native"],
      ["kind-plain", "#!/usr/bin/env node\n", 0o644, undefined],
    ]
    for (const [name, content, mode, kind] of files) {
      await writeFile(join(work, name), content)
      await chmod(join(work, name), mode)
      expect(programKind(join(work, name))).toBe(kind)
    }
    expect(programKind(join(work, "kind-missing"))).toBeUndefined()
    expect(programKind(work)).toBeUndefined()
  })
})

describe("the file system that points a program given by path at the machine", () => {
  test("a path with a quote in it is quoted for the script", () => {
    expect(trampoline("/a/it's")).toContain(`'/a/it'\\''s'`)
  })
})

describe("the shell runs a program given by path on the machine", () => {
  // A program the machine's Bun runs: its #! line names Bun by its full path, as the kernel needs.
  const program = async (path: string, code: string) => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `#!${process.execPath}\n${code}\n`)
    await chmod(path, 0o755)
  }
  const ARGS = "console.log('prog:' + process.argv.slice(2).join(','))"

  test(
    "a relative path, an absolute path and a symlink in a .bin folder, with arguments and the exit code",
    async () => {
      await program(join(work, "path-prog"), `${ARGS}; process.exit(4)`)
      const relative = await shell("./path-prog a 'b c'")
      expect(relative.text).toBe("prog:a,b c\n")
      expect(relative.exitCode).toBe(4)
      expect((await shell(`${join(work, "path-prog")} x`)).text).toBe("prog:x\n")

      await program(join(work, "path-lib", "tsc.js"), ARGS)
      await mkdir(join(work, "path-modules", ".bin"), { recursive: true })
      await symlink("../../path-lib/tsc.js", join(work, "path-modules", ".bin", "tsc"))
      const linked = await shell("path-modules/.bin/tsc --version")
      expect(linked.text).toBe("prog:--version\n")
      expect(linked.exitCode).toBe(0)
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a binary runs, standard input reaches the program, and it sits in a pipeline",
    async () => {
      await symlink(process.execPath, join(work, "path-native")).catch(() => undefined)
      expect((await shell("./path-native --version")).text.trim()).toBe(Bun.version)
      await program(
        join(work, "path-upper"),
        "console.log((await Bun.stdin.text()).trim().toUpperCase())",
      )
      expect((await shell("echo piped | ./path-upper | tr a-z A-Z")).text).toBe("PIPED\n")
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a shell script given by path still runs in the shell, and reading a program shows its text",
    async () => {
      await writeFile(join(work, "path-script"), '#!/bin/sh\necho "script:$1"\n')
      await chmod(join(work, "path-script"), 0o755)
      expect((await shell("./path-script z")).text).toBe("script:z\n")
      await program(join(work, "path-readable"), ARGS)
      const read = await shell("head -1 ./path-readable; grep -c prog: ./path-readable")
      expect(read.text).toBe(`#!${process.execPath}\n1\n`)
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a binary given by path reads as its bytes, also after a file test, and still runs on the machine",
    async () => {
      const path = join(work, "path-bytes")
      await program(path, "console.log('ran')")
      const bytes = await Bun.file(path).text()
      for (const command of [
        "cat ./path-bytes",
        "[ -x ./path-bytes ] && cat ./path-bytes",
        "[ -e ./path-bytes ] && [ -x ./path-bytes ] && cat ./path-bytes",
        "[[ -x ./path-bytes ]] && sed -n p ./path-bytes",
      ])
        expect(await shell(command)).toMatchObject({ exitCode: 0, text: bytes })
      expect((await shell("test -x ./path-bytes && grep -c ran ./path-bytes")).text).toBe("1\n")
      const diff = await shell("[ -x ./path-bytes ] && diff ./path-bytes ./path-bytes")
      expect(diff).toMatchObject({ exitCode: 0, text: "" })
      expect(
        (await shell("cat ./path-bytes >/dev/null; [ -x ./path-bytes ] && ./path-bytes")).text,
      ).toBe("ran\n")
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "a folder added to PATH in the call is searched, and the program gets it in its PATH",
    async () => {
      const bin = join(work, "path-added")
      await program(
        join(bin, "added-tool"),
        "console.log(process.env.PATH.split(':')[0] + ' ' + process.argv.slice(2))",
      )
      const out = await shell(`export PATH=${bin}:$PATH; added-tool q; echo $PATH`)
      expect(out.text.split("\n")[0]).toBe(`${bin} q`)
      expect(out.text.split("\n")[1]?.startsWith(`${bin}:${SHELL_PATH}`)).toBe(true)
      // Reported as the machine's PATH, without the shell's own folders, so the next call can use it.
      expect(out.changes.set["PATH"]).toBe(`${bin}${delimiter}${HOST_DIR}`)
      const next = await shell("added-tool again", { path: out.changes.set["PATH"] ?? "" })
      expect(next.text).toBe(`${bin} again\n`)
      expect((await shell("added-tool nope")).exitCode).toBe(127)
    },
    PROCESS_TIMEOUT_MS,
  )
})

describe("exit keeps the state the run had", () => {
  test("the folder, the variables and the exit code", async () => {
    await mkdir(join(work, "exit-sub"), { recursive: true })
    const out = await shell("cd exit-sub; export B=2; unset A; exit 3", { env: { A: "1" } })
    expect(out.exitCode).toBe(3)
    expect(out.cwd).toBe(join(work, "exit-sub"))
    expect(out.changes).toEqual({ set: { B: "2" }, unset: ["A"] })
  })

  test("a bare exit keeps the status of the last command, also from a function and a condition", async () => {
    await mkdir(join(work, "exit-fn"), { recursive: true })
    expect((await shell("false; exit")).exitCode).toBe(1)
    const inFunction = await shell("f() { cd exit-fn; X=1; exit 6; }; f; echo not reached")
    expect(inFunction).toMatchObject({ exitCode: 6, text: "" })
    expect(inFunction.cwd).toBe(join(work, "exit-fn"))
    expect(inFunction.changes.set).toEqual({ X: "1" })
    const guarded = await shell("cd exit-fn && true || exit 9; test -d nope && exit 8; Y=2")
    expect(guarded.exitCode).toBe(0)
    expect(guarded.changes.set).toEqual({ Y: "2" })
    expect((await shell("true && cd exit-fn && exit")).cwd).toBe(join(work, "exit-fn"))
  })

  test("an exit in a subshell or a command substitution leaves the state of the shell around it alone", async () => {
    // The script ends by `set -e`, not by an `exit` of its own, so only what the shell had counts.
    const sub = await shell("export A=1; set -e; (cd /usr; export B=2; exit 3); echo not reached")
    expect(sub).toMatchObject({ exitCode: 3, text: "", cwd: work })
    expect(sub.changes).toEqual({ set: { A: "1" }, unset: [] })
    const substitution = await shell(
      "set -e; export A=1; V=$(export B=2; exit 4); echo not reached",
    )
    expect(substitution.exitCode).toBe(4)
    expect(substitution.changes.set).not.toHaveProperty("B")
    expect(substitution.changes.set).toMatchObject({ A: "1" })
    // A subshell's exit does not stop the exit of the shell itself from recording its state.
    const both = await shell("export A=1; (export B=2; exit 3); export C=3; exit 4")
    expect(both.exitCode).toBe(4)
    expect(both.changes.set).toEqual({ A: "1", C: "3" })
  })

  test("the local variables of the function that calls exit are not session state", async () => {
    const out = await shell("f() { local L=1 M; G=2; exit 3; }; f", { env: { M: "keep" } })
    expect(out.exitCode).toBe(3)
    expect(out.changes).toEqual({ set: { G: "2" }, unset: [] })
    const nested = await shell(
      "f() { local L=1; g() { local K=2; exit 4; }; g; }; f; echo not reached",
    )
    expect(nested.changes).toEqual({ set: {}, unset: [] })
  })
})

describe("redirects to /dev/null", () => {
  // What only just-bash's own commands do, so it holds on every system.
  test("discard what a builtin writes, and /dev/null reads as empty", async () => {
    expect(await shell("echo hidden >/dev/null; echo shown")).toMatchObject({
      exitCode: 0,
      text: "shown\n",
    })
    expect((await shell("echo hidden > /dev/null; echo more >> /dev/null; echo shown")).text).toBe(
      "shown\n",
    )
    expect((await shell("ls /nope-missing 2>/dev/null; echo rc=$?")).text).toBe("rc=2\n")
    expect((await shell("{ echo out; echo err >&2; } &>/dev/null; echo shown")).text).toBe(
      "shown\n",
    )
    expect((await shell("{ echo out; echo err >&2; } >/dev/null 2>&1; echo shown")).text).toBe(
      "shown\n",
    )
    expect(
      (await shell('cat </dev/null; echo -n "[$(cat /dev/null)]"; wc -c </dev/null')).text,
    ).toMatch(/^\[\]\s*0\n?$/)
    expect((await shell("echo a >/dev/null; cat /dev/null | wc -c")).text.trim()).toBe("0")
  })

  test(
    "discard what a host program writes",
    async () => {
      const noisy = `${HOST} -e "console.log('out'); console.error('err')"`
      expect((await shell(`${noisy} >/dev/null`)).text).toBe("err\n")
      expect((await shell(`${noisy} 2>/dev/null`)).text).toBe("out\n")
      expect((await shell(`${noisy} &>/dev/null; echo done`)).text).toBe("done\n")
      expect((await shell(`${noisy} >/dev/null 2>&1; echo done`)).text).toBe("done\n")
    },
    PROCESS_TIMEOUT_MS,
  )

  test("rm, mv, mkdir, ln and the other calls that would change the device are refused, copies to it vanish, and chmod does nothing", async () => {
    await writeFile(join(work, "null-source"), "kept\n")
    for (const command of [
      "rm /dev/null",
      "mv /dev/null null-moved",
      "mv null-source /dev/null",
      "mv -f null-source /dev/null",
      "mkdir /dev/null",
      "mkdir -p /dev/null",
      "ln /dev/null null-hard",
      "ln -s /dev/null null-soft",
      "ln -sf null-source /dev/null",
      "readlink /dev/null",
    ]) {
      const out = await shell(`${command} 2>/dev/null; echo rc=$?`)
      expect(`${command}: ${out.text.trim()}`).toMatch(/: rc=[1-9]\d*$/)
    }
    // `rm -f` hides the refusal, as it hides any other failure, and the device is still there.
    expect(
      (await shell("rm -f /dev/null; rm -rf /dev/null; test -e /dev/null && echo there")).text,
    ).toBe("there\n")
    // The source of a refused move or link is still there, and nothing was made.
    expect(
      (await shell("cat null-source; ls null-moved null-hard null-soft 2>&1 | wc -l")).text,
    ).toMatch(/^kept\n\s*3\n?$/)
    expect(
      (await shell("cp null-source /dev/null; echo rc=$?; cat /dev/null | wc -c")).text,
    ).toMatch(/^rc=0\n\s*0\n?$/)
    expect(
      (await shell("chmod 000 /dev/null; echo rc=$?; echo ok >/dev/null; echo still")).text,
    ).toBe("rc=0\nstill\n")
    expect(
      (await shell("cp /dev/null null-empty; wc -c < null-empty; ls -l /dev/null | wc -l")).text,
    ).toMatch(/^\s*0\n\s*1\n?$/)
    expect((await shell("cd /dev; rm null; echo rc=$?")).text).toMatch(/^rc=[1-9]/)
    // The disk's device is what it was.
    const device = await stat("/dev/null")
    expect(device.isCharacterDevice()).toBe(true)
    expect(device.mode & 0o666).toBe(0o666)
  })
})

describe("a host program's output keeps its order in a run that is not streamed", () => {
  test(
    "standard output and standard error come back as they were written, also with 2>&1 in a pipe",
    async () => {
      await writeFile(
        join(work, "order.ts"),
        [
          "process.stdout.write('a\\n')",
          "await Bun.sleep(120)",
          "process.stderr.write('b\\n')",
          "await Bun.sleep(120)",
          "process.stdout.write('c\\n')",
        ].join("\n"),
      )
      expect((await shell(`${HOST} order.ts; true`)).text).toBe("a\nb\nc\n")
      expect((await shell(`${HOST} order.ts 2>&1 | cat`)).text).toBe("a\nb\nc\n")
      // With anything else in the output the order of just-bash's own result stands.
      expect((await shell(`echo first; ${HOST} order.ts | cat`)).text).toBe("first\na\nc\nb\n")
    },
    PROCESS_TIMEOUT_MS,
  )
})
