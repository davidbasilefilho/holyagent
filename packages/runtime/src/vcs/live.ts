import { gitLive } from "@holyagent/core/vcs/git.ts"
import { githubLive } from "@holyagent/core/vcs/github.ts"
import { Layer } from "effect"

import type { Env } from "./process.ts"

/** Git and GitHub as they are on this machine, working in the project root. */
export const vcsLive = (root: string, env: Env) =>
  Layer.merge(gitLive(root, env), githubLive(root, env))
