import { render } from "@opentui/solid"

import { VISIONS } from "./visions.ts"

// `bun run start <n>` runs vision <n> (1 to 5) full screen; Ctrl+C quits.
const number = Number(process.argv[2] ?? "1")
const Vision = VISIONS[number]
if (Vision === undefined) {
  console.error("usage: bun run start <1-5>")
  process.exit(2)
}

await render(() => <Vision />, { exitOnCtrlC: true })
