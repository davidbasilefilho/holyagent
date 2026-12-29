import { type PiPackageName, piPackageSource } from "../config/pi-packages.ts"
import type {
  Config,
  ConfigFile,
  PiProvider,
  RouteChoice,
  RouteKey,
  Thinking,
} from "../config/schema.ts"
import { defaultRootRoute, profileRoute } from "../config/schema.ts"
import type { RoleTask } from "../domain/route.ts"
type PiFamily = "kimi-k3.1" | "gpt-6" | "minimax-m4" | "glm-5.4"
import { APPLY_PATCH_TOOL } from "./codex/names.ts"
import { CODEX_PROVIDER_ID, screenRoute } from "./codex/routes.ts"
import { orchestrationOrder } from "./domains.ts"
import { MINIMAX_PROVIDER_ID } from "./minimax/routes.ts"
import { OPENCODE_GO_PROVIDER_ID } from "./opencode-go/routes.ts"
import { ZAI_PROVIDER_ID } from "./zai/routes.ts"

/** What the integration knows about one model provider: the only place a provider is named. */
export interface ProviderProfile {
  /** The provider id in Pi's catalog, the `<provider>` of `--model <provider>/<id>`. */
  readonly id: string
  /**
   * The Pi package that supplies the provider; selecting the provider loads it, at its pin. Absent
   * for a provider Pi ships itself (Codex), which loads no package.
   */
  readonly package?: PiPackageName
  /**
   * The default instruction family when the provider has no model-specific family (a folder of
   * `instructions/`).
   */
  readonly family: PiFamily
  /**
   * The tools a specialist with the Write capability has beyond Pi's `write`, `edit` and `bash`
   * (Codex's `apply_patch`); the root, which writes no files, never has them.
   */
  readonly writeTools: ReadonlyArray<string>
  /** The variables the launcher sets on every Pi process, so the provider reaches its region. */
  readonly env: Readonly<Record<string, string>>
  /** What the user does to make the provider ready when Pi reports it has no credentials. */
  readonly loginFix: string
  /**
   * The web tools the provider extension offers, in Pi's tool names (empty when it offers none).
   * While it offers some, the `provider` web mode uses them and `pi-web-kit` is not loaded.
   */
  readonly webTools: ReadonlyArray<string>
  /**
   * The provider extension's own settings file, where those web tools are switched on (they are off
   * until a setting enables them), as a path under the user's home. Absent with no web tools.
   */
  readonly toolsFile?: string
  /**
   * How an Assignment that carries the screen capability is routed, from the route-table row of its
   * role (Codex: GPT-6.3 Astra at medium or above). Absent when the row stands, as under Kimi.
   */
  readonly screenRoute?: (row: RouteChoice) => RouteChoice
}

/**
 * The provider profiles, one per value of `pi.provider`. Kimi for Coding (global) is Pi's built-in
 * `kimi-coding` provider with `pi-provider-kimi-code` on top, at the exact release
 * `pi-packages.json` pins, and `KIMI_CODE_REGION=global`, which sends requests to Moonshot's
 * overseas host. Codex is Pi's built-in `openai-codex` provider (ChatGPT sign-in) with nothing on
 * top: it needs no package, its models are in Pi's catalog, and what HolyAgent adds (`apply_patch`,
 * `context_management`, Luna Reserve) is the extension's `pi/codex` module. The GPT-6 instruction
 * family is the fallback for Codex, and its web tools come from `pi-web-kit`, since the provider
 * has none. MiniMax, Z.ai and OpenCode Go are Pi's built-in `minimax`, `zai` and `opencode-go`
 * providers: they need no package and sign in with `/login` or their key variable. MiniMax uses the
 * `minimax-m4` instruction family and Z.ai the `glm-5.4` one; OpenCode Go has no family of its own,
 * since the family follows the active model there (`minimax-*` and `glm-*`, see the Pi
 * integration's `hostedFamily`), so its field is the default Kimi family. Their official MCP
 * servers are the provider-scoped capabilities `minimax-mcp` and `zai-mcp` (see
 * `capabilities.ts`).
 */
export const PROVIDERS: Readonly<Record<PiProvider, ProviderProfile>> = {
  "kimi-coding-global": {
    id: "kimi-coding",
    package: "pi-provider-kimi-code",
    family: "kimi-k3.1",
    writeTools: [],
    env: { KIMI_CODE_REGION: "global" },
    loginFix: "Run /login kimi-coding in Pi, or set KIMI_API_KEY",
    webTools: ["moonshot_search", "moonshot_fetch"],
    toolsFile: "~/.pi/providers/kimi-coding/config.json",
  },
  "openai-codex": {
    id: CODEX_PROVIDER_ID,
    family: "gpt-6",
    writeTools: [APPLY_PATCH_TOOL],
    env: {},
    loginFix: "Run /login openai-codex in Pi and sign in with the ChatGPT account that has Codex",
    webTools: [],
    screenRoute,
  },
  minimax: {
    id: MINIMAX_PROVIDER_ID,
    family: "minimax-m4",
    writeTools: [],
    env: {},
    loginFix: "Run /login minimax in Pi, or set MINIMAX_API_KEY to the Token Plan key (sk-cp-...)",
    webTools: [],
  },
  zai: {
    id: ZAI_PROVIDER_ID,
    family: "glm-5.4",
    writeTools: [],
    env: {},
    loginFix: "Run /login zai in Pi, or set ZAI_API_KEY to the Coding Plan key",
    webTools: [],
  },
  "opencode-go": {
    id: OPENCODE_GO_PROVIDER_ID,
    family: "kimi-k3.1",
    writeTools: [],
    env: {},
    loginFix: "Run /login opencode-go in Pi, or set OPENCODE_API_KEY",
    webTools: [],
  },
}

/** The model one route-table row resolves to, in the terms Pi takes. */
export interface ModelRoute {
  /** The route-table row. */
  readonly key: RouteKey
  /** The provider id in Pi's catalog. */
  readonly provider: string
  /** The model id as the provider names it. */
  readonly model: string
  /** The reasoning level Pi sets for the session. */
  readonly thinking: Thinking
  /** The value of Pi's `--model` flag: `<provider>/<id>:<thinking>`. */
  readonly spec: string
}

/**
 * The provider of the root and of every row that names none: the first of the routing order when
 * `pi.providers` is set (the orchestration order of `domains.ts`, which names Codex first, then
 * MiniMax, Kimi, Z.ai and OpenCode Go), else the legacy `pi.provider`.
 */
export const primaryProvider = (config: Config): PiProvider =>
  config.pi.providers === undefined
    ? config.pi.provider
    : (orchestrationOrder(config.pi.providers)[0] ?? config.pi.provider)

/** The profile of the provider that the config selects: the root's. */
export const providerProfile = (config: Config): ProviderProfile =>
  PROVIDERS[config.pi.routes.root.provider ?? primaryProvider(config)]

/**
 * Turns a route-table row into the Pi model and thinking level to launch, with the provider the
 * config selects. The provider takes the route table's reasoning levels as they are. With `screen`
 * (an Assignment that carries the screen capability) the provider's `screenRoute` decides: Codex
 * moves it to GPT-6.3 Astra at medium or above, and a provider without one keeps the row.
 */
export const routeModel = (
  config: Config,
  key: RouteKey,
  options: { readonly screen?: boolean } = {},
): ModelRoute => {
  const row = config.pi.routes[key]
  return resolvedRoute(key, row.provider ?? primaryProvider(config), row, options.screen === true)
}

/**
 * Model policy for one enabled provider without borrowing another provider's defaults. The
 * `profile` picks the table row (`fast` moves specialists to cheaper rows, never the root).
 */
export const enabledProviderRoute = (
  key: RouteKey,
  provider: PiProvider,
  override: Partial<RouteChoice> | undefined,
  screen: boolean,
  profile?: "normal" | "fast",
): ModelRoute => {
  const baseline = profileRoute(provider, key, profile)
  return resolvedRoute(
    key,
    provider,
    { model: override?.model ?? baseline.model, thinking: override?.thinking ?? baseline.thinking },
    screen,
  )
}

const resolvedRoute = (
  key: RouteKey,
  provider: PiProvider,
  row: RouteChoice,
  screen: boolean,
): ModelRoute => {
  const profile = PROVIDERS[provider]
  const { model, thinking } =
    screen && profile.screenRoute !== undefined ? profile.screenRoute(row) : row
  return {
    key,
    provider: profile.id,
    model,
    thinking,
    spec: `${profile.id}/${model}:${thinking}`,
  }
}

/**
 * The two Pi settings keys that undo keeps or removes as a pair: a model id means something only
 * beside its provider, so a route's model next to a provider chosen by hand (or the reverse) could
 * name a model that provider lacks.
 */
export const ROOT_MODEL_PAIR: ReadonlyArray<string> = ["defaultProvider", "defaultModel"]

/**
 * The root's initial Pi settings. If its configured provider is disabled, use the enabled
 * provider's own root defaults for this profile. This is a startup choice only.
 */
export const rootModelSettings = (config: Config) => {
  const configured = routeModel(config, "root")
  const enabled = enabledPiProviders(config)
  const [fallback] = enabled
  if (fallback === undefined) return undefined
  const {
    provider,
    model: id,
    thinking,
  } = enabled.some((candidate) => PROVIDERS[candidate].id === configured.provider)
    ? configured
    : resolvedRoute("root", fallback, defaultRootRoute(fallback), false)
  const prefix = `${provider}/`
  const model = id.startsWith(prefix) && id.length > prefix.length ? id.slice(prefix.length) : id
  return { defaultProvider: provider, defaultModel: model, defaultThinkingLevel: thinking } as const
}

/** The native Pi startup setting keys, seeded as a single selection. */
export const ROOT_MODEL_KEYS: ReadonlyArray<string> = [...ROOT_MODEL_PAIR, "defaultThinkingLevel"]

/**
 * The model of a route as `@tintinweb/pi-subagents` takes it per call (the `model` of its `Agent`
 * tool and of `agent()`): `<provider>/<id>`, which it matches exactly, without the `:<thinking>`
 * suffix of `--model`. The thinking level goes in the call's `thinking` (`effort` in `agent()`).
 */
export const subagentModel = ({ provider, model }: ModelRoute): string => `${provider}/${model}`

/**
 * Resolves one Pi role route under an explicit cost profile (`normal` or `fast`), applying the
 * role's written override and screen rule on a single provider.
 */
export const profiledRoute = (
  config: Config,
  written: ConfigFile,
  key: RoleTask,
  screen: boolean,
  profile: "normal" | "fast",
):
  | { readonly ok: true; readonly route: ModelRoute }
  | { readonly ok: false; readonly error: string } => {
  const override = written.pi?.routes?.[key]
  if (override?.provider !== undefined && !enabledPiProviders(config).includes(override.provider))
    return {
      ok: false,
      error: "The explicit Pi route uses a disabled provider; enable it or change the route.",
    }
  const provider = override?.provider ?? primaryProvider(config)
  const route = enabledProviderRoute(key, provider, override, screen, profile)
  if (
    screen &&
    ((override?.model !== undefined && override.model !== route.model) ||
      (override?.thinking !== undefined && override.thinking !== route.thinking))
  )
    return {
      ok: false,
      error:
        "The explicit Pi route conflicts with the screen model or minimum thinking; choose a screen-compatible route.",
    }
  return { ok: true, route }
}

/** Every row of the route table, the root first, resolved with {@link routeModel}. */
export const routedModels = (config: Config): ReadonlyArray<ModelRoute> =>
  (Object.keys(config.pi.routes) as Array<RouteKey>).map((key) => routeModel(config, key))

/**
 * The Pi model providers available from setup selections, the default and explicit role routes, in
 * routing order: with `pi.providers` set, the written order adjusted by the provider preference
 * (the first is the root's provider), else the legacy `pi.provider` and the providers of explicit
 * role routes.
 */
export const enabledPiProviders = (config: Config): ReadonlyArray<PiProvider> =>
  config.pi.providers === undefined
    ? [
        ...new Set([
          config.pi.provider,
          ...Object.values(config.pi.routes).flatMap(({ provider }) =>
            provider === undefined ? [] : [provider],
          ),
        ]),
      ]
    : orchestrationOrder(config.pi.providers)

/** The variables the launcher sets on a Pi process for the configured providers. */
export const providerEnv = (config: Config): Readonly<Record<string, string>> =>
  Object.fromEntries(
    enabledPiProviders(config).flatMap((provider) => Object.entries(PROVIDERS[provider].env)),
  )

/**
 * The Pi package source of the selected provider's extension, with its pinned release, or
 * `undefined` for a provider that loads no package (Codex).
 */
export const providerSource = (config: Config): string | undefined => {
  const { package: name } = providerProfile(config)
  return name === undefined ? undefined : piPackageSource(name)
}

/** Where a session's web tools come from, as `pi.features.web` and the provider decide. */
export type WebChoice =
  | { readonly source: "provider"; readonly tools: ReadonlyArray<string> }
  | { readonly source: "pi-web-kit"; readonly tools: ReadonlyArray<string> }
  | { readonly source: "off"; readonly tools: readonly [] }

/** The tools `pi-web-kit` adds: search and page fetch. */
export const WEB_KIT_TOOLS: ReadonlyArray<string> = ["web_search", "web_fetch"]

/**
 * Lists possible web tools without asserting that any tool is installed, active or authorized.
 * Provider mode names the known Kimi tools regardless of the model provider; the explicit kit mode
 * also names its own tools. The host gates calls using the session's actual active tools.
 */
export const webChoice = (
  _profile: ProviderProfile,
  mode: Config["pi"]["features"]["web"],
): WebChoice =>
  mode === false
    ? { source: "off", tools: [] }
    : mode === "provider"
      ? { source: "provider", tools: PROVIDERS["kimi-coding-global"].webTools }
      : {
          source: "pi-web-kit",
          tools: [...PROVIDERS["kimi-coding-global"].webTools, ...WEB_KIT_TOOLS],
        }

/** Observed host exposure is distinct from an account's unknown service entitlement. */
export const nativeSearchInventory = (
  registered: ReadonlyArray<string>,
  active: ReadonlyArray<string>,
): { readonly state: "exposed" | "disabled" | "unknown"; readonly reason: string } =>
  !registered.includes("moonshot_search")
    ? {
        state: "unknown",
        reason: "Kimi search is not exposed; installation or enablement is unknown",
      }
    : !active.includes("moonshot_search")
      ? { state: "disabled", reason: "Kimi search is registered but inactive" }
      : {
          state: "exposed",
          reason:
            "Kimi search is active; OAuth and account entitlement are checked by the tool on use",
        }
