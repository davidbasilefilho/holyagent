import {
  type CapabilityForm,
  enabledCapabilities,
  formContent,
  type ProviderMcpServer,
} from "@holyagent/core/config/capabilities.ts"
import type { Config } from "@holyagent/core/config/schema.ts"
import type { AgentKind } from "@holyagent/core/domain/route.ts"
import { enabledPiProviders } from "@holyagent/core/pi/provider.ts"
import { Effect } from "effect"

import { kindOfAgent } from "./specialists.ts"

/**
 * The official provider MCP servers a config adds (MiniMax's Token Plan server, Z.ai's four): those
 * of the enabled capabilities whose provider is enabled and that the form offers, none while
 * `pi.features.mcp` is false (Pi's MCP extension, which runs them, is not loaded then).
 */
export const providerServers = (
  config: Config,
  form: CapabilityForm,
): ReadonlyArray<ProviderMcpServer> =>
  config.pi.features.mcp
    ? enabledCapabilities(config.pi.features, {
        form,
        providers: enabledPiProviders(config),
      }).flatMap((capability) => formContent(capability, form)?.providerMcpServers ?? [])
    : []

const GRANTED: Readonly<Record<ProviderMcpServer["grantedTo"][number], ReadonlyArray<AgentKind>>> =
  {
    search: ["reader"],
    visual: ["visual", "inspector"],
  }

/**
 * The servers that belong to one specialist: those whose `grantedTo` its kind serves. The root and
 * any other process get none, since Pi starts the servers of every session that registers them.
 */
export const providerServersFor = (
  agent: string | undefined,
  servers: ReadonlyArray<ProviderMcpServer>,
): ReadonlyArray<ProviderMcpServer> => {
  const kind = kindOfAgent(agent)
  return kind === undefined
    ? []
    : servers.filter(({ grantedTo }) => grantedTo.some((grant) => GRANTED[grant].includes(kind)))
}

/** What Pi's `registerMcpServer` takes of a provider server (a stdio or an http entry). */
export type RegisterMcp = (
  name: string,
  config:
    | {
        readonly command: string
        readonly args: Array<string>
        readonly env: Record<string, string>
        readonly exposure: "deferred"
        readonly description: string
      }
    | {
        readonly type: "http"
        readonly url: string
        readonly headers: Record<string, string>
        readonly exposure: "deferred"
        readonly description: string
      },
) => void

/**
 * Registers the provider servers a specialist's kind is granted. A server whose key variable is not
 * set in `env` is not registered and is reported with the variable's name (the key never leaves the
 * environment: Pi reads each `${NAME}` itself). Exposure is `deferred`, so the tools reach the
 * model only when it searches for them, not as declarations in every prompt. The result lists the
 * servers registered and the reasons for those that were not.
 */
export const registerProviderServers = (
  register: RegisterMcp,
  agent: string | undefined,
  servers: ReadonlyArray<ProviderMcpServer>,
  env: Readonly<Record<string, string | undefined>>,
): { readonly registered: ReadonlyArray<string>; readonly failures: ReadonlyArray<string> } => {
  const outcomes = providerServersFor(agent, servers).map((server) =>
    (env[server.keyEnv] ?? "").trim() === ""
      ? { name: server.name, failure: `${server.name}: ${server.keyEnv} is not set` }
      : Effect.runSync(
          Effect.try({
            try: () => {
              const { transport } = server
              register(
                server.name,
                transport.type === "stdio"
                  ? {
                      command: transport.command,
                      args: [...transport.args],
                      env: { ...transport.env },
                      exposure: "deferred",
                      description: server.description,
                    }
                  : {
                      type: "http",
                      url: transport.url,
                      headers: { ...transport.headers },
                      exposure: "deferred",
                      description: server.description,
                    },
              )
              return { name: server.name, failure: undefined as string | undefined }
            },
            catch: (cause) =>
              `${server.name}: ${cause instanceof Error ? cause.message : String(cause)}`,
          }).pipe(Effect.catch((failure) => Effect.succeed({ name: server.name, failure }))),
        ),
  )
  return {
    registered: outcomes.filter(({ failure }) => failure === undefined).map(({ name }) => name),
    failures: outcomes.flatMap(({ failure }) => (failure === undefined ? [] : [failure])),
  }
}
