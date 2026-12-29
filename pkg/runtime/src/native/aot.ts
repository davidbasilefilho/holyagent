import { existsSync } from "node:fs"
import { join } from "node:path"

/** The system this process runs on, as the builds name it, such as `linux-x64`. */
export const SYSTEM = `${process.platform}-${process.arch}`

/** The program written in Blood for this system, as the builds name it. No Bun runs it. */
export const NATIVE = `${SYSTEM}-native`

/** The environment variable that keeps the plugin on its JavaScript when it is `off`. */
export const AOT_VARIABLE = "HOLYAGENT_AOT"

/**
 * Where a program of the build named `id` is kept below `folder`, which two systems can share.
 * `native.sh` spells out the place of the one in Blood.
 */
export const programFile = (folder: string, id: string, program = SYSTEM): string =>
  join(folder, `${id}.${program}.aot`)

/** The empty file that says the program in Blood was checked and has run on this system. */
export const nativeApproval = (program: string): string => `${program}.any.ok`

// The name of the build this code goes with. The builds of Pi's package put it here; the launcher of
// the Claude Code plugin sets it as a global, as its bundles are part of what the name is made from.
declare const AOT_ID: string | undefined

/**
 * The program written in Blood that this very build goes with, when it is ready on this machine.
 * The Claude Code plugin downloads and checks it into its data folder `data`
 * (docs/maintain/aot-builds.md); this only looks there. Undefined without it and with
 * `HOLYAGENT_AOT=off`.
 */
export const readyProgram = (
  data: string,
  env: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  if (typeof AOT_ID !== "string" || env[AOT_VARIABLE]?.trim().toLowerCase() === "off")
    return undefined
  const program = programFile(join(data, "aot"), AOT_ID, NATIVE)
  return existsSync(program) && existsSync(nativeApproval(program)) ? program : undefined
}
