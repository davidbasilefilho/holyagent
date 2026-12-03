import { posix, win32 } from "node:path"
import { fileURLToPath } from "node:url"

/** Normalize the user profile spellings recognized by Pi's native getAgentDir. */
export const normalizePiProfilePath = (
  input: string,
  home: string,
  platform = process.platform,
): string => {
  const windows = platform === "win32"
  const path = windows ? win32 : posix
  if (input === "~") return home
  if (input.startsWith("~/") || (windows && input.startsWith("~\\")))
    return path.join(home, input.slice(2))
  if (input.startsWith("file://")) return fileURLToPath(input, { windows })
  if (windows && !input.includes("\\")) {
    const [, drive, suffix = ""] = /^\/(?:mnt\/|cygdrive\/)?([a-z])(?:\/(.*))?$/i.exec(input) ?? []
    if (drive !== undefined) return `${drive.toUpperCase()}:\\${suffix.replaceAll("/", "\\")}`
  }
  return input
}
