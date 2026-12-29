import { join } from "node:path"

export {
  AOT_VARIABLE,
  NATIVE,
  nativeApproval,
  programFile,
  SYSTEM,
} from "../../../runtime/src/native/aot.ts"

/** What a program answers with its own name and nothing else, to try a build before it is used. */
export const PROBE = "probe"

/** The scripts that start through the launcher; the JavaScript of each is `<name>.bundle.js`. */
export const LAUNCHED = ["hook", "holyagent", "holyagent-cli", "root-rules", "workflow-hook"]

/** Where the record that program is checked with is kept below `folder`. */
export const recordFile = (folder: string, id: string): string => join(folder, `${id}.json`)

/**
 * Whether `name` is one this code gives a file of the store: a program, its approval, its record,
 * or the temporary file of a write that was cut off.
 */
export const isStored = (name: string): boolean =>
  /^\d+\.\d+\.\d+-[0-9a-f]{12}\.(?:[0-9a-z]+-[0-9a-z]+(?:-native)?\.aot(?:\.[0-9a-z]+\.ok)?|json)(?:\.\d+\.[0-9a-f]{8})?$/.test(
    name,
  )
