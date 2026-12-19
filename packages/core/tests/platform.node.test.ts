// The runtime layer's own tests. They use `node:test`, so `bun test` runs them on Bun and
// `mise run test:node` runs the same file on Node: each function is checked on both paths with one
// expectation, and where the runtimes differ (Bun's scheduler and FFI) the expectation names the
// difference.
import assert from "node:assert/strict"
import { realpathSync } from "node:fs"
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { after, before, describe, test } from "node:test"
import { pathToFileURL } from "node:url"

import {
  bunRuntime,
  cronScheduler,
  crc32,
  fileExists,
  fileSize,
  fileStat,
  globMatch,
  globPaths,
  importBunFfi,
  isBun,
  isSemver,
  parseToml,
  readByteRange,
  readBytes,
  readJson,
  readText,
  readTextPrefix,
  removeFile,
  resolveModule,
  runCommand,
  runtimeName,
  semverOrder,
  sha256Hex,
  spawnProcess,
  spawnProcessSync,
  stripAnsi,
  transpileTypeScript,
  transpilesTypeScriptOnly,
  which,
  writeFileAt,
} from "../src/platform/index.ts"
import { nodeLaunch } from "../src/platform/process.ts"

const bun = isBun()
// A process that is not the superuser, which file permissions bind.
const restricted = process.platform !== "win32" && process.getuid?.() !== 0
const posix = process.platform !== "win32"
let folder = ""

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "holyagent-platform-"))
})

after(async () => {
  await rm(folder, { recursive: true, force: true })
})

describe("the runtime", () => {
  test("is the one running the test", () => {
    assert.equal(runtimeName(), "Bun" in globalThis ? "bun" : "node")
    assert.equal(bun, runtimeName() === "bun")
  })

  test("hands out the Bun global on Bun and nothing on Node", () => {
    assert.equal(bunRuntime(), (globalThis as { readonly Bun?: unknown }).Bun)
    assert.equal(bunRuntime() === undefined, !bun)
  })
})

describe("files", () => {
  test("a write makes the folders above the file and reads back as text, bytes and JSON", async () => {
    const file = join(folder, "a", "b", "data.json")
    assert.equal(await writeFileAt(file, '{"é":1}'), 8)
    assert.equal(await readText(file), '{"é":1}')
    assert.deepEqual([...(await readBytes(file))].slice(0, 2), [0x7b, 0x22])
    assert.deepEqual(await readJson(file), { é: 1 })
    assert.equal(await writeFileAt(file, new Uint8Array([1, 2, 3])), 3)
    assert.deepEqual([...(await readBytes(file))], [1, 2, 3])
  })

  test("a range reads only its bytes, and a prefix past the end reads what there is", async () => {
    const file = join(folder, "range.txt")
    await writeFile(file, "0123456789")
    assert.deepEqual(new TextDecoder().decode(await readByteRange(file, 2, 5)), "234")
    assert.equal(await readTextPrefix(file, 4), "0123")
    assert.equal(await readTextPrefix(file, 100), "0123456789")
  })

  test("a byte order mark is dropped from the text and ignored by the JSON reader", async () => {
    const file = join(folder, "bom.json")
    await writeFile(
      file,
      new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('{"a":1}')]),
    )
    assert.equal(await readText(file), '{"a":1}')
    assert.deepEqual(await readJson(file), { a: 1 })
  })

  test("a range far past the end of a small file reads the file without sizing a buffer for the range", async () => {
    const file = join(folder, "small.txt")
    await writeFile(file, "0123456789")
    const bytes = await readByteRange(file, 4, 2 ** 40)
    assert.equal(new TextDecoder().decode(bytes), "456789")
    assert.equal((await readByteRange(file, 20, 30)).length, 0)
  })

  test("a path below a file fails to write with ENOTDIR on both runtimes", async () => {
    const file = join(folder, "plain-file")
    await writeFile(file, "x")
    for (const below of [join(file, "x"), join(file, "a", "b")])
      await assert.rejects(writeFileAt(below, "y"), (error: unknown) => {
        assert.equal((error as NodeJS.ErrnoException).code, "ENOTDIR")
        return true
      })
  })

  test(
    "a file whose folder cannot be read has size 0",
    { skip: !restricted && "file permissions do not bind this process" },
    async () => {
      const closed = join(folder, "closed")
      await mkdir(closed)
      await writeFile(join(closed, "x"), "12345")
      await chmod(closed, 0o000)
      try {
        assert.equal(fileSize(join(closed, "x")), 0)
      } finally {
        await chmod(closed, 0o700)
      }
    },
  )

  test("a file exists and has a size; a folder and nothing do not exist, nothing has size 0", async () => {
    const file = join(folder, "sized.txt")
    await writeFile(file, "12345")
    assert.equal(await fileExists(file), true)
    assert.equal(await fileExists(new URL(`file://${file.replaceAll("\\", "/")}`)), true)
    assert.equal(await fileExists(folder), false)
    assert.equal(await fileExists(join(folder, "missing")), false)
    assert.equal(fileSize(file), 5)
    assert.equal(fileSize(join(folder, "missing")), 0)
    assert.equal((await fileStat(file)).isFile(), true)
  })

  test("a link to a file exists; a removed file does not, and removing it again fails", async () => {
    const file = join(folder, "removed.txt")
    await writeFile(file, "x")
    if (posix) {
      await symlink(file, join(folder, "link.txt"))
      assert.equal(await fileExists(join(folder, "link.txt")), true)
    }
    await removeFile(file)
    assert.equal(await fileExists(file), false)
    await assert.rejects(removeFile(file))
    await assert.rejects(readText(file), (error: unknown) => {
      assert.equal((error as NodeJS.ErrnoException).code, "ENOENT")
      return true
    })
  })
})

describe("processes", () => {
  const node = process.execPath

  test("a child's piped output, exit code and input bytes come back", async () => {
    const child = spawnProcess({
      cmd: [node, "-e", "process.stdin.pipe(process.stdout); process.exitCode = 3"],
      stdin: new TextEncoder().encode("echoed"),
      stdout: "pipe",
      stderr: "pipe",
    })
    const [code, out, err] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    assert.deepEqual([code, out, err, child.exitCode], [3, "echoed", "", 3])
    assert.ok(child.pid > 0)
  })

  test(
    "a child a signal ends exits 128 plus the signal's number, with no exit code",
    {
      skip: !posix,
    },
    async () => {
      const child = spawnProcess({ cmd: [node, "-e", "setTimeout(() => {}, 60000)"] })
      child.kill("SIGTERM")
      assert.equal(await child.exited, 143)
      assert.equal(child.exitCode, null)
      assert.equal(child.signalCode, "SIGTERM")
    },
  )

  test("a program that cannot start throws at the start, on both runtimes, with the errno as its code", async () => {
    const code = (expected: string) => (error: unknown) => {
      assert.equal((error as NodeJS.ErrnoException).code, expected)
      return true
    }
    assert.throws(() => spawnProcess({ cmd: [join(folder, "no-such-program")] }), code("ENOENT"))
    assert.throws(() => spawnProcess({ cmd: ["no-such-program-holyagent"] }), code("ENOENT"))
    assert.throws(() => spawnProcessSync([join(folder, "no-such-program")]))
    assert.throws(
      () => spawnProcess({ cmd: [node], cwd: join(folder, "no-such-folder") }),
      code("ENOENT"),
    )
    if (posix) {
      const plain = join(folder, "not-executable")
      await writeFile(plain, "#!/bin/sh\n")
      await chmod(plain, 0o644)
      assert.throws(() => spawnProcess({ cmd: [plain] }), code("EACCES"))
    }
  })

  test("a command that is not there resolves with exit 1 and Bun's message; a missing working folder rejects", async () => {
    const env = { PATH: process.env["PATH"] ?? "" }
    for (const program of ["no-such-program-holyagent", join(folder, "no-such-program")])
      assert.deepEqual(await runCommand(program, ["a"], { cwd: folder, env }), {
        exitCode: 1,
        stdout: "",
        stderr: `bun: command not found: ${program}\n`,
      })
    await assert.rejects(runCommand(node, ["-v"], { cwd: join(folder, "no-such-folder"), env }))
  })

  test("a Windows batch file starts through cmd.exe from the system folder, and nothing else changes", () => {
    const env = { SystemRoot: "C:\\Windows" }
    assert.deepEqual(nodeLaunch("win32", "C:\\npm\\bun.cmd", ["--version"], env), {
      program: "C:\\Windows\\System32\\cmd.exe",
      args: ["/d", "/s", "/c", "call", "C:\\npm\\bun.cmd", "--version"],
    })
    assert.deepEqual(nodeLaunch("win32", "C:\\bun\\bun.exe", ["--version"], env), {
      program: "C:\\bun\\bun.exe",
      args: ["--version"],
    })
    assert.deepEqual(nodeLaunch("linux", "/x/run.cmd", ["a"], env), {
      program: "/x/run.cmd",
      args: ["a"],
    })
    // An argument cmd.exe would read as syntax, and a system folder that is not a drive path.
    assert.throws(() => nodeLaunch("win32", "C:\\npm\\bun.cmd", ["a%PATH%"], env), /cannot start/)
    assert.throws(() => nodeLaunch("win32", "C:\\npm\\bun.cmd", [], { SystemRoot: "..\\x" }))
    assert.throws(() => nodeLaunch("win32", "C:\\npm\\bun.cmd", [], {}))
  })

  test("the standard input is read whole", async () => {
    const layer = pathToFileURL(join(import.meta.dirname, "../src/platform/index.ts")).href
    const script = join(folder, "stdin.mjs")
    await writeFile(
      script,
      `import { readStdin } from ${JSON.stringify(layer)}\nprocess.stdout.write(JSON.stringify(await readStdin()))\n`,
    )
    const child = spawnProcess({
      cmd: [node, script],
      stdin: new TextEncoder().encode("héllo\nworld"),
      stdout: "pipe",
      stderr: "pipe",
    })
    const [code, out] = await Promise.all([child.exited, new Response(child.stdout).text()])
    assert.deepEqual([code, JSON.parse(out)], [0, "héllo\nworld"])
  })

  test("a synchronous run gives its exit code and output, with the given environment only", () => {
    const done = spawnProcessSync([node, "-p", "process.env.ONLY ?? 'none'"], {
      env: { ONLY: "set", ...(posix ? {} : { SystemRoot: process.env["SystemRoot"] ?? "" }) },
    })
    assert.deepEqual([done.exitCode, done.stdout.toString().trim()], [0, "set"])
  })

  test("a command's outputs and failing exit come back without throwing", async () => {
    const result = await runCommand(
      node,
      ["-e", 'console.log("out"); console.error("err"); process.exit(2)'],
      { cwd: folder, env: { PATH: process.env["PATH"] ?? "" } },
    )
    assert.deepEqual(result, { exitCode: 2, stdout: "out\n", stderr: "err\n" })
  })

  test("which finds a program by the search path, a relative folder from cwd, and null else", async () => {
    const name = posix ? "tool" : "tool.exe"
    await writeFile(join(folder, name), "")
    if (posix) await (await import("node:fs/promises")).chmod(join(folder, name), 0o755)
    assert.equal(which("tool", { PATH: folder }), join(folder, name))
    assert.equal(resolve(which("tool", { PATH: ".", cwd: folder }) ?? ""), join(folder, name))
    assert.equal(which("no-such-tool", { PATH: folder }), null)
  })

  test("which takes a command with a path as the file itself, from cwd when relative", async (t) => {
    if (!posix) return t.skip("POSIX paths")
    assert.equal(which("/bin/sh", { PATH: "/nowhere" }), "/bin/sh")
    assert.equal(which("/bin/no-such-tool", { PATH: "/bin" }), null)
    assert.equal(which("/etc/passwd", { PATH: "/etc" }), null)
    assert.equal(which("bin/sh", { PATH: "/usr", cwd: "/" }), "/bin/sh")
    assert.equal(which("bin/sh", { PATH: "/bin" }), null)
  })

  test("the started script is the main script and the entry; a module it imports is not", async () => {
    const layer = pathToFileURL(join(import.meta.dirname, "../src/platform/index.ts")).href
    await writeFile(
      join(folder, "imported.mjs"),
      `import { isEntry } from ${JSON.stringify(layer)}\nexport const imported = isEntry(import.meta)\n`,
    )
    await writeFile(
      join(folder, "started.mjs"),
      `import { isEntry, mainScript } from ${JSON.stringify(layer)}\nimport { imported } from "./imported.mjs"\nconsole.log(JSON.stringify({ entry: isEntry(import.meta), imported, main: mainScript() }))\n`,
    )
    const done = spawnProcessSync([process.execPath, join(folder, "started.mjs")], {
      env: { ...(process.env as Record<string, string>) },
    })
    assert.equal(done.exitCode, 0)
    const { entry, imported, main } = JSON.parse(done.stdout.toString()) as Record<string, unknown>
    assert.deepEqual([entry, imported], [true, false])
    assert.equal(realpathSync(String(main)), realpathSync(join(folder, "started.mjs")))
  })
})

describe("what only Bun has", () => {
  test("Bun's scheduler is there on Bun (when it has one) and missing on Node", () => {
    if (bun)
      assert.equal(
        typeof cronScheduler(),
        typeof Bun.cron === "function" ? "function" : "undefined",
      )
    else assert.equal(cronScheduler(), undefined)
  })

  test("Bun's FFI loads on Bun and is refused on Node", async () => {
    if (bun) assert.equal(typeof (await importBunFfi()).dlopen, "function")
    else await assert.rejects(importBunFfi(), /needs Bun/)
  })
})

describe("what both runtimes do the same", () => {
  test("TOML parses to plain data, and a document that is not TOML rejects", async () => {
    assert.deepEqual(await parseToml('top = 1\n[a]\nb = "c"\nlist = [1, 2]\n'), {
      top: 1,
      a: { b: "c", list: [1, 2] },
    })
    await assert.rejects(parseToml("not = = toml"))
  })

  test("TypeScript compiles to JavaScript: types go, and so do enums, parameter properties and namespaces where the runtime compiles them", () => {
    const stripped = transpileTypeScript("const a: number = 2\nexport { a }\n")
    assert.match(stripped, /const a\s*=\s*2/)
    assert.doesNotMatch(stripped, /: number/)
    const only =
      "class C { constructor(readonly x: number) {} }\nnamespace N { export const a = 1 }\n"
    if (!transpilesTypeScriptOnly()) {
      assert.throws(() => transpileTypeScript("enum E { A }\n"))
      return
    }
    assert.match(transpileTypeScript("enum E { A }\n"), /E\[?"?A/)
    const compiled = transpileTypeScript(only)
    assert.doesNotMatch(compiled, /readonly|namespace/)
    assert.match(compiled, /this\.x\s*=\s*x/)
  })
})

describe("data", () => {
  test("digests and checksums agree with the known values", () => {
    assert.equal(
      sha256Hex("abc"),
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    )
    assert.equal(sha256Hex(new TextEncoder().encode("abc")), sha256Hex("abc"))
    assert.equal(crc32(new Uint8Array([1, 2, 250])), 2447231653)
  })

  test("escape sequences go and the text stays", () => {
    assert.equal(stripAnsi("\u001b[31mred\u001b[0m plain"), "red plain")
  })

  test("every kind of escape sequence goes, as Bun removes it: an escape and one character, device-control strings, hyperlinks, titles", () => {
    const esc = "\u001b"
    const cases: ReadonlyArray<readonly [string, string]> = [
      [`${esc}Mx`, "x"],
      [`${esc}7a${esc}8`, "a"],
      [`${esc}=a`, "a"],
      [`${esc}(Bx`, "x"],
      [`${esc}Pq#0;2;0;0;0${esc}\\after`, "after"],
      [`${esc}_Gdata${esc}\\z`, "z"],
      [`${esc}^pm${esc}\\z`, "z"],
      [`${esc}]8;;http://x${esc}\\link${esc}]8;;${esc}\\`, "link"],
      [`${esc}]0;title\u0007after`, "after"],
      [`${esc}[?25lx${esc}[38;2;1;2;3mx${esc}[1 qy`, "xxy"],
      [`${esc}[>cx`, "x"],
      [`plain${esc}`, "plain"],
      [`a${esc}]unterminated`, "a"],
    ]
    for (const [text, expected] of cases)
      assert.equal(stripAnsi(text), expected, JSON.stringify(text))
  })

  test("a glob matches a whole text, and a scan lists matching paths but none in dot folders", async () => {
    assert.equal(globMatch("HOLYAGENT_*", "HOLYAGENT_HOST"), true)
    assert.equal(globMatch("HOLYAGENT_*", "OTHER"), false)
    const root = join(folder, "glob")
    await writeFileAt(join(root, "a", "x.jsonl"), "")
    await writeFileAt(join(root, ".hidden", "y.jsonl"), "")
    await writeFileAt(join(root, "a", "z.txt"), "")
    assert.deepEqual([...globPaths("**/*.jsonl", root)], [join(root, "a", "x.jsonl")])
  })

  test("a glob's wildcards match names that start with a dot, a leading ! negates, and a trailing slash needs one in the pattern", () => {
    assert.equal(globMatch("*", ".env"), true)
    assert.equal(globMatch("**", "a/.b"), true)
    assert.equal(globMatch("**/*.ts", "a/.b/c.ts"), true)
    assert.equal(globMatch("*.ts", ".x.ts"), true)
    assert.equal(globMatch(".*", ".env"), true)
    assert.equal(globMatch(".*", "env"), false)
    assert.equal(globMatch("!a", "b"), true)
    assert.equal(globMatch("!a", "a"), false)
    assert.equal(globMatch("!*_TOKEN", "HOME"), true)
    assert.equal(globMatch("!*_TOKEN", "GH_TOKEN"), false)
    assert.equal(globMatch("*", "foo/"), false)
    assert.equal(globMatch("a", "a/"), false)
    assert.equal(globMatch("a/", "a/"), true)
    assert.equal(globMatch("{a,b}", "c"), false)
  })

  test("a scan lists neither the folder it starts in nor the one before /**", async () => {
    const root = join(folder, "glob-base")
    await writeFileAt(join(root, "a", "b", "1.jsonl"), "")
    assert.deepEqual([...globPaths("**", root)].toSorted(), [
      join(root, "a"),
      join(root, "a", "b"),
      join(root, "a", "b", "1.jsonl"),
    ])
    assert.deepEqual([...globPaths("a/**", root)].toSorted(), [
      join(root, "a", "b"),
      join(root, "a", "b", "1.jsonl"),
    ])
  })

  test(
    "a scan skips a folder that cannot be read and lists the rest",
    { skip: !restricted && "file permissions do not bind this process" },
    async () => {
      const root = join(folder, "glob-closed")
      await writeFileAt(join(root, "open", "x.jsonl"), "")
      await writeFileAt(join(root, "closed", "y.jsonl"), "")
      await chmod(join(root, "closed"), 0o000)
      try {
        assert.deepEqual([...globPaths("**/*.jsonl", root)], [join(root, "open", "x.jsonl")])
      } finally {
        await chmod(join(root, "closed"), 0o700)
      }
    },
  )

  test("versions order by semver precedence, and only a version is one", () => {
    const ordered = ["0.9.0", "0.10.0-alpha", "0.10.0-alpha.1", "0.10.0-beta", "0.10.0", "1.0.0"]
    for (let at = 1; at < ordered.length; at += 1) {
      assert.equal(semverOrder(ordered[at - 1] ?? "", ordered[at] ?? ""), -1)
      assert.equal(semverOrder(ordered[at] ?? "", ordered[at - 1] ?? ""), 1)
    }
    assert.equal(semverOrder("1.2.3+build", "1.2.3"), 0)
    assert.equal(isSemver("0.5.1-dev.2026-12-14.10-00-00.gabc1234"), true)
    assert.equal(isSemver("1.2"), false)
    assert.equal(isSemver("not a version"), false)
  })

  test("a module specifier resolves from a folder to its file, and a missing one throws", () => {
    assert.match(resolveModule("effect", import.meta.dirname), /effect/)
    assert.throws(() => resolveModule("no-such-package-holyagent", import.meta.dirname))
  })
})
