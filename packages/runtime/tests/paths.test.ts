import { describe, expect, test } from "bun:test"

import {
  firstOverlap,
  OwnershipPath,
  ownershipProblem,
  pathProblem,
  pathsOverlap,
  PortablePath,
  WHOLE_TREE,
} from "@holyagent/core/domain/paths.ts"
import { Schema } from "effect"

describe("portable paths", () => {
  test.each(["src/a.ts", "packages/runtime", "a/b.c/d", "README.md"])("accepts %s", (path) => {
    expect(pathProblem(path)).toBeUndefined()
    expect(Schema.decodeUnknownSync(PortablePath)(path)).toBe(path)
  })

  test.each([
    "/etc/passwd",
    "../outside",
    "src/../../outside",
    "./src",
    "src//a",
    "src/",
    "",
    "a\\b",
    "C:/x",
    "src/a.",
    "a?b",
  ])("rejects %p", (path) => {
    expect(pathProblem(path)).toBeDefined()
    expect(() => Schema.decodeUnknownSync(PortablePath)(path)).toThrow()
  })
})

describe("ownership paths", () => {
  test("the whole tree is an ownership path but still no portable file path", () => {
    expect(ownershipProblem(WHOLE_TREE)).toBeUndefined()
    expect(Schema.decodeUnknownSync(OwnershipPath)(".")).toBe(".")
    expect(pathProblem(".")).toBeDefined()
    expect(() => Schema.decodeUnknownSync(PortablePath)(".")).toThrow()
  })

  test.each(["./", "./src", "src/.", "..", "/", ""])("still rejects %p", (path) => {
    expect(ownershipProblem(path)).toBeDefined()
    expect(() => Schema.decodeUnknownSync(OwnershipPath)(path)).toThrow()
  })

  test("the whole tree overlaps every path", () => {
    expect(pathsOverlap(".", "src/a.ts")).toBe(true)
    expect(pathsOverlap("docs", ".")).toBe(true)
    expect(firstOverlap(["."], ["x/y"])).toBe(".")
  })
})

describe("overlap", () => {
  test("equal paths, directory prefixes and case differences overlap", () => {
    expect(pathsOverlap("src/a.ts", "src/a.ts")).toBe(true)
    expect(pathsOverlap("src", "src/a.ts")).toBe(true)
    expect(pathsOverlap("src/a.ts", "src")).toBe(true)
    expect(pathsOverlap("SRC/A.ts", "src/a.TS")).toBe(true)
  })

  test("a shared name prefix is not a directory prefix", () => {
    expect(pathsOverlap("src", "src2/a.ts")).toBe(false)
    expect(pathsOverlap("src/a.ts", "src/b.ts")).toBe(false)
    expect(firstOverlap(["x/y", "src"], ["src/a.ts"])).toBe("src")
    expect(firstOverlap(["x"], ["y"])).toBeUndefined()
  })
})
