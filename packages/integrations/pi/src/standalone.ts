import { Effect } from "effect"

import type { Family } from "../../../runtime/src/instructions/families.ts"
import { jsonText } from "../../../runtime/src/instructions/generated.ts"
import { SKILL_CATEGORIES, standaloneSkillFiles } from "../../../runtime/src/instructions/skills.ts"
import { PI_SKILLS_FOLDER } from "../../../runtime/src/pi/skills.ts"
import packageJson from "../package.json" with { type: "json" }
import { generatedNote, type GeneratedFile, PI_FAMILY, STANDALONE_DIRECTORY } from "./files.ts"

/**
 * The name of the standalone package on npm. It is not `holyagent`: the package holds no extension,
 * specialist or CLI, so installing it never brings HolyAgent along.
 */
export const STANDALONE_PACKAGE = "pi-holyagent-skills"

/**
 * The description of the standalone package in its manifest. It names every category the package
 * carries, so it cannot drift from {@link SKILL_CATEGORIES}.
 */
export const STANDALONE_DESCRIPTION = `Skills for any Pi session, with no HolyAgent extension, in these themes: ${new Intl.ListFormat("en", { type: "conjunction" }).format(SKILL_CATEGORIES.map(({ name }) => name))}.`

const inPackage = (path: string) => `${STANDALONE_DIRECTORY}/${path}`

/**
 * The manifest of the standalone package. The `pi-package` keyword makes it a Pi package and the
 * `pi` key lists its one resource folder, `./skills`. The version is the Pi integration's copy of
 * the root package version, which `mise run build` writes before the generator reads it, so the
 * package shares the version of every other package. It declares no dependency: it holds Markdown.
 */
export const standaloneManifest = (): GeneratedFile => ({
  path: inPackage("package.json"),
  content: jsonText({
    name: STANDALONE_PACKAGE,
    version: packageJson.version,
    description: STANDALONE_DESCRIPTION,
    license: "Apache-2.0",
    author: "davidbasilefilho",
    repository: {
      type: "git",
      url: "https://github.com/davidbasilefilho/holyagent",
      directory: STANDALONE_DIRECTORY,
    },
    type: "module",
    keywords: ["pi-package"],
    files: [PI_SKILLS_FOLDER],
    pi: { skills: [`./${PI_SKILLS_FOLDER}`] },
  }),
})

/**
 * Every generated file of the standalone package, in path order: the manifest and the standalone
 * skills of `family` (the package's own family by default) below `skills/<name>/` (`SKILL.md` and
 * any `references/*.md`). With no extension to pick a family from the model, the package carries
 * one family's text.
 */
export const generateStandalone = async (
  family: Family = PI_FAMILY,
): Promise<ReadonlyArray<GeneratedFile>> =>
  [
    standaloneManifest(),
    ...(await Effect.runPromise(standaloneSkillFiles(family, generatedNote))).map(
      ({ path, content }) => ({ path: inPackage(`${PI_SKILLS_FOLDER}/${path}`), content }),
    ),
  ].toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
