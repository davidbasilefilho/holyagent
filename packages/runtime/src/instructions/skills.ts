import { posix } from "node:path"

import { AgentKind } from "@holyagent/core/domain/route.ts"
import { readText } from "@holyagent/core/platform/index.ts"
import { Effect } from "effect"

import { type Family, familyFile, holderOf, INSTRUCTIONS_ROOT } from "./families.ts"
import { InstructionsError, listFamily } from "./files.ts"
import { withCatalogDescription } from "./skill-catalog.ts"

/** The instruction sources, relative to the repository root. */
export const INSTRUCTIONS_PATH = "packages/runtime/src/instructions"

/**
 * The file that gives a family `path`, relative to the repository root: the family's own or the
 * shared one. A generated note names this one, since it is the file to edit.
 */
export const instructionsFile = (
  family: Family,
  path: string,
  root: string = INSTRUCTIONS_ROOT,
): string => posix.join(INSTRUCTIONS_PATH, holderOf(family, path, root), path)

/** The copy of a skill a host ships: the HolyAgent plugin's, or a standalone plugin's. */
export type SkillVariant = "holyagent" | "standalone"

const VARIANT_MARKER = /(<!-- \/?(?:holyagent|standalone)-only -->)/
// A marker that holds its line alone takes the line break with it, so keeping a block leaves its
// lines as they were and dropping one leaves no empty line behind.
const VARIANT_MARKER_LINE = /^[ \t]*(<!-- \/?(?:holyagent|standalone)-only -->)[ \t]*\r?\n/gm

/**
 * A skill source for one copy. A block between `<!-- holyagent-only -->` and `<!-- /holyagent-only
 * -->` names the root, specialists, Intents, the CLI or a skill of another plugin, so it stays in
 * the `holyagent` copy and goes from every standalone copy. A block between `<!-- standalone-only
 * -->` and `<!-- /standalone-only -->` holds the neutral wording that stands in its place, so it
 * stays in the `standalone` copy and goes from the HolyAgent one. The marker comments themselves
 * always go. A marker alone on its line takes the line; markers also work inside a line. The
 * sources therefore keep both wordings in one place and no copy is a fork. A nested, stray or
 * unclosed marker fails, so a typo cannot ship the other copy's wording or silently drop text.
 */
export const forVariant = (
  text: string,
  variant: SkillVariant,
  source: string,
): Effect.Effect<string, InstructionsError> => {
  const keep = variant === "holyagent" ? "holyagent-only" : "standalone-only"
  const pieces = text.replace(VARIANT_MARKER_LINE, "$1").split(VARIANT_MARKER)
  let output = ""
  let open: string | undefined
  let trimNext = false
  for (const [index, piece] of pieces.entries()) {
    if (index % 2 === 0) {
      const kept = open === undefined || open === keep
      const body = trimNext ? piece.replace(/^\r?\n/, "") : piece
      trimNext = false
      if (kept) output += body
      continue
    }
    const closing = piece.startsWith("<!-- /")
    const name = piece.replace(/^<!-- \/?/, "").replace(/ -->$/, "")
    if (closing ? open !== name : open !== undefined)
      return sourceProblem(source, `has a misplaced ${piece}`)
    if (closing && open !== keep) {
      // A dropped block between blank lines takes one of them, so no double blank line is left.
      trimNext = output === "" || output.endsWith("\n\n")
    }
    open = closing ? undefined : name
  }
  if (open !== undefined) return sourceProblem(source, `has an unclosed <!-- ${open} -->`)
  return Effect.succeed(output)
}

/** The folder that holds the skills, below the shared folder and below a family's. */
export const SKILLS_PATH = "skills"

const sourceProblem = (source: string, problem: string) =>
  Effect.fail(new InstructionsError({ path: source, cause: problem }))

/**
 * Puts a note into Markdown that starts with frontmatter as a YAML comment on the line after the
 * opening `---`, so the body, which is the prompt, stays as it was.
 */
export const noteInFrontmatter = (text: string, note: string): string => {
  const [opening = "", ...rest] = text.split("\n")
  return [opening, `# ${note}`, ...rest].join("\n")
}

/** One file of a family's skills: its path below the skills folder and its generated content. */
export interface SkillFile {
  readonly path: string
  readonly content: string
}

/**
 * The skill files a family gets, in path order, ready to write below a harness's skills folder.
 * `note(source)` uses the file's path from the repository root and becomes a frontmatter comment of
 * a `SKILL.md`, a comment on the first line of a reference and the first line of a script. The
 * `variant` picks the HolyAgent copy (the default) or the standalone copy (see {@link forVariant}).
 * Every other file is carried as it is, except dotfiles and symbolic links. `root` is the folder of
 * the shared and family folders. A failed read or an invalid marker is an `InstructionsError`.
 */
export const skillFiles = (
  family: Family,
  note: (source: string) => string,
  root: string = INSTRUCTIONS_ROOT,
  options: { readonly variant?: SkillVariant } = {},
): Effect.Effect<ReadonlyArray<SkillFile>, InstructionsError> =>
  Effect.gen(function* () {
    const variant = options.variant ?? "holyagent"
    // A separately supplied source tree stays independent of the installation's owned catalog.
    const ownedCatalog = root === INSTRUCTIONS_ROOT
    const read = (path: string) =>
      Effect.tryPromise({
        try: () => readText(familyFile(family, path, root)),
        catch: (cause) =>
          new InstructionsError({ path: instructionsFile(family, path, root), cause }),
      })
    const files = yield* listFamily(family, SKILLS_PATH, root, { plain: true })
    const copies = yield* Effect.forEach(files, (path) =>
      Effect.gen(function* () {
        const source = instructionsFile(family, `${SKILLS_PATH}/${path}`, root)
        const text = yield* read(`${SKILLS_PATH}/${path}`)
        if (/\/references\/[^/]+\.md$/.test(path)) {
          const prose = yield* forVariant(text, variant, source)
          // A reference that is HolyAgent's from end to end has no standalone copy.
          return prose.trim() === ""
            ? undefined
            : { path, content: `<!-- ${note(source)} -->\n${prose}` }
        }
        if (path.endsWith(".mjs")) return { path, content: `// ${note(source)}\n${text}` }
        if (!path.endsWith("SKILL.md")) return { path, content: text }
        const prose = yield* forVariant(text, variant, source)
        return {
          path,
          content: noteInFrontmatter(
            ownedCatalog ? withCatalogDescription(path.split("/")[0] ?? "", prose) : prose,
            note(source),
          ),
        }
      }),
    )
    return copies.filter((copy) => copy !== undefined)
  })

/**
 * The categories a harness publishes standalone skills under, one plugin each, in marketplace
 * order. A category's name is its plugin's name. A skill joins one through its `standalone` field
 * in {@link OWNED_SKILLS}.
 */
export const SKILL_CATEGORIES: ReadonlyArray<{
  readonly name: string
  readonly description: string
}> = [
  {
    name: "design",
    description:
      "Design and review checklists for web, mobile, desktop and terminal interfaces: layout, interaction, accessibility and visual acceptance.",
  },
  {
    name: "iteration",
    description:
      "Iterate on work judged against a baseline over several trials (optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate): a light check, try, keep-or-revert loop by default, with the full baseline and evidence procedure for material, risky or noisy work. Not for ordinary building, fixing or writing.",
  },
  {
    name: "delivery",
    description:
      "Deliver a change: branch, commit, push and write the pull request, then take it through CI and review to a verified merge.",
  },
  {
    name: "prompting",
    description:
      "Write, change and review text a model reads: prompts, skills, agent instructions, AGENTS.md files and briefs for other agents, with the prompting guidance of the host's own model family.",
  },
]

/**
 * The skills HolyAgent distributes. `kinds` names the kinds of base agent that may need the skill,
 * for a host whose specialists do not get its skill list (see `piSkillList`); a skill only the root
 * uses has none. A skill whose `standalone` names a category of {@link SKILL_CATEGORIES} needs no
 * root, CLI or HolyAgent state, so a harness may publish it in that category's plugin (see
 * {@link standaloneSkillFiles}); an unmarked skill is root-internal, which keeps a new skill
 * private until someone vets it.
 */
export const OWNED_SKILLS: ReadonlyArray<{
  readonly name: string
  readonly kinds: ReadonlyArray<AgentKind>
  readonly standalone?: string
}> = [
  { name: "catch-up", kinds: [] },
  { name: "dev-server", standalone: "design", kinds: ["visual", "inspector"] },
  { name: "hillclimb", standalone: "iteration", kinds: ["writer", "visual"] },
  { name: "instruction-writing", standalone: "prompting", kinds: ["writer", "reader"] },
  { name: "documentation-lookup", kinds: ["writer", "visual", "reader"] },
  { name: "methods", kinds: AgentKind.literals },
  { name: "orchestration", kinds: [] },
  { name: "state-mode", kinds: [] },
  { name: "delivery", standalone: "delivery", kinds: [] },
  { name: "common-design", standalone: "design", kinds: ["writer", "visual", "inspector"] },
  { name: "gui-design", standalone: "design", kinds: ["writer", "visual", "inspector"] },
  { name: "update", kinds: [] },
  { name: "tui-design", standalone: "design", kinds: ["writer", "visual", "inspector"] },
  { name: "t3code-design", kinds: [] },
]

/** The skills that work without the root, in the order of {@link OWNED_SKILLS}. */
export const STANDALONE_SKILLS: ReadonlyArray<string> = OWNED_SKILLS.filter(
  (entry) => entry.standalone !== undefined,
).map((entry) => entry.name)

/** A published category: its plugin's name and description, and its skills in skill order. */
export interface SkillCategory {
  readonly name: string
  readonly description: string
  readonly skills: ReadonlyArray<string>
}

/**
 * The categories with their skills, in the order of {@link SKILL_CATEGORIES}. A skill that names an
 * unknown category, or a category that no skill names (it would publish an empty plugin), is an
 * `InstructionsError`, so the build fails before it writes a plugin. `skills` defaults to
 * {@link OWNED_SKILLS}.
 */
export const skillCategories = (
  skills: ReadonlyArray<{ readonly name: string; readonly standalone?: string }> = OWNED_SKILLS,
): Effect.Effect<ReadonlyArray<SkillCategory>, InstructionsError> =>
  Effect.gen(function* () {
    const known = new Set(SKILL_CATEGORIES.map(({ name }) => name))
    for (const { name, standalone } of skills)
      if (standalone !== undefined && !known.has(standalone))
        return yield* sourceProblem(
          INSTRUCTIONS_PATH,
          `skill ${name} names an unknown category: ${standalone}`,
        )
    const categories = SKILL_CATEGORIES.map((category) => ({
      ...category,
      skills: skills
        .filter(({ standalone }) => standalone === category.name)
        .map(({ name }) => name),
    }))
    const empty = categories.find(({ skills: members }) => members.length === 0)
    if (empty !== undefined)
      return yield* sourceProblem(INSTRUCTIONS_PATH, `category ${empty.name} has no skill`)
    return categories
  })

/**
 * What a standalone skill must not name: a specialist role or a worker, the root, an Intent or
 * Assignment, the CLI or HolyAgent itself, or the plugin root. It is checked on every standalone
 * copy of every host, after the HolyAgent-only blocks are dropped. A skill of another plugin is
 * checked apart (see {@link checkStandaloneSkills}).
 */
const ROOT_DEPENDENCY =
  /(?:Worker|Reviewer|Explorer|Librarian)\.[a-z]|\bthe root\b|\b(?:Assignments?|Intents?)\b|\bholyagent\b|\bspecialists?\b|\bworkers?\b|AskUserQuestion|ask_user_question|CLAUDE_PLUGIN_ROOT/

/**
 * The names of the owned skills that a standalone skill cannot rely on: every skill outside its own
 * plugin, which is a root-internal skill or one of another category. A plugin installs alone, so a
 * skill may name only the skills it ships with.
 */
const foreignSkills = (name: string): RegExp => {
  const own = OWNED_SKILLS.find((entry) => entry.name === name)?.standalone
  const names = OWNED_SKILLS.filter((entry) => entry.name !== name && entry.standalone !== own).map(
    (entry) => entry.name,
  )
  // A name counts as code or before "skill", because "delivery" and "methods" are ordinary words too.
  return new RegExp(`[\`:](?:${names.join("|")})\`|\\b(?:${names.join("|")}) skill\\b`)
}

/**
 * The files of {@link STANDALONE_SKILLS} among a family's skills, in path order, if none names the
 * root, a specialist, an Intent or Assignment, the CLI or a skill outside its own plugin. Every
 * host's standalone plugin passes its files through here, so a standalone skill cannot ship with a
 * hidden dependency. A leak is an `InstructionsError` naming the file and the word.
 */
export const checkStandaloneSkills = (
  files: ReadonlyArray<SkillFile>,
): Effect.Effect<ReadonlyArray<SkillFile>, InstructionsError> =>
  Effect.gen(function* () {
    const own = files.filter(({ path }) => STANDALONE_SKILLS.includes(path.split("/")[0] ?? ""))
    for (const { path, content } of own) {
      const leak =
        ROOT_DEPENDENCY.exec(content)?.[0] ??
        foreignSkills(path.split("/")[0] ?? "").exec(content)?.[0]
      if (leak !== undefined)
        return yield* sourceProblem(path, `standalone skill names the root: ${leak}`)
    }
    return own
  })

/**
 * The standalone copy of the {@link STANDALONE_SKILLS}, ready to ship as plugins of their own on
 * any host: the skills of {@link skillFiles} with the HolyAgent-only blocks dropped and the
 * standalone-only blocks kept, then checked by {@link checkStandaloneSkills}. The arguments are
 * those of {@link skillFiles}.
 */
export const standaloneSkillFiles = (
  family: Family,
  note: (source: string) => string,
  root: string = INSTRUCTIONS_ROOT,
): Effect.Effect<ReadonlyArray<SkillFile>, InstructionsError> =>
  skillFiles(family, note, root, { variant: "standalone" }).pipe(
    Effect.flatMap(checkStandaloneSkills),
  )

/** Fail generation when a skill is missing from {@link OWNED_SKILLS} or its source is absent. */
export const validateOwnedSkills = (files: ReadonlyArray<SkillFile>): void => {
  const known = new Set(OWNED_SKILLS.map(({ name }) => name))
  const actual = new Set(
    files.filter(({ path }) => path.endsWith("/SKILL.md")).map(({ path }) => path.split("/")[0]),
  )
  for (const name of actual)
    if (name !== undefined && !known.has(name))
      throw new Error(`skill ${name} is not in OWNED_SKILLS`)
  for (const name of known)
    if (!actual.has(name)) throw new Error(`skill ${name} of OWNED_SKILLS has no source`)
}
