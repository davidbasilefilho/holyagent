/** The words of a text: runs of characters between whitespace. */
export const wordsOf = (text: string): number => text.split(/\s+/).filter(Boolean).length

/** The size of an arm: the words of its instruction files and of each one, in path order. */
export interface Size {
  readonly words: number
  readonly files: ReadonlyArray<{ readonly path: string; readonly words: number }>
}

/**
 * How much text an arm puts in front of a model: the words of each Markdown file (agents, skills
 * and their references), which is what a session reads. Hooks, manifests and the bundled CLI are
 * not prompt text and are left out, so the size of an audit that deletes or moves a rule is the
 * change in these words, not in bytes of generated code.
 */
export const sizeOf = (
  files: ReadonlyArray<{ readonly path: string; readonly content: string }>,
): Size => {
  const counted = files
    .filter((file) => file.path.endsWith(".md"))
    .map((file) => ({ path: file.path, words: wordsOf(file.content) }))
    .toSorted((a, b) => (a.path < b.path ? -1 : 1))
  return { words: counted.reduce((sum, file) => sum + file.words, 0), files: counted }
}
