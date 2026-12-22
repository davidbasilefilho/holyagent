import { readFileSync } from "node:fs"

import { ROOT_CORE_FILES } from "./claude-5.5/root-core.ts"
import { type Family, familyFile } from "./families.ts"

/**
 * The text of a family's file, its own or its base's, without the space around it. Import it as a
 * Bun macro (`with { type: "macro" }`) where the text goes into a bundle, which has no instruction
 * files to read: the build runs it and embeds the text, and a static import would fix which family
 * holds the file.
 */
export const familyText = (family: Family, path: string): string =>
  readFileSync(familyFile(family, path), "utf8").trim()

/**
 * The core of a family's root rules: the text of `ROOT_CORE_FILES` joined as the root prompt joins
 * it. It is for a Bun macro import, as {@link familyText} is.
 */
export const rootCoreText = (family: Family): string =>
  ROOT_CORE_FILES.map((file) => familyText(family, `root/${file}`)).join("\n\n")
