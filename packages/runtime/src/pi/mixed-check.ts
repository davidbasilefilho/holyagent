import type { Config } from "@holyagent/core/config/schema.ts"
import { enabledPiProviders, PROVIDERS } from "@holyagent/core/pi/provider.ts"
import { Effect } from "effect"

import { checkModelCatalog, listModelCatalog } from "./catalog.ts"
import { type CommandRunner, providerReadiness } from "./readiness.ts"

/**
 * What a session start tells the user about a config that enables several providers. Each enabled
 * provider is asked for its login (`pi auth check`), then one `pi --list-models` is read and every
 * provider's table is checked against it. A provider that is not ready or lacks a model is no
 * blocker: dispatch skips it and fails over to the next provider, so each finding is one line
 * saying so. A listing that failed or was not recognised is reported as a catalog that could not be
 * read, not as missing models. Empty when every provider is ready and complete.
 */
export const mixedProviderCheck = (
  run: CommandRunner,
  config: Config,
): Effect.Effect<ReadonlyArray<string>> =>
  Effect.gen(function* () {
    const providers = enabledPiProviders(config)
    const lines: Array<string> = []
    for (const provider of providers) {
      const readiness = yield* providerReadiness(run, config, provider)
      if (readiness.status === "not_ready")
        lines.push(`${PROVIDERS[provider].id} is not ready: ${readiness.fix}.`)
      else if (readiness.status === "invalid")
        lines.push(`${PROVIDERS[provider].id} is invalid: ${readiness.detail}`)
    }
    const catalog = yield* listModelCatalog(run).pipe(Effect.result)
    if (catalog._tag === "Failure") {
      lines.push(
        catalog.failure._tag === "NoModelsListed"
          ? "Pi lists no models, so no enabled provider has credentials yet."
          : `Pi's model catalog could not be read (${catalog.failure.message}); dispatch cannot check models and the launch gate verifies each launch.`,
      )
    } else {
      for (const provider of providers) {
        const missing = yield* checkModelCatalog(config, catalog.success, provider).pipe(
          Effect.match({ onSuccess: () => undefined, onFailure: (error) => error.brief }),
        )
        if (missing !== undefined) lines.push(missing)
      }
    }
    return lines.length === 0
      ? lines
      : [...lines, "Roles that need such a provider fail over to the next enabled provider."]
  })
