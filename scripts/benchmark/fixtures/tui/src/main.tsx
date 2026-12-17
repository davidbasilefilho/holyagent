import { render } from "@opentui/solid"

import { Tide } from "./tide.tsx"

await render(() => <Tide number={Number(process.argv[2] ?? "1")} />, { exitOnCtrlC: true })
