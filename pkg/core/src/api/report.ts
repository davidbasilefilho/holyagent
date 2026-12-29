import { basename, join } from "node:path"

import { Effect, Schema } from "effect"

import { Thinking } from "../config/schema.ts"
import type { AcceptanceInput } from "../domain/acceptance.ts"
import type { Assignment } from "../domain/assignment.ts"
import { matchCriterion } from "../domain/criterion-match.ts"
import { PI_WORKFLOW_AGENT_PREFIX } from "../domain/directive.ts"
import { InsufficientAcceptance, InvalidDraft } from "../domain/errors.ts"
import type { GoalCriterion } from "../domain/goal.ts"
import { type AgentHost, CLAUDE_WORDS, type HostWords, PI_WORDS } from "../domain/host.ts"
import { normalizedKey } from "../domain/key.ts"
import { methodLine } from "../domain/methods.ts"
import { WHOLE_TREE } from "../domain/paths.ts"
import {
  BASE_AGENTS,
  isHeadlessScreenAgent,
  routeFor,
  screenAgent,
  type ScreenForm,
  type SystemScreen,
} from "../domain/route.ts"
import { dispatchedTask } from "../domain/t3.ts"
import {
  decodePiJournal,
  type ExpectedCall,
  type InvalidPiRecord,
  journalKey,
  matchJournal,
  piRecordReport,
} from "../pi/journal.ts"
import { JsonReport, renderJsonReport } from "./jsonreport.ts"
type Launch = { readonly model?: string | undefined; readonly effort?: string | undefined }

const EVIDENCE_HEADING = /^\s*evidence:\s*$/i

const indentOf = (line: string) => line.length - line.trimStart().length

/** One line of the evidence block with its list marker stripped. */
interface EvidenceEntry {
  readonly text: string
  /** Whether the line is a list item (bullet, number or checkbox). */
  readonly list: boolean
  /** Whether a blank line comes before it. */
  readonly gap: boolean
}

/** The markers that open a list item: bullets, numbers and checkboxes, alone or stacked. */
const LIST_MARKER = /^(?:[-*+•]\s+|\d+[.)]\s+|\[[ xX]\]\s+)+/

/**
 * The entries of the report's last `evidence:` block, bullets stripped; none without the block. A
 * line indented deeper than the first entry continues the entry above it (the sub-bullets of a
 * support) unless a blank line comes between, so a support given on following lines still counts.
 */
const evidenceEntries = (report: string): ReadonlyArray<EvidenceEntry> => {
  const lines = report.split(/\r?\n/)
  const heading = lines.findLastIndex((line) => EVIDENCE_HEADING.test(line))
  if (heading === -1) return []
  const base = indentOf(lines.slice(heading + 1).find((line) => line.trim() !== "") ?? "")
  const entries: Array<EvidenceEntry> = []
  let gap = false
  for (const line of lines.slice(heading + 1)) {
    if (line.trim() === "") {
      gap = true
      continue
    }
    const trimmed = line.trim()
    const text = trimmed.replace(LIST_MARKER, "")
    const last = entries.length - 1
    const above = entries[last]
    if (indentOf(line) > base && above !== undefined && !gap)
      entries[last] = {
        ...above,
        text: `${above.text}${above.text.endsWith(":") ? " " : "; "}${text}`,
      }
    else entries.push({ text, list: LIST_MARKER.test(trimmed), gap })
    gap = false
  }
  return entries
}

/** The declared keys by their normalized text; one text may name several keys. */
type Known = ReadonlyMap<string, ReadonlySet<string>>

/** Whether a support says something: emphasis marks, backticks and punctuation alone do not. */
const HAS_TEXT = /[\p{L}\p{N}]/u

// A criterion number followed by its text restated in parentheses, `1 (the criterion): support`,
// names the criterion by the number, so a paraphrase inside the parentheses does not hide it.
const NUMBERED_RESTATEMENT = /^\s*((?:criteri(?:on|a)\s+)?#?\d+)\s*\(.*\)\s*$/is

/**
 * The declared keys an entry belongs to and its support: the entry is `<key>: <support>`, where the
 * key matches declared criteria or labels after normalizing. A key may itself hold colons, so every
 * colon is tried and the longest head with a support wins ("Handles errors: network: ok" is the
 * support of "Handles errors: network", not of "Handles errors"). A key line whose support is empty
 * or only emphasis marks and punctuation (`**Key:**`) is returned with an empty support: it is a
 * key line all the same, and the lines that follow it may supply the support. An entry that names
 * nothing exactly may still belong to what `fallback` makes of the text before one of its colons,
 * the first colon first.
 */
const ownerOf = (
  entry: string,
  known: Known,
  fallback?: (head: string) => ReadonlySet<string> | undefined,
): { readonly keys: ReadonlySet<string>; readonly support: string } | undefined => {
  let bare: ReadonlySet<string> | undefined
  for (let at = entry.lastIndexOf(":"); at > 0; at = entry.lastIndexOf(":", at - 1)) {
    const head = entry.slice(0, at)
    const numbered = NUMBERED_RESTATEMENT.exec(head)?.[1]
    const keys =
      known.get(normalizedKey(head)) ??
      (numbered === undefined ? undefined : known.get(normalizedKey(numbered)))
    if (keys === undefined) continue
    const support = entry.slice(at + 1).trim()
    if (HAS_TEXT.test(support)) return { keys, support }
    bare ??= keys
  }
  if (bare === undefined && fallback !== undefined)
    // The shortest head first: the key is what comes before the first colon.
    for (let at = entry.indexOf(":"); at > 0; at = entry.indexOf(":", at + 1)) {
      const keys = fallback(entry.slice(0, at))
      if (keys === undefined) continue
      const support = entry.slice(at + 1).trim()
      return { keys, support: HAS_TEXT.test(support) ? support : "" }
    }
  return bare === undefined ? undefined : { keys: bare, support: "" }
}

/** The label of a criterion: its text before the first colon, or all of it when it has none. */
const labelOf = (text: string): string => {
  const colon = text.indexOf(":")
  return colon > 0 ? text.slice(0, colon) : text
}

/**
 * Builds the acceptance of an Assignment from a report that ends with an `evidence:` block of
 * `<criterion or evidence label>: <support>` lines. A line belongs to a declared criterion or label
 * when its text before a colon matches it after normalizing (see {@link normalizedKey}); a
 * criterion is matched by its full text, by its label (the text before its first colon), where a
 * label that two criteria share names none of them, or by its number in the brief (`1`, `#1`,
 * `criterion 1`). A line that names no key exactly belongs to the one criterion whose text it
 * starts or continues, or that holds clearly more of its content words than any other (see
 * {@link matchCriterion}), an evidence label included; an ambiguous line belongs to none, and a
 * criterion some line names exactly keeps that line. A line supports every key its text names, so a
 * criterion label equal to an evidence label (or to another criterion's full text) is supported by
 * one line. A line for any other text belongs to nothing. A key line with nothing after its colon
 * takes the list items (bullets or numbers) and indented lines directly below it as its support, up
 * to a blank line, the next key line or any other unindented line. Every blocking criterion and
 * every evidence label needs support; the failure lists the ones that have none, the numbers of the
 * blocking criteria among them and the lines of the report that matched nothing. Each goal
 * criterion the Assignment serves (`goal`, with the Intent's live text) is named the same way by
 * its id or its full text, and needs support too; where its text is also an Assignment criterion or
 * label, only its id names it, so a line never supports both. Each declared text (criterion, label
 * or goal text) is named both as declared and as `fold` rewrites it, the way the report was
 * rewritten, so a key names what it named whether or not the rewrite changed it; the acceptance
 * keeps the declared texts.
 */
export const acceptanceFrom = (
  assignment: Assignment,
  report: string,
  rationale: string,
  carryForward: boolean,
  goal: ReadonlyArray<{ readonly id: string; readonly text: string }> = [],
  fold: (text: string) => string = (text) => text,
) => {
  // A goal key is its own, apart from every criterion text and evidence label.
  const goalKey = (id: string) => `\u0000goal:${id}`
  const keys = [
    ...new Set([...assignment.criteria.map(({ text }) => text), ...assignment.evidence]),
  ]
  const known = new Map<string, Set<string>>()
  const name = (text: string, key: string) =>
    known.set(text, (known.get(text) ?? new Set<string>()).add(key))
  const forms = (text: string) => [...new Set([text, fold(text)])]
  for (const key of keys) for (const form of forms(key)) name(normalizedKey(form), key)
  const labels = new Map<string, Set<string>>()
  for (const { text } of assignment.criteria)
    for (const form of forms(text)) {
      const label = normalizedKey(labelOf(form))
      if (label !== "") labels.set(label, (labels.get(label) ?? new Set<string>()).add(text))
    }
  for (const [label, texts] of labels)
    if (texts.size === 1) for (const text of texts) name(label, text)
  // A goal criterion is named by its id, and by its text only where that names nothing else, so one
  // line never supports both a goal criterion and an Assignment criterion or label.
  for (const { id } of goal)
    for (const alias of [id, `criterion ${id}`, `goal criterion ${id}`])
      name(normalizedKey(alias), goalKey(id))
  for (const { id, text } of goal)
    for (const form of forms(text))
      if (!known.has(normalizedKey(form))) name(normalizedKey(form), goalKey(id))
  // An Assignment criterion is also named by its number in the brief: `1`, `#1`, `criterion 1`.
  assignment.criteria.forEach(({ text }, index) => {
    const number = index + 1
    for (const alias of [
      `${number}`,
      `#${number}`,
      `criterion ${number}`,
      `criterion #${number}`,
      `criteria ${number}`,
      `criteria #${number}`,
    ])
      name(normalizedKey(alias), text)
  })
  const entries = evidenceEntries(report)
  // A line that names no criterion exactly may still start like one criterion or share most of its
  // content words with one and clearly fewer with the others; a criterion some line names exactly
  // keeps that line, so a loose match never takes its place.
  const exactlyNamed = new Set<string>()
  for (const entry of entries)
    for (const key of ownerOf(entry.text, known)?.keys ?? []) exactlyNamed.add(key)
  const candidates = keys.map((key) => ({ item: key, forms: forms(key) }))
  const [onlyLabel, ...moreLabels] = assignment.evidence
  const byStartOrMeaning = (head: string): ReadonlySet<string> | undefined => {
    // The brief lists the labels under this heading, and a report often answers with the heading.
    const headed = moreLabels.length === 0 && /^required evidence\b/i.test(head)
    const text = headed ? onlyLabel : matchCriterion(head, candidates)
    return text === undefined || exactlyNamed.has(text) ? undefined : new Set([text])
  }
  const unmatched: Array<string> = []
  const supports = new Map<string, string>()
  const addSupport = (keys: ReadonlySet<string>, text: string) => {
    if (HAS_TEXT.test(text)) for (const key of keys) if (!supports.has(key)) supports.set(key, text)
  }
  // A key line with no support of its own takes the list items directly below it.
  let open: { readonly keys: ReadonlySet<string>; readonly lines: Array<string> } | undefined
  const close = () => {
    if (open !== undefined) addSupport(open.keys, open.lines.join("; "))
    open = undefined
  }
  for (const entry of entries) {
    const continuation = open !== undefined && entry.list && !entry.gap
    const owner = ownerOf(entry.text, known, continuation ? undefined : byStartOrMeaning)
    if (owner === undefined) {
      if (open !== undefined && continuation) open.lines.push(entry.text)
      else {
        close()
        const key = entry.text.split(":", 1)[0]?.trim() ?? ""
        if (entry.text.includes(":") && key !== "" && !unmatched.includes(key)) unmatched.push(key)
      }
      continue
    }
    close()
    open = owner.support === "" ? { keys: owner.keys, lines: [] } : undefined
    addSupport(owner.keys, owner.support)
  }
  close()
  const supportFor = (key: string): string | undefined => supports.get(key)
  const criteria = assignment.criteria.map((criterion) => ({
    criterion,
    support: supportFor(criterion.text),
  }))
  const evidence = assignment.evidence.map((label) => ({ label, support: supportFor(label) }))
  const served = goal.map(({ id, text }) => ({ id, text, support: supportFor(goalKey(id)) }))
  const missing = [
    ...served
      .filter(({ support }) => support === undefined)
      .map(({ id, text }) => `goal criterion ${id} "${text}"`),
    ...criteria
      .filter(({ criterion, support }) => criterion.blocking && support === undefined)
      .map(({ criterion }) => `criterion "${criterion.text}"`),
    ...evidence
      .filter(({ support }) => support === undefined)
      .map(({ label }) => `evidence label "${label}"`),
  ]
  if (missing.length > 0) {
    const uncovered = criteria.flatMap(({ criterion, support }, index) =>
      criterion.blocking && support === undefined ? [index + 1] : [],
    )
    return Effect.fail(
      new InsufficientAcceptance({
        id: assignment.id,
        detail: [
          `the report's evidence: block has no support for ${missing.join(", ")}`,
          ...(uncovered.length === 0
            ? []
            : [`criteria left uncovered, by number: ${uncovered.join(", ")}`]),
          ...(unmatched.length === 0
            ? []
            : [
                `report lines that matched nothing: ${unmatched.map((key) => `"${key.slice(0, 80)}"`).join(", ")}`,
              ]),
          "name a criterion by its number (1, #1, criterion 1), its text, the start of its text or, when one criterion clearly fits, its meaning",
        ].join("; "),
      }),
    )
  }
  return Effect.succeed({
    rationale,
    criteria: criteria.flatMap(({ criterion, support }) =>
      support === undefined ? [] : [{ criterion: criterion.text, support }],
    ),
    evidence: evidence.flatMap(({ label, support }) =>
      support === undefined ? [] : [{ label, support }],
    ),
    ...(served.length === 0
      ? {}
      : {
          goal: served.flatMap(({ id, support }) =>
            support === undefined ? [] : [{ criterion: id, support }],
          ),
        }),
    ...(carryForward ? { carryForward: true } : {}),
  } satisfies AcceptanceInput)
}

const section = (heading: string, items: ReadonlyArray<string>): ReadonlyArray<string> =>
  items.length === 0 ? [] : [`${heading}:`, ...items.map((item) => `- ${item}`)]

/** Heads the Intent's requirements in a reviewer's brief. */
const REQUESTED =
  "What the user asked for, as recorded (judge the work against it too; report what it asks and the work leaves out, and what the work adds that it does not ask for)"

/**
 * The Assignment a specialist prompt came from, read from the first line {@link renderPrompt}
 * writes; undefined for any other text. Only that line counts, so a prompt that merely mentions an
 * Assignment is not taken for a dispatched one.
 */
export const dispatchedAssignment = (prompt: string): string | undefined =>
  dispatchedTask(prompt)?.assignmentId

const SCREEN_LINE =
  "Screen capability: this Assignment carries it, and this machine has a graphical session: you have computer use, browser use (the mcp__browse__* tools) and, where T3 hosts the session, T3's preview tools. Report a tool that is missing instead of working around it."

/**
 * What a headless screen specialist is told (its agent name ends in `-headless-screen`): the
 * machine has no graphical session, so it drives a headless browser (the browser-use MCP tools, or
 * T3's preview tools where T3 hosts the session, which HolyAgent starts no browser-use for) and has
 * no desktop.
 */
export const HEADLESS_SCREEN_LINE =
  "This machine has no display: you have a headless browser for web pages, and no desktop control."

/** What a screen specialist is told where the system gives agents a screen: which one, and how. */
export const systemScreenLine = (screen: SystemScreen): string =>
  screen.kind === "server"
    ? `Screen capability: this system gives agents a screen of its own, which you use for web pages and desktop apps through the tools mcp__${screen.name}__*. No other browser or desktop control is set up. Report a tool that is missing instead of working around it.`
    : `Screen capability: this system gives agents a screen of its own, which you use for web pages and desktop apps by running \`${screen.command}\` in a shell. No other browser or desktop control is set up. Report it if you have no shell instead of working around it.`

/**
 * The standing rule every brief carries: the quick checks of what the specialist changed run here,
 * and where the repository has CI the full test suite and the slow checks are left to it. The root
 * rules hold the same rule for the root's own work.
 */
export const CI_RULE_LINE =
  "Standing rule: run here the checks that answer quickly for your change (type-check, lint, format, the build and the tests of what changed), and show that a fix fails before and passes after. Where the repository has CI, leave the full test suite, and any check that is slow or needs another platform, to CI and report it as left to CI. The user may be working on this machine: run checks one at a time at low priority, and leave to CI one that would load it for long. With no CI, run the full suite only when this Assignment asks for it: the root has it run once per branch. The user's limit or a project instruction on what runs locally outranks this rule."

/** The work tree a brief sends its specialist to: its top folder and, when it has one, its branch. */
export interface BriefWorkTree {
  readonly root: string
  readonly branch?: string | undefined
  /**
   * The work trees of the repository at the dispatch of a T3 Code thread, given when nobody asked
   * for one by name. A thread that starts in another one works there: T3 Code made it for the
   * thread (`isolation: "worktree"`).
   */
  readonly known?: ReadonlyArray<string> | undefined
}

/**
 * The Assignment as the specialist reads it, in a fixed order: the role line (the marker
 * {@link dispatchedAssignment} reads back), objective, scope, constraints, ownership paths, the
 * screen capability when it carries one, the standing CI rule ({@link CI_RULE_LINE}), acceptance
 * criteria, required evidence and the closing line that asks for the `evidence:` block
 * {@link acceptanceFrom} reads. The goal criteria the Assignment serves (`goal`) are listed after
 * the evidence labels, each to be supported by its id. With `workTree`, the work tree line follows
 * the objective and the ownership paths are absolute under it, so a specialist whose session starts
 * elsewhere still works in the right checkout. With `methods`, the folder of the host's method
 * references, the line of {@link methodLine} names the ones the role reads. A reviewer also gets
 * the Intent's requirements (`requested`), so it judges the request and not only the root's
 * summary. It is the text of the brief file, which the root never reads or re-emits: it sends
 * {@link dispatchPrompt}.
 */
export const renderPrompt = (
  assignment: Assignment,
  agent: string,
  goal: ReadonlyArray<GoalCriterion> = [],
  workTree?: BriefWorkTree,
  methods?: string,
  requested: ReadonlyArray<string> = [],
  systemScreen?: SystemScreen,
): string =>
  [
    `Role: ${assignment.roleTask} (${agent}). Assignment: ${assignment.id}.`,
    `Objective: ${assignment.objective}`,
    ...[methods === undefined ? undefined : methodLine(assignment.roleTask, methods)].filter(
      (line) => line !== undefined,
    ),
    ...(workTree === undefined
      ? []
      : [
          `Work tree: ${workTree.root}${workTree.branch === undefined ? "" : ` (branch ${workTree.branch})`}. This is the only place to read, edit and run commands, whatever folder your session starts in. Another checkout of the repository must stay untouched; use absolute paths under this one.`,
          ...(workTree.known === undefined
            ? []
            : [
                `One exception: run \`git rev-parse --show-toplevel\` in the folder your session starts in. If that is a work tree of this repository that is not in the list below, T3 Code made it for this Assignment: work only there, and read ${workTree.root} as that folder in the rest of this brief, the ownership paths included. The work trees that were there before: ${workTree.known.join(", ")}.`,
              ]),
        ]),
    ...(assignment.roleTask.startsWith("Reviewer.") ? section(REQUESTED, requested) : []),
    ...section("Scope", assignment.scope),
    ...section("Constraints", assignment.constraints),
    ...section(
      "Ownership paths (write only here)",
      workTree === undefined
        ? assignment.ownershipPaths
        : assignment.ownershipPaths.map((path) =>
            path === WHOLE_TREE ? workTree.root : join(workTree.root, path),
          ),
    ),
    ...(assignment.screen === true
      ? [
          systemScreen !== undefined
            ? systemScreenLine(systemScreen)
            : isHeadlessScreenAgent(agent)
              ? HEADLESS_SCREEN_LINE
              : SCREEN_LINE,
        ]
      : []),
    CI_RULE_LINE,
    ...(assignment.criteria.length === 0
      ? []
      : [
          "Acceptance criteria:",
          ...assignment.criteria.map(
            ({ text, blocking, dimension }, index) =>
              `${index + 1}. [${blocking ? "blocking" : "non-blocking"}] ${text} (${dimension})`,
          ),
        ]),
    ...section("Required evidence", assignment.evidence),
    ...section(
      "Goal criteria this Assignment serves (the goal's definition of better)",
      goal.map(
        ({ id, text, kind, target, stretch }) =>
          `${id} [${kind}${target === undefined ? "" : `, ${target}`}${stretch === undefined ? "" : `, then try for ${stretch}`}] ${text}`,
      ),
    ),
    ...(goal.length === 0
      ? []
      : [
          "Also give one `<criterion id>: <support>` line in the `evidence:` block for each goal criterion above.",
        ]),
    "End your report with an `evidence:` line followed by one `<criterion number or evidence label>: <support>` line for each blocking criterion and each required evidence label above, keying each criterion by its number from the list (`1: <support>`). The criterion's text before its first colon works too.",
  ].join("\n")

/**
 * The prompt the root sends in place of the brief: the role line of {@link renderPrompt}, so the
 * launch hook still reads the Assignment from it, and the path of the brief file, which the
 * specialist reads with the read tool of the host (`words`, Claude's by default) and follows as its
 * whole task. A host that keeps the read tool out of the brief's folder names its own step
 * instead.
 */
export const dispatchPrompt = (
  assignment: Assignment,
  agent: string,
  briefPath: string,
  words: HostWords = CLAUDE_WORDS,
): string =>
  [
    `Role: ${assignment.roleTask} (${agent}). Assignment: ${assignment.id}.`,
    words.briefStep?.(assignment.id) ??
      `Read the brief at ${briefPath} with the ${words.readTool} tool and follow it as your full task.`,
  ].join("\n")

/** Builds the specialist brief from shared prompt semantics and a host-provided first pass. */
export const briefText = (
  assignment: Assignment,
  agent: string,
  host: AgentHost,
  firstPass?: string,
  goal: ReadonlyArray<GoalCriterion> = [],
  workTree?: BriefWorkTree,
  methods?: string,
  requested: ReadonlyArray<string> = [],
  systemScreen?: SystemScreen,
): string => {
  const resources = assignment.operationalResources?.map(({ target }) => `- ${target}`).join("\n")
  const body = `${renderPrompt(assignment, agent, goal, workTree, methods, requested, systemScreen)}${resources ? `\nOperational resources (write only here):\n${resources}` : ""}`
  return host === "pi" && firstPass !== undefined
    ? `${firstPass}\n\n## Assignment\n\n${body}`
    : body
}

const Started = Schema.Struct({
  type: Schema.Literal("started"),
  key: Schema.String,
  agentId: Schema.String,
  label: Schema.String,
})
const Resulted = Schema.Struct({
  type: Schema.Literal("result"),
  key: Schema.String,
  agentId: Schema.String,
  result: Schema.Unknown,
})
/** Any other entry of the journal (progress, errors): read for its type only and ignored. */
const Other = Schema.Struct({
  type: Schema.String.check(Schema.isPattern(/^(?!(?:started|result)$)/)),
})
const JournalLine = Schema.fromJsonString(Schema.Union([Started, Resulted, Other]))

/** The result of one agent of a Workflow run, with the label its script gave the agent. */
export interface JournalResult {
  /** The label of the agent; undefined when no `started` entry carries its key. */
  readonly label: string | undefined
  readonly agentId: string
  /** The result as text: a report passed on as it is, a JSON report rendered as one. */
  readonly report: string
}

/**
 * The results of a Workflow run's journal (JSON lines of `started` entries with a `label` and
 * `result` entries, joined by `key`), in the order they finished. Entries beyond the fields read
 * here, and entries of any other type, are ignored: the journal belongs to the host. A line that is
 * not JSON, or a `started` or `result` entry without its fields, refuses the whole journal, so no
 * report is lost to a partial read.
 */
export const journalResults = (journal: string, source: string) =>
  Effect.gen(function* () {
    const labels = new Map<string, string>()
    const results: Array<JournalResult> = []
    const lines = journal.split(/\r?\n/)
    for (const [index, line] of lines.entries()) {
      if (line.trim() === "") continue
      const entry = yield* Schema.decodeUnknownEffect(JournalLine)(line, {
        // The host adds fields of its own to each entry.
        onExcessProperty: "ignore",
      }).pipe(
        Effect.mapError(
          (error) =>
            new InvalidDraft({
              message: `Line ${index + 1} of the journal ${source} is not a started or result entry: ${error.message}`,
            }),
        ),
      )
      if ("label" in entry) labels.set(entry.key, entry.label)
      // A null result is no result, and neither is an empty one: the agent returned nothing to write.
      else if ("result" in entry && entry.result !== null) {
        const json = yield* Schema.decodeUnknownEffect(JsonReport)(entry.result).pipe(Effect.option)
        const report =
          typeof entry.result === "string"
            ? entry.result
            : json._tag === "Some"
              ? renderJsonReport(json.value)
              : (JSON.stringify(entry.result, null, 2) ?? "")
        if (report.trim() !== "")
          results.push({ label: labels.get(entry.key), agentId: entry.agentId, report })
      }
    }
    return results
  })

/**
 * The keys an Assignment's call can have in a `@tintinweb/pi-subagents` workflow journal, made of
 * the prompt that {@link dispatchPrompt} prints for the pi host (it names the agent and the brief
 * file, `briefPath`), the Assignment id as the label, the agent (with the screen suffix of the
 * machine's `form` for an Assignment that carries the screen capability), and the model and effort.
 * The script passes no isolation, gate, resume or schema. The first key is the call as the dispatch
 * printed it (`launch`, see `launchesOf`). The root may launch another agent of the same kind or at
 * another effort, on the printed model, so the rest are those calls, with the prompt naming the
 * printed agent or the launched one. The agent after the role is among them, for a run of an
 * earlier version. Every prompt and label holds the Assignment's id, so no key is another's.
 */
export const dispatchedCalls = (
  assignment: Assignment,
  briefPath: string,
  launch: Launch,
  form: ScreenForm = "normal",
): ReadonlyArray<ExpectedCall> => {
  const route = routeFor(assignment.roleTask)
  const others = BASE_AGENTS.filter(
    ({ kind, name }) => kind === route.agentKind && name !== route.baseAgent,
  )
  // Each launched agent with the one its prompt names.
  const launches = [
    { agent: route.baseAgent, printed: route.baseAgent },
    ...others.flatMap(({ name }) => [
      { agent: name, printed: route.baseAgent },
      { agent: name, printed: name },
    ]),
    { agent: route.agent, printed: route.agent },
  ]
  const efforts = [launch.effort, ...Thinking.literals.filter((level) => level !== launch.effort)]
  const named = (name: string) => (assignment.screen === true ? screenAgent(name, form) : name)
  return launches.flatMap(({ agent, printed }) => {
    const prompt = dispatchPrompt(assignment, named(printed), briefPath, PI_WORDS)
    return efforts.map((effort) => ({
      id: assignment.id,
      key: journalKey({
        prompt,
        label: assignment.id,
        model: launch.model,
        agentType: named(agent),
        effort,
      }),
    }))
  })
}

/**
 * The reports a pi source yields and the entries or agents that yield none, as `reports` lists
 * them.
 */
export interface PiReports {
  /** The report of each Assignment, to write to its report file. */
  readonly reports: ReadonlyArray<{ readonly id: string; readonly report: string }>
  /**
   * What yields no report, in the rows of the Claude listing: the label is the Assignment id, or
   * empty when the entry matches none, and the agent says which entry or agent and why.
   */
  readonly notAssignmentIds: ReadonlyArray<{ readonly label: string; readonly agentId: string }>
}

const refused = (_hint: string) => (error: InvalidPiRecord) =>
  new InvalidDraft({ message: error.message })

/**
 * The reports of a `<run id>.workflow.jsonl` of `@tintinweb/pi-subagents`: each entry whose key is
 * that of a dispatched call in `calls` (see {@link dispatchedCalls}) gives the report of its
 * Assignment. An entry that failed, has no text or matches no call is listed as `<run id>#<index>
 * failed|empty|unmatched`, since the journal carries no label to say more.
 */
export const piJournalReports = (
  journal: string,
  source: string,
  calls: ReadonlyArray<ExpectedCall>,
) =>
  decodePiJournal(journal, source).pipe(
    Effect.mapError(refused("Pass the <run id>.workflow.jsonl of the workflow run, unedited.")),
    Effect.map((entries): PiReports => {
      const { reports, notReported } = matchJournal(entries, calls)
      const run = basename(source).replace(/\.workflow\.jsonl$/, "")
      return {
        reports: reports.map(({ id, report }) => ({ id, report })),
        notAssignmentIds: notReported.map(({ id, index, reason }) => ({
          label: id ?? "",
          agentId: `${run}#${index} ${reason}`,
        })),
      }
    }),
  )

/**
 * The reports of direct agents, read from the root session file: each `pi:<agent-id>` of `agents`
 * (an Assignment id and the agent id recorded for it) whose `subagents:record` entry ended `ok`
 * gives the report of its Assignment. An agent with no record, or one that did not end `ok`, is
 * listed as `<agent id> missing|<outcome>`. A `pi-workflow:<run-id>/<id>` agent has no record in
 * the session file (its report is in the `<run id>.workflow.jsonl`), so it is listed as `<agent id>
 * not in a session file` rather than dropped.
 */
export const piRecordReports = (
  session: string,
  source: string,
  agents: ReadonlyArray<{ readonly id: string; readonly agentId: string }>,
) =>
  Effect.gen(function* () {
    const reports: Array<{ readonly id: string; readonly report: string }> = []
    const notAssignmentIds: Array<{ readonly label: string; readonly agentId: string }> = []
    for (const { id, agentId } of agents) {
      if (agentId.startsWith(PI_WORKFLOW_AGENT_PREFIX)) {
        notAssignmentIds.push({ label: id, agentId: `${agentId} not in a session file` })
        continue
      }
      const found = yield* piRecordReport(session, source, agentId.replace(/^pi:/, "")).pipe(
        Effect.catchTag("PiRecordMissing", () => Effect.succeed(undefined)),
      )
      if (found?.report !== undefined) reports.push({ id, report: found.report })
      else notAssignmentIds.push({ label: id, agentId: `${agentId} ${found?.ended ?? "missing"}` })
    }
    return { reports, notAssignmentIds } satisfies PiReports
  }).pipe(Effect.mapError(refused("Pass the root session file of the Pi session, unedited.")))
