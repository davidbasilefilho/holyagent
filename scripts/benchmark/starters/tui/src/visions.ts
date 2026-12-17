import type { JSX } from "@opentui/solid"

import Vision1 from "./vision/1/index.tsx"
import Vision2 from "./vision/2/index.tsx"
import Vision3 from "./vision/3/index.tsx"
import Vision4 from "./vision/4/index.tsx"
import Vision5 from "./vision/5/index.tsx"

/** The five visions of Tide, by number. */
export const VISIONS: Readonly<Record<number, () => JSX.Element>> = {
  1: Vision1,
  2: Vision2,
  3: Vision3,
  4: Vision4,
  5: Vision5,
}
