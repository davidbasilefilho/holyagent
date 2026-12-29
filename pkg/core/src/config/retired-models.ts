import { ASTRA } from "../pi/codex/routes.ts"
import { KIMI_FLASH } from "../pi/kimi/routes.ts"

/**
 * The models a route may still name in an older config file, with the model that took each one's
 * work.
 */
const SUCCESSORS: ReadonlyArray<readonly [retired: RegExp, successor: string]> = [
  [/^(openai-codex\/)?gpt-6\.2(?:-(?:sol|astra))?$/, ASTRA],
  [/^(kimi-coding\/)?kimi-for-coding$/, KIMI_FLASH],
]

/**
 * The model a written route runs: the successor of a retired one, with the provider prefix the file
 * wrote, else the id as it is.
 */
export const currentModel = (id: string): string => {
  for (const [retired, successor] of SUCCESSORS) {
    const found = retired.exec(id)
    if (found !== null) return `${found[1] ?? ""}${successor}`
  }
  return id
}
