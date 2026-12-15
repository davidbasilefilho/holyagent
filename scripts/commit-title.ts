import { Console, Data, Effect, Schema } from "effect"

/**
 * The emoji shortcode each Conventional Commits type takes in this repository's titles. A shortcode
 * is ASCII text (`:wrench:`), never the Unicode character, and only its own types may follow it.
 */
export const TITLE_PAIRS = {
  ":tada:": ["feat", "perf", "release"],
  ":wrench:": ["fix"],
  ":blue_book:": ["docs"],
  ":broom:": ["chore", "refactor", "test", "ci", "build", "style", "revert"],
} as const

const pairs = Object.entries(TITLE_PAIRS) as ReadonlyArray<[string, ReadonlyArray<string>]>

const orList = (words: ReadonlyArray<string>) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`

/** The pairs as one sentence, for example `:wrench: fix; :broom: chore, refactor or revert`. */
export const PAIRS_TEXT = pairs.map(([emoji, types]) => `${emoji} ${orList(types)}`).join("; ")

/**
 * The title pattern as `.github/workflows/validation.yml` holds it, which Bash's `=~` and
 * JavaScript read alike. The workflow runs before any checkout and cannot import this module, so
 * its test keeps the two equal.
 */
export const TITLE_PATTERN = `^(${pairs
  .map(([emoji, types]) =>
    types.length === 1 ? `${emoji} ${types[0]}` : `${emoji} (${types.join("|")})`,
  )
  .join("|")})(\\([a-z0-9._/-]+\\))?!?: [^ ]`

/** A title that does not follow the grammar. */
export class CommitTitleRefused extends Data.TaggedError("CommitTitleRefused")<{
  readonly title: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${JSON.stringify(this.title)} is not "<emoji> <type>(<scope>): <summary>", where the emoji follows the type (${PAIRS_TEXT}), the scope is optional and lowercase and the summary comes right after ": "; for example ":wrench: fix(setup): keep the recorded answers"`
  }
}

/** The command line arguments are not `check <message-file>`. */
export class Usage extends Data.TaggedError("Usage")<{ readonly args: ReadonlyArray<string> }> {
  /** The description shown to the user. */
  override get message() {
    return `Expected "check <message-file>"; got ${this.args.join(" ") || "nothing"}`
  }
}

/** The commit message file could not be read. */
export class MessageUnreadable extends Data.TaggedError("MessageUnreadable")<{
  readonly file: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.file}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A title in this repository's grammar, shared by commit subjects and pull request titles. */
export const CommitTitle = Schema.String.check(Schema.isPattern(new RegExp(TITLE_PATTERN)))
/** A title in this repository's grammar. */
export type CommitTitle = typeof CommitTitle.Type

/** Fails with `CommitTitleRefused` unless `title` is in the grammar. */
export const checkTitle = (title: string): Effect.Effect<CommitTitle, CommitTitleRefused> =>
  Schema.decodeUnknownEffect(CommitTitle)(title).pipe(
    Effect.mapError(() => new CommitTitleRefused({ title })),
  )

// Git and rebase write these subjects themselves, so a person did not choose them.
const GENERATED = /^(Merge |Revert "|(?:fixup|squash|amend)! )/

/**
 * The line git keeps as the subject: the first one that is neither blank nor a `#` comment line
 * (git's default cleanup), or an empty string when there is none.
 *
 * @example
 *   titleOf("\n# Please enter the message\n:wrench: fix: x\n") // ":wrench: fix: x"
 */
export const titleOf = (message: string): string =>
  message.split(/\r?\n/).find((line) => line.trim() !== "" && !line.startsWith("#")) ?? ""

/**
 * Checks the subject of a commit message. Merge, revert, fixup, squash and amend subjects pass
 * unchecked.
 */
export const checkMessage = (message: string): Effect.Effect<void, CommitTitleRefused> => {
  const title = titleOf(message)
  return GENERATED.test(title) ? Effect.void : Effect.asVoid(checkTitle(title))
}

/**
 * Runs `check <message-file>` on the file git passes to a `commit-msg` hook, prints the failure and
 * sets a failing exit code, which stops the commit.
 */
export const main = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const [command, file, ...rest] = args
    if (command !== "check" || file === undefined || rest.length > 0)
      return yield* new Usage({ args })
    const message = yield* Effect.tryPromise({
      try: () => Bun.file(file).text(),
      catch: (cause) => new MessageUnreadable({ file, cause }),
    })
    yield* checkMessage(message)
  }).pipe(
    Effect.catch((error: CommitTitleRefused | MessageUnreadable | Usage) =>
      Console.error(`error: ${error._tag}: ${error.message}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2)))
