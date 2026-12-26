import { rm } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import {
  expectedSkillFiles,
  verifyDistribution,
} from "../../runtime/src/instructions/distribution.ts"
import { generatedNote, jsonText } from "../../runtime/src/instructions/generated.ts"
import { skillFiles, validateOwnedSkills } from "../../runtime/src/instructions/skills.ts"
import codexCatalog from "../../runtime/src/setup/codex/catalog.generated.json" with { type: "json" }
import { packInstructions } from "../../runtime/src/setup/packed-instructions.ts"
import { codexInstructionFiles } from "../codex/src/instructions.ts"
import { AGY_FAMILY, agyInstructionFiles } from "./src/instructions.ts"

const source = "packages/runtime/scripts/codex-repository-skills.ts"
const target = "packages/runtime/src/setup/agy"
const packed = "packages/runtime/src/setup/instructions.generated.json"

/**
 * The skills whose text differs from the Codex catalog's, which the runtime already carries: the
 * family inherits the rest from the same base, so the plugin takes them from there and the package
 * holds each text once.
 */
const ownSkills = async () => {
  const skills = await Effect.runPromise(
    skillFiles(AGY_FAMILY, (path) => generatedNote(source, path)),
  )
  validateOwnedSkills(skills)
  const files = skills.map(({ path, content }) => ({ path: `skills/${path}`, content }))
  await Effect.runPromise(
    verifyDistribution(
      "agy",
      await Effect.runPromise(expectedSkillFiles(AGY_FAMILY, "skills")),
      files.map(({ path }) => path),
      ["skills"],
    ),
  )
  const shared = new Map(codexCatalog.map(({ path, content }) => [path, content]))
  const missing = [...shared.keys()].filter((path) => !files.some((file) => file.path === path))
  if (missing.length > 0) throw new Error(`agy: the family lacks ${missing.join(", ")}`)
  return files.filter(({ path, content }) => shared.get(path) !== content)
}

/**
 * Writes what the runtime needs to install the plugin offline below `root`: the text of the root
 * and of each base agent, the skills of the family's own, and the packed instructions of Codex and
 * `agy` that the CLI carries (the Markdown files are what a person reads and reviews). It runs
 * after `packages/runtime/scripts/codex-repository-skills.ts`, whose catalog it compares with.
 */
export const build = async (root: string): Promise<ReadonlyArray<string>> => {
  const instructions = await agyInstructionFiles()
  const files = [
    { path: "skills.generated.json", content: jsonText(await ownSkills()) },
    ...instructions.map(({ path, content }) => ({
      path: `instructions/${path}`,
      content,
    })),
  ]
  await rm(join(root, target, "instructions"), { recursive: true, force: true })
  await Promise.all(
    files.map(({ path, content }) =>
      Bun.write(join(root, target, path), content, { createPath: true }),
    ),
  )
  await Bun.write(
    join(root, packed),
    jsonText(packInstructions({ agy: instructions, codex: await codexInstructionFiles() })),
  )
  return files.map(({ path }) => path)
}

if (import.meta.main) {
  const root = join(import.meta.dir, "../../..")
  const written = await build(root)
  console.log(`built ${written.length} agy plugin sources into ${root}`)
}
