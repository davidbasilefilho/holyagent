import { captureRun } from "../../capture.ts"
import type { CaptureFunction } from "../contract.ts"

/** The web capture: Chromium screenshots, axe and a video of the static export (`capture.ts`). */
export const capture: CaptureFunction = (input) => captureRun(input)
