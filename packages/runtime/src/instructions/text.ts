import { readFileSync } from "node:fs"

import { type Family, familyFile } from "./families.ts"

/**
 * The text a family reads at `path`, its own or the shared one, without the space around it. Import
 * it as a Bun macro (`with { type: "macro" }`) where the text goes into a bundle, which has no
 * instruction files to read: the build runs it and embeds the text.
 */
export const familyText = (family: Family, path: string): string =>
  readFileSync(familyFile(family, path), "utf8").trim()
