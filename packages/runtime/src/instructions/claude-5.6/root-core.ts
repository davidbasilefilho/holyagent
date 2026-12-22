import { rootCoreText } from "../text.ts" with { type: "macro" }

/** The core of the root rules of the Claude sessions, embedded at build time. */
export const ROOT_CORE: string = rootCoreText("claude-5.6")
