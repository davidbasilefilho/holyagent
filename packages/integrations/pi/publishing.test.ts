import { describe, expect, test } from "bun:test"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync as createTemp,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { manifest } from "./src/generate.ts"

// Refuse fixtures under an existing repository, even when the system temp directory is overridden.
const mkdtempSync = (prefix: string) => {
  const dir = createTemp(prefix)
  const probe = Bun.spawnSync(["git", "-C", dir, "rev-parse", "--show-toplevel"], {
    stdout: "pipe",
    stderr: "pipe",
  })
  if (probe.exitCode !== 128) {
    rmSync(dir, { recursive: true, force: true })
    throw new Error("Fixture temp directory is inside a Git repository or Git is unavailable")
  }
  return dir
}

const root = join(import.meta.dir, "../../..")
type Step = {
  name?: string
  run?: string
  uses?: string
  with?: Record<string, string>
  env?: Record<string, string>
}
type Job = { needs?: string | string[]; outputs?: Record<string, string>; steps: Step[] }
const workflow = (name: string) =>
  Bun.YAML.parse(readFileSync(join(root, `.github/workflows/${name}.yml`), "utf8")) as {
    jobs: Record<string, Job>
  }

describe("npm publication", () => {
  test("generated public manifest identifies the provenance repository", () => {
    expect((JSON.parse(manifest().content) as { repository: unknown }).repository).toEqual({
      type: "git",
      url: "https://github.com/davidbasilefilho/holyagent",
      directory: "packages/integrations/pi/dist",
    })
  })

  test("development versions use commit UTC, are deterministic and reject other refs", () => {
    const script = join(root, ".github/actions/tag-release/dev-version.sh")
    const sha = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: root }).stdout.toString().trim()
    const env = { ...process.env, GITHUB_SHA: sha, GITHUB_REF: "refs/heads/dev" }
    const run = (tz: string, ref = env.GITHUB_REF) =>
      Bun.spawnSync(["bash", script], { cwd: root, env: { ...env, TZ: tz, GITHUB_REF: ref } })
    const first = run("UTC")
    const second = run("Pacific/Honolulu")
    expect(first.exitCode).toBe(0)
    expect(first.stdout.toString()).toBe(second.stdout.toString())
    const version = first.stdout.toString().trim()
    const rootVersion = (
      JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }
    ).version
    expect(version.startsWith(`${rootVersion}-dev.`)).toBe(true)
    expect(version).toMatch(/-dev\.\d{4}-\d\d-\d\d\.\d\d-\d\d-\d\d\.g[0-9a-f]{7}$/)

    expect(Bun.semver.satisfies(version, version)).toBe(true)
    expect(run("UTC", "refs/heads/next").stdout.toString().trim()).toBe(
      version.replace("-dev.", "-next."),
    )
    expect(run("UTC", "refs/heads/main").exitCode).not.toBe(0)
  })

  test("next version works without GNU date and invalid commit conversion fails closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "dev-version-"))
    try {
      mkdirSync(join(dir, "bin"))
      writeFileSync(join(dir, "package.json"), JSON.stringify({ version: "0.3.5" }))
      writeFileSync(join(dir, "bin/jq"), "#!/bin/sh\nprintf '0.3.5\\n'\n", { mode: 0o755 })
      writeFileSync(join(dir, "bin/date"), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
      const git = join(dir, "bin/git")
      const env = { ...process.env, GITHUB_SHA: "a".repeat(40), GITHUB_REF: "refs/heads/dev" }
      const run = () =>
        Bun.spawnSync(
          [
            "bash",
            "-c",
            'export PATH="$PWD/bin:$PATH"; exec bash "$1"',
            "fixture",
            join(root, ".github/actions/tag-release/dev-version.sh"),
          ],
          { cwd: dir, env },
        )
      writeFileSync(
        git,
        "#!/bin/sh\ncase \"$*\" in *%ct*) printf '1794573000\\n';; *) exit 1;; esac\n",
        { mode: 0o755 },
      )
      const failure = run()
      expect(failure.exitCode).not.toBe(0)
      expect(failure.stdout.toString()).toBe("")
      for (const output of ["", "2026-99-99.99-99-99"]) {
        writeFileSync(git, `#!/bin/sh\nprintf '%s\\n' '${output}'\n`, { mode: 0o755 })
        expect(run().exitCode).not.toBe(0)
      }
      writeFileSync(
        git,
        "#!/bin/sh\ncase \"$*\" in *%ct*) printf '1794573000\\n';; *) printf '2026-11-13.12-30-00\\n';; esac\n",
        { mode: 0o755 },
      )
      const success = run()
      expect(success.exitCode).toBe(0)
      expect(success.stdout.toString().trim()).toBe("0.3.5-dev.2026-11-13.12-30-00.gaaaaaaa")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test.each(["stable", "dev"])("%s hands the packed bytes from npm to GitHub", (name) => {
    const dir = mkdtempSync(join(tmpdir(), "npm-handoff-"))
    try {
      const jobs = workflow(name).jobs
      const publish = jobs["publish"]!
      const release = jobs[name === "stable" ? "release" : "prerelease"]!
      // Dev's prerelease job holds the write token, so it also needs validation (see dev.yml).
      expect(release.needs).toEqual(name === "stable" ? "publish" : ["validation", "publish"])
      const pack = publish.steps.find((step) => step.run?.includes("bun pm pack"))!
      const npm = publish.steps.find((step) => step.run?.includes("scripts/npm-publishing.ts"))!
      const upload = publish.steps.find((step) =>
        step.uses?.startsWith("actions/upload-artifact@"),
      )!
      const download = release.steps.find((step) =>
        step.uses?.startsWith("actions/download-artifact@"),
      )!
      const attach = release.steps.find((step) =>
        name === "stable"
          ? step.uses?.startsWith("davidbasilefilho/worker-app/release@")
          : step.run?.includes("scripts/dev-prerelease-recovery.ts current"),
      )!
      expect(publish.steps.indexOf(pack)).toBeLessThan(publish.steps.indexOf(npm))
      expect(publish.steps.indexOf(npm)).toBeLessThan(publish.steps.indexOf(upload))
      expect(release.steps.indexOf(download)).toBeLessThan(release.steps.indexOf(attach))
      if (name === "dev") expect(attach.env?.["GH_TOKEN"]).toBe("${{ github.token }}")
      expect(publish.steps.some((step) => step.run === "bun install --frozen-lockfile")).toBe(true)
      expect(upload.with?.["name"]).toBe(download.with?.["name"])
      expect(upload.with?.["path"]).toBe("${{ runner.temp }}/*holyagent-*.tgz")
      expect(download.with?.["path"]).toBe(name === "stable" ? "packages" : "${{ runner.temp }}")
      mkdirSync(join(dir, "packages/integrations/pi/dist"), { recursive: true })
      mkdirSync(join(dir, "packages/integrations/pi/dist-standalone"), { recursive: true })
      mkdirSync(join(dir, "bin"))
      mkdirSync(join(dir, "runner"))
      mkdirSync(join(dir, ".github/actions/tag-release"), { recursive: true })
      copyFileSync(
        join(root, ".github/actions/tag-release/dev-version.sh"),
        join(dir, ".github/actions/tag-release/dev-version.sh"),
      )
      writeFileSync(join(dir, "bin/git"), "#!/bin/sh\nprintf '2026-11-13.12-30-00\\n'\n", {
        mode: 0o755,
      })
      writeFileSync(join(dir, "package.json"), JSON.stringify({ version: "0.3.3", private: true }))
      writeFileSync(
        join(dir, "packages/integrations/pi/dist/package.json"),
        JSON.stringify({ name: "holyagent", version: "0.3.3", files: ["index.js"] }),
      )
      writeFileSync(join(dir, "packages/integrations/pi/dist/index.js"), "export default 1\n")
      writeFileSync(
        join(dir, "packages/integrations/pi/dist-standalone/package.json"),
        JSON.stringify({ name: "pi-holyagent-skills", version: "0.3.3", files: ["index.js"] }),
      )
      writeFileSync(
        join(dir, "packages/integrations/pi/dist-standalone/index.js"),
        "export default 2\n",
      )
      writeFileSync(
        join(dir, "bin/jq"),
        `#!/bin/sh
if [ "$1" = "-r" ]; then node -e 'console.log(require(process.argv[1]).version)' "$PWD/$3"; else node -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync(process.argv[1]));p.version=process.argv[2];console.log(JSON.stringify(p))' "$5" "$3"; fi
`,
        { mode: 0o755 },
      )
      writeFileSync(
        join(dir, "bin/bun"),
        `#!/bin/sh
if [ "$1" = "scripts/npm-publishing.ts" ]; then
  printf '%s\\n' "$@" > "$RUNNER_TEMP/npm-args"
  printf '%s\\n' "$2" >> "$RUNNER_TEMP/npm-order"
  cp "$2" "$RUNNER_TEMP/npm.tgz"
elif [ "$1" = "scripts/dev-prerelease-recovery.ts" ] && [ "$2" = "current" ]; then
  printf '%s\\n' "$@" > "$RUNNER_TEMP/reconcile-args"
  cp "$3" "$RUNNER_TEMP/attached.tgz"
else
  "$REAL_BUN" "$@"
fi
`,
        { mode: 0o755 },
      )
      const script = `set -e
REAL_BUN="$(command -v bun)"; export REAL_BUN
export PATH="$PWD/bin:$PATH"
export RUNNER_TEMP="$PWD/runner"
(
${pack.run}
)
${npm.run}
mkdir "$PWD/transfer"
cp ${String(upload.with?.["path"]).replace("${{ runner.temp }}", '"$RUNNER_TEMP"')} "$PWD/transfer/"
rm "$RUNNER_TEMP"/holyagent-*.tgz "$RUNNER_TEMP"/pi-holyagent-skills-*.tgz
cp "$PWD/transfer/"*.tgz "$RUNNER_TEMP/"
${attach.run ?? ""}
`
      writeFileSync(join(dir, "github-output"), "")
      const result = Bun.spawnSync(["bash", "-c", script], {
        cwd: dir,
        env: {
          ...process.env,
          GITHUB_SHA: "0123456789abcdef0123456789abcdef01234567",
          GITHUB_REF: "refs/heads/dev",
          GITHUB_REF_NAME: "dev",
          // Actions sets it for every step; the dev publish step reads it between its packages.
          GITHUB_OUTPUT: join(dir, "github-output"),
        },
        stdout: "pipe",
        stderr: "pipe",
      })
      expect(result.stderr.toString()).toBe("")
      expect(result.exitCode).toBe(0)
      const version = name === "dev" ? "0.3.3-dev.2026-11-13.12-30-00.g0123456" : "0.3.3"
      const archive = join(dir, "runner", `holyagent-${version}.tgz`)
      expect(readFileSync(join(dir, "runner/npm.tgz"))).toEqual(readFileSync(archive))
      expect(readFileSync(join(dir, "runner/npm-args"), "utf8")).toContain(
        `holyagent-${version}.tgz\n${name === "dev" ? "dev" : "latest"}\n`,
      )
      expect(readFileSync(join(dir, "runner/npm-args"), "utf8")).toContain(`holyagent-${version}\n`)
      expect(npm.env?.["GH_TOKEN"]).toBe("${{ github.token }}")
      if (name === "dev") {
        expect(readFileSync(join(dir, "runner/attached.tgz"))).toEqual(readFileSync(archive))
        const [script, mode, path] = readFileSync(join(dir, "runner/reconcile-args"), "utf8")
          .trim()
          .split("\n")
        expect([script, mode]).toEqual(["scripts/dev-prerelease-recovery.ts", "current"])
        expect(path?.replaceAll("\\", "/")).toEndWith(`/runner/holyagent-${version}.tgz`)
      } else {
        expect(readFileSync(join(dir, "github-output"), "utf8")).toBe(`version=${version}\n`)
        expect(jobs["publish"]?.outputs?.["version"]).toBe("${{ steps.publish.outputs.version }}")
        expect(attach.with).toMatchObject({
          version: "${{ needs.publish.outputs.version }}",
          "tag-prefix": "holyagent-",
          name: "HolyAgent",
        })
        // The release job runs on a fresh runner, so both tarballs must survive the artifact
        // transfer to be attached, and each pattern must name one.
        const attached = String(attach.with?.["files"])
          .trim()
          .split("\n")
          .map((pattern) => [
            ...new Bun.Glob(pattern.replace(/^packages\//, "")).scanSync(join(dir, "transfer")),
          ])
        expect(attached).toEqual([
          [`holyagent-${version}.tgz`],
          [`pi-holyagent-skills-${version}.tgz`],
        ])
      }
      const manifest = Bun.spawnSync(["tar", "-xOzf", archive, "package/package.json"])
      expect(manifest.exitCode).toBe(0)
      expect(JSON.parse(manifest.stdout.toString())).toMatchObject({ name: "holyagent", version })
      // The standalone skills package is packed at the same version and published first, so a
      // repeated run still reaches the main package, which refuses a version that already exists.
      const skills = join(dir, "runner", `pi-holyagent-skills-${version}.tgz`)
      const skillsManifest = Bun.spawnSync(["tar", "-xOzf", skills, "package/package.json"])
      expect(skillsManifest.exitCode).toBe(0)
      expect(JSON.parse(skillsManifest.stdout.toString())).toMatchObject({
        name: "pi-holyagent-skills",
        version,
      })
      expect(
        readFileSync(join(dir, "runner/npm-order"), "utf8")
          .trim()
          .split("\n")
          .map((path) => path.replaceAll("\\", "/").split("/").at(-1)),
      ).toEqual([`pi-holyagent-skills-${version}.tgz`, `holyagent-${version}.tgz`])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
