/** The edit distance of two texts: the fewest single-character insertions, deletions and changes. */
const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    row = next
  }
  return row[b.length] ?? 0
}

/** The most commands a hint names. */
const LIMIT = 3

/**
 * The commands the typed words most likely meant, closest first and at most three, or none when
 * nothing is close. A command whose whole path the typed words contain (`assignment plan` holds
 * `plan`) comes first, because a group word put in front of a top-level command is the usual slip;
 * after it come the commands within a few typos of the first one or two words (`assignmnt list` is
 * `assignment list`), and the groups within a few typos of a single word. Words that start with a
 * dash end the typed command.
 */
export const suggestCommands = (
  typed: ReadonlyArray<string>,
  paths: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyArray<string> => {
  const flag = typed.findIndex((word) => word.startsWith("-"))
  const words = (flag === -1 ? typed : typed.slice(0, flag)).slice(0, 2)
  if (words.length === 0) return []
  const found = new Set<string>()
  // A command the typed words spell out after a wrong first word.
  words.forEach((_, from) => {
    if (from > 0)
      for (const path of paths)
        if (path.every((word, at) => words[from + at] === word)) found.add(path.join(" "))
  })
  const known = new Set(paths.map((path) => path.join(" ")))
  const typedText = words.join(" ")
  const near = (candidate: string) => {
    const allowed = Math.min(3, Math.max(1, Math.floor(candidate.length / 5)))
    return candidate !== typedText && distance(typedText, candidate) <= allowed
  }
  const candidates =
    words.length === 1
      ? [...new Set(paths.map((path) => path[0] ?? ""))]
      : paths.filter((path) => path.length === words.length).map((path) => path.join(" "))
  const close = candidates
    .filter((candidate) => known.has(candidate) || words.length === 1)
    .filter(near)
    .toSorted((a, b) => distance(typedText, a) - distance(typedText, b))
  for (const candidate of close) found.add(candidate)
  return [...found].slice(0, LIMIT)
}
