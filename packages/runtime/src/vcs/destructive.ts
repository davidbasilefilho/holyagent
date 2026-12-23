/**
 * One step in a command line that throws work away (a Git command, or `gh pr merge` deleting the
 * branch), with what a person confirming it needs to hear.
 */
export interface DestructiveGit {
  /** What the step does, in one line: it names the effect, so the prompt says what is at stake. */
  readonly reason: string
  /**
   * The branches the step deletes or overwrites, when the command names them; empty when it names
   * none, any it names is `HEAD` or implied, or the push is widened (`--all`, `--mirror`,
   * `--tags`). A step with no named branch is never taken for the cleanup of one task.
   */
  readonly branches: ReadonlyArray<string>
  /**
   * True when the command points Git or the shell at another repository or tree: `-C`, `--git-dir`,
   * `--work-tree`, a `GIT_DIR` or `GIT_WORK_TREE` assignment, a `cd` or `pushd` earlier in the
   * command, or an `env -C`.
   */
  readonly elsewhere: boolean
  /**
   * True when the step changes a remote, where other people's work can be lost: a push, or a merge
   * that deletes the branch. False when it only touches what is on this machine.
   */
  readonly remote: boolean
}

// The deepest `sh -c` or `eval` string followed: enough for a wrapper around a wrapper, and a bound
// on a command that quotes itself.
const NESTING = 3

/** The shell a command line is written for: the Bash tool's or the PowerShell tool's. */
export type Shell = "bash" | "powershell"

const SEPARATORS: ReadonlySet<string> = new Set([";", "&", "|", "(", ")"])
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
  "timeout",
  "xargs",
])
/** The options of a wrapper that take the next word as their value, so the value is not the command. */
const WRAPPER_VALUES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["sudo", new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T", "-U", "-r", "-t"])],
  ["env", new Set(["-u", "-C", "--unset", "--chdir"])],
  ["nice", new Set(["-n", "--adjustment"])],
  ["timeout", new Set(["-s", "-k", "--signal", "--kill-after"])],
])
/** The options of a wrapper that run the command in another directory. */
const WRAPPER_CHDIR: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["sudo", new Set(["-D", "--chdir"])],
  ["env", new Set(["-C", "--chdir"])],
])
/** The words a wrapper takes before the command, after its options (`timeout 30 git ...`). */
const WRAPPER_OPERANDS: ReadonlyMap<string, number> = new Map([["timeout", 1]])
const SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "zsh", "dash", "ksh"])
const POWERSHELLS: ReadonlySet<string> = new Set(["pwsh", "powershell"])
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/
// `$name =`, `$name +=` and `$name=` at the start of a PowerShell command, and what follows `=`.
const POWERSHELL_ASSIGNMENT = /^\$[\w:.{}]+[+\-*/]?=(.*)$/
const POWERSHELL_ASSIGN_OPERATOR = /^[+\-*/]?=$/
const GIT_PROGRAM = /(?:^|[\\/])git(?:\.exe)?$/i
const GH_PROGRAM = /(?:^|[\\/])gh(?:\.exe)?$/i
const PROGRAM = /(?:^|[\\/])([^\\/]+?)(?:\.exe)?$/i
// Words that point Git at another repository for what follows: `GIT_DIR=...`, `$env:GIT_DIR`.
const GIT_PLACE = /^(?:\$env:)?GIT_(?:DIR|WORK_TREE)(?:=|$)/i
// Commands that move the shell to another directory, so a later `git` may run in another repository.
const MOVERS: ReadonlySet<string> = new Set([
  "cd",
  "chdir",
  "pushd",
  "set-location",
  "push-location",
  "sl",
])
const HEREDOC_DELIMITER = /^\\?([A-Za-z_][\w.-]*)/

/** The simple commands of a parsed line, and where the parse stopped. */
interface Listed {
  readonly commands: ReadonlyArray<ReadonlyArray<string>>
  readonly end: number
}

/**
 * Whether the double quote at `at` has a closing one: the next `"` that is not escaped, with `\` as
 * the escape in Bash and the backtick in PowerShell. An opening one with none is a literal
 * character, as in a sentence with a stray quote.
 */
const closes = (line: string, at: number, shell: Shell): boolean => {
  const escape = shell === "bash" ? "\\" : "`"
  for (let next = at + 1; next < line.length; next++) {
    const char = line.charAt(next)
    if (char === escape) next++
    else if (char === '"') return true
  }
  return false
}

/**
 * The line after the lines of the heredoc bodies that start at `from`, one per delimiter in order
 * (a `<<-` one ignores leading tabs), or `from` when a delimiter never comes, so a heredoc that
 * never ends hides nothing after it.
 */
const afterHeredocs = (
  line: string,
  from: number,
  heredocs: ReadonlyArray<{ readonly delimiter: string; readonly strip: boolean }>,
): number => {
  let at = from
  for (const { delimiter, strip } of heredocs) {
    let next = at
    for (;;) {
      if (next >= line.length) return from
      const end = line.indexOf("\n", next)
      const text = line.slice(next, end === -1 ? line.length : end).replace(/\r$/, "")
      next = end === -1 ? line.length : end + 1
      if ((strip ? text.replace(/^\t+/, "") : text) === delimiter) break
    }
    at = next
  }
  return at
}

/**
 * The simple commands of a command line from `from` to its end, or to the `)` or backtick that
 * closes a command substitution, each as its words with the quotes and escapes resolved. An
 * unquoted `;`, `&`, `|`, `(`, `)` or line break ends a command (and in Bash a backtick, in
 * PowerShell `{` and `}`), so a command inside `&&`, a pipe or `$(...)` is found like any other; a
 * `#` that starts a word begins a comment. `$(...)` and backticks (Bash), quoted or not, are
 * commands too, and leave the command around them whole, with an empty word where they stood.
 * Heredoc bodies are skipped, and a quote that never closes is a literal character. In PowerShell
 * the backtick is the escape character, and a backtick before a line break joins the lines.
 * Variables and globs are left as written.
 */
const parseList = (
  line: string,
  from: number,
  closer: ")" | "`" | undefined,
  shell: Shell,
): Listed => {
  const bash = shell === "bash"
  const commands: Array<Array<string>> = [[]]
  const substituted: Array<ReadonlyArray<string>> = []
  const heredocs: Array<{ delimiter: string; strip: boolean }> = []
  let word: string | undefined
  let depth = 0
  const endWord = () => {
    if (word === undefined) return
    commands.at(-1)?.push(word)
    word = undefined
  }
  const endCommand = () => {
    endWord()
    if ((commands.at(-1)?.length ?? 0) > 0) commands.push([])
  }
  const substitute = (start: number, end: ")" | "`") => {
    const inner = parseList(line, start, end, shell)
    substituted.push(...inner.commands)
    return inner.end
  }
  let at = from
  for (; at < line.length; at++) {
    const char = line.charAt(at)
    const next = line.charAt(at + 1)
    if (closer === "`" && char === "`") break
    if (closer === ")" && char === ")" && depth === 0) break
    if (char === "'") {
      const close = line.indexOf("'", at + 1)
      if (close === -1) word = (word ?? "") + char
      else {
        word = (word ?? "") + line.slice(at + 1, close)
        at = close
      }
    } else if (char === '"' && closes(line, at, shell)) {
      word ??= ""
      for (at++; at < line.length && line.charAt(at) !== '"'; at++) {
        const inside = line.charAt(at)
        const escaped = line.charAt(at + 1)
        if (bash && inside === "\\" && ['"', "\\", "$", "`"].includes(escaped)) {
          word += escaped
          at++
        } else if (!bash && inside === "`") {
          word += escaped
          at++
        } else if (inside === "$" && escaped === "(") at = substitute(at + 2, ")")
        else if (bash && inside === "`") at = substitute(at + 1, "`")
        else word += inside
      }
    } else if (bash && char === "$" && next === "'" && line.indexOf("'", at + 2) !== -1) {
      // `$'...'`: a backslash escapes the next character, so `\'` does not close it.
      let end = at + 2
      let text = ""
      for (; end < line.length && line.charAt(end) !== "'"; end++) {
        if (line.charAt(end) === "\\") end++
        text += line.charAt(end)
      }
      if (end >= line.length) word = (word ?? "") + char
      else {
        word = (word ?? "") + text
        at = end
      }
    } else if (!bash && char === "@" && (next === "'" || next === '"')) {
      // A here-string: the body runs to a line that starts with the quote and `@`.
      const start = /^\r?\n/.exec(line.slice(at + 2))
      const close = start === null ? -1 : line.indexOf(`\n${next}@`, at + 2)
      if (close === -1) word = (word ?? "") + char
      else {
        word ??= ""
        at = close + 2
      }
    } else if ((char === "$" && next === "(") || (bash && char === "`")) {
      // An unquoted substitution is a command of its own that leaves the outer command whole, so the
      // flags after it still belong to it: `gh pr merge $(gh pr view -q .number) --delete-branch`.
      word ??= ""
      at = char === "$" ? substitute(at + 2, ")") : substitute(at + 1, "`")
    } else if (bash && char === "\\") {
      at++
      // A backslash before a line break joins the lines.
      if (line.charAt(at) !== "\n") word = (word ?? "") + line.charAt(at)
    } else if (!bash && char === "`") {
      at++
      // A backtick before a line break joins the lines; before anything else it is a plain escape.
      if (line.charAt(at) === "\r" && line.charAt(at + 1) === "\n") at++
      else if (line.charAt(at) !== "\n") word = (word ?? "") + line.charAt(at)
    } else if (char === "#" && word === undefined) {
      const end = line.indexOf("\n", at)
      at = end === -1 ? line.length : end - 1
    } else if (bash && char === "<" && next === "<" && line.charAt(at + 2) !== "<") {
      let start = at + 2
      const strip = line.charAt(start) === "-"
      if (strip) start++
      while (line.charAt(start) === " " || line.charAt(start) === "\t") start++
      const quote = line.charAt(start)
      const close = quote === "'" || quote === '"' ? line.indexOf(quote, start + 1) : -1
      const quoted = close === -1 ? undefined : line.slice(start + 1, close)
      const bare = HEREDOC_DELIMITER.exec(line.slice(start))
      const delimiter = quoted ?? bare?.[1]
      if (delimiter === undefined || delimiter === "" || delimiter.includes("\n"))
        word = (word ?? "") + char
      else {
        heredocs.push({ delimiter, strip })
        at = quoted === undefined ? start + (bare?.[0].length ?? 0) - 1 : close
      }
    } else if (char === "\n") {
      endCommand()
      if (heredocs.length > 0) {
        at = afterHeredocs(line, at + 1, heredocs) - 1
        heredocs.length = 0
      }
    } else if (SEPARATORS.has(char) || (bash ? char === "`" : char === "{" || char === "}")) {
      if (char === "(") depth++
      else if (char === ")") depth--
      endCommand()
    } else if (SPACES.has(char)) endWord()
    else word = (word ?? "") + char
  }
  endCommand()
  return {
    commands: [...commands, ...substituted].filter((command) => command.length > 0),
    end: at,
  }
}

/** The simple commands of a command line, see {@link parseList}. */
const commandsOf = (line: string, shell: Shell): ReadonlyArray<ReadonlyArray<string>> =>
  parseList(line, 0, undefined, shell).commands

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

/** The options of `git checkout` that take their value as the next word. */
const CHECKOUT_VALUES: ReadonlySet<string> = new Set(["-b", "-B", "--orphan"])

/**
 * The operands of `git checkout` before any `--`: a branch and a start point, or, with two or more
 * (`git checkout HEAD~1 src/a.ts`), a tree-ish and paths. One operand may be a branch or a file, so
 * it is not told apart.
 */
const checkoutOperands = (options: ReadonlyArray<string>): ReadonlyArray<string> => {
  const operands: Array<string> = []
  for (let at = 0; at < options.length; at++) {
    const word = options.at(at) ?? ""
    if (CHECKOUT_VALUES.has(word)) at++
    else if (!word.startsWith("-")) operands.push(word)
  }
  return operands
}

/** The options of `git push` that widen it past the refspecs it names. */
const PUSH_WIDENING: ReadonlySet<string> = new Set([
  "--all",
  "--branches",
  "--mirror",
  "--prune",
  "--tags",
])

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
      return paths.length > 0 ||
        options.includes(".") ||
        hasFlag(options, "--force", "f") ||
        checkoutOperands(options).length > 1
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
      // `--delete` and an empty source (`:branch`) remove the branch on the remote.
      const deleting =
        hasFlag(flags, "--delete", "d") ||
        refspecs.some((refspec) => refspec.startsWith(":") || refspec.startsWith("+:"))
      if (!forced && !deleting) return undefined
      const branches = refspecs.map(pushedBranch)
      return {
        reason: forced
          ? "a forced git push overwrites commits on the remote branch"
          : "git push --delete removes a branch from the remote",
        // A flag that widens the push reaches branches the refspecs do not name.
        branches:
          branches.length === 0 ||
          branches.includes(undefined) ||
          flags.some((word) => PUSH_WIDENING.has(word))
            ? []
            : branches.filter((branch) => branch !== undefined),
      }
    }
    default:
      return undefined
  }
}

/** The options of `gh pr merge` that take their value as the next word. */
const MERGE_VALUES: ReadonlySet<string> = new Set([
  "-R",
  "--repo",
  "-t",
  "--subject",
  "-b",
  "--body",
  "-F",
  "--body-file",
  "-A",
  "--author-email",
  "--match-head-commit",
])
/** The letters of those options in a short group, where the rest of the group is their value. */
const MERGE_VALUE_LETTERS = "RtbFA"

/**
 * Whether the flags of `gh pr merge` ask it to delete the branch: `--delete-branch` (unless it is
 * given a false value) or `-d`, alone or in a short group such as `-sd`.
 */
const deletesBranch = (flags: ReadonlyArray<string>): boolean =>
  flags.some((word) => {
    if (word.startsWith("--")) return /^--delete-branch(?:=(?!(?:0|f|false)$).*)?$/i.test(word)
    for (const letter of word.slice(1)) {
      if (letter === "d") return true
      if (MERGE_VALUE_LETTERS.includes(letter)) return false
    }
    return false
  })

/** The destructive step `gh <words>` is, if it is one: `gh pr merge` that deletes the branch. */
const ghStep = (
  words: ReadonlyArray<string>,
): Pick<DestructiveGit, "reason" | "branches"> | undefined => {
  const operands: Array<string> = []
  const flags: Array<string> = []
  for (let at = 0; at < words.length; at++) {
    const word = words.at(at) ?? ""
    if (word === "--") {
      operands.push(...words.slice(at + 1))
      break
    }
    if (MERGE_VALUES.has(word)) at++
    else if (word.startsWith("-")) flags.push(word)
    else operands.push(word)
  }
  // The pull request's branch is no branch the command names, so a catch-up drop never covers it.
  return operands[0] === "pr" && operands[1] === "merge" && deletesBranch(flags)
    ? {
        reason:
          "gh pr merge --delete-branch deletes the pull request's branch on the remote and in this clone",
        branches: [],
      }
    : undefined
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

/**
 * The destructive steps of one `git` invocation: the words after `git`. `moved` says an earlier
 * word of the command line pointed Git or the shell at another place.
 */
const gitInvocation = (
  words: ReadonlyArray<string>,
  moved: boolean,
): ReadonlyArray<DestructiveGit> => {
  let elsewhere = moved
  let at = 0
  for (; at < words.length; at++) {
    const word = words.at(at) ?? ""
    elsewhere ||= REDIRECTS.some((name) => word === name || word.startsWith(`${name}=`))
    if (GIT_VALUES.has(word)) at++
    else if (!word.startsWith("-")) break
  }
  const name = words.at(at) ?? ""
  const step = gitStep(name, words.slice(at + 1))
  return step === undefined ? [] : [{ ...step, elsewhere, remote: name === "push" }]
}

/**
 * The words of a command after the prefixes (assignments, `sudo`, `env`, `nice`, `timeout` and
 * their options with the values they take), and whether an option of the wrapper moved the command
 * to another directory (`env -C dir`).
 */
const afterPrefixes = (words: ReadonlyArray<string>) => {
  let at = 0
  let moved = false
  let wrapped = false
  while (at < words.length) {
    const word = words.at(at) ?? ""
    if (ASSIGNMENT.test(word) || (wrapped && word === "--")) {
      // A `--` after a wrapper's assignments ends its options, as in `env A=1 -- git reset --hard`.
      at++
      continue
    }
    const name = (PROGRAM.exec(word)?.[1] ?? "").toLowerCase()
    if (!PREFIXES.has(name)) break
    wrapped = true
    at++
    for (; at < words.length && (words.at(at) ?? "").startsWith("-"); at++) {
      const flag = words.at(at) ?? ""
      if (flag === "--") {
        at++
        break
      }
      if (WRAPPER_VALUES.get(name)?.has(flag)) {
        moved ||= WRAPPER_CHDIR.get(name)?.has(flag) ?? false
        at++
      }
    }
    at += WRAPPER_OPERANDS.get(name) ?? 0
  }
  return { words: words.slice(at), moved }
}

/** A PowerShell command without its leading `$name =` (or `$name=`), which only stores a result. */
const withoutResult = (words: ReadonlyArray<string>): ReadonlyArray<string> => {
  const [first = "", second = ""] = words
  const joined = POWERSHELL_ASSIGNMENT.exec(first)
  if (joined !== null) {
    const rest = joined[1] ?? ""
    return rest === "" ? words.slice(1) : [rest, ...words.slice(1)]
  }
  return /^\$[\w:.{}]+$/.test(first) && POWERSHELL_ASSIGN_OPERATOR.test(second)
    ? words.slice(2)
    : words
}

/** What the steps of a command line found and whether it moved the shell or Git elsewhere. */
interface Scanned {
  readonly steps: ReadonlyArray<DestructiveGit>
  readonly moved: boolean
}

/** The text a nested shell is given to run, and the shell it is written for, or undefined. */
const nestedCommand = (
  name: string,
  rest: ReadonlyArray<string>,
): { readonly text: string; readonly shell: Shell } | undefined => {
  if (name === "eval") return { text: rest.join(" "), shell: "bash" }
  if (SHELLS.has(name)) {
    const flag = rest.findIndex((word) => /^-[A-Za-z]*c$/.test(word))
    return flag === -1 ? undefined : { text: rest.at(flag + 1) ?? "", shell: "bash" }
  }
  if (POWERSHELLS.has(name)) {
    const flag = rest.findIndex((word) => /^-c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?$/i.test(word))
    return flag === -1 ? undefined : { text: rest.slice(flag + 1).join(" "), shell: "powershell" }
  }
  if (name === "cmd") {
    const flag = rest.findIndex((word) => /^\/[ck]$/i.test(word))
    return flag === -1 ? undefined : { text: rest.slice(flag + 1).join(" "), shell: "bash" }
  }
  return undefined
}

/** The destructive steps of the commands, in order, with `moved` as the state they start from. */
const scanCommands = (
  commands: ReadonlyArray<ReadonlyArray<string>>,
  shell: Shell,
  depth: number,
  start: boolean,
): Scanned => {
  const steps: Array<DestructiveGit> = []
  let moved = start
  for (const command of commands) {
    moved ||= command.some((word) => GIT_PLACE.test(word))
    const words = shell === "powershell" ? withoutResult(command) : command
    const prefixed = afterPrefixes(words)
    moved ||= prefixed.moved
    const [program = "", ...rest] = prefixed.words
    if (GIT_PROGRAM.test(program)) {
      steps.push(...gitInvocation(rest, moved))
      continue
    }
    if (GH_PROGRAM.test(program)) {
      const step = ghStep(rest)
      if (step !== undefined) steps.push({ ...step, elsewhere: moved, remote: true })
      continue
    }
    const name = (PROGRAM.exec(program)?.[1] ?? "").toLowerCase()
    if (MOVERS.has(name)) moved = true
    const nested = depth === 0 ? undefined : nestedCommand(name, rest)
    if (nested === undefined) continue
    const inner = scan(nested.text, nested.shell, depth - 1, moved)
    steps.push(...inner.steps)
    moved ||= inner.moved
  }
  return { steps, moved }
}

/** The key two equal steps share. */
const stepKey = (step: DestructiveGit): string =>
  JSON.stringify([step.reason, step.branches, step.elsewhere])

/**
 * The destructive steps of a command line, read as a whole and, when it has several lines, line by
 * line as well. The line-by-line reading is the backstop for a quote, heredoc or substitution the
 * parser lost track of: it can only add steps, never hide one.
 */
const scan = (source: string, shell: Shell, depth: number, moved: boolean): Scanned => {
  const whole = scanCommands(commandsOf(source, shell), shell, depth, moved)
  if (!source.includes("\n")) return whole
  const steps = new Map(whole.steps.map((step) => [stepKey(step), step]))
  let state = moved
  for (const line of source.split("\n")) {
    const found = scanCommands(commandsOf(line, shell), shell, depth, state)
    state = found.moved
    for (const step of found.steps) steps.set(stepKey(step), step)
  }
  return { steps: [...steps.values()], moved: whole.moved || state }
}

/**
 * The destructive Git steps in a shell command: the steps of `git reset --hard`, `git clean` with
 * `-f`, `git checkout` of paths (`-- <paths>`, `.`, `-f`, or two or more operands such as `git
 * checkout HEAD~1 src/a.ts`), `git switch --discard-changes`, `git restore` of working tree files,
 * `git stash drop` and `clear`, `git branch -D`, a forced `git push` (`--force`,
 * `--force-with-lease`, `-f` or a `+refspec`) and a push that deletes a remote branch (`--delete`,
 * `-d` or a `:branch` refspec), and `gh pr merge` with `--delete-branch` or `-d` (the pull
 * request's branch names none, so a catch-up drop never covers it). It finds git behind Git's
 * global options (`git -C dir -c k=v reset --hard`), in a pipeline or list (`&&`, `;`, `|`), in
 * `$(...)` and backticks, also inside double quotes, behind `sudo`, `env`, `nice`, `timeout` and
 * assignments with the values their options take, and in the string of `sh -c`, `pwsh -Command`,
 * `cmd /c` and `eval`, and `gh` the same way. It skips heredoc bodies, reads a quote that never
 * closes as a literal and also reads a multi-line command line by line, so a stray apostrophe in a
 * commit message does not hide the commands after it. For `shell` `"powershell"` the backtick
 * escapes and joins lines, `{` and `}` separate commands and a leading `$name =` is skipped. An
 * empty list says the command holds none, which is the answer for every ordinary Git command.
 *
 * A step is `elsewhere` when it points Git or the shell at another place: `-C`, `--git-dir`,
 * `--work-tree`, a `GIT_DIR` or `GIT_WORK_TREE` assignment, a `cd` or `pushd` earlier in the
 * command or an option of the wrapper (`env -C`). Its `branches` are empty when the push is widened
 * (`--all`, `--mirror`, `--tags`).
 *
 * It reads text and runs nothing, so what a variable, an alias or a Git alias expands to is not
 * seen: the check is for the common slip, not a defence against a command written to hide itself.
 * Also left unseen: `git checkout <path>` with a single operand (it may be a branch), the remote a
 * push goes to (a recorded branch name is covered whichever remote it is pushed to), `find -exec`,
 * `xargs`, `fish -c`, `ssh host '...'`, `bash <<< '...'`, `env -S`, `Invoke-Expression`, encoded
 * PowerShell commands, `git worktree remove -f`, `git update-ref -d`, `git reflog expire`, `git gc
 * --prune=now`, `git branch -f`, `git rm`, `gh api` deleting a ref, a `gh` alias, abbreviated long
 * options and the `Monitor` tool, which runs a shell command without passing the hook.
 *
 * @example
 *   destructiveGit("git -C ../app reset --hard HEAD~1")[0]?.elsewhere // true
 *   destructiveGit("git push --force origin feat/x")[0]?.branches // ["feat/x"] destructiveGit("git
 *   push `\n --force origin feat/x", "powershell")[0]?.branches // ["feat/x"] destructiveGit("git
 *   status && git log") // []
 */
export const destructiveGit = (
  command: string,
  shell: Shell = "bash",
): ReadonlyArray<DestructiveGit> => scan(command, shell, NESTING, false).steps
