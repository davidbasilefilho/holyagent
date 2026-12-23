// The shared service and lookup policy live in Core; the CLI runs commands through the runtime
// layer, which uses the Bun Shell on Bun and Node's child processes on Node.
export * from "../../../core/src/setup/shell.ts"

import { type Env, homeDirectory } from "@holyagent/core/setup/environment.ts"
import { Effect, Layer } from "effect"

import { runCommand, which } from "../../../core/src/platform/index.ts"
import {
  findCommand,
  pathWithBunBin,
  Shell,
  shellRunEnvironment,
} from "../../../core/src/setup/shell.ts"

/**
 * Supplies the runtime layer's command runner (the Bun Shell on Bun) for normal setup and a
 * cancellable, closed input for device installers.
 */
export const shellLive = (env: Env) => {
  const bunBin = pathWithBunBin(
    { ...env },
    { home: homeDirectory(env), bunInstall: env.BUN_INSTALL },
  )
  return Layer.succeed(
    Shell,
    Shell.of({
      which: (command, options) => Effect.sync(() => findCommand(env, command, options, which)),
      run: (command, args, options) =>
        // A closed or supplied input goes through the spawn that ends the whole process group on
        // interruption, which a run with a time limit needs.
        options.stdin === "closed" || options.input !== undefined
          ? Effect.flatMap(Shell, (native) => native.run(command, args, options)).pipe(
              Effect.provide(Shell.live(env)),
            )
          : Effect.tryPromise({
              try: () =>
                runCommand(command, args, {
                  cwd: options.cwd,
                  env: shellRunEnvironment(env, options.env, bunBin, options.searchPath),
                }),
              catch: (error) => String(error),
            }).pipe(
              Effect.catch((message) =>
                Effect.succeed({ exitCode: 127, stdout: "", stderr: message }),
              ),
            ),
    }),
  )
}
