import { join } from "node:path"

import { CONFIG_FILE, STATE_DIRECTORY } from "../state/layout.ts"
import { type Env, firstNonEmpty, homeDirectory } from "./environment.ts"

/**
 * The environment variable that names the home directory of the user-level config, in place of the
 * operating system's; tests and sandboxes use it to keep the real home out of a run.
 */
export const HOME_VARIABLE = "HOLYAGENT_HOME"

/**
 * The user-level config file: `.holyagent/config.json` in `HOLYAGENT_HOME`, else in the home
 * directory. It lives apart from the loader so a small entry can find the file without loading the
 * config schema.
 */
export const userConfigFile = (env: Env): string =>
  join(firstNonEmpty(env[HOME_VARIABLE]) ?? homeDirectory(env), STATE_DIRECTORY, CONFIG_FILE)
