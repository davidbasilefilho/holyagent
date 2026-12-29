const FORMS = "give an https:// or ssh:// URL, or user@host:path"

/**
 * Where a remote may point: an `https://` or `ssh://` URL, or an scp-style `user@host:path`.
 * Everything else is refused: `file://`, `http://`, `git://` and local paths (they would let a
 * remote read or write this machine or send the records in the clear), `ext::` transports (they run
 * commands), and a word that starts with `-` (it would be read as an option). The URL is stored in
 * `.git/config`, so an https URL carries no userinfo (a token, or a password hidden by
 * percent-encoding), no query and no fragment: a credential helper or an ssh key serves the push.
 * An ssh host never starts with `-`, which ssh would read as an option. Returns the reason, or
 * undefined when git may use the URL. Every sync checks the URLs git would use against it, so a
 * remote set by other means (or by an earlier version, which accepted any character git does) is
 * held to this rule and no stricter one. A URL that is also saved is held to
 * {@link savedRemoteProblem}.
 */
export const remoteProblem = (url: string): string | undefined => {
  if (url !== url.trim() || /[\s\p{Cc}]/u.test(url))
    return "the URL has whitespace or control characters"
  if (url.startsWith("-")) return "the URL starts with a dash"
  if (/^[a-z][a-z0-9+.-]*::/i.test(url)) return "remote helper transports are not allowed"
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url)?.[1]?.toLowerCase()
  if (scheme === undefined) {
    const scp = /^[\w.-]+@([\w.-]+):\S/.exec(url)
    if (scp === null) return FORMS
    return scp[1]?.startsWith("-") === true ? "the host starts with a dash" : undefined
  }
  if (scheme !== "https" && scheme !== "ssh") return `${scheme}:// is not allowed: ${FORMS}`
  if (/[?#]/.test(url)) return "the URL has a query or a fragment"
  const [authority = "", path = ""] = url.slice(scheme.length + 3).split(/\/(.*)/s)
  if (path === "") return "the URL has no path"
  const at = authority.lastIndexOf("@")
  if (scheme === "https" && at >= 0)
    return "the URL carries a username or password: use a git credential helper instead"
  if (scheme === "ssh" && authority.slice(0, at + 1).includes(":"))
    return "the URL carries a password: use an ssh key instead"
  const host = authority.slice(at + 1).replace(/:\d*$/, "")
  if (host === "") return "the URL has no host"
  return host.startsWith("-") || authority.startsWith("-")
    ? "the host starts with a dash"
    : undefined
}

/**
 * What a URL that is saved (`telemetry remote` and setup write it to the file every harness adopts
 * it from, and a cloud environment's setup line carries it as `--telemetry-remote`) must also meet,
 * on top of {@link remoteProblem}: the line is run by a shell as root, so the URL may hold only
 * characters a shell treats as plain text. A remote git already uses is not held to this: a sync
 * checks it with {@link remoteProblem} alone. Returns the reason, or undefined when the URL can be
 * saved.
 */
export const savedRemoteProblem = (url: string): string | undefined =>
  remoteProblem(url) ??
  (/[^A-Za-z0-9._~:/@%+=,-]/.test(url)
    ? "the URL has a character that cannot be saved as plain text on a setup line (only letters, digits and . _ ~ : / @ % + = , - can), such as $, `, ;, |, &, a quote, a bracket, a parenthesis or a letter outside ASCII"
    : undefined)

/** A repository on github.com, as its owner and name. */
export interface GithubRepository {
  readonly owner: string
  readonly name: string
}

const NAME = "[A-Za-z0-9_.-]+"
const GITHUB_FORMS: ReadonlyArray<RegExp> = [
  new RegExp(`^https://github\\.com/(${NAME})/(${NAME}?)(?:\\.git)?/?$`, "i"),
  new RegExp(`^ssh://(?:git@)?github\\.com(?::22)?/(${NAME})/(${NAME}?)(?:\\.git)?/?$`, "i"),
  new RegExp(`^[\\w.-]+@github\\.com:(${NAME})/(${NAME}?)(?:\\.git)?/?$`, "i"),
]

/**
 * The github.com repository a remote URL names, or undefined for any other host (a GitHub
 * Enterprise host included: only github.com is used for a pull request) or an owner or name that is
 * not plain. Call it on a URL that passed {@link remoteProblem}.
 */
export const githubRepository = (url: string): GithubRepository | undefined => {
  for (const form of GITHUB_FORMS) {
    const found = form.exec(url)
    const owner = found?.[1]
    const name = found?.[2]
    if (owner !== undefined && name !== undefined && !/^\.+$/.test(owner) && !/^\.+$/.test(name))
      return { owner, name }
  }
  return undefined
}
