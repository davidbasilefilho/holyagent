import { rm } from "node:fs/promises"
import { dirname, join } from "node:path"

import { CODEX_PUBLIC_PATHS, codexPublicMarketplaceFiles } from "./src/assets.ts"

/**
 * Writes the published Codex marketplace below a repository root: first removes every generated
 * path, so a source that was deleted leaves no file behind, then writes the files. Nothing else is
 * touched, `.agents/skills` included. It reads the skill payload that
 * `packages/runtime/scripts/codex-repository-skills.ts` writes, so it runs after that script.
 */
export const build = async (root: string): Promise<ReadonlyArray<string>> => {
  const files = codexPublicMarketplaceFiles()
  for (const path of CODEX_PUBLIC_PATHS)
    await rm(join(root, path), { recursive: true, force: true })
  for (const { path, content } of files)
    await Bun.write(join(root, path), content, { createPath: true })
  return files.map(({ path }) => path)
}

if (import.meta.main) {
  const root = join(dirname(import.meta.path), "../../..")
  const written = await build(root)
  console.log(`built ${written.length} Codex marketplace files into ${root}`)
}
