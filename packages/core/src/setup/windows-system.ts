import { win32 } from "node:path"

import type { nodeFileSystem } from "../ports/filesystem.ts"
import { comparableToolPath } from "./shell.ts"

/**
 * Resolve the OS-owned NT SystemRoot alias, not a user-supplied drive or environment variable.
 * GLOBALROOT is used only for this fixed lookup. Never pass such a path to a child process.
 */
export const windowsSystem32 = (fs: Pick<typeof nodeFileSystem, "realpathSync">) => {
  const root = comparableToolPath(
    win32,
    fs.realpathSync(String.raw`\\?\GLOBALROOT\SystemRoot\System32`),
  )
  return /^[a-z]:\\[^:]+\\system32$/i.test(root) && !/["<>|?*\p{Cc}]/u.test(root) ? root : undefined
}
