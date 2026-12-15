import { join } from "node:path"

import { CONFIG_FILE, STATE_DIRECTORY } from "../state/layout.ts"
import { type Env, firstNonEmpty, homeDirectory } from "./environment.ts"

/**
 * The environment variable that names the home directory of the user-level config, in place of the
 * operating system's; tests and sandboxes use it to keep the real home out of a run.
 */
export const HOME_VARIABLE = "HOLYAGENT_HOME"

/**
 * The value of {@link HOME_VARIABLE}, read once the same way everywhere: surrounding whitespace is
 * dropped and a blank value counts as unset, so a variable of spaces is neither a folder named with
 * spaces nor a home that one reader sees and another does not. Undefined when it is unset or
 * blank.
 */
export const holyagentHome = (env: Env): string | undefined =>
  firstNonEmpty(env[HOME_VARIABLE]?.trim())

/**
 * The user-level config file: `.holyagent/config.json` in `HOLYAGENT_HOME` (see
 * {@link holyagentHome}), else in the home directory. It lives apart from the loader so a small
 * entry can find the file without loading the config schema.
 */
export const userConfigFile = (env: Env): string =>
  join(holyagentHome(env) ?? homeDirectory(env), STATE_DIRECTORY, CONFIG_FILE)
