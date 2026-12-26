// The contract between the main process, the preload script and the renderer. Both sides import
// these types, so the bridge is typed from end to end; the renderer reaches the main process only
// through `window.tide`, which `src/preload/index.ts` exposes.

/** The IPC channels, in one place so the two sides cannot drift apart. */
export const CHANNELS = {
  info: "tide:info",
  command: "tide:command",
} as const

/** What the native menu can ask the renderer to do. */
export type Command =
  | "new-task"
  | "toggle-timer"
  | "stop-timer"
  | "toggle-review"
  | "show-shortcuts"

/** The commands, in the order the menu lists them. */
export const COMMANDS: ReadonlyArray<Command> = [
  "new-task",
  "toggle-timer",
  "stop-timer",
  "toggle-review",
  "show-shortcuts",
]

/** Facts about the app and the machine it runs on. */
export interface AppInfo {
  readonly name: string
  readonly version: string
  /** `process.platform`: `darwin`, `win32` or `linux`. */
  readonly platform: string
  /** The vision this window shows, 1 to 5. */
  readonly vision: number
}

/** The API the preload script exposes to the renderer as `window.tide`. */
export interface TideApi {
  /** Asks the main process for {@link AppInfo}. */
  readonly getInfo: () => Promise<AppInfo>
  /** Calls `listener` for each menu command; the returned function stops listening. */
  readonly onCommand: (listener: (command: Command) => void) => () => void
}
