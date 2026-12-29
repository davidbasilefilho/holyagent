// The texts that agents read are written whole by the clean-room writer. The ledger holds what it
// wrote last for each file, so a word changed by hand, or a text that grew too long, fails a test.
import { join, relative, resolve } from "node:path"

const repo = resolve(import.meta.dir, "..")
/** Where the ledger is, from the root of the repository. */
export const LEDGER = "pkg/runtime/src/instructions/written.json"

/** The files only the writer changes. */
export const WRITTEN: ReadonlyArray<string> = [
  "pkg/runtime/src/instructions/t3-code.md",
  "pkg/runtime/src/instructions/shared/**/*.md",
  "pkg/runtime/src/setup/{agy,codex}/setup-skill.md",
  "pkg/integrations/claude/src/setup-skill.md",
  "pkg/runtime/AGENTS.md",
  "AGENTS.md",
  "REVIEW.md",
  "docs/maintain/model-families.md",
]

const SHARED = "pkg/runtime/src/instructions/shared"
/**
 * The most words of a text that is read before every piece of work, and of the page on model
 * families; others take 1,500.
 */
const LONGEST: Readonly<Record<string, number>> = {
  [`${SHARED}/root.md`]: 1500,
  [`${SHARED}/specialist.md`]: 600,
  "docs/maintain/model-families.md": 4500,
}
/** The most words a file may have. */
export const longest = (file: string) => LONGEST[file] ?? 1500

const FRONTMATTER = /^---\n[\s\S]*?\n---\n/

/** The words of a text, without what only a program reads and what the formatter may change. */
export const wordsOf = (text: string): ReadonlyArray<string> =>
  text
    .replace(FRONTMATTER, "")
    .replaceAll(/<!--[\s\S]*?-->/g, " ")
    .match(/[\p{L}\p{N}]+/gu) ?? []

/** What the ledger keeps of a text. */
export const hashOf = (text: string) =>
  new Bun.CryptoHasher("sha256").update(wordsOf(text).join(" ")).digest("hex").slice(0, 16)

/** The path of a file inside the repository, or nothing when the writer does not own that file. */
export const writtenFile = (path: string): string | undefined => {
  const file = relative(repo, resolve(path))
  return WRITTEN.some((pattern) => new Bun.Glob(pattern).match(file)) ? file : undefined
}

/** The text as the file holds it: its frontmatter and its mark for HolyAgent alone stay around it. */
export const framed = (before: string, text: string) => {
  const body = before.replace(FRONTMATTER, "").trim()
  const only =
    body.startsWith("<!-- holyagent-only -->\n") && body.endsWith("\n<!-- /holyagent-only -->")
  const head = FRONTMATTER.exec(before)?.[0]
  return `${head === undefined ? "" : `${head}\n`}${only ? `<!-- holyagent-only -->\n\n${text.trim()}\n<!-- /holyagent-only -->` : text.trim()}\n`
}

/** Puts what the writer wrote into its file and into the ledger; refuses a text that is too long. */
export const place = async (file: string, text: string) => {
  const count = wordsOf(text).length
  if (count > longest(file))
    throw new Error(
      `${file} has ${count} words and may have ${longest(file)}: take facts out of the brief or join them`,
    )
  const target = Bun.file(join(repo, file))
  await Bun.write(target, framed((await target.exists()) ? await target.text() : "", text))
  const ledger = Bun.file(join(repo, LEDGER))
  const known = (await ledger.exists()) ? ((await ledger.json()) as Record<string, string>) : {}
  const next = Object.entries({ ...known, [file]: hashOf(text) }).sort(([a], [b]) =>
    a < b ? -1 : 1,
  )
  await Bun.write(ledger, `${JSON.stringify(Object.fromEntries(next), undefined, 2)}\n`)
}
