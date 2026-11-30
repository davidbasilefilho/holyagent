import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { generatedNote, jsonText } from "../src/instructions/generated.ts"
import { skillFiles, validateOwnedGuidance } from "../src/instructions/skills.ts"

const source = "packages/runtime/scripts/codex-repository-skills.ts"
const payload = "packages/runtime/src/setup/codex/catalog.generated.json"
const root = join(import.meta.dir, "../../..")
const skills = await Effect.runPromise(
  skillFiles("gpt-6.2", (path) => generatedNote(source, path), undefined, { host: "codex" }),
)
validateOwnedGuidance(skills)
const files = skills.map(({ path, content }) => ({ path: `skills/${path}`, content }))

if (Bun.argv[2] === "--stage") {
  const repositorySkills = files.map(({ path }) => `.agents/${path}`)
  // Stage only files this renderer owns, not the unrelated skills and preferences nearby.
  await $`git --literal-pathspecs add -A -- ${[payload, ...repositorySkills]}`.cwd(root)
} else {
  await Bun.write(join(root, payload), jsonText(files))
  for (const { path, content } of files) {
    await Bun.write(join(root, ".agents", path), content, { createPath: true })
  }
}
