import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Schema } from "effect"

const repository = "davidbasilefilho/holyagent"
const template = Bun.file(
  new URL("../docs/maintain/examples/main-source-policy.yml", import.meta.url),
)
const Gate = Schema.Struct({
  name: Schema.Literal("Trusted HolyAgent main source"),
  on: Schema.Struct({
    pull_request: Schema.Struct({
      types: Schema.Array(Schema.String),
      branches: Schema.Array(Schema.String),
    }),
  }),
  permissions: Schema.Struct({}),
  jobs: Schema.Struct({
    "trusted-main-source": Schema.Struct({
      "runs-on": Schema.Literal("ubuntu-latest"),
      "timeout-minutes": Schema.Number,
      steps: Schema.Tuple([
        Schema.Struct({ name: Schema.String, shell: Schema.Literal("bash"), run: Schema.String }),
      ]),
    }),
  }),
})
const workflow = Schema.decodeUnknownSync(Gate)(Bun.YAML.parse(await template.text()), {
  onExcessProperty: "error",
})
const [step] = workflow.jobs["trusted-main-source"].steps

test("the managed gate has no checkout, write permissions, secret inputs or skipped job path", () => {
  expect(workflow.on.pull_request).toEqual({
    types: ["opened", "synchronize", "reopened", "edited"],
    branches: ["main"],
  })
  expect(workflow.permissions).toEqual({})
  expect(step.run).not.toMatch(/\$\{\{|GITHUB_TOKEN|checkout|secrets\./)
})

test.skipIf(process.platform !== "linux")(
  "the managed gate executes against PR metadata and fails closed without running head code",
  async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-main-source-"))
    try {
      const path = join(directory, "event.json")
      const pr = (head: unknown, baseRef = "main", number = 1) => ({
        repository: { full_name: repository },
        pull_request: {
          number,
          state: "open",
          head,
          base: { ref: baseRef, repo: { full_name: repository } },
        },
      })
      const correct = { ref: "next", repo: { full_name: repository }, sha: "a".repeat(40) }
      const cases = [
        { name: "protected source", payload: pr(correct), code: 0 },
        {
          name: "fork named next at the allowed SHA",
          payload: pr({ ...correct, repo: { full_name: "fork/holyagent" } }, "main", 2),
          code: 1,
        },
        { name: "missing source", payload: pr({ ...correct, repo: null }), code: 1 },
        {
          name: "work branch at the allowed SHA",
          payload: pr({ ...correct, ref: "work/update" }, "main", 3),
          code: 1,
        },
        { name: "wrong ref case", payload: pr({ ...correct, ref: "DEV" }), code: 1 },
        { name: "wrong target", payload: pr(correct, "dev"), code: 1 },
        { name: "no PR", payload: {}, code: 1 },
        { name: "unexpected event", payload: pr(correct), event: "push", code: 1 },
      ] as const
      for (const { name, payload, code, ...options } of cases) {
        await Bun.write(path, JSON.stringify(payload))
        const result = await $`bash -e -u -o pipefail -c ${step.run}`
          .env({
            ...process.env,
            GITHUB_EVENT_NAME: "event" in options ? options.event : "pull_request",
            GITHUB_EVENT_PATH: path,
          })
          .quiet()
          .nothrow()
        expect(result.exitCode, name).toBe(code)
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  },
)
