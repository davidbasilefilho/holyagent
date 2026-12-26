// Preloaded into the main process (`electron --require <this file> <app>`), before the app's own
// code runs, so the capture sees every error the main process logs or throws, from its first line.
// It writes one JSON line per error to the file named by BENCHMARK_MAIN_LOG. A handler on
// `uncaughtException` and `unhandledRejection` also keeps Electron from opening its error dialog,
// which would block a window nobody is looking at.
const { appendFileSync } = require("node:fs")
const { format } = require("node:util")

const file = process.env.BENCHMARK_MAIN_LOG
const record = (kind, text) => {
  if (file !== undefined) appendFileSync(file, `${JSON.stringify({ kind, text })}\n`)
}

const original = console.error.bind(console)
console.error = (...values) => {
  record("console.error", format(...values))
  original(...values)
}
process.on("uncaughtException", (error) =>
  record(
    "uncaught exception",
    error instanceof Error ? `${error.name}: ${error.message}` : String(error),
  ),
)
process.on("unhandledRejection", (reason) =>
  record(
    "unhandled rejection",
    reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason),
  ),
)
