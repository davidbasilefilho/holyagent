import { posix } from "node:path"

import { RoleTask } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import { readText } from "../../../core/src/platform/index.ts"
import babysit from "./babysit.md" with { type: "text" }
import { type Family, familyFile, holderOf, INSTRUCTIONS_ROOT } from "./families.ts"
import { InstructionsError, listFamily } from "./requirements.ts"
import { withCatalogDescription } from "./skill-catalog.ts"

/** The instruction sources of every family, relative to the repository root. */
export const INSTRUCTIONS_PATH = "packages/runtime/src/instructions"

/** A family's instruction sources, relative to the repository root. */
export const instructionsDirectory = (family: Family): string => `${INSTRUCTIONS_PATH}/${family}`

/**
 * The file that gives a family `path`, relative to the repository root: the family's own or, when
 * it inherits the file, its base's. A generated note names this one, since it is the file to edit.
 */
export const instructionsFile = (
  family: Family,
  path: string,
  root: string = INSTRUCTIONS_ROOT,
): string => posix.join(instructionsDirectory(holderOf(family, path, root)), path)

/**
 * The one source of the materiality definition (which visual discrepancies are repaired and which
 * stay preference), relative to a family folder. A generator embeds its text wherever a source
 * holds {@link MATERIALITY_MARKER}, so the definition has a single source and each generated file
 * still carries it whole.
 */
export const MATERIALITY_PATH = "shared/materiality.md"

/** The line of an instruction source that a generator replaces with the materiality definition. */
export const MATERIALITY_MARKER = "<!-- materiality -->"

/**
 * The one source of the shared design core, relative to a family folder. A generator embeds its
 * text into each of the {@link DESIGN_SKILLS}, so every one of them is self-contained and the core
 * still has a single source. The core itself embeds the materiality definition first.
 */
export const DESIGN_CORE_PATH = "design-core/core.md"

/** The family file that holds the rules every role works by, relative to a family folder. */
const RECORDS_PATH = "shared/records.md"

/**
 * The heading, in {@link RECORDS_PATH}, of the section on text for its reader and on doing one
 * thing one way. A role of the HolyAgent plugin always has it; a standalone skill gets it from
 * {@link standaloneSkillFiles}.
 */
export const TEXT_HEADING = "## Text and consistency"

/** The line of a design skill's source that a generator replaces with the shared design core. */
export const DESIGN_CORE_MARKER = "<!-- design-core -->"

/**
 * The instruction comments a generator keeps: the lines that mark where a generator embeds shared
 * text. Every other HTML comment is a maintainer's note.
 */
const MARKERS: ReadonlySet<string> = new Set([MATERIALITY_MARKER, DESIGN_CORE_MARKER])

// Code stays as written, so a `<!--` in a code span, a fenced block or an indented block never pairs
// with a later `-->`. The alternatives are an indented code block (lines of four or more spaces or a
// tab that start the text or follow a blank line, with the blank lines between them; a fence marker
// in it is just code), a backtick fence and a tilde fence (each at most three spaces deep, closed by a
// fence of its own character at least as long, or by the end of the text), an inline code span (a
// backtick run closed by a run of the same length within one paragraph, so not across a blank line or
// a line that starts a list item) and a comment; the first match wins. The groups are numbered 1 to 3
// for the backreferences and the comment is group 4; the others do not capture.
const LIST_ITEM_START = String.raw`\n[ \t]*(?:[-+*]|\d{1,9}[.)])(?:[ \t]|\r?(?:\n|$))`
const CODE_OR_COMMENT = new RegExp(
  [
    String.raw`(?:(?<![\s\S])|(?<=\n[ \t]*\r?\n))(?: {4}|\t)[ \t]*[^\s][^\n]*(?:\n(?:[ \t]*\r?\n)*(?: {4}|\t)[ \t]*[^\s][^\n]*)*`,
    String.raw`^ {0,3}(\x60{3,})[^\x60\n]*(?:\n[\s\S]*?)?(?:\n {0,3}\1\x60*[ \t]*\r?(?=\n|$)|(?![\s\S]))`,
    String.raw`^ {0,3}(~{3,})[^\n]*(?:\n[\s\S]*?)?(?:\n {0,3}\2~*[ \t]*\r?(?=\n|$)|(?![\s\S]))`,
    String.raw`(?<!\x60)(\x60+)(?!\x60)(?:(?!\n[ \t]*\r?\n)(?!${LIST_ITEM_START})[\s\S])*?(?<!\x60)\3(?!\x60)`,
    String.raw`([ \t]*<!--[\s\S]*?-->)`,
  ].join("|"),
  "gm",
)

// Stands for a comment that held its lines alone, until the lines are removed.
const REMOVED_LINE = "\u0000"

const isBlank = (line: string | undefined) => line !== undefined && /^[ \t]*\r?$/.test(line)

const isRemoved = (line: string | undefined) =>
  line !== undefined && line.startsWith(REMOVED_LINE) && isBlank(line.slice(REMOVED_LINE.length))

/**
 * The text with its maintainers' notes removed: every HTML comment in prose except the marker lines
 * of {@link MATERIALITY_MARKER} and {@link DESIGN_CORE_MARKER}. A source cites the guide point a
 * rule follows in such a comment, for the people who edit it; the comment says nothing to the model
 * that reads the generated text, so every family's generator strips it. Code is not prose, so a
 * comment inside an inline code span, a fenced code block or an indented code block stays. A
 * comment on a line of its own is removed with the line, and the blank line after the removed lines
 * goes too when the lines before them are blank or start the text, so the removal never leaves a
 * run of blank lines that was not there. A comment after text takes the spaces before it. Lines end
 * in LF or CRLF. Text without a comment is returned as it is.
 */
export const stripCitations = (text: string): string => {
  const marked = text.replace(
    CODE_OR_COMMENT,
    (match, _fence, _tilde, _span, comment: string | undefined, offset: number): string => {
      if (comment === undefined || MARKERS.has(match.trim())) return match
      const alone =
        (offset === 0 || text[offset - 1] === "\n") &&
        /^[ \t]*\r?(?:\n|$)/.test(text.slice(offset + match.length))
      return alone ? REMOVED_LINE : ""
    },
  )
  if (!marked.includes(REMOVED_LINE)) return marked
  const lines = marked.split("\n")
  const kept = lines.filter((line, index) => {
    if (isRemoved(line)) return false
    if (!isBlank(line) || !isRemoved(lines[index - 1])) return true
    // A blank line after removed lines: drop it when a blank line or the start is above them.
    let above = index - 1
    while (isRemoved(lines[above - 1])) above--
    return !(above === 0 || isBlank(lines[above - 1]))
  })
  // A removed last line had no line ending of its own, so the one before it stays.
  if (isRemoved(lines[lines.length - 1])) kept.push("")
  return kept.join("\n")
}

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

/** The platform design skills, which carry the shared design core. */
export const DESIGN_SKILLS: ReadonlyArray<string> = [
  "web-design",
  "mobile-design",
  "desktop-design",
  "tui-design",
]

/** The folder of a family that holds its skills, relative to the family folder. */
export const SKILLS_PATH = "skills"

const sourceProblem = (source: string, problem: string) =>
  Effect.fail(new InstructionsError({ path: source, cause: problem }))

/**
 * A source with its {@link MATERIALITY_MARKER} line replaced by the definition. The marker line is
 * matched after trimming. A source without the marker is returned as it is; one with the marker
 * twice fails, because the definition would ship twice in one file.
 */
export const embedMateriality = (
  text: string,
  materiality: string,
  source: string,
): Effect.Effect<string, InstructionsError> => {
  const lines = text.split("\n")
  const isMarker = (line: string) => line.trim() === MATERIALITY_MARKER
  const at = lines.findIndex(isMarker)
  if (at === -1) return Effect.succeed(text)
  if (lines.findIndex((line, index) => index > at && isMarker(line)) !== -1)
    return sourceProblem(source, `must hold the line ${MATERIALITY_MARKER} at most once`)
  return Effect.succeed(
    [...lines.slice(0, at), materiality.trim(), ...lines.slice(at + 1)].join("\n"),
  )
}

/** Replace a required single marker with its shared section. Missing or duplicate markers fail. */
const withSection = (text: string, marker: string, section: string, source: string) => {
  const lines = text.split("\n")
  const at = lines.indexOf(marker)
  if (at === -1 || lines.indexOf(marker, at + 1) !== -1)
    return sourceProblem(source, `must hold the line ${marker} exactly once`)
  return Effect.succeed([...lines.slice(0, at), section.trim(), ...lines.slice(at + 1)].join("\n"))
}

/**
 * A skill's generated body, from its path below the skills folder. A design skill gets the shared
 * core; any other skill holding the marker line fails, because the marker would ship as literal
 * text with no core.
 */
export const skillBody = (
  path: string,
  text: string,
  core: string,
  source: string,
): Effect.Effect<string, InstructionsError> => {
  if (DESIGN_SKILLS.includes(path.split("/")[0] ?? ""))
    return withSection(text, DESIGN_CORE_MARKER, core, source)
  if (text.split("\n").includes(DESIGN_CORE_MARKER))
    return sourceProblem(source, `holds ${DESIGN_CORE_MARKER} but is not listed in DESIGN_SKILLS`)
  return Effect.succeed(text)
}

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
 * Shared delivery skill for every family guide and the native Codex marketplace. Its content is the
 * source with the catalog description: {@link skillFiles} resolves the variant blocks of each
 * copy.
 */
export const BABYSIT_SKILL: SkillFile = {
  path: "babysit/SKILL.md",
  content: withCatalogDescription("babysit", babysit),
}

/**
 * The files below a family's `skills/` folder, inherited ones included, in path order, ready to
 * write below a harness's skills folder. Each `SKILL.md` gets the materiality definition and, for a
 * design skill, the shared design core. `note(source)` uses the file's path from the repository
 * root and becomes a frontmatter comment after {@link stripCitations} drops maintainer notes. The
 * `variant` picks the HolyAgent copy (the default) or the standalone copy (see {@link forVariant}).
 * Other Markdown files, such as a skill's `references/`, get the same variant and citation handling
 * without a catalog description or note; every other file is carried as it is, except dotfiles and
 * symbolic links. `root` is the folder of the family folders. A failed read or an invalid marker is
 * an `InstructionsError`.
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
    const materiality = yield* read(MATERIALITY_PATH)
    const core = yield* embedMateriality(
      yield* read(DESIGN_CORE_PATH),
      materiality,
      instructionsFile(family, DESIGN_CORE_PATH, root),
    )
    const files = yield* listFamily(family, SKILLS_PATH, root, { plain: true })
    const familyFiles = yield* Effect.forEach(files, (path) =>
      Effect.gen(function* () {
        const source = instructionsFile(family, `${SKILLS_PATH}/${path}`, root)
        const text = yield* read(`${SKILLS_PATH}/${path}`)
        if (/\/references\/[^/]+\.md$/.test(path))
          // A reference file has no frontmatter or catalog description: the copy's variant blocks
          // and the maintainers' notes are resolved, and the note sits in a comment on line one.
          return {
            path,
            content: `<!-- ${note(source)} -->\n${stripCitations(yield* forVariant(text, variant, source))}`,
          }
        if (!path.endsWith("SKILL.md")) return { path, content: text }
        const body = yield* skillBody(
          path,
          yield* embedMateriality(text, materiality, source),
          core,
          source,
        )
        const prose = stripCitations(yield* forVariant(body, variant, source))
        return {
          path,
          content: noteInFrontmatter(
            ownedCatalog ? withCatalogDescription(path.split("/")[0] ?? "", prose) : prose,
            note(source),
          ),
        }
      }),
    )
    if (!ownedCatalog) return familyFiles
    const babysitSource = `${INSTRUCTIONS_PATH}/babysit.md`
    return [
      ...familyFiles,
      {
        path: BABYSIT_SKILL.path,
        content: noteInFrontmatter(
          stripCitations(yield* forVariant(BABYSIT_SKILL.content, variant, babysitSource)),
          note(babysitSource),
        ),
      },
    ].toSorted((a, b) => a.path.localeCompare(b.path))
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
      "Deliver a change and work while the user is away: branch, commit, push and write the pull request (version-control), take a finished change through its pull request, CI and review to a verified merge (babysit), and keep authorized work moving without questions when the user is busy (user-busy).",
  },
  {
    name: "prompting",
    description:
      "Write, change and review text a model reads: prompts, skills, agent instructions, AGENTS.md files and briefs for other agents, with the prompting guidance of the host's own model family.",
  },
]

/**
 * Situations and roles for each owned skill. `roles` names the specialists whose prompt routes the
 * skill (a role such as `Worker.visual`, or a kind of base agent such as `writer`, for what its
 * brief cannot route: the brief of a base agent names its method and design files); the root has no
 * router, since it learns the skills from the host's skill list, so a skill only the root uses has
 * no roles. A skill whose `standalone` names a category of {@link SKILL_CATEGORIES} needs no root,
 * CLI or HolyAgent state, so a harness may publish it in that category's plugin (see
 * {@link standaloneSkillFiles}); an unmarked skill is root-internal, which keeps a new skill
 * private until someone vets it.
 */
export const OWNED_SKILLS: ReadonlyArray<{
  readonly name: string
  readonly when: string
  readonly roles: ReadonlyArray<string>
  readonly standalone?: string
}> = [
  {
    name: "asking-questions",
    when: "you are about to ask the user a question, or the user asks to be asked whenever something is ambiguous",
    roles: [],
  },
  {
    name: "babysit",
    standalone: "delivery",
    when: "a pull request is open and its checks, reviews, merge or authorized outputs need following: you have just opened or updated it, are about to merge it, or take over someone else's",
    roles: [],
  },
  {
    name: "catch-up",
    when: "the user asks to catch up on, resume or check in on earlier work, a task or a pull request",
    roles: [],
  },
  {
    name: "dev-server",
    standalone: "design",
    when: "the work builds, changes, polishes or reviews something that renders (a web app or served static build, a terminal UI, a desktop or mobile app), so judging it needs a running target to capture",
    roles: ["Worker.operations"],
  },
  {
    name: "hillclimb",
    standalone: "iteration",
    when: "you are about to make the first change and the work is judged against a baseline over several trials (optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate) or the user asks to iterate, hillclimb, or improve or polish existing work, however briefly worded; ordinary building, fixing, writing and a single change and check stay direct",
    roles: [
      "Worker.implementation",
      "Worker.integration",
      "Worker.debugging",
      "Worker.operations",
      "Worker.validation",
      "Worker.visual",
      "writer",
      "visual",
    ],
  },
  {
    name: "instruction-writing",
    standalone: "prompting",
    when: "writing, changing, reviewing or auditing text a model reads, for any harness or project (prompts, skills, agent instructions, AGENTS.md, briefs)",
    roles: ["Worker.implementation", "Reviewer.artifact", "writer"],
  },
  {
    name: "methods",
    when: "your Assignment is debugging, a code, test, security or requirements review, a mechanical change, refactor or integration, an operational task, render target or validation run, a documentation question, research or code exploration, building or reviewing a render, writing instruction text or reviewing an artifact, or turns on a library fact that may have changed",
    roles: RoleTask.literals,
  },
  {
    name: "orchestration",
    when: "you are about to draft or dispatch the first Assignment of a piece of work, plan parallel writers or a fan-out, choose a route, agent or reviewer, judge a contested finding, write a workflow script, run the first full gate of a change in a repository with no CI, or the user states a limit that holds for the project and not only this task",
    roles: [],
  },
  {
    name: "state-mode",
    when: "you are about to run the first `intent create` in a project whose state mode is unset (`holyagent-cli state mode` shows `source: unset`), or work is resumed or handed off",
    roles: [],
  },
  {
    name: "user-busy",
    standalone: "delivery",
    when: "the user is away, busy or says not to ask",
    roles: [],
  },
  {
    name: "version-control",
    standalone: "delivery",
    when: "you are about to make the first branch or worktree, commit, push, pull request or merge of a piece of work",
    roles: [],
  },
  {
    name: "web-design",
    standalone: "design",
    when: "the work builds, changes or reviews a website or web app",
    roles: ["Worker.implementation", "Worker.debugging", "Worker.visual", "Reviewer.visual"],
  },
  {
    name: "mobile-design",
    standalone: "design",
    when: "the work builds, changes or reviews an iOS, iPadOS or Android app",
    roles: ["Worker.implementation", "Worker.debugging", "Worker.visual", "Reviewer.visual"],
  },
  {
    name: "desktop-design",
    standalone: "design",
    when: "the work builds, changes or reviews a native desktop app or one built with a cross-platform toolkit",
    roles: ["Worker.implementation", "Worker.debugging", "Worker.visual", "Reviewer.visual"],
  },
  {
    name: "tui-design",
    standalone: "design",
    when: "the work builds, changes or reviews a terminal UI or a command-line tool's terminal output, interactive or not",
    roles: ["Worker.implementation", "Worker.debugging", "Worker.visual", "Reviewer.visual"],
  },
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
  return new RegExp(`\\b(?:${names.join("|")})\\b`)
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
 * The standalone skills whose work leaves text that people read: an interface, a commit, a pull
 * request, a report or an instruction. `dev-server` and `user-busy` write none.
 */
export const WRITING_SKILLS: ReadonlyArray<string> = [
  ...DESIGN_SKILLS,
  "babysit",
  "version-control",
  "hillclimb",
  "instruction-writing",
]

/** The {@link TEXT_HEADING} section of a family's shared rules, up to the next section. */
const textSection = (family: Family, root: string): Effect.Effect<string, InstructionsError> => {
  const source = instructionsFile(family, RECORDS_PATH, root)
  return Effect.tryPromise({
    try: () => readText(familyFile(family, RECORDS_PATH, root)),
    catch: (cause) => new InstructionsError({ path: source, cause }),
  }).pipe(
    Effect.flatMap((text) => {
      const [, after] = text.split(`${TEXT_HEADING}\n`)
      if (after === undefined) return sourceProblem(source, `must hold the line ${TEXT_HEADING}`)
      return Effect.succeed(`${TEXT_HEADING}\n\n${(after.split("\n## ")[0] ?? "").trim()}\n`)
    }),
  )
}

/**
 * The standalone copy of a family's {@link STANDALONE_SKILLS}, ready to ship as plugins of their
 * own on any host: the skills generated by {@link skillFiles} with the HolyAgent-only blocks
 * dropped and the standalone-only blocks kept, then checked by {@link checkStandaloneSkills}. Each
 * of the {@link WRITING_SKILLS} ends with the family's rules for text and consistency, which no
 * root supplies there. The arguments after `family` are those of {@link skillFiles}.
 */
export const standaloneSkillFiles = (
  family: Family,
  note: (source: string) => string,
  root: string = INSTRUCTIONS_ROOT,
): Effect.Effect<ReadonlyArray<SkillFile>, InstructionsError> =>
  Effect.gen(function* () {
    const files = yield* skillFiles(family, note, root, { variant: "standalone" })
    const text = yield* textSection(family, root)
    return yield* checkStandaloneSkills(
      files.map((file) =>
        WRITING_SKILLS.some((name) => file.path === `${name}/SKILL.md`)
          ? { ...file, content: `${file.content.trimEnd()}\n\n${text}` }
          : file,
      ),
    )
  })

/**
 * When a specialist loads a skill, which every host's `load` sentence ends with: the specialist
 * acts on the match itself, since a brief cannot foresee every situation its work enters.
 */
export const SPECIALIST_SKILL_TIMING =
  "when your Assignment enters its situation, before acting on that part of the work and without waiting for the brief to name it; keep its rules for the rest of that work, and load each when several apply."

/** How a harness names an owned skill to a model, and how a specialist is told to load one. */
export interface SkillAccess {
  /** The sentence that tells a specialist to load a skill when its situation applies. */
  readonly load: string
  /** The reference to a skill in a router line: its native name, or the path of its file. */
  readonly reference: (name: string) => string
}

/**
 * Render only the references and triggers relevant to one role, leaving bodies to the reader. A
 * host's own router lines (`more`) follow those of the map.
 */
export const skillRouter = (
  role: string,
  access: SkillAccess,
  more: ReadonlyArray<string> = [],
): string => {
  const lines = [
    ...OWNED_SKILLS.filter((entry) => entry.roles.includes(role)).map(
      ({ name, when }) => `- ${when}: ${access.reference(name)}`,
    ),
    ...more,
  ]
  if (lines.length === 0) return ""
  return ["User and third-party skills remain available.", access.load, ...lines].join("\n")
}

/** Fail generation when an owned skill is missing from the map or its source is absent. */
export const validateOwnedSkills = (files: ReadonlyArray<SkillFile>): void => {
  const known = new Set(OWNED_SKILLS.map(({ name }) => name))
  const actual = new Set(
    files.filter(({ path }) => path.endsWith("/SKILL.md")).map(({ path }) => path.split("/")[0]),
  )
  for (const name of actual)
    if (name !== undefined && !known.has(name))
      throw new Error(`owned skill ${name} has no routing map entry`)
  for (const name of known)
    if (!actual.has(name)) throw new Error(`mapped owned skill ${name} is missing`)
}
