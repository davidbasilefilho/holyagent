import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import packageJson from "../package.json" with { type: "json" }
import { verifyPiStandaloneDistribution } from "../src/distribution.ts"
import { REPOSITORY, STANDALONE_DIRECTORY } from "../src/files.ts"
import { generateStandalone, STANDALONE_PACKAGE } from "../src/standalone.ts"

const generated = await generateStandalone()
const manifest = JSON.parse(
  generated.find(({ path }) => path === `${STANDALONE_DIRECTORY}/package.json`)?.content ?? "{}",
) as Record<string, unknown>

describe("the Pi standalone skills package", () => {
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

  test("is a build the distribution check accepts", async () => {
    await Effect.runPromise(verifyPiStandaloneDistribution(REPOSITORY))
  })
})
