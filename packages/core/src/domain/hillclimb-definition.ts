import { Effect } from "effect"

import { InvalidDraft } from "./errors.ts"
import { decodeDraft } from "./hillclimb.ts"

/*
 * The committed definition of a hillclimb is a Markdown file a person can read and review (the
 * frontend benchmark's is benchmark/hillclimb.md). Its grammar is small and strict, so that a saved
 * hillclimb says exactly what the file says:
 *
 *   # <title>
 *   <free text; not read>
 *   ## Name         one line
 *   ## Use when     a paragraph
 *   ## Objective    a paragraph
 *   ## Criteria     a list: `- <text>` with nested `- kind:`, `- checks:`
 *   ## Additions    the same list, with `- why: checkable|guardrail`
 *   ## Checks       a list: `- k1: <what it judges>` with nested `- how:`, `- command:`,
 *                   `- repeat:`, `- cost:`
 *   ## Levers       a list     ## Frozen    a list
 *   ## Stop         a list of `- no gain:`, `- ceiling:`
 *   ## Record       one line, a path inside the repository
 *
 * A heading it does not know, a field a section does not take and a section given twice are refused
 * with the line, the same way an unknown field of JSON input is.
 */

const SECTIONS = [
  "name",
  "use when",
  "objective",
  "criteria",
  "additions",
  "checks",
  "levers",
  "frozen",
  "stop",
  "record",
] as const
type Section = (typeof SECTIONS)[number]

const fail = (line: number, message: string) =>
  new InvalidDraft({ message: `The definition is not valid at line ${line}: ${message}` })

interface Item {
  readonly line: number
  head: string
  readonly fields: Array<{ readonly line: number; readonly key: string; value: string }>
}

interface Block {
  readonly line: number
  readonly lines: Array<{ readonly line: number; readonly text: string }>
}

/** Splits the file into its title and its sections, each with its raw lines. */
const split = (markdown: string) =>
  Effect.gen(function* () {
    const blocks = new Map<Section, Block>()
    let title: string | undefined
    let current: Block | undefined
    let fence = false
    for (const [index, raw] of markdown.replace(/\r\n?/g, "\n").split("\n").entries()) {
      const line = index + 1
      if (/^(```|~~~)/.test(raw)) fence = !fence
      const heading = fence ? null : /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw)
      if (heading !== null && heading[1] === "#") {
        if (title !== undefined) return yield* fail(line, "a second title; use ## for sections")
        title = heading[2] ?? ""
        current = undefined
        continue
      }
      if (heading !== null && heading[1] === "##") {
        const name = (heading[2] ?? "").toLowerCase()
        const known = SECTIONS.find((section) => section === name)
        if (known === undefined)
          return yield* fail(
            line,
            `unknown section "${heading[2]}"; sections are ${SECTIONS.join(", ")}`,
          )
        if (blocks.has(known)) return yield* fail(line, `section "${heading[2]}" is given twice`)
        current = { line, lines: [] }
        blocks.set(known, current)
        continue
      }
      if (heading !== null) return yield* fail(line, "only # and ## headings are read")
      current?.lines.push({ line, text: raw })
    }
    if (title === undefined || title.trim() === "")
      return yield* fail(1, "the file starts with a # title")
    return { title, blocks }
  })

/** The paragraph of a section: its non-blank lines joined by single spaces. */
const paragraph = (block: Block | undefined) =>
  block === undefined
    ? undefined
    : block.lines
        .map(({ text }) => text.trim())
        .filter((text) => text !== "")
        .join(" ")

/** Reads a section's list into items; a nested `- key: value` line is a field of the item above. */
const items = (section: string, block: Block | undefined) =>
  Effect.gen(function* () {
    const found: Array<Item> = []
    for (const { line, text } of block?.lines ?? []) {
      if (text.trim() === "") continue
      const top = /^- (.*)$/.exec(text)
      const nested = /^ {2,}- ([A-Za-z][A-Za-z ]*?):\s*(.*)$/.exec(text)
      const last = found.at(-1)
      if (top !== null) found.push({ line, head: (top[1] ?? "").trim(), fields: [] })
      else if (nested !== null && last !== undefined)
        last.fields.push({
          line,
          key: (nested[1] ?? "").toLowerCase(),
          value: (nested[2] ?? "").trim(),
        })
      else if (/^\s+\S/.test(text) && last !== undefined) {
        const field = last.fields.at(-1)
        if (field === undefined) last.head = `${last.head} ${text.trim()}`
        else field.value = `${field.value} ${text.trim()}`
      } else return yield* fail(line, `a ${section} entry starts with "- "`)
    }
    return found
  })

/** The fields that held a goal of one run, up to 0.5.1. */
const GOALS: ReadonlyArray<string> = ["threshold", "stretch", "target"]
const NO_GOALS =
  "a saved hillclimb holds no target and no stretch; each run sets its own after its baseline, with `holyagent-cli intent update --material --edit-criterion 'c1=[<kind>|<target>|<stretch>]'`"

/** The fields of an item, refusing a key the section does not take and a key given twice. */
const fieldsOf = (item: Item, allowed: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const values = new Map<string, string>()
    for (const { line, key, value } of item.fields) {
      if (GOALS.includes(key)) return yield* fail(line, NO_GOALS)
      if (!allowed.includes(key))
        return yield* fail(
          line,
          `"${key}" is not a field here; the fields are ${allowed.join(", ")}`,
        )
      if (values.has(key)) return yield* fail(line, `"${key}" is given twice`)
      values.set(key, value)
    }
    return values
  })

/** The text of a `command` field: one pair of backticks around the whole command is not part of it. */
const unticked = (value: string) => {
  const match = /^`([^`]+)`$/.exec(value)
  return match === null ? value : (match[1] ?? value)
}

const list = (value: string | undefined) =>
  value === undefined
    ? []
    : value
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "")

const criteria = (section: "criteria" | "additions", entries: ReadonlyArray<Item>) =>
  Effect.forEach(entries, (item) =>
    Effect.gen(function* () {
      const values = yield* fieldsOf(
        item,
        section === "criteria" ? ["kind", "checks"] : ["why", "kind", "checks"],
      )
      return {
        text: item.head,
        source: section === "criteria" ? ("user" as const) : ("addition" as const),
        ...(values.has("why") ? { why: values.get("why") } : {}),
        kind: values.get("kind") ?? "check",
        checks: list(values.get("checks")),
      }
    }),
  )

const checks = (entries: ReadonlyArray<Item>) =>
  Effect.forEach(entries, (item) =>
    Effect.gen(function* () {
      const head = /^(k[1-9]\d*):\s*(.+)$/.exec(item.head)
      if (head === null)
        return yield* fail(item.line, 'a check starts with its id, as in "- k1: what it judges"')
      const values = yield* fieldsOf(item, ["how", "command", "repeat", "cost"])
      const repeat = values.get("repeat")
      if (repeat !== undefined && !/^\d+$/.test(repeat))
        return yield* fail(item.line, "repeat is a whole number")
      return {
        id: head[1],
        judges: head[2],
        how: values.get("how"),
        ...(values.has("command") ? { command: unticked(values.get("command") ?? "") } : {}),
        ...(repeat === undefined ? {} : { repeat: Number(repeat) }),
        ...(values.has("cost") ? { cost: values.get("cost") } : {}),
      }
    }),
  )

const plain = (entries: ReadonlyArray<Item>) =>
  Effect.forEach(entries, (item) =>
    item.fields.length === 0
      ? Effect.succeed(item.head)
      : Effect.fail(
          fail(item.fields[0]?.line ?? item.line, "this list takes plain items, with no fields"),
        ),
  )

const stop = (entries: ReadonlyArray<Item>) =>
  Effect.gen(function* () {
    const values = new Map<string, string>()
    for (const item of entries) {
      if (/^target:/i.test(item.head)) return yield* fail(item.line, NO_GOALS)
      const match = /^(no gain|ceiling):\s*(.+)$/i.exec(item.head)
      if (match === null)
        return yield* fail(item.line, 'a stop entry is "- no gain: <trials>" or "- ceiling: ..."')
      const key = (match[1] ?? "").toLowerCase()
      if (values.has(key)) return yield* fail(item.line, `"${key}" is given twice`)
      values.set(key, match[2] ?? "")
    }
    const noGain = values.get("no gain")
    if (noGain !== undefined && !/^\d+$/.test(noGain))
      return yield* fail(entries[0]?.line ?? 1, "no gain is a whole number of trials")
    return {
      ...(noGain === undefined ? {} : { noGain: Number(noGain) }),
      ...(values.has("ceiling") ? { ceiling: values.get("ceiling") } : {}),
    }
  })

/**
 * Reads the committed definition of a hillclimb (see the grammar above) into a draft, decoded
 * strictly like JSON input. A line that breaks the grammar, a missing section and every rule the
 * schema checks fail as an InvalidDraft that says where and why.
 */
export const parseDefinition = (markdown: string) =>
  Effect.gen(function* () {
    const { title, blocks } = yield* split(markdown)
    const need = (section: Section) => {
      const block = blocks.get(section)
      const text = paragraph(block)
      return text === undefined || text === ""
        ? Effect.fail(
            new InvalidDraft({
              message: `The definition has no "${section}" section with text in it`,
            }),
          )
        : Effect.succeed(text)
    }
    const section = <A>(
      name: Section,
      read: (found: ReadonlyArray<Item>) => Effect.Effect<A, InvalidDraft>,
    ) => items(name, blocks.get(name)).pipe(Effect.flatMap(read))
    const draft = {
      name: yield* need("name"),
      title: title.trim(),
      trigger: yield* need("use when"),
      objective: yield* need("objective"),
      criteria: [
        ...(yield* section("criteria", (found) => criteria("criteria", found))),
        ...(yield* section("additions", (found) => criteria("additions", found))),
      ],
      checks: yield* section("checks", checks),
      levers: yield* section("levers", plain),
      frozen: yield* section("frozen", plain),
      stop: yield* section("stop", stop),
      record: yield* need("record"),
    }
    return yield* decodeDraft(draft)
  })
