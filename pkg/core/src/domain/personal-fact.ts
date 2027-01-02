import { looksLikeAgent } from "../vcs/identity.ts"
import { usableHome } from "./portable-text.ts"

// Facts about a person, which records that are published with the project may not hold. The rule is
// the one of `pkg/state/fact.blood`, and `pkg/state/tests/facts.json` has the cases both are held to.
// A false alarm stops somebody's work and a miss is one line to correct, so what may be something
// else passes.

/** What a text can say of a person, or carry from a live session or credential. */
export type Fact = "home" | "email" | "name" | "secret" | "session"

/** How a message names a fact. */
export const FACT_WORDS: Readonly<Record<Fact, string>> = {
  home: "a home folder of a person",
  email: "an email address",
  name: "the name git has for the person here",
  secret: "a secret or credential",
  session: "a live session or conversation identifier",
}

/** What to write in the place of a fact. */
export const FACT_ADVICE: Readonly<Record<Fact, string>> = {
  home: "write the path from the root of the project, or with ~ for the home folder",
  email: "leave it out, or say what the person does in the project",
  name: 'leave it out, or write "the maintainer"',
  secret: "remove it, and rotate it if it was shared",
  session: "leave out live thread, conversation, and scratchpad identifiers",
}

const NEUTRAL: Readonly<Record<Fact, string>> = {
  home: "~",
  email: "[email]",
  name: "[name]",
  secret: "[secret]",
  session: "[session]",
}

/** The words that tell what is nobody's from what is a person's, in lower case. */
export const LISTS = {
  /** Accounts that are nobody's, as those of public machines. */
  accounts:
    "codespace circleci gitpod linuxbrew node runner runneradmin shared ubuntu user username vscode".split(
      " ",
    ),
  /** Names that texts make up for a home folder, beside those of one or two letters. */
  examples: "agent alice bob claude codex dev name you".split(" "),
  /** What stands before the `@` of an address that is no person's. */
  locals:
    "claude do-not-reply donotreply git me name no-reply noreply someone user username you".split(
      " ",
    ),
  /** Parts of the domains of examples and of addresses that take no reply. */
  domains: "company domain example noreply".split(" "),
  /** Ends of names with an `@` that are files and units of systemd. */
  files:
    "conf css diff gif html jpeg jpg js json jsx lock md mjs mount patch png py rs service sh slice socket svg target timer toml ts tsx txt webp yaml yml".split(
      " ",
    ),
  /** Ends of the names of hosts that no mail reaches. */
  hosts: "example internal invalid lan local localhost test".split(" "),
  /** Names of one word that git is given on machines without a person. */
  names: "admin agent developer holyagent root runner test tester ubuntu user username".split(" "),
} as const

/**
 * What the settings of a machine and a clone say of the person: the home folder, what git calls
 * them, and the address of the repository.
 */
export interface Known {
  readonly home: string
  readonly name: string
  readonly email: string
  readonly address: string
}

/** Whom this machine works for, without what is public anyway. */
export interface Person {
  readonly home: string | undefined
  readonly name: string | undefined
  readonly email: string | undefined
}

interface Found {
  readonly fact: Fact
  readonly from: number
  readonly to: number
}

// Only ASCII letters change, as in Blood, so a text keeps its length.
const lower = (text: string) => text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase())
const at = (text: string, index: number) => text[index] ?? " "
/** Whether a character belongs to a word, as every one outside ASCII does. */
const isLetter = (c: string) => /[\w\u0080-\uffff]/.test(c)
const hasAt = (text: string, index: number, word: string, exact: boolean) =>
  exact
    ? text.startsWith(word, index)
    : lower(text.slice(index, index + word.length)) === lower(word)

/** Whether a path from the root of the disk starts here, and not one inside another folder. */
const startsPath = (text: string, index: number) => {
  const before = at(text, index - 1)
  if (before === "/") return text.slice(0, index).endsWith("file://")
  return !isLetter(before) && !".~-})>".includes(before)
}

/** Whether a name that ends before `index` goes on there. */
const goesOn = (text: string, index: number) => {
  const next = at(text, index)
  const after = at(text, index + 1)
  return isLetter(next) || next === "-" || (next === "." && (isLetter(after) || after === "-"))
}

const isAsciiAlpha = (c: string) => /^[A-Za-z]$/.test(c)
const isAsciiDigit = (c: string) => /^[0-9]$/.test(c)
const isAsciiHex = (c: string) => /^[0-9A-Fa-f]$/.test(c)
const isWordAscii = (c: string) => /^\w$/.test(c)

const isListedUser = (name: string) =>
  name.length < 3 || LISTS.accounts.includes(lower(name)) || LISTS.examples.includes(lower(name))

/** The end of a user folder name starting at `from`, where that may be a person's. */
const userFolderEnd = (text: string, from: number) => {
  let to = from
  while (
    to < text.length &&
    (isWordAscii(at(text, to)) || (to > from && ".-".includes(at(text, to))))
  )
    to += 1
  return isListedUser(text.slice(from, to)) ? undefined : to
}

/** The end of `/home/<name>`, `/Users/<name>`, or `/mnt/<drive>/Users/<name>` at `index`. */
const homeEnd = (text: string, index: number) => {
  let from: number
  if (text.startsWith("/home/", index)) from = index + 6
  else if (text.startsWith("/Users/", index)) from = index + 7
  else if (
    text.startsWith("/mnt/", index) &&
    isAsciiAlpha(at(text, index + 5)) &&
    hasAt(text, index + 6, "/users/", false)
  )
    from = index + 13
  else return undefined
  return userFolderEnd(text, from)
}

/**
 * The end of `<drive>:\Users\<name>` or `<drive>:/Users/<name>` (including `\\` in JSON) at
 * `index`.
 */
const windowsHomeEnd = (text: string, index: number) => {
  if (!isAsciiAlpha(at(text, index)) || at(text, index + 1) !== ":") return undefined
  const before = at(text, index - 1)
  if (isLetter(before) || ".~-})>:/\\".includes(before)) return undefined
  let cursor = index + 2
  const sep = at(text, cursor)
  if (sep !== "\\" && sep !== "/") return undefined
  const doubled = sep === "\\" && at(text, cursor + 1) === "\\"
  cursor += doubled ? 2 : 1
  if (!hasAt(text, cursor, "users", false)) return undefined
  cursor += 5
  if (doubled) {
    if (at(text, cursor) !== "\\" || at(text, cursor + 1) !== "\\") return undefined
    cursor += 2
  } else if (at(text, cursor) !== sep) return undefined
  else cursor += 1
  const end = userFolderEnd(text, cursor)
  if (end === undefined) return undefined
  return at(text, end) === sep ? end : undefined
}

/** Whether `text` has a standard 8-4-4-4-12 UUID starting at `index`. */
const hasUuidAt = (text: string, index: number) => {
  if (index + 36 > text.length) return false
  for (let i = 0; i < 36; i += 1) {
    const c = text[index + i] ?? ""
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      if (c !== "-") return false
    } else if (!isAsciiHex(c)) return false
  }
  return !isAsciiHex(at(text, index + 36))
}

const startsToken = (text: string, index: number) => {
  const before = at(text, index - 1)
  return !isLetter(before) && before !== "-" && before !== "_"
}

const runWhile = (text: string, from: number, allow: (c: string) => boolean) => {
  let to = from
  while (to < text.length && allow(text[to] ?? "")) to += 1
  return to
}

/** The end of an unambiguous secret or credential starting at `index`. */
const secretEnd = (text: string, index: number) => {
  if (text.startsWith("-----BEGIN ", index)) {
    const start = index + 11
    let to = start
    while (to < text.length && to - start < 40 && /^[A-Z0-9 ]$/.test(text[to] ?? "")) to += 1
    if (text.startsWith("-----", to) && text.slice(start, to).includes("PRIVATE KEY")) return to + 5
    return undefined
  }
  if (!startsToken(text, index)) return undefined
  for (const prefix of ["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_"]) {
    if (!text.startsWith(prefix, index)) continue
    const to = runWhile(text, index + prefix.length, isWordAscii)
    return to - (index + prefix.length) >= 20 ? to : undefined
  }
  for (const prefix of ["sk-ant-", "sk-proj-", "sk-live-", "sk-test-"]) {
    if (!text.startsWith(prefix, index)) continue
    const to = runWhile(text, index + prefix.length, (c) => isWordAscii(c) || c === "-")
    return to - (index + prefix.length) >= 16 ? to : undefined
  }
  if (text.startsWith("AIza", index)) {
    const to = runWhile(text, index + 4, (c) => isWordAscii(c) || c === "-")
    return to - (index + 4) >= 30 ? to : undefined
  }
  if (text.startsWith("AKIA", index)) {
    const to = runWhile(text, index + 4, (c) => /^[0-9A-Z]$/.test(c))
    return to - (index + 4) === 16 && !isLetter(at(text, to)) ? to : undefined
  }
  for (const prefix of ["xoxb-", "xoxp-", "xoxa-", "xoxr-", "xoxs-"]) {
    if (!text.startsWith(prefix, index)) continue
    const to = runWhile(text, index + prefix.length, (c) => /^[0-9A-Za-z-]$/.test(c))
    return to - (index + prefix.length) >= 12 ? to : undefined
  }
  return undefined
}

const isPathSegChar = (c: string) => isWordAscii(c) || c === "." || c === "-"

/** The end of a live session, thread, or scratchpad identifier starting at `index`. */
const sessionEnd = (text: string, index: number) => {
  if (text.startsWith("mcp:launch:", index) && !isLetter(at(text, index - 1))) {
    const to = runWhile(text, index + 11, isAsciiHex)
    return to - (index + 11) >= 16 ? to : undefined
  }
  if (
    text.startsWith("conversation://", index) &&
    !isLetter(at(text, index - 1)) &&
    hasUuidAt(text, index + 15)
  )
    return index + 51
  if (text.startsWith("/tmp/claude-", index) && startsPath(text, index)) {
    const digitsEnd = runWhile(text, index + 12, isAsciiDigit)
    if (digitsEnd === index + 12 || at(text, digitsEnd) !== "/") return undefined
    const segEnd = runWhile(text, digitsEnd + 1, isPathSegChar)
    if (segEnd === digitsEnd + 1 || at(text, segEnd) !== "/") return undefined
    return hasUuidAt(text, segEnd + 1) ? segEnd + 37 : undefined
  }
  if (text.startsWith(".claude/projects/", index)) {
    const segEnd = runWhile(text, index + 17, isPathSegChar)
    if (segEnd === index + 17 || at(text, segEnd) !== "/") return undefined
    return hasUuidAt(text, segEnd + 1) ? segEnd + 37 : undefined
  }
  if (text.startsWith("antigravity-acp/brain/", index) && hasUuidAt(text, index + 22))
    return index + 58
  return undefined
}

/** Whether mail to a person may go to the domain, which is in lower case. */
const isMailDomain = (domain: string) => {
  const labels = domain.split(".")
  const last = labels.at(-1) ?? ""
  return (
    labels.length > 1 &&
    /^[a-z]{2,}$/.test(last) &&
    !LISTS.hosts.includes(last) &&
    labels.every((label) => label !== "" && !LISTS.domains.includes(label))
  )
}

/** The address around the `@` at `index`, where it is one of a person. */
const addressAt = (text: string, index: number): Found | undefined => {
  let from = index
  while (from > 0 && /[\w.%+-]/.test(at(text, from - 1))) from -= 1
  while (from < index && ".%+-".includes(at(text, from))) from += 1
  let to = index + 1
  while (/[A-Za-z\d.-]/.test(at(text, to))) to += 1
  while (to > index + 1 && ".-".includes(at(text, to - 1))) to -= 1
  if (from === index || isLetter(at(text, to)) || at(text, to) === "@") return undefined
  // `name@host:folder` is a place for SSH.
  if (at(text, to) === ":" && !"\t \r\n".includes(at(text, to + 1))) return undefined
  // In an address of the web or the name of a package the `@` means something else.
  for (let start = from - 1; start >= 0 && !"\t \r\n\"'`(<[,".includes(at(text, start)); start -= 1)
    if ("/@".includes(at(text, start))) return undefined
  const domain = lower(text.slice(index + 1, to))
  return LISTS.locals.includes(lower(text.slice(from, index))) ||
    LISTS.files.includes(domain.split(".").at(-1) ?? "") ||
    !isMailDomain(domain)
    ? undefined
    : { fact: "email", from, to }
}

/** The address git has for the person around the `@` at `index`, whatever it looks like. */
const knownAddressAt = (text: string, index: number, email: string): Found | undefined => {
  const from = index - email.indexOf("@")
  const to = from + email.length
  if (from < 0 || !hasAt(text, from, email, false)) return undefined
  const before = at(text, from - 1)
  return isLetter(before) || ".%+-@".includes(before) || goesOn(text, to)
    ? undefined
    : { fact: "email", from, to }
}

/** Whether the person's name stands here as words of its own, not in a path or an address. */
const hasNameAt = (text: string, index: number, name: string) => {
  const single = !name.includes(" ")
  if (!hasAt(text, index, name, single)) return false
  const before = at(text, index - 1)
  const end = index + name.length
  if (isLetter(before) || "/.@~-".includes(before) || goesOn(text, end)) return false
  if ("/@".includes(at(text, end))) return false
  // At the start of a sentence a name can be any word, as `Mark` in `Mark the end`.
  return !single || !/^[A-Z]/.test(name) || /[A-Za-z,] $/.test(text.slice(0, index))
}

const personalHome = (path: string) => {
  const home = usableHome(path)
  const nobody = LISTS.accounts.some(
    (each) => home === `/home/${each}` || home === `/Users/${each}`,
  )
  return nobody || !home?.slice(1).includes("/") ? undefined : home
}

const personalName = ({ name: said, email, address }: Known) => {
  const name = said.replace(/\s+/g, " ").trim()
  if (looksLikeAgent({ name, email })) return undefined
  if (name.includes(" ")) return name
  const word = name.toLowerCase()
  // The login in the address of the repository is public.
  const parts = address.toLowerCase().split(/[/:@]/)
  return name.length < 4 ||
    LISTS.names.includes(word) ||
    parts.includes(word) ||
    parts.includes(`${word}.git`)
    ? undefined
    : name
}

const personalEmail = ({ name, email: said }: Known) => {
  const email = said.trim()
  const index = email.indexOf("@")
  return index < 1 ||
    looksLikeAgent({ name, email }) ||
    email.slice(0, index).toLowerCase().includes("reply") ||
    !isMailDomain(email.slice(index + 1).toLowerCase())
    ? undefined
    : email
}

/** Whom the machine works for by its settings, without what an agent or nobody is called. */
export const personOf = (known: Known): Person => ({
  home: personalHome(known.home),
  name: personalName(known),
  email: personalEmail(known),
})

/** All facts in a text, in the order they stand in. */
const find = (person: Person, text: string): ReadonlyArray<Found> => {
  const { home, name, email } = person
  const found: Array<Found> = []
  const next = (index: number): Found | undefined => {
    const c = text[index]
    if (c === "/") {
      const session = sessionEnd(text, index)
      if (session !== undefined) return { fact: "session", from: index, to: session }
      if (!startsPath(text, index)) return undefined
      if (home !== undefined && text.startsWith(home, index) && !goesOn(text, index + home.length))
        return { fact: "home", from: index, to: index + home.length }
      const to = homeEnd(text, index)
      return to !== undefined && text[to] === "/" ? { fact: "home", from: index, to } : undefined
    }
    const secret = secretEnd(text, index)
    if (secret !== undefined) return { fact: "secret", from: index, to: secret }
    const session = sessionEnd(text, index)
    if (session !== undefined) return { fact: "session", from: index, to: session }
    const winHome = windowsHomeEnd(text, index)
    if (winHome !== undefined) return { fact: "home", from: index, to: winHome }
    if (c === "@")
      return (
        (email === undefined ? undefined : knownAddressAt(text, index, email)) ??
        addressAt(text, index)
      )
    return name !== undefined && hasNameAt(text, index, name)
      ? { fact: "name", from: index, to: index + name.length }
      : undefined
  }
  for (let index = 0; index < text.length;) {
    const one = next(index)
    if (one !== undefined) found.push(one)
    index = one?.to ?? index + 1
  }
  return found
}

const without = (text: string, found: ReadonlyArray<Found>) => {
  let written = ""
  let from = 0
  for (const one of found) {
    written += text.slice(from, one.from) + NEUTRAL[one.fact]
    from = one.to
  }
  return { text: written + text.slice(from), facts: found.map(({ fact }) => fact) }
}

/** A text with a neutral word for each fact, and which facts those were. */
export const neutral = (person: Person, text: string) => without(text, find(person, text))

/** Replaces JSON `\n`, `\r`, `\t` escapes with two spaces while keeping `\\` intact. */
const spaceEscapes = (text: string) => {
  let out = ""
  for (let i = 0; i < text.length;) {
    if (text[i] === "\\" && i + 1 < text.length) {
      const next = text[i + 1]
      if (next === "n" || next === "r" || next === "t") {
        out += "  "
        i += 2
        continue
      }
      if (next === "\\") {
        out += "\\\\"
        i += 2
        continue
      }
    }
    out += text[i]
    i += 1
  }
  return out
}

/**
 * The same for the text of a file with records, or lines of one. A line break in a JSON text is
 * `\n` there, which would make a word of what stands after it.
 */
export const neutralFile = (person: Person, text: string) =>
  without(text, find(person, spaceEscapes(text)))

/** The kinds of facts in words, each once. */
export const factWords = (facts: Iterable<Fact>) =>
  [...new Set(facts)].map((fact) => FACT_WORDS[fact]).join(" and ")

/** Fields that hold paths HolyAgent works with, and the name that is made from an objective. */
const UNJUDGED: ReadonlySet<string> = new Set(["operationalResources", "ownershipPaths", "slug"])

/** All texts of a record with the field each is in. */
const textsOf = (
  value: unknown,
  field = "",
): ReadonlyArray<{ readonly field: string; readonly text: string }> => {
  if (typeof value === "string") return [{ field, text: value }]
  if (Array.isArray(value)) return value.flatMap((item) => textsOf(item, field))
  if (typeof value !== "object" || value === null) return []
  return Object.entries(value).flatMap(([key, item]) =>
    UNJUDGED.has(key) ? [] : textsOf(item, field === "" ? key : `${field}.${key}`),
  )
}

/**
 * The first fact that the record `now` has and `before` had not, with its field. A text that stays,
 * wherever it is now, and a fact that the field had before are left alone, so that an old record
 * can still change.
 */
export const addedFact = (person: Person, before: unknown, now: unknown) => {
  const suspects = textsOf(now).filter(({ text }) => find(person, text).length > 0)
  if (suspects.length === 0) return undefined
  const earlier = textsOf(before)
  for (const { field, text } of suspects) {
    if (earlier.some((old) => old.text === text)) continue
    for (const { fact, from, to } of find(person, text))
      if (!earlier.some((old) => old.field === field && old.text.includes(text.slice(from, to))))
        return { field, fact }
  }
  return undefined
}

/**
 * Takes in the text of reports. A report is long and its work is done, so it is not refused for a
 * fact about a person: a neutral word takes its place, and `notice` says so.
 */
export interface Reports {
  readonly neutral: (text: string) => string
  /** The text as `neutral` gives it, for a comparison: `notice` does not count its facts. */
  readonly form: (text: string) => string
  /** What the answer to the change says of the facts taken out so far; undefined for none. */
  readonly notice: () => string | undefined
}

/** The reports of a change, whose texts stay as they are where there is no `person` to look for. */
export const reportsFor = (person: Person | undefined): Reports => {
  const seen = new Set<Fact>()
  return {
    form: (text) => (person === undefined ? text : neutral(person, text).text),
    neutral: (text) => {
      if (person === undefined) return text
      const said = neutral(person, text)
      for (const fact of said.facts) seen.add(fact)
      return said.text
    },
    notice: () =>
      seen.size === 0
        ? undefined
        : `The report named ${factWords(seen)}; the record is published with the project, so it has a neutral word there`,
  }
}
