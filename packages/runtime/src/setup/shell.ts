// The shared service and lookup policy live in Core; the CLI retains its Bun process host.
export * from "../../../core/src/setup/shell.ts"

import { $ } from "bun"
import { Effect, Layer } from "effect"

import {
  findCommand,
  pathWithBunBin,
  Shell,
  shellRunEnvironment,
} from "../../../core/src/setup/shell.ts"
import { type Env, homeDirectory } from "./environment.ts"

/** Supplies Bun Shell for normal setup and a cancellable, closed input for device installers. */
export const shellLive = (env: Env) => {
  const bunBin = pathWithBunBin(
    { ...env },
    { home: homeDirectory(env), bunInstall: env.BUN_INSTALL },
  )
  return Layer.succeed(
    Shell,
    Shell.of({
      which: (command, options) => Effect.sync(() => findCommand(env, command, options, Bun.which)),
      run: (command, args, options) =>
        options.stdin === "closed"
          ? Effect.flatMap(Shell, (native) => native.run(command, args, options)).pipe(
              Effect.provide(Shell.live(env)),
            )
          : Effect.tryPromise({
              try: () =>
                $`${command} ${args}`
                  .cwd(options.cwd)
                  .env(shellRunEnvironment(env, options.env, bunBin, options.searchPath))
                  .quiet()
                  .nothrow()
                  .then((result) => ({
                    exitCode: result.exitCode,
                    stdout: result.stdout.toString(),
                    stderr: result.stderr.toString(),
                  })),
              catch: (error) => String(error),
            }).pipe(
              Effect.catch((message) =>
                Effect.succeed({ exitCode: 127, stdout: "", stderr: message }),
              ),
            ),
    }),
  )
}
