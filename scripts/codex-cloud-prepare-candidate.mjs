import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { prepareCloud, trustedCloudTool } from "./codex-cloud-install.mjs"

const packageDirectory = "packages/integrations/pi/dist"
const scripts = ["scripts/codex-cloud-prepare-candidate.mjs", "scripts/codex-cloud-install.mjs"]

function prepareCandidate(revision, env) {
  if (!/^[a-f\d]{40}$/.test(revision))
    throw new Error(
      "Pass the full reviewed commit SHA. A branch or tag does not identify an exact candidate.",
    )
  if (env.HOLYAGENT_CLOUD_VERSION !== undefined)
    throw new Error("Unset HOLYAGENT_CLOUD_VERSION for candidate preparation.")
  const git = trustedCloudTool(env, "git")
  const tar = trustedCloudTool(env, "tar")
  const bun = trustedCloudTool(env, "bun")
  if (!git || !tar || !bun) throw new Error("Put the existing git, tar and Bun on PATH.")
  const workspace = realpathSync(fileURLToPath(new URL("../", import.meta.url)))
  const scratch = mkdtempSync(join(realpathSync(tmpdir()), "holyagent-codex-cloud-candidate-"))
  try {
    const stageHome = join(scratch, "home")
    mkdirSync(stageHome, { mode: 0o700 })
    const bunConfig = join(scratch, "bunfig.toml")
    writeFileSync(bunConfig, "", { mode: 0o600, flag: "wx" })
    const clean = {
      HOME: stageHome,
      PATH: [git, tar, bun, process.execPath]
        .map(dirname)
        .concat("/usr/bin", "/bin")
        .join(delimiter),
      GIT_CONFIG_NOSYSTEM: "1",
      CI: "1",
      NO_COLOR: "1",
    }
    const run = (program, args, cwd, label) => {
      const result = spawnSync(program, args, {
        cwd,
        env: clean,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 512 * 1024,
        timeout: 60_000,
        killSignal: "SIGKILL",
      })
      if (result.error || result.status !== 0)
        throw new Error(`${label} failed. No managed profile or task was started.`)
      return result.stdout.trim()
    }
    if (run(git, ["rev-parse", "HEAD"], workspace, "Git checkout inspection") !== revision)
      throw new Error("The checked-out HolyAgent commit does not match the requested candidate.")
    if (
      run(
        git,
        ["status", "--porcelain", "--", ...scripts],
        workspace,
        "Candidate installer inspection",
      ) !== ""
    )
      throw new Error(
        "Use the two candidate installer scripts as committed in the reviewed checkout.",
      )

    // Pack only files named by the exact Git tree, never ignored or modified worktree files.
    const contents = join(scratch, "source.tar")
    run(
      git,
      ["archive", "--format=tar", `--output=${contents}`, revision, packageDirectory],
      workspace,
      "Exact Git package archive",
    )
    run(tar, ["-xf", contents], scratch, "Exact Git package extraction")
    const distribution = join(scratch, packageDirectory)
    const { name, version } = JSON.parse(readFileSync(join(distribution, "package.json"), "utf8"))
    if (name !== "holyagent") throw new Error("The reviewed package manifest is not for holyagent.")
    run(
      bun,
      [
        "--no-env-file",
        `--config=${bunConfig}`,
        "pm",
        "pack",
        "--ignore-scripts",
        "--destination",
        scratch,
      ],
      distribution,
      "Local npm tarball preparation",
    )
    const archives = readdirSync(scratch).filter((file) => file.endsWith(".tgz"))
    if (archives.length !== 1) throw new Error("Expected one locally packed candidate.")
    const path = join(scratch, archives[0])
    const sha256 = createHash("sha256").update(readFileSync(path)).digest("hex")
    return prepareCloud(env, { revision, version, sha256, path })
  } finally {
    rmSync(scratch, { force: true, recursive: true })
  }
}

try {
  if (process.argv.length !== 4 || process.argv[2] !== "--disposable")
    throw new Error(
      "Usage: node scripts/codex-cloud-prepare-candidate.mjs --disposable <full-commit-sha>",
    )
  prepareCandidate(process.argv[3], process.env)
} catch (error) {
  const detail =
    error.code !== undefined || error instanceof SyntaxError
      ? "Could not prepare or verify the exact local candidate."
      : error.message
  console.error(`HolyAgent candidate preparation: ${detail}`)
  process.exitCode = 1
}
