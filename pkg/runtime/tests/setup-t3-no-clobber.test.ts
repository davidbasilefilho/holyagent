import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { restoreSettings } from "@holyagent/core/setup/t3-settings.ts"
import { Effect } from "effect"

test.each([false, true])(
  "rolling back a newly-created settings file preserves a newer save (save: %s)",
  async (savedAgain) => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-t3-no-clobber-"))
    try {
      const file = join(directory, "settings.json")
      const torn = '{"torn": '
      const newer = '{"t3Saved":true}'
      await writeFile(file, torn, { flag: "wx" })
      const observed = await readFile(file, "utf8")
      expect(observed).toBe(torn)
      if (savedAgain) await writeFile(file, newer)

      // Exercise the real conditional removal without Pi discovery, user config,
      // record setup or host detection. Cleanup follows the awaited restore, not a hook.
      expect(await Effect.runPromise(restoreSettings(file, undefined, observed))).toBe(!savedAgain)
      if (savedAgain) expect(await readFile(file, "utf8")).toBe(newer)
      else await expect(readFile(file, "utf8")).rejects.toMatchObject({ code: "ENOENT" })
    } finally {
      await rm(directory, { force: true, recursive: true })
    }
  },
)
