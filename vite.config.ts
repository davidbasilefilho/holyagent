/**
 * The tasks of `vp run`, for `scripts/test-cache.ts` alone: one for each test file named in
 * `HOLYAGENT_TEST_FILES`, and `tests`, which runs them all. Without the variable there are none, so
 * nothing else in the repository runs through Vite+.
 */
const files = (process.env["HOLYAGENT_TEST_FILES"] ?? "").split("\n").filter((file) => file !== "")

/** Runs Vite+ itself, which cannot watch the files of a run inside another run that is watched. */
const STARTS_VITE = "scripts/test-cache.test.ts"

export default {
  run: {
    tasks: {
      ...Object.fromEntries(
        files.map((file) => [
          file,
          { command: `bun test --timeout 30000 ./${file}`, cache: file !== STARTS_VITE },
        ]),
      ),
      tests: { command: "echo done", dependsOn: files },
    },
  },
}
