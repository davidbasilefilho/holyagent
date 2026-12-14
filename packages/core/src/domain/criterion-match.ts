import { normalizedKey } from "./key.ts"

// How a report line that names no criterion exactly is matched to one anyway: by its start or by
// its words. Both are deterministic and refuse an ambiguous match, so a line never supports a
// criterion it only half names.

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does each every for from had has have how if in into is it its " +
    "may more most must no not of on one only or other our per same should so some such than that the their them then " +
    "there these they this those to up was we were what when where which while who will with without would you your"
  ).split(" "),
)

/** The stem of a word: a plural or a past or progressive ending dropped, so `checks` meets `check`. */
const stem = (word: string): string => {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3)
  if (word.length > 4 && word.endsWith("ied")) return `${word.slice(0, -3)}y`
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2)
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1)
  return word
}

/**
 * The content words of a text: lower-cased letters and digits, without stop words and one-letter
 * words, each reduced to its stem, once.
 */
export const contentWords = (text: string): ReadonlySet<string> =>
  new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 1 && !STOPWORDS.has(word))
      .map(stem),
  )

/** The shortest key that may match by its start: shorter ones name too much to name anything. */
const MIN_PREFIX = 4

const boundaryAfter = (text: string, length: number): boolean =>
  length >= text.length || !/[\p{L}\p{N}]/u.test(text[length] ?? "")

/**
 * Whether a normalized key and a normalized criterion text start the same way up to a word
 * boundary: the key is the start of the text, or the text is the start of the key (a key that adds
 * words after the criterion).
 */
export const sharesStart = (key: string, text: string): boolean => {
  if (!/\p{L}/u.test(key) || key.length < MIN_PREFIX || text.length < MIN_PREFIX) return false
  return (
    (text.startsWith(key) && boundaryAfter(text, key.length)) ||
    (key.startsWith(text) && boundaryAfter(key, text.length))
  )
}

/** The least content words a key and a criterion share to match by meaning. */
const MIN_SHARED = 2
/** The least share of the key's own content words a criterion must hold. */
const MIN_COVERAGE = 0.6
/** The least Dice similarity of the content words of a key and a criterion. */
const MIN_SIMILARITY = 0.4
/** How far the best criterion must lead the runner-up in similarity. */
const MIN_MARGIN = 0.15

/** The similarity of two sets of content words, or 0 when they do not share enough to count. */
const similarity = (key: ReadonlySet<string>, text: ReadonlySet<string>): number => {
  const shared = [...key].filter((word) => text.has(word)).length
  if (shared < MIN_SHARED || shared / key.size < MIN_COVERAGE) return 0
  const score = (2 * shared) / (key.size + text.size)
  return score >= MIN_SIMILARITY ? score : 0
}

/**
 * Whether the text holds every literal the key names: a word with a digit or a path separator in it
 * (a number, a path, a version), which a paraphrase repeats as it is. A key that names another path
 * or number than the criterion is about something else, however many words they share.
 */
const holdsLiterals = (key: string, text: string): boolean => {
  const lower = text.toLowerCase()
  return key
    .split(/\s+/)
    .map((word) => word.replace(/[.,;:!?)\]]+$/, "").replace(/^[(["']+/, ""))
    .filter((word) => /[\\/\d]/.test(word))
    .every((literal) => lower.includes(literal))
}

/**
 * The one candidate a key names without spelling it, or undefined when none or several do. A
 * candidate is named when the key and its text start the same way (see {@link sharesStart}) and no
 * other candidate does; failing that, when it holds clearly more of the key's content words than
 * every other candidate (see {@link contentWords}): the key's words are mostly in it, they make up a
 * fair part of it, and it leads the runner-up by a margin. Each candidate gives the forms its text
 * takes (declared and rewritten), and counts by its best form. The match is a pure function of the
 * key and the candidates, so one report is always accepted or refused the same way.
 */
export const matchCriterion = <T>(
  key: string,
  candidates: ReadonlyArray<{ readonly item: T; readonly forms: ReadonlyArray<string> }>,
): T | undefined => {
  const normalized = normalizedKey(key)
  if (normalized === "") return undefined
  const starting = candidates.filter(({ forms }) =>
    forms.some((form) => sharesStart(normalized, normalizedKey(form))),
  )
  if (starting.length === 1) return starting[0]?.item
  if (starting.length > 1) return undefined
  const words = contentWords(normalized)
  if (words.size === 0) return undefined
  const [best, second] = candidates
    .map(({ item, forms }) => ({
      item,
      score: Math.max(
        0,
        ...forms.map((form) => {
          const text = normalizedKey(form)
          return holdsLiterals(normalized, text) ? similarity(words, contentWords(text)) : 0
        }),
      ),
    }))
    .sort((a, b) => b.score - a.score)
  if (best === undefined || best.score === 0) return undefined
  return best.score - (second?.score ?? 0) >= MIN_MARGIN ? best.item : undefined
}
