import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { expectedSkillFiles, verifyDistribution } from "../src/instructions/distribution.ts"
import { generatedNote, jsonText } from "../src/instructions/generated.ts"
import { skillFiles, validateOwnedSkills } from "../src/instructions/skills.ts"

const source = "packages/runtime/scripts/codex-repository-skills.ts"
const payload = "packages/runtime/src/setup/codex/catalog.generated.json"
const root = join(import.meta.dir, "../../..")
const skills = await Effect.runPromise(
  skillFiles("gpt-6.2", (path) => generatedNote(source, path), undefined, { host: "codex" }),
)
validateOwnedSkills(skills)
const files = skills.map(({ path, content }) => ({ path: `skills/${path}`, content }))

// The payload is the plugin's `skills/<name>/SKILL.md` tree, so it must hold exactly the GPT-6.2
// family's skill files before it is written.
await Effect.runPromise(
  verifyDistribution(
    "Codex",
    await Effect.runPromise(expectedSkillFiles("gpt-6.2", "skills")),
    files.map(({ path }) => path),
    ["skills"],
  ),
)

// The payload is the only output: packaged skills stay out of the checkout's skill directory.
if (Bun.argv[2] === "--stage") {
  await $`git --literal-pathspecs add -A -- ${payload}`.cwd(root)
} else {
  await Bun.write(join(root, payload), jsonText(files))
}
