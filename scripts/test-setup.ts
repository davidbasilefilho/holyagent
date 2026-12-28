import {
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statfsSync,
  statSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, delimiter, dirname, join } from "node:path"

import { $ } from "bun"

// Preloaded by `bun test` (see bunfig.toml). The writer budget is derived from the machine's load
// at dispatch time, so a busy machine would refuse the second writer a test dispatches; the tests
// that check the budget set the variable themselves, and production never reads this file.
process.env.HOLYAGENT_WRITER_BUDGET ??= "64"

// Where /tmp lives in memory (tmpfs, on many Linux systems), what tests write there is taken from
// every program until it is deleted, and a stopped run leaves it behind. The tests use a folder on
// the disk instead, and each run removes what earlier ones left there more than a day ago. The
// folder is per user and shared by the parallel test processes, so a file may be gone already.
const TMPFS = 0x01021994
const DAY_MS = 86_400_000
if (
  process.platform === "linux" &&
  process.env.TMPDIR === undefined &&
  statfsSync(tmpdir()).type === TMPFS &&
  existsSync("/var/tmp") &&
  statfsSync("/var/tmp").type !== TMPFS
) {
  const folder = `/var/tmp/holyagent-tests-${process.getuid?.()}`
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  // Somebody else's folder of that name is not trusted with the files of this run.
  if (statSync(folder).uid === process.getuid?.()) {
    process.env.TMPDIR = folder
    for (const name of readdirSync(folder)) {
      const path = join(folder, name)
      const written = statSync(path, { throwIfNoEntry: false })?.mtimeMs
      if (written !== undefined && Date.now() - written > DAY_MS)
        rmSync(path, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

// A `node` that is a shim of mise reads its configuration again on every start, and a test gives
// its commands another home, where there is none: the shim then runs nothing. The tests start the
// Node it stands for instead. `Bun.which` keeps the PATH its process began with, so a test that looks
// `node` up passes the current one.
const node = Bun.which("node")
if (node !== null && basename(realpathSync(node)) === "mise") {
  const real = (await $`mise which node`.quiet().nothrow().text()).trim()
  if (real !== "") process.env.PATH = `${dirname(real)}${delimiter}${process.env.PATH}`
}
