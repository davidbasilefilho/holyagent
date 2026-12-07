import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { expectedSkillFiles, verifyDistribution } from "../src/instructions/distribution.ts"
import { generatedNote, jsonText } from "../src/instructions/generated.ts"
import {
  skillCategories,
  skillFiles,
  standaloneSkillFiles,
  validateOwnedSkills,
} from "../src/instructions/skills.ts"

const source = "packages/runtime/scripts/codex-repository-skills.ts"
const payload = "packages/runtime/src/setup/codex/catalog.generated.json"
const standalonePayload = "packages/runtime/src/setup/codex/standalone.generated.json"
const root = join(import.meta.dir, "../../..")
const note = (path: string) => generatedNote(source, path)
const skills = await Effect.runPromise(skillFiles("gpt-6.2", note, undefined, { host: "codex" }))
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

// The standalone plugins hold each category's skills, derived from the same GPT-6.2 sources with the
// HolyAgent-only text dropped, below `<category>/skills/`.
const categories = await Effect.runPromise(skillCategories())
const standalone = await Effect.runPromise(standaloneSkillFiles("gpt-6.2", note))
const categoryOf = (path: string) =>
  categories.find(({ skills: members }) => members.includes(path.split("/")[0] ?? ""))?.name ?? ""
const standaloneFiles = standalone.map(({ path, content }) => ({
  path: `${categoryOf(path)}/skills/${path}`,
  content,
}))
await Effect.runPromise(
  verifyDistribution(
    "Codex standalone",
    categories.flatMap(({ name, skills: members }) =>
      standalone
        .filter(({ path }) => members.includes(path.split("/")[0] ?? ""))
        .map(({ path }) => ({ path: `${name}/skills/${path}`, skill: path })),
    ),
    standaloneFiles.map(({ path }) => path),
    categories.map(({ name }) => name),
  ),
)

// The payloads are the only output: packaged skills stay out of the checkout's skill directory.
if (Bun.argv[2] === "--stage") {
  await $`git --literal-pathspecs add -A -- ${payload} ${standalonePayload}`.cwd(root)
} else {
  await Bun.write(join(root, payload), jsonText(files))
  await Bun.write(join(root, standalonePayload), jsonText(standaloneFiles))
}
