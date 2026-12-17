/**
 * The file name of the TUI bundle, beside the CLI bundle in the plugin's and the package's
 * `scripts`.
 */
export const TUI_BUNDLE = "setup-tui.js"

/** The setup interface's entry source, relative to the repository root. */
export const TUI_SOURCE = "packages/runtime/src/setup/tui/entry.tsx"

/**
 * The name of the package.json that setup writes beside the lockfile it installs from. It lives
 * here, not in `lock.ts`, which runs at build time as a Bun macro, so the CLI imports none of it.
 */
export const TUI_MANIFEST_NAME = "holyagent-setup-tui"
