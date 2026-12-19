/**
 * One Git step in a command line that throws work away, with what a person confirming it needs to
 * hear.
 */
export interface DestructiveGit {
  /** What the step does, in one line: it names the effect, so the prompt says what is at stake. */
  readonly reason: string
  /**
   * The branches the step deletes or overwrites, when the command names them; empty when it names
   * none, or any it names is `HEAD` or implied. A step with no named branch is never taken for the
   * cleanup of one task.
   */
  readonly branches: ReadonlyArray<string>
  /**
   * True when the command points Git at another repository or tree (`-C`, `--git-dir`,
   * `--work-tree`).
   */
  readonly elsewhere: boolean
}

// The deepest `sh -c` or `eval` string followed: enough for a wrapper around a wrapper, and a bound
// on a command that quotes itself.
const NESTING = 3

const SEPARATORS: ReadonlySet<string> = new Set([";", "&", "|", "\n", "(", ")", "`"])
const SPACES: ReadonlySet<string> = new Set([" ", "\t", "\r"])
// Words that run the next word as a command without being the command: shell keywords, wrappers
// that start one and the prefixes of a pipeline stage.
const PREFIXES: ReadonlySet<string> = new Set([
  "!",
  "{",
  "}",
  "if",
  "then",
  "elif",
  "else",
  "do",
  "while",
  "until",
  "time",
  "exec",
  "command",
  "builtin",
  "env",
  "nohup",
  "nice",
  "sudo",
  "doas",
  "xargs",
])
const SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "zsh", "dash", "ksh"])
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/
const GIT_PROGRAM = /(?:^|[\\/])git(?:\.exe)?$/i
const PROGRAM = /(?:^|[\\/])([^\\/]+?)(?:\.exe)?$/i

/**
 * The simple commands of a shell command line, each as its words with the quotes and escapes
 * resolved. An unquoted `;`, `&`, `|`, `(`, `)`, backtick or line break ends a command, so a
 * command inside `&&`, a pipe, `$(...)` or backticks is found like any other; a `#` that starts a
 * word begins a comment. Variables and globs are left as written.
 */
const commandsOf = (line: string): ReadonlyArray<ReadonlyArray<string>> => {
  const commands: Array<Array<string>> = [[]]
  let word: string | undefined
  const endWord = () => {
    if (word === undefined) return
    commands.at(-1)?.push(word)
    word = undefined
  }
  const endCommand = () => {
    endWord()
    if ((commands.at(-1)?.length ?? 0) > 0) commands.push([])
  }
  for (let at = 0; at < line.length; at++) {
    const char = line.charAt(at)
    if (char === "'") {
      const close = line.indexOf("'", at + 1)
      const end = close === -1 ? line.length : close
      word = (word ?? "") + line.slice(at + 1, end)
      at = end
    } else if (char === '"') {
      word ??= ""
      for (at++; at < line.length && line.charAt(at) !== '"'; at++) {
        const inside = line.charAt(at)
        const escaped = line.charAt(at + 1)
        if (inside === "\\" && ['"', "\\", "$", "`"].includes(escaped)) {
          word += escaped
          at++
        } else word += inside
      }
    } else if (char === "\\") {
      at++
      // A backslash before a line break joins the lines.
      if (line.charAt(at) !== "\n") word = (word ?? "") + line.charAt(at)
    } else if (char === "#" && word === undefined) {
      const end = line.indexOf("\n", at)
      at = end === -1 ? line.length : end - 1
    } else if (SEPARATORS.has(char)) endCommand()
    else if (SPACES.has(char)) endWord()
    else word = (word ?? "") + char
  }
  endCommand()
  return commands.filter((command) => command.length > 0)
}

/**
 * Whether a flag is among the words: a long name as written, or a letter inside a short group
 * (`-fd`).
 */
const hasFlag = (words: ReadonlyArray<string>, long: string, short?: string): boolean =>
  words.some(
    (word) =>
      word === long ||
      (short !== undefined && /^-[^-]/.test(word) && word.slice(1).includes(short)),
  )

/** The words before a `--` and the paths after it. */
const withPaths = (words: ReadonlyArray<string>) => {
  const at = words.indexOf("--")
  return at === -1
    ? { options: words, paths: [] as ReadonlyArray<string> }
    : { options: words.slice(0, at), paths: words.slice(at + 1) }
}

/** The options of `git push` that take their value as the next word. */
const PUSH_VALUES: ReadonlySet<string> = new Set([
  "-o",
  "--push-option",
  "--receive-pack",
  "--exec",
  "--repo",
])

/**
 * The branch a push refspec overwrites on the remote, or undefined when it does not name one: the
 * part after the colon, else the whole name, without a `refs/heads/` prefix and a leading `+`.
 */
const pushedBranch = (refspec: string): string | undefined => {
  const forced = refspec.startsWith("+") ? refspec.slice(1) : refspec
  const colon = forced.indexOf(":")
  const name = colon === -1 ? forced : forced.slice(colon + 1)
  const branch = name.startsWith("refs/heads/") ? name.slice("refs/heads/".length) : name
  return branch === "" || branch === "HEAD" || branch.startsWith("refs/") ? undefined : branch
}

/** The destructive step `git <name> <rest>` is, if it is one. */
const gitStep = (
  name: string,
  rest: ReadonlyArray<string>,
): Pick<DestructiveGit, "reason" | "branches"> | undefined => {
  const { options, paths } = withPaths(rest)
  const plain = (reason: string) => ({ reason, branches: [] })
  switch (name) {
    case "reset":
      return hasFlag(options, "--hard")
        ? plain("git reset --hard discards uncommitted changes in tracked files")
        : undefined
    case "clean":
      return hasFlag(options, "--force", "f") && !hasFlag(options, "--dry-run", "n")
        ? plain("git clean -f deletes untracked files for good")
        : undefined
    case "checkout":
      return paths.length > 0 || options.includes(".") || hasFlag(options, "--force", "f")
        ? plain("git checkout overwrites uncommitted changes in the files it restores")
        : undefined
    case "switch":
      return hasFlag(options, "--discard-changes") || hasFlag(options, "--force", "f")
        ? plain("git switch --discard-changes throws away uncommitted changes")
        : undefined
    case "restore":
      // `--staged` alone only unstages; the working tree files stay as they are.
      return !hasFlag(options, "--staged", "S") || hasFlag(options, "--worktree", "W")
        ? plain("git restore overwrites uncommitted changes in the working tree files")
        : undefined
    case "stash": {
      const action = options.find((word) => !word.startsWith("-"))
      if (action === "drop") return plain("git stash drop deletes a stash for good")
      if (action === "clear") return plain("git stash clear deletes every stash for good")
      return undefined
    }
    case "branch": {
      const hard = options.some((word) => /^-[^-]*D/.test(word))
      const forcedDelete = hasFlag(options, "--delete", "d") && hasFlag(options, "--force", "f")
      if (!hard && !forcedDelete) return undefined
      return {
        reason: "git branch -D deletes a branch even when its commits are not merged",
        branches: [...options.filter((word) => !word.startsWith("-")), ...paths],
      }
    }
    case "push": {
      const operands: Array<string> = []
      const flags: Array<string> = []
      for (let at = 0; at < rest.length; at++) {
        const word = rest.at(at) ?? ""
        if (word === "--") {
          operands.push(...rest.slice(at + 1))
          break
        }
        if (PUSH_VALUES.has(word)) {
          flags.push(word)
          at++
        } else if (word.startsWith("-")) flags.push(word)
        else operands.push(word)
      }
      // The first operand is the remote; the rest are refspecs, and a leading `+` forces one.
      const refspecs = operands.slice(1)
      const forced =
        hasFlag(flags, "--force", "f") ||
        flags.some((word) => word.startsWith("--force-with-lease")) ||
        refspecs.some((refspec) => refspec.startsWith("+"))
      if (!forced) return undefined
      const branches = refspecs.map(pushedBranch)
      return {
        reason: "a forced git push overwrites commits on the remote branch",
        branches:
          branches.length === 0 || branches.includes(undefined)
            ? []
            : branches.filter((branch) => branch !== undefined),
      }
    }
    default:
      return undefined
  }
}

/** The options Git takes before its subcommand with their value as the next word. */
const GIT_VALUES: ReadonlySet<string> = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env",
  "--attr-source",
])

/** The options that point Git at another repository or tree, as a word or as `--name=value`. */
const REDIRECTS: ReadonlyArray<string> = ["-C", "--git-dir", "--work-tree"]

/** The destructive steps of one `git` invocation: the words after `git`. */
const gitInvocation = (words: ReadonlyArray<string>): ReadonlyArray<DestructiveGit> => {
  let elsewhere = false
  let at = 0
  for (; at < words.length; at++) {
    const word = words.at(at) ?? ""
    elsewhere ||= REDIRECTS.some((name) => word === name || word.startsWith(`${name}=`))
    if (GIT_VALUES.has(word)) at++
    else if (!word.startsWith("-")) break
  }
  const step = gitStep(words.at(at) ?? "", words.slice(at + 1))
  return step === undefined ? [] : [{ ...step, elsewhere }]
}

/** The words of a command after the prefixes (assignments, `sudo`, `env` and their options). */
const afterPrefixes = (words: ReadonlyArray<string>): ReadonlyArray<string> => {
  let at = 0
  let prefixed = false
  for (; at < words.length; at++) {
    const word = words.at(at) ?? ""
    if (ASSIGNMENT.test(word)) continue
    if (PREFIXES.has(word)) {
      prefixed = true
      continue
    }
    if (prefixed && word.startsWith("-")) continue
    break
  }
  return words.slice(at)
}

/**
 * The destructive Git steps in a shell command: the steps of `git reset --hard`, `git clean` with
 * `-f`, `git checkout -- <paths>` (or `.`, or `-f`), `git switch --discard-changes`, `git restore`
 * of working tree files, `git stash drop` and `clear`, `git branch -D`, and a forced `git push`
 * (`--force`, `--force-with-lease`, `-f` or a `+refspec`). It finds git behind Git's global options
 * (`git -C dir -c k=v reset --hard`), in a pipeline or list (`&&`, `;`, `|`), in `$(...)`, in
 * backticks, behind `sudo`, `env` and assignments, and in the string of `sh -c` or `eval`. An empty
 * list says the command holds none, which is the answer for every ordinary Git command.
 *
 * It reads text and runs nothing, so what a variable, an alias or a Git alias expands to is not
 * seen: the check is for the common slip, not a defence against a command written to hide itself.
 *
 * @example
 *   destructiveGit("git -C ../app reset --hard HEAD~1")[0]?.elsewhere // true
 *   destructiveGit("git push --force origin feat/x")[0]?.branches // ["feat/x"]
 *   destructiveGit("git status && git log") // []
 */
export const destructiveGit = (
  command: string,
  depth: number = NESTING,
): ReadonlyArray<DestructiveGit> =>
  commandsOf(command).flatMap((words) => {
    const [program = "", ...rest] = afterPrefixes(words)
    if (GIT_PROGRAM.test(program)) return gitInvocation(rest)
    if (depth === 0) return []
    const name = PROGRAM.exec(program)?.[1] ?? ""
    if (name === "eval") return destructiveGit(rest.join(" "), depth - 1)
    const flag = rest.findIndex((word) => /^-[A-Za-z]*c$/.test(word))
    return SHELLS.has(name) && flag !== -1 ? destructiveGit(rest.at(flag + 1) ?? "", depth - 1) : []
  })
