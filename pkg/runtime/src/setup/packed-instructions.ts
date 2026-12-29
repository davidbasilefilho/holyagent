/** The hosts whose agents setup writes from text the CLI carries. */
export type InstructedHost = "agy" | "codex"

/** Each distinct paragraph once, and each file as the numbers of its paragraphs. */
export interface PackedInstructions {
  readonly paragraphs: ReadonlyArray<string>
  readonly files: Readonly<Record<InstructedHost, Readonly<Record<string, ReadonlyArray<number>>>>>
}

const BREAK = "\n\n"

/**
 * Packs the instruction files of each host for the CLI. The specialists of a host repeat most of
 * their text, and the published package holds three programs with a copy each, so a paragraph is
 * kept once. `unpackInstructions` gives every file back byte for byte.
 */
export const packInstructions = (
  hosts: Readonly<
    Record<InstructedHost, ReadonlyArray<{ readonly path: string; readonly content: string }>>
  >,
): PackedInstructions => {
  const places = new Map<string, number>()
  const place = (paragraph: string) => {
    const known = places.get(paragraph) ?? places.size
    places.set(paragraph, known)
    return known
  }
  const pack = (files: (typeof hosts)[InstructedHost]) =>
    Object.fromEntries(
      files.map(({ path, content }) => [
        path.replace(/\.md$/, ""),
        content.split(BREAK).map(place),
      ]),
    )
  const files = { agy: pack(hosts.agy), codex: pack(hosts.codex) }
  return { paragraphs: [...places.keys()], files }
}

/** The text of one file of `host` in `source`, by its name without `.md`; none for an unknown name. */
export const unpackInstructions = (
  source: PackedInstructions,
  host: InstructedHost,
  name: string,
): string | undefined =>
  source.files[host][name]?.map((place) => source.paragraphs[place] ?? "").join(BREAK)
