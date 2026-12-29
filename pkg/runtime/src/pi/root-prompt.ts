import type { PiFamily } from "../instructions/families.ts"
import { familyText } from "../instructions/text.ts" with { type: "macro" }

/**
 * The root prompt of each family. The extension fills each `holyagent-cli` command in it with the
 * installed package's own (`fillPackageRoot`).
 */
export const PI_ROOT_PROMPTS: Readonly<Record<PiFamily, string>> = {
  "kimi-k3.1": familyText("kimi-k3.1", "root.md"),
  "gpt-6": familyText("gpt-6", "root.md"),
  "gpt-6.3": familyText("gpt-6.3", "root.md"),
  "minimax-m4": familyText("minimax-m4", "root.md"),
  "glm-5.4": familyText("glm-5.4", "root.md"),
}

/** The root prompt for the Kimi family, the Pi package's default family. */
export const PI_ROOT_PROMPT: string = PI_ROOT_PROMPTS["kimi-k3.1"]
