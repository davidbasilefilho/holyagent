import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { STANDALONE_SKILLS } from "../../../runtime/src/instructions/skills.ts"
import { HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import packageJson from "../package.json" with { type: "json" }
import { verifyPiStandaloneDistribution } from "../src/distribution.ts"
import { PI_FAMILY, REPOSITORY, STANDALONE_DIRECTORY } from "../src/files.ts"
import { generateStandalone, STANDALONE_PACKAGE } from "../src/standalone.ts"

const generated = await generateStandalone()
const manifest = JSON.parse(
  generated.find(({ path }) => path === `${STANDALONE_DIRECTORY}/package.json`)?.content ?? "{}",
) as Record<string, unknown>

describe("the Pi standalone skills package", () => {
  test("holds a manifest and the standalone skills of the package's family, nothing else", () => {
    expect(generated.map(({ path }) => path.slice(STANDALONE_DIRECTORY.length + 1))).toEqual(
      [
        "package.json",
        ...STANDALONE_SKILLS.flatMap((skill) => [
          `skills/${skill}/SKILL.md`,
          ...(skill === "hillclimb"
            ? HILLCLIMB_REFERENCES.map((reference) => `skills/${skill}/references/${reference}.md`)
            : []),
        ]),
      ].toSorted(),
    )
    expect(PI_FAMILY).toBe("kimi-k3.1")
  })

  test("ships all ten standalone skills and a description that names all four themes", () => {
    const skills = generated.flatMap(
      ({ path }) => /\/skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1] ?? [],
    )
    expect(skills.toSorted()).toEqual(
      [
        "babysit",
        "desktop-design",
        "dev-server",
        "hillclimb",
        "instruction-writing",
        "mobile-design",
        "tui-design",
        "user-busy",
        "version-control",
        "web-design",
      ].toSorted(),
    )
    for (const theme of ["design", "iteration", "delivery", "prompting"])
      expect({ theme, named: String(manifest["description"]).includes(theme) }).toEqual({
        theme,
        named: true,
      })
  })

  test("is a Pi package of skills with no extension, agents, prompts, bin or dependency", () => {
    expect(manifest).toMatchObject({
      name: STANDALONE_PACKAGE,
      version: packageJson.version,
      keywords: ["pi-package"],
      files: ["skills"],
      pi: { skills: ["./skills"] },
      repository: { directory: STANDALONE_DIRECTORY },
    })
    for (const key of ["bin", "dependencies", "peerDependencies", "scripts"])
      expect(manifest).not.toHaveProperty(key)
    expect(Object.keys(manifest.pi as Record<string, unknown>)).toEqual(["skills"])
  })

  test("is the committed build, which the distribution check accepts", async () => {
    for (const { path, content } of generated)
      expect({ path, text: readFileSync(join(REPOSITORY, path), "utf8") }).toEqual({
        path,
        text: content,
      })
    await Effect.runPromise(verifyPiStandaloneDistribution(REPOSITORY))
  })
})
