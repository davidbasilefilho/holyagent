import { sha256Hex } from "@holyagent/core/platform/index.ts"

/**
 * The root text as one `developer_instructions` line of a profile's `config.toml`, for a profile
 * whose `AGENTS.md` is a link. The link often leads to one file that every coding agent reads, so
 * setup writes nothing through it. Codex gives the model `developer_instructions` beside the
 * `AGENTS.md` it reads through the link itself (Codex 0.180.0, `codex-rs/core/src/session/mod.rs`
 * and `codex-rs/codex-home/src/instructions/mod.rs`), so a change of the shared text arrives with
 * no copy to renew. An `AGENTS.override.md` would replace the shared text and need such a copy.
 */

/** The receipt key that holds the digest of the line setup wrote. */
export const CONFIG_LINE_RECEIPT = "config.toml#developer-instructions"

const note =
  "# HolyAgent's root instructions, here because this profile's AGENTS.md is a link. `holyagent setup codex` updates them."

// One line, and no end marker: Codex adds its own root keys right after the last one, which would
// put them inside a marked block.
const configLines = /^developer_instructions = "(?:[^"\\\r\n]|\\.)*"$/gm

/** The line that carries `text`. */
export const configLine = (text: string): string =>
  `developer_instructions = ${JSON.stringify(text.trimEnd())}`

/** The line of `config` that has one of `digests`, or undefined when there is none. */
export const ownConfigLine = (
  config: string,
  digests: ReadonlyArray<string | undefined>,
): string | undefined =>
  config.match(configLines)?.find((line) => digests.includes(sha256Hex(line)))

const newlineOf = (config: string) => (config.includes("\r\n") ? "\r\n" : "\n")

/** `config` with `line` at its top, since a root key must come before the first table. */
export const withConfigLine = (config: string, line: string): string => {
  const newline = newlineOf(config)
  return `${note}${newline}${line}${newline}${config === "" ? "" : newline}${config}`
}

/** `config` without `line` and what {@link withConfigLine} put around it. */
export const withoutConfigLine = (config: string, line: string): string => {
  const newline = newlineOf(config)
  const at = config.indexOf(line)
  const above = config.slice(0, at)
  const head = above.endsWith(note + newline) ? above.slice(0, -(note + newline).length) : above
  let tail = config.slice(at + line.length)
  if (tail.startsWith(newline)) tail = tail.slice(newline.length)
  if (head === "" && tail.startsWith(newline)) tail = tail.slice(newline.length)
  return head + tail
}
