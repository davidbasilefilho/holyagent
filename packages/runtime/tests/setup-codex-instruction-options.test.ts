import { expect, test } from "bun:test"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { setupCodex } from "../src/setup/codex/setup.ts"
import { codexStartupConfig } from "../src/setup/codex/startup.ts"
import { fakeShell, scratch } from "./setup-fixture.ts"

test.each([true, false])(
  "plugins=false stops Codex setup without writes (dry run: %s)",
  async (dryRun) => {
    const fixture = await scratch("holyagent-codex-plugin-opt-out-")
    try {
      const home = fixture.directory
      const config = join(home, "config.toml")
      const original = `${codexStartupConfig()}[features]\nplugins = false\n`
      await Bun.write(config, original)
      const shell = fakeShell({ commands: ["codex"] })
      const result = await Effect.runPromise(
        setupCodex({ HOME: home }, { home, dryRun }).pipe(Effect.provide(shell.layer), Effect.flip),
      )
      expect(result.detail).toContain("[features] plugins = false")
      expect(await Bun.file(config).text()).toBe(original)
      expect(await readdir(home)).toEqual(["config.toml"])
      expect(shell.calls).toEqual([])
    } finally {
      await fixture.remove()
    }
  },
)
