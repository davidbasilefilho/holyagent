import { describe, expect, test } from "bun:test"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { dispatchBlock } from "../src/domain/readiness.ts"
import { assignment, NOW, project, running } from "./fixtures.ts"

describe("operational scheduling ownership", () => {
  const operationalResources = [{ kind: "local-path", target: join(tmpdir(), "agent") }] as const

  test("allows an operational-only writer when no writer is running", () => {
    const row = assignment({ operationalResources, ownershipPaths: [] })
    expect(dispatchBlock(project([row]), row)).toBeUndefined()
  })

  const specialist = (workTree?: string) => ({
    agentId: "other",
    model: "sonnet" as const,
    effort: "high" as const,
    startedAt: NOW,
    ...(workTree === undefined ? {} : { workTree }),
  })
  const elsewhere = join(tmpdir(), "elsewhere")
  const target = (path: string) => [{ kind: "local-path" as const, target: path }]
  const conflict = (block: ReturnType<typeof dispatchBlock>) =>
    block?._tag === "OwnershipConflict" ? block.path : block?._tag

  test("writers in different worktrees with unrelated operational targets both start", () => {
    const row = assignment({ ownershipPaths: [], operationalResources: target(elsewhere) })
    const other = running({
      id: "assignment-other",
      ownershipPaths: [],
      operationalResources: target(join(tmpdir(), "agent")),
      specialist: specialist("first-tree"),
    })
    expect(dispatchBlock(project([row, other]), row, undefined, "different-tree")).toBeUndefined()
    // The running writer owns repository paths in its own work tree as well.
    const owner = running({ id: "assignment-owner", specialist: specialist("first-tree") })
    expect(dispatchBlock(project([row, owner]), row, undefined, "different-tree")).toBeUndefined()
  })

  test("overlapping operational targets conflict, whichever work tree runs them", () => {
    const row = assignment({ ownershipPaths: [], operationalResources: target(elsewhere) })
    const nested = running({
      id: "assignment-other",
      ownershipPaths: [],
      operationalResources: target(join(elsewhere, "inner", "file")),
      specialist: specialist("first-tree"),
    })
    expect(conflict(dispatchBlock(project([row, nested]), row, undefined, "different-tree"))).toBe(
      elsewhere,
    )
    const same = running({
      id: "assignment-same",
      ownershipPaths: [],
      operationalResources: target(`${elsewhere}/`),
    })
    expect(conflict(dispatchBlock(project([row, same]), row))).toBe(elsewhere)
  })

  test("an operational target inside the work tree conflicts with the paths a writer owns there", () => {
    const root = join(tmpdir(), "tree-root")
    const row = assignment({
      ownershipPaths: [],
      operationalResources: target(join(root, "src", "a.ts")),
    })
    const owner = running({ id: "assignment-owner", specialist: specialist("tree-one") })
    expect(conflict(dispatchBlock(project([row, owner]), row, undefined, "tree-one", root))).toBe(
      join(root, "src", "a.ts"),
    )
    // Another work tree keeps its own files, and a target outside the root owns none of them.
    expect(dispatchBlock(project([row, owner]), row, undefined, "tree-two", root)).toBeUndefined()
    const outside = assignment({ ownershipPaths: [], operationalResources: target(elsewhere) })
    expect(
      dispatchBlock(project([outside, owner]), outside, undefined, "tree-one", root),
    ).toBeUndefined()
    // A target in another folder of the same tree does not meet the owned file either.
    const sibling = assignment({
      ownershipPaths: [],
      operationalResources: target(join(root, "docs")),
    })
    expect(
      dispatchBlock(project([sibling, owner]), sibling, undefined, "tree-one", root),
    ).toBeUndefined()
  })

  test("a repository writer meets the operational targets that lie in its files, in any work tree", () => {
    const root = join(tmpdir(), "tree-root")
    const row = assignment({ ownershipPaths: ["src"] })
    const external = (path: string) =>
      running({
        id: "assignment-external",
        ownershipPaths: [],
        operationalResources: target(path),
        specialist: specialist("other-tree"),
      })
    expect(
      conflict(
        dispatchBlock(
          project([row, external(join(root, "src", "b.ts"))]),
          row,
          undefined,
          "tree-one",
          root,
        ),
      ),
    ).toBe(join(root, "src", "b.ts"))
    expect(
      dispatchBlock(project([row, external(elsewhere)]), row, undefined, "tree-one", root),
    ).toBeUndefined()
  })

  test("without the work tree's root an operational writer still waits for a writer in its work tree", () => {
    const row = assignment({ ownershipPaths: [], operationalResources: target(elsewhere) })
    const owner = running({ id: "assignment-owner", specialist: specialist("tree-one") })
    expect(dispatchBlock(project([row, owner]), row, undefined, "tree-one")?._tag).toBe(
      "OwnershipConflict",
    )
    expect(dispatchBlock(project([row, owner]), row, undefined, "tree-two")).toBeUndefined()
  })
})
