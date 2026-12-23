import { describe, expect, test } from "bun:test"

import {
  caretRange,
  isCaretBoundary,
  isMiseVersion,
  isPypiRange,
  MAJOR_CAP,
  miseVersion,
  newestAllowedRelease,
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
  parsePypiRange,
  parseRelease,
  parseTags,
  pypiRange,
  releaseOfTag,
  renderPiPackages,
  rewriteActionUses,
  rewriteMiseTools,
  unreadableActionUses,
  withPackageRanges,
  withPiPackageVersions,
} from "./dependency-pins.ts"

const SHA_A = "a".repeat(40)
const SHA_B = "b".repeat(40)

describe("parseRelease", () => {
  test.each(["1.2.3", "0.0.1", "2026.10.24"])("%s is a stable release", (text) => {
    expect(parseRelease(text)).toBeDefined()
  })

  test.each([
    "1.2.3-rc.1",
    "1.2.3-0",
    "1.2.3+build",
    "v1.2.3",
    "1.2",
    "01.2.3",
    "1.2.3.4",
    "latest",
  ])("%s is not a stable release", (text) => {
    expect(parseRelease(text)).toBeUndefined()
  })
})

describe("newestRelease", () => {
  test("picks the newest stable release, comparing numbers and not text", () => {
    expect(newestRelease(["1.9.0", "1.10.0", "1.2.0"])).toBe("1.10.0")
  })

  test("moves to the newest major line, and to the newest release inside it", () => {
    expect(newestRelease(["1.4.0", "2.0.0", "2.3.1", "2.3.0"])).toBe("2.3.1")
  })

  test("never picks a prerelease, even when it is newer than every stable release", () => {
    expect(newestRelease(["1.2.0", "2.0.0-rc.1", "2.0.0-beta.3", "1.9.9"])).toBe("1.9.9")
  })

  test("ignores strings that are not versions", () => {
    expect(newestRelease(["next", "canary", "1.0.0"])).toBe("1.0.0")
  })

  test("is undefined when nothing is stable", () => {
    expect(newestRelease(["1.0.0-rc.1", "latest"])).toBeUndefined()
    expect(newestRelease([])).toBeUndefined()
  })
})

describe("caretRange", () => {
  test.each([
    ["4.0.6", "^4.0.0"],
    ["1.0.0", "^1.0.0"],
    ["2026.10.24", "^2026.0.0"],
    ["0.5.3", "^0.5.0"],
    ["0.12.0", "^0.12.0"],
    ["0.0.7", "^0.0.7"],
  ])("%s is the line %s", (release, range) => {
    expect(caretRange(release)).toBe(range)
  })

  test("refuses a prerelease", () => {
    expect(() => caretRange("2.0.0-rc.1")).toThrow()
  })
})

describe("nextRange", () => {
  test.each([
    ["^1.0.0", "4.0.6", "^4.0.0"],
    ["^4.0.0", "4.2.0", "^4.0.0"],
    ["^0.5.0", "0.6.1", "^0.6.0"],
    ["^2.3.1", "2.4.1", "^2.0.0"],
    ["^3.2.1", "2.4.1", "^3.0.0"],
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

  test("sets a range that is not a caret range", () => {
    expect(nextRange("latest", "2.1.0")).toBe("^2.0.0")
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

describe("MAJOR_CAP", () => {
  test("solid-js, @journeyapps/wa-sqlite and @babel/core are the capped packages", () => {
    expect(MAJOR_CAP).toEqual({ "solid-js": 1, "@journeyapps/wa-sqlite": 1, "@babel/core": 7 })
  })

  test("a capped package already on a higher line moves down to the capped line", () => {
    // The registry release is already capped to the newest 1.x, so the caret range of it is ^1.0.0.
    expect(nextPackageRange("solid-js", "^2.0.0", "1.9.19")).toBe("^1.0.0")
  })

  test("a capped package within the line keeps the never-down rule", () => {
    expect(nextPackageRange("solid-js", "^1.0.0", "1.9.19")).toBe("^1.0.0")
    expect(nextPackageRange("solid-js", "^0.9.0", "1.9.19")).toBe("^1.0.0")
  })

  test("an uncapped package is unaffected by the cap table", () => {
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

describe("mise tools", () => {
  const text = [
    "[tools]",
    "# a comment",
    'node = "lts"',
    'bun = "1.4.4"',
    "",
    "[hooks]",
    'postinstall = "bun scripts/toolchain.ts upgrade"',
    "",
  ].join("\n")

  test("reads only the tools table, channels included", () => {
    expect(parseMiseTools(text)).toEqual([
      { name: "node", version: "lts" },
      { name: "bun", version: "1.4.4" },
    ])
  })

  test("rewrites the named tool and nothing else", () => {
    expect(rewriteMiseTools(text, new Map([["bun", "1.5.0"]]))).toBe(
      text.replace('"1.4.4"', '"1.5.0"'),
    )
  })
})

describe("package dependencies", () => {
  const manifest = {
    name: "x",
    dependencies: { effect: "^4.0.0", "@holyagent/runtime": "*", alias: "npm:other@1" },
    devDependencies: { mise: "2026.10.24" },
    overrides: { acorn: "8.19.0" },
    scripts: { build: "x" },
  }

  test("lists registry ranges of every dependency field, not packages of this repository or aliased ones", () => {
    expect(packageDependencies(manifest)).toEqual([
      { field: "dependencies", name: "effect", range: "^4.0.0" },
      { field: "devDependencies", name: "mise", range: "2026.10.24" },
      { field: "overrides", name: "acorn", range: "8.19.0" },
    ])
  })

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

  test("sets ranges by field and name and keeps the rest", () => {
    const result = withPackageRanges(manifest, [
      { field: "devDependencies", name: "mise", range: "^2026.0.0" },
    ])
    expect(result["devDependencies"]).toEqual({ mise: "^2026.0.0" })
    expect(result["dependencies"]).toEqual(manifest.dependencies)
    expect(Object.keys(result)).toEqual(Object.keys(manifest))
  })
})

describe("newestAllowedRelease", () => {
  const versions = (...list: ReadonlyArray<string | readonly [string, string]>) =>
    Object.fromEntries(
      list.map((entry) =>
        typeof entry === "string" ? [entry, {}] : [entry[0], { deprecated: entry[1] }],
      ),
    )

  test("never goes above the latest dist-tag", () => {
    expect(newestAllowedRelease(versions("1.0.0", "1.2.0", "2.0.0", "3.1.0"), "2.0.0")).toBe(
      "2.0.0",
    )
    expect(newestAllowedRelease(versions("1.0.0", "1.2.0", "9.9.9"), "1.2.0")).toBe("1.2.0")
  })

  test("skips deprecated versions, falling back to the newest one below", () => {
    expect(
      newestAllowedRelease(versions("1.0.0", "1.1.0", ["1.2.0", "use 1.3.0 instead"]), "1.2.0"),
    ).toBe("1.1.0")
  })

  test("skips prereleases", () => {
    expect(newestAllowedRelease(versions("1.0.0", "1.1.0-rc.1"), "1.1.0-rc.1")).toBeUndefined()
    expect(newestAllowedRelease(versions("1.0.0", "1.1.0-rc.1"), "1.1.0")).toBe("1.0.0")
  })

  test("gives nothing when latest is not a stable release or every version is deprecated", () => {
    expect(newestAllowedRelease(versions("1.0.0"), "next")).toBeUndefined()
    expect(newestAllowedRelease(versions(["1.0.0", "old"]), "1.0.0")).toBeUndefined()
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

  test("skips PEP 440 prereleases, dev and post releases and anything that is not three numbers", () => {
    expect(
      newestPypiRelease({
        "1.0.0": live,
        "1.1.0a1": live,
        "1.1.0b2": live,
        "1.1.0rc1": live,
        "1.1.0.dev3": live,
        "1.0.0.post1": live,
        "1.1": live,
        "2.0.0-rc.1": live,
      }),
    ).toBe("1.0.0")
  })

  test("skips a release with no files and gives nothing when none is eligible", () => {
    expect(newestPypiRelease({ "1.0.0": live, "2.0.0": [] })).toBe("1.0.0")
    expect(newestPypiRelease({ "1.0.0": dead, "1.1.0rc1": live })).toBeUndefined()
    expect(newestPypiRelease({})).toBeUndefined()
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

  test("reads a workflow with CRLF line endings the same as one with LF", () => {
    const lines = [
      `      - uses: actions/checkout@${sha} # v4.1.0`,
      "      - uses: actions/setup-node@v4",
    ]
    expect(unreadableActionUses(lines.join("\r\n") + "\r\n")).toEqual([
      "- uses: actions/setup-node@v4",
    ])
  })

  test("ignores local and docker references, comments and the pins it reads", () => {
    const text = [
      "    uses: ./.github/workflows/validation.yml",
      "      - uses: ./.github/actions/tag-release",
      "      - uses: docker://alpine:3",
      `      # uses: actions/checkout@v4`,
      `      - uses: actions/checkout@${sha} # v4.1.0`,
    ].join("\n")
    expect(unreadableActionUses(text)).toEqual([])
  })
})

describe("Pi package ranges", () => {
  test.each([
    ["^0.6.0", "0.7.3", "^0.7.0"],
    ["^0.6.0", "0.6.13", "^0.6.0"],
    ["^2.0.0", "2.14.9", "^2.0.0"],
    ["^2.0.0", "1.9.0", "^2.0.0"],
    ["^0.1.0", "0.1.212", "^0.1.0"],
    // An exact version of an older table becomes the range of its line.
    ["0.6.13", "0.6.14", "^0.6.0"],
    ["2.15.0", "2.14.9", "^2.0.0"],
  ])(
    "a range of %s with release %s becomes %s, never down a line",
    (current, release, expected) => {
      expect(nextRange(current, release)).toBe(expected)
    },
  )

  test("sets the named ranges, keeps the order and the other entries", () => {
    const table = { "pi-web-kit": "^0.5.0", "@scope/b": "^1.0.0", a: "^2.0.0" }
    const moved = withPiPackageVersions(table, new Map([["@scope/b", "^2.0.0"]]))
    expect(Object.entries(moved)).toEqual([
      ["pi-web-kit", "^0.5.0"],
      ["@scope/b", "^2.0.0"],
      ["a", "^2.0.0"],
    ])
    expect(table["@scope/b"]).toBe("^1.0.0")
  })

  test("renders two-space JSON with a final newline", () => {
    expect(renderPiPackages({ a: "^1.0.0", b: "^2.0.0" })).toBe(
      '{\n  "a": "^1.0.0",\n  "b": "^2.0.0"\n}\n',
    )
  })

  test.each(["^1.0.0", "^4.0.0", "^0.5.0", "^0.0.7", "^2026.0.0"])(
    "%s is a minimum version",
    (range) => {
      expect(isCaretBoundary(range)).toBe(true)
    },
  )

  test.each([
    "1.2.3",
    "^1.2.3",
    "~1.0.0",
    ">=1.0.0",
    "*",
    "latest",
    "^1",
    "^0.0",
    "^0.5.2",
    "^1.0.0-rc.1",
  ])("%s is not a minimum version", (range) => {
    expect(isCaretBoundary(range)).toBe(false)
  })
})

describe("PyPI package ranges", () => {
  test.each([
    ["1.0.9", ">=1.0.0,<2.0.0"],
    ["2.4.1", ">=2.0.0,<3.0.0"],
    ["0.6.2", ">=0.6.0,<0.7.0"],
    ["0.0.5", ">=0.0.5,<0.0.6"],
  ])("%s is on the line %s", (release, range) => {
    expect(pypiRange(release)).toBe(range)
  })

  test("a range covers the line of its release and nothing else, as the zeroed caret does", () => {
    for (const release of ["1.0.9", "0.6.2", "0.0.5"]) {
      const [lower = "", upper = ""] = pypiRange(release)
        .split(",")
        .map((bound) => bound.replace(/^[<>=]+/, ""))
      expect(Bun.semver.satisfies(release, `>=${lower} <${upper}`)).toBe(true)
      expect(Bun.semver.satisfies(upper, `>=${lower} <${upper}`)).toBe(false)
      expect(Bun.semver.satisfies(release, caretRange(release))).toBe(true)
      expect(Bun.semver.satisfies(upper, caretRange(release))).toBe(false)
    }
  })

  test.each([">=1.0.0,<2.0.0", ">=0.6.0,<0.7.0", ">=0.0.5,<0.0.6"])(
    "%s is a minimum version",
    (range) => {
      expect(isPypiRange(range)).toBe(true)
      expect(parsePypiRange(range)).toBeDefined()
    },
  )

  test.each([
    "1.0.9",
    "==1.0.9",
    "~=1.0",
    ">=1.0.0",
    ">=1.0.0,<3.0.0",
    ">=1.2.0,<2.0.0",
    ">=1.0.0,<1.1.0",
    ">=0.0.5,<0.1.0",
    "<2.0.0,>=1.0.0",
    "*",
  ])("%s is not a minimum version", (range) => {
    expect(isPypiRange(range)).toBe(false)
  })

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
    ["1.4.5", "1"],
    ["2.15.0", "2"],
    ["0.6.2", "0.6"],
    ["0.0.5", "0.0.5"],
    ["2026.10.24", "2026"],
  ])("%s is held as the prefix %s", (release, version) => {
    expect(miseVersion(release)).toBe(version)
  })

  test.each(["1", "2", "2026", "0.6", "0.12", "0.0.5"])("%s is a minimum version", (version) => {
    expect(isMiseVersion(version)).toBe(true)
  })

  test.each(["1.4.5", "2.15.0", "1.4", "0", "0.0", "0.6.2", "latest", "lts", "^1", ">=1", ""])(
    "%s is not a minimum version",
    (version) => {
      expect(isMiseVersion(version)).toBe(false)
    },
  )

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
