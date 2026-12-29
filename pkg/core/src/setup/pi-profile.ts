import { posix } from "node:path"
import { fileURLToPath } from "node:url"

/** Normalize the user profile spellings recognized by Pi's native getAgentDir. */
export const normalizePiProfilePath = (input: string, home: string): string => {
  if (input === "~") return home
  if (input.startsWith("~/")) return posix.join(home, input.slice(2))
  if (input.startsWith("file://")) return fileURLToPath(input, { windows: false })
  return input
}
