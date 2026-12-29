import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { isWriter, RoleTask, routeFor } from "@holyagent/core/domain/route.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { agyPluginFiles } from "../src/setup/agy/assets.ts"

const agents = agyPluginFiles().filter(({ path }) => path.startsWith("agents/"))

let root: string
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

describe("an Assignment under the agy host", () => {
  /** An Intent in a new project, and the commands an agy root runs there. */
  const project = async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-agy-host-")))
    const cli = (...argv: ReadonlyArray<string>) =>
      Effect.runPromise(
        run(
          argv,
          {
            cwd: root,
            env: { HOME: root, HOLYAGENT_HOST: "agy" },
            stdin: Effect.die("no command here reads stdin"),
          },
          "agent",
        ),
      )
    await cli("intent", "create", "--objective", "Parse everything")
    const dispatch = async (roleTask: RoleTask) => {
      const draft = [
        "--role-task",
        roleTask,
        "--objective",
        `Do ${roleTask}`,
        ...(roleTask === "Worker.implementation" ? ["--decides", "how to structure it"] : []),
      ]
      const paths = isWriter(roleTask) ? ["--ownership-path", `src/${roleTask}.ts`] : []
      const criterion = ["--criterion", "blocking:behavior:It is done"]
      const result = await cli("assignment", "dispatch", ...draft, ...criterion, ...paths)
      expect(result.stderr).toBe("")
      return decode(`${result.stdout.split("\nprompt:\n")[0]}\n`) as Record<string, unknown>
    }
    return { cli, dispatch }
  }

  test("starts every role on the plugin's agent of its tier and kind, with no model or effort", async () => {
    const { dispatch } = await project()
    for (const roleTask of RoleTask.literals) {
      const dispatched = await dispatch(roleTask)
      expect(dispatched["agent"]).toBe(`holyagent-${routeFor(roleTask).baseAgent}`)
      const agent = agents.find(({ path }) => path === `agents/${String(dispatched["agent"])}.md`)
      expect(agent?.content.includes("  - edit_file\n"), roleTask).toBe(isWriter(roleTask))
      expect(dispatched).not.toHaveProperty("model")
      expect(dispatched).not.toHaveProperty("effort")
    }
  }, 60_000)

  test("a plugin an earlier version set up gets the agent it has, and its heavy copy is the heavy agent", async () => {
    const { cli, dispatch } = await project()
    const plugin = join(root, ".gemini", "config", "plugins", "holyagent", "agents")
    await Bun.write(join(plugin, "holyagent-worker-debugging.md"), "earlier")
    const { id, agent, note } = await dispatch("Worker.debugging")
    expect(agent).toBe("holyagent-worker-debugging")
    expect(note).toContain("holyagent setup agy")
    const heavy = ["--agent", "conversation-1", "--type", "holyagent-worker-debugging-heavy"]
    expect((await cli("assignment", "record", String(id), ...heavy)).code).toBe(0)
    const shown = await cli("assignment", "show", String(id), "--full")
    expect(decode(shown.stdout)).toMatchObject({
      launch: { host: "agy", tier: "heavy", kind: "writer" },
    })
    // Once setup has written the new agents, they are what a dispatch names.
    await Bun.write(join(plugin, "holyagent-default-writer.md"), "current")
    const next = await dispatch("Worker.implementation")
    expect(next["agent"]).toBe("holyagent-default-writer")
    expect(next).not.toHaveProperty("note")
  }, 60_000)

  test("records the heavy agent of the printed kind with its tier, and refuses another kind by the names to launch", async () => {
    const { cli, dispatch } = await project()
    const { id, agent } = await dispatch("Worker.implementation")
    expect(agent).toBe("holyagent-default-writer")
    const record = (type: string) =>
      cli("assignment", "record", String(id), "--agent", "conversation-1", "--type", type)

    const refused = await record("holyagent-default-reader")
    expect(refused.code).toBe(2)
    expect(refused.stdout).toContain("holyagent-default-writer")
    expect(refused.stdout).not.toContain("holyagent:")

    expect((await record("holyagent-heavy-writer")).code).toBe(0)
    const shown = await cli("assignment", "show", String(id), "--full")
    expect(decode(shown.stdout)).toMatchObject({
      launch: { host: "agy", tier: "heavy", kind: "writer" },
    })
  }, 60_000)
})
