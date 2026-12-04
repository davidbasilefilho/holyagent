import type { ShellResult } from "./shell.ts"

/** One managed file that requires a separate decision before setup can replace it. */
export interface ManagedSetupConflict {
  readonly file: string
  readonly detail: string
  /** Delegation conflicts are resolved independently of managed instruction files. */
  readonly delegation?: "preserve-required" | "repairable" | "preserved"
  /** Root instructions have a separate, preserve-first Codex decision. */
  readonly rootInstructions?: true
}

/** What a setup or doctor run did, as lines to print and whether every part succeeded. */
export interface Report {
  readonly lines: ReadonlyArray<string>
  readonly ok: boolean
  readonly managedConflicts?: ReadonlyArray<ManagedSetupConflict>
}

/** A report line for something that was added or would be. */
export const added = (text: string) => `+ ${text}`
/** A report line for something already in place. */
export const present = (text: string) => `= ${text}`
/** A report line for a step that was left out, with the reason. */
export const skipped = (text: string) => `- ${text}`
/** A report line that asks the user to do something. */
export const hint = (text: string) => `~ ${text}`

/** A report line for a command that failed, with the first line of its output. */
export const failed = (what: string, result: ShellResult) => {
  const detail = (result.stderr || result.stdout).trim().split("\n")[0] ?? ""
  return `! ${what}: failed (exit ${result.exitCode})${detail === "" ? "" : `: ${detail}`}`
}

/** Renders a JSON value on one line for report lines. */
export const show = (value: unknown): string => JSON.stringify(value) ?? String(value)

/** A doctor line for a check that passed. */
export const pass = (name: string, detail: string) => `ok   ${name}: ${detail}`
/** A doctor line for a check that failed; a report is not ok while one of these is in it. */
export const fail = (name: string, detail: string) => `FAIL ${name}: ${detail}`
