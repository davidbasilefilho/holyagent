/**
 * The tasks of `vp run`, for `scripts/test-cache.ts` alone: one for each test file named in
 * `HOLYAGENT_TEST_FILES`, and `tests`, which runs them all. Without the variable there are none, so
 * nothing else in the repository runs through Vite+.
 */
const files = (process.env["HOLYAGENT_TEST_FILES"] ?? "").split("\n").filter((file) => file !== "")

export default {
  run: {
    tasks: {
      ...Object.fromEntries(
        files.map((file) => [file, { command: `bun test --timeout 30000 ./${file}` }]),
      ),
      tests: { command: "echo done", dependsOn: files },
    },
  },
}
