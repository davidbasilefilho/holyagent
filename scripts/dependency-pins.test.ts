import { describe, expect, test } from "bun:test"

import {
  newestPypiRelease,
  newestRelease,
  newestTag,
  nextMiseVersion,
  nextPackageRange,
  nextPypiRange,
  nextRange,
  packageDependencies,
  parseActionUses,
  parseMiseTools,
  parseTags,
  releaseOfTag,
  rewriteActionUses,
  rewriteMiseTools,
  unreadableActionUses,
  withPackageRanges,
} from "./dependency-pins.ts"

const SHA_A = "a".repeat(40)
const SHA_B = "b".repeat(40)

describe("newestRelease", () => {
  test("never picks a prerelease, even when it is newer than every stable release", () => {
    expect(newestRelease(["1.2.0", "2.0.0-rc.1", "2.0.0-beta.3", "1.9.9"])).toBe("1.9.9")
  })
})

describe("nextRange", () => {
  test.each([
    ["^1.0.0", "4.0.6", "^4.0.0"],
    ["^4.0.0", "4.2.0", "^4.0.0"],
    ["^0.5.0", "0.6.1", "^0.6.0"],
    ["^2.3.1", "2.4.1", "^2.0.0"],
    ["^3.2.1", "2.4.1", "^3.0.0"],
    // An exact version of an older table, or a tag, becomes the range of its line.
    ["2.15.0", "2.14.9", "^2.0.0"],
    ["latest", "2.1.0", "^2.0.0"],
  ])("moves %s up to the line of %s", (current, release, range) => {
    expect(nextRange(current, release)).toBe(range)
  })

  test.each([
    ["^2.0.0", "1.9.0"],
    ["^0.6.0", "0.5.3"],
    ["^3.0.0", "0.0.0"],
  ])("keeps %s when the registry's latest %s is on an older line", (current, release) => {
    expect(nextRange(current, release)).toBe(current)
  })
})

describe("package dependencies", () => {
  test("every dependency moves to a caret range, never down, just-bash included", () => {
    expect(nextPackageRange("just-bash", "3.6.0", "3.6.1")).toBe("^3.0.0")
    expect(nextPackageRange("just-bash", "^3.0.0", "3.6.0")).toBe("^3.0.0")
    expect(nextPackageRange("just-bash", "^4.0.0", "3.7.1")).toBe("^4.0.0")
    expect(nextPackageRange("effect", "^4.0.0", "4.2.0")).toBe("^4.0.0")
  })
})

describe("tags", () => {
  const output = [
    `${SHA_A}\trefs/tags/v7`,
    `${SHA_A}\trefs/tags/v7.0.1`,
    `${SHA_B}\trefs/tags/v7.1.0-beta.1`,
    `${SHA_A}\trefs/tags/v6.0.3`,
    `${SHA_B}\trefs/tags/v6.0.3^{}`,
    `${SHA_B}\trefs/tags/wincolor-0.1.6`,
    "not a tag line",
  ].join("\n")

  test("an annotated tag resolves to the commit it points at", () => {
    expect(parseTags(output).find((tag) => tag.name === "v6.0.3")?.sha).toBe(SHA_B)
  })

  test("only X.Y.Z tags with the prefix count: not floating, prerelease or foreign tags", () => {
    expect(newestTag(parseTags(output), "v")).toEqual({
      release: "7.0.1",
      tag: { name: "v7.0.1", sha: SHA_A },
    })
    expect(releaseOfTag("v7", "v")).toBeUndefined()
    expect(releaseOfTag("bun-v1.4.4", "bun-v")).toBe("1.4.4")
    expect(releaseOfTag("15.2.0", "")).toBe("15.2.0")
  })
})

describe("workflow actions", () => {
  const workflow = [
    "steps:",
    `  - uses: actions/checkout@${SHA_A} # v7.0.1`,
    `    uses: jdx/mise-action/sub@${SHA_A} # v5.1.2`,
    "  - uses: ./.github/actions/tag-release",
    "",
  ].join("\n")

  test("reads pinned external actions and skips local ones", () => {
    expect(parseActionUses(workflow)).toEqual([
      { repository: "actions/checkout", sha: SHA_A, version: "v7.0.1" },
      { repository: "jdx/mise-action", sha: SHA_A, version: "v5.1.2" },
    ])
  })

  test("moves the commit and the version comment of the named actions only", () => {
    const result = rewriteActionUses(
      workflow,
      new Map([["jdx/mise-action", { sha: SHA_B, version: "v5.2.6" }]]),
    )
    expect(result).toContain(`uses: jdx/mise-action/sub@${SHA_B} # v5.2.6`)
    expect(result).toContain(`uses: actions/checkout@${SHA_A} # v7.0.1`)
    expect(result).toContain("uses: ./.github/actions/tag-release")
  })
})

describe("package dependencies", () => {
  test("leaves out the Pi host peers, whose range * the updater must not move", () => {
    expect(
      packageDependencies({
        peerDependencies: { typebox: "*", "@earendil-works/pi-ai": "*", other: "*" },
        devDependencies: { typebox: "*" },
      }),
    ).toEqual([
      { field: "devDependencies", name: "typebox", range: "*" },
      { field: "peerDependencies", name: "other", range: "*" },
    ])
  })

  test("updates catalog entries but keeps refs, aliases and narrower peer contracts", () => {
    const manifest = {
      dependencies: { x: "catalog:", typed: "catalog:tools", alias: "npm:target@^2.0.0" },
      peerDependencies: { only: "~1.7.16", union: "^1.0.0 || ^2.0.0", beta: "^0.5.0-beta" },
      catalog: { x: "^1.0.0" },
      workspaces: { packages: ["packages/*"], catalogs: { tools: { typed: "^0.5.0" } } },
      overrides: { other: { ".": "$other", x: "^1.0.0" } },
    }
    const ranges = packageDependencies(manifest)
    expect(ranges).toEqual([
      { field: "overrides", path: ["other"], name: "x", range: "^1.0.0" },
      { field: "catalog", name: "x", range: "^1.0.0" },
      { field: "workspaces", path: ["catalogs", "tools"], name: "typed", range: "^0.5.0" },
    ])
    expect(
      withPackageRanges(
        manifest,
        ranges.map((use) => ({ ...use, range: "^3.0.0" })),
      ),
    ).toEqual({
      ...manifest,
      catalog: { x: "^3.0.0" },
      workspaces: { packages: ["packages/*"], catalogs: { tools: { typed: "^3.0.0" } } },
      overrides: { other: { ".": "$other", x: "^3.0.0" } },
    })
    expect(manifest.catalog.x).toBe("^1.0.0")
  })
})

describe("newestPypiRelease", () => {
  const live = [{ yanked: false }]
  const dead = [{ yanked: true }, { yanked: true }]

  test("is the newest stable release that has a file nobody yanked", () => {
    expect(newestPypiRelease({ "0.9.0": live, "1.0.0": live, "1.1.0": live })).toBe("1.1.0")
    expect(newestPypiRelease({ "1.0.0": live, "1.1.0": dead })).toBe("1.0.0")
    // One live file is enough: only a release with every file yanked is gone.
    expect(newestPypiRelease({ "1.0.0": live, "1.1.0": [{ yanked: true }, {}] })).toBe("1.1.0")
  })
})

describe("unreadableActionUses", () => {
  const sha = "a".repeat(40)

  test("lists external uses lines the updater cannot read, trimmed", () => {
    const text = [
      `      - uses: actions/checkout@${sha} # v4.1.0`,
      "      - uses: actions/setup-node@v4",
      `      - uses: actions/cache@${sha} # main`,
      `      - uses: actions/upload@${sha}`,
      `        uses: owner/repo/path@${sha} # v1.0`,
    ].join("\n")
    expect(unreadableActionUses(text)).toEqual([
      "- uses: actions/setup-node@v4",
      `- uses: actions/cache@${sha} # main`,
      `- uses: actions/upload@${sha}`,
      `uses: owner/repo/path@${sha} # v1.0`,
    ])
  })
})

describe("PyPI package ranges", () => {
  test.each([
    [">=1.0.0,<2.0.0", "1.4.0", ">=1.0.0,<2.0.0"],
    [">=1.0.0,<2.0.0", "2.1.0", ">=2.0.0,<3.0.0"],
    [">=2.0.0,<3.0.0", "1.9.0", ">=2.0.0,<3.0.0"],
    [">=0.0.5,<0.0.6", "0.0.5", ">=0.0.5,<0.0.6"],
    // An exact version of an older table becomes the range of its line.
    ["1.0.9", "1.1.0", ">=1.0.0,<2.0.0"],
    ["3.0.0", "1.0.0", ">=3.0.0,<4.0.0"],
    ["==1.0.9", "1.1.0", ">=1.0.0,<2.0.0"],
  ])(
    "a range of %s with release %s becomes %s, never down a line",
    (current, release, expected) => {
      expect(nextPypiRange(current, release)).toBe(expected)
    },
  )
})

describe("mise tool versions", () => {
  test.each([
    ["1", "1.5.0", "1"],
    ["1", "2.0.1", "2"],
    ["2", "1.9.9", "2"],
    ["0.6", "0.6.9", "0.6"],
    ["0.6", "0.7.0", "0.7"],
    // An exact release of an older file becomes the prefix of its line.
    ["1.4.5", "1.6.0", "1"],
    ["2.15.0", "2.16.1", "2"],
    ["3.1.0", "2.0.0", "3"],
    // A channel is not a version.
    ["lts", "22.0.0", "lts"],
  ])("a tool at %s with release %s is held at %s", (current, release, expected) => {
    expect(nextMiseVersion(current, release)).toBe(expected)
  })

  test("the entries of a mise.toml are rewritten to the prefixes, keeping the other lines", () => {
    const text = '[tools]\n# a note\nnode = "lts"\nbun = "1.4.5"\nhk = "2"\n\n[vars]\nbun = "x"\n'
    const next = rewriteMiseTools(
      text,
      new Map([
        ["bun", "1"],
        ["hk", "2"],
      ]),
    )
    expect(next).toBe('[tools]\n# a note\nnode = "lts"\nbun = "1"\nhk = "2"\n\n[vars]\nbun = "x"\n')
    expect(parseMiseTools(next).map(({ version }) => version)).toEqual(["lts", "1", "2"])
  })
})
