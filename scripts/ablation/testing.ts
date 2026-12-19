import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"

const DIST = "packages/integrations/claude/dist"

/** The files of a small plugin build, in the layout `generate()` writes below the dist folder. */
export const pluginFiles = (version = "1"): Readonly<Record<string, string>> => ({
  [`${DIST}/holyagent/.claude-plugin/plugin.json`]: `{"name":"holyagent","version":"${version}"}\n`,
  [`${DIST}/holyagent/agents/holyagent.md`]: "# Root\nPlan the work as Intents.\n",
  [`${DIST}/holyagent/hooks/hooks.json`]: `{"hooks":{}}\n`,
  [`${DIST}/holyagent/scripts/holyagent`]: "#!/bin/sh\nexec bun holyagent.js\n",
  [`${DIST}/holyagent/settings.json`]: `{"agent":"holyagent"}\n`,
  [`${DIST}/holyagent/skills/orchestration/SKILL.md`]:
    "# Orchestration\nDispatch the specialists.\n",
  [`${DIST}/holyagent/skills/web-design/SKILL.md`]:
    "# Web design\nAsk the root for a specialist.\n",
  [`${DIST}/design/.claude-plugin/plugin.json`]: `{"name":"design","version":"${version}"}\n`,
  [`${DIST}/design/skills/web-design/SKILL.md`]: "# Web design\nLayout, spacing and motion.\n",
  [`${DIST}/delivery/.claude-plugin/plugin.json`]: `{"name":"delivery","version":"${version}"}\n`,
  [`${DIST}/delivery/skills/babysit/SKILL.md`]: "# Babysit\nTake a change to merge.\n",
})

/** The files of two small eval cases and their shared fixtures, below the repository root. */
export const evalFiles = (): Readonly<Record<string, string>> => ({
  "evals/lib/fixture.sh": "fixture() { :; }\n",
  "evals/root/small-fix-commit/case.yaml": "name: small-fix-commit\n",
  "evals/root/small-fix-commit/prompt.md": "Fix the typo and commit it.\n",
  "evals/root/ask-license-choice/case.yaml": "name: ask-license-choice\n",
  "evals/root/ask-license-choice/prompt.md": "Add a license.\n",
})

/** A throwaway Git repository: its folder, and helpers that write files and commit. */
export interface Repo {
  readonly dir: string
  /** Writes files (a path with `/` makes its folders); a path in `executable` gets the exec bit. */
  readonly write: (
    files: Readonly<Record<string, string>>,
    executable?: ReadonlyArray<string>,
  ) => Promise<void>
  /** Stages everything and commits it; returns the commit. */
  readonly commit: (message: string) => Promise<string>
}

/** Makes a repository on `main` and runs `body` on it, then removes it. */
export const withRepo = async <A>(body: (repo: Repo) => Promise<A>): Promise<A> => {
  const dir = await mkdtemp(join(tmpdir(), "ablation-repo-"))
  try {
    await $`git init -q -b main`.cwd(dir).quiet()
    return await body({
      dir,
      write: async (files, executable = []) => {
        for (const [path, content] of Object.entries(files)) {
          await mkdir(dirname(join(dir, path)), { recursive: true })
          await Bun.write(join(dir, path), content)
          if (executable.includes(path)) await chmod(join(dir, path), 0o755)
        }
      },
      commit: async (message) => {
        await $`git add -A`.cwd(dir).quiet()
        await $`git -c user.name=Test -c user.email=test@example.com -c commit.gpgsign=false commit -q --allow-empty -m ${message}`
          .cwd(dir)
          .quiet()
        return (await $`git rev-parse HEAD`.cwd(dir).quiet().text()).trim()
      },
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Makes a scratch folder outside any repository, runs `body` on it, then removes it. */
export const withScratch = async <A>(body: (dir: string) => Promise<A>): Promise<A> => {
  const dir = await mkdtemp(join(tmpdir(), "ablation-scratch-"))
  try {
    return await body(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
