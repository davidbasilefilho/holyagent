import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { INSTRUCTIONS_ROOT } from "../packages/runtime/src/instructions/families.ts"

describe.each(["gpt-6", "gpt-6.2", "kimi-k3.1", "minimax-m4", "glm-5.4"])(
  "Pi search policy: %s",
  (family) => {
    const section = (path: string) => Bun.file(join(INSTRUCTIONS_ROOT, family, path)).text()

    test("keeps the shared search rule usable without FFF for the root and the specialists, and reports unexpected failures", async () => {
      const text = await section("shared/search.md")
      expect(text).toMatch(/FFF is enabled and available/i)
      expect(text).toMatch(/FFF is disabled or not offered on the host/i)
      expect(text).toMatch(/shell.*`rg` and `fd`/i)
      expect(text).toMatch(/built-in `find` and `grep` through codemode/i)
      expect(text).toMatch(/always passing `rg` a path, because it waits on stdin without one/i)
      expect(text).toMatch(/Report unexpectedly missing or failing FFF tools as a setup problem/i)
    })

    test("states the search rule in no other file", async () => {
      for (const path of ["root/workflows.md", "specialist/working.md"])
        expect({ path, found: /FFF is enabled and available/i.test(await section(path)) }).toEqual({
          path,
          found: false,
        })
    })
  },
)
