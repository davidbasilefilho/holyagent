import { expect, test } from "bun:test"

import { publicCommandHelp } from "../src/cli/public-help.ts"
import { PUBLIC_SETUP_COMMANDS } from "../src/cli/setup.ts"

const optionLines = (help: string) => {
  const lines = help.split("\n")
  const start = lines.indexOf("Options:") + 1
  const end = lines.findIndex((line, index) => index >= start && line === "")
  return lines.slice(start, end === -1 ? undefined : end)
}

test("every setup help starts its option descriptions in one column, past the longest label", () => {
  const setups = PUBLIC_SETUP_COMMANDS.filter((command) => command.path[0] === "setup")
  expect(setups.map((command) => command.path.join(" "))).toContain("setup claude")
  for (const command of setups) {
    const options = optionLines(publicCommandHelp(command))
    expect(options.length).toBeGreaterThan(1)
    const columns = options.map((line) => {
      const match = /^ {2}(\S+(?: \S+)*?) {2,}(\S.*)$/.exec(line)
      expect(match, `${command.path.join(" ")}: ${JSON.stringify(line)}`).not.toBeNull()
      return line.length - (match?.[2]?.length ?? 0)
    })
    expect(new Set(columns).size).toBe(1)
  }
})
