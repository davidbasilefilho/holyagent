/**
 * The emails the agent runtimes configure for their commits: Claude Code's, and the one Codex puts
 * in its `Co-authored-by` trailer (`codex-rs/ext/git-attribution/src/world_state.rs`).
 */
const AGENT_EMAILS: ReadonlyArray<string> = ["noreply@anthropic.com", "noreply@openai.com"]

/** The names the agent runtimes configure; a person whose name merely contains one is not one. */
const AGENT_NAMES: ReadonlyArray<string> = ["claude", "claude code", "codex"]

/**
 * True for exactly the identity an agent runtime configures, which never belongs to the user: the
 * emails `noreply@anthropic.com` and `noreply@openai.com`, or the name "Claude", "Claude Code" or
 * "Codex" (any letter case, any run of spaces, tabs or non-breaking spaces between the words
 * counting as one space). A person whose name only contains one, such as "Claude Dupont", is not an
 * agent.
 */
export const looksLikeAgent = (identity: { readonly name: string; readonly email: string }) =>
  AGENT_EMAILS.includes(identity.email.trim().toLowerCase()) ||
  AGENT_NAMES.includes(identity.name.replace(/\s+/g, " ").trim().toLowerCase())

/**
 * True when the process runs in a claude.ai cloud session (`CLAUDE_CODE_REMOTE=true`), where git's
 * committer is the platform's Claude and the author has to be set to the user.
 */
export const inCloudSession = (env: Readonly<Record<string, string | undefined>>): boolean =>
  env["CLAUDE_CODE_REMOTE"] === "true"

/**
 * The name and email of a `git var GIT_AUTHOR_IDENT` line (`Name <email> <timestamp> <zone>`), or
 * undefined for a line of another shape.
 */
export const parseIdent = (
  line: string,
): { readonly name: string; readonly email: string } | undefined => {
  const match = /^(.*) <([^<>]*)> \d+ [+-]\d{4}$/.exec(line.trim())
  return match === null ? undefined : { name: match[1] ?? "", email: match[2] ?? "" }
}
