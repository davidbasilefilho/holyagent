import { Effect, Schema, SchemaGetter } from "effect"

import { CouncilRole } from "../domain/council.ts"
import { RoleTask } from "../domain/route.ts"
import { CODEX_ROUTES } from "../pi/codex/routes.ts"
import { orchestrationOrder } from "../pi/domains.ts"
import { fastRoute } from "../pi/fast.ts"
import { MINIMAX_ROUTES } from "../pi/minimax/routes.ts"
import { OPENCODE_GO_ROUTES } from "../pi/opencode-go/routes.ts"
import { ZAI_ROUTES } from "../pi/zai/routes.ts"
import { EvidenceDataset } from "../routing/evidence.ts"
import { StateMode } from "../state/mode.ts"
import { CAPABILITIES, type CapabilityFeature } from "./capabilities.ts"
import { COUNCIL_INTEGRATIONS } from "./integrations.ts"
import { isMachineName, MACHINE_NAME } from "./machine-name.ts"
import { ReleaseChannel } from "./release-channel.ts"
import { DEFAULT_SYNC_INTERVAL, isSyncInterval, SYNC_INTERVAL_RULE } from "./sync-interval.ts"

/**
 * An optional key whose absence decodes to the default. The key stays optional on the encoded side,
 * so `Schema.toEncoded` of a schema built with it describes a config file that may leave the key
 * out, and the project and user files can be merged before the defaults fill the gaps.
 */
const defaulted = <S extends Schema.Top>(schema: S, value: S["Encoded"]) =>
  schema.pipe(Schema.withDecodingDefaultKey(Effect.succeed(value)))

/** The `vcs` section of `.holyagent/config.json`. */
export const VcsSettings = Schema.Struct({
  /** No longer used: commits always go through git. Accepted so an older config file still reads. */
  api: Schema.optionalKey(Schema.Boolean),
  /** Phrases of the message check that this project's domain uses legitimately. */
  allowWords: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * Where the project keeps its state (`branch`, `work` or `local`). Read only from the default
   * branch on `origin/HEAD`, under the clone's git config and the user's entry for the project (see
   * `resolveSettings`).
   */
  stateMode: Schema.optionalKey(StateMode),
  /** The name of the state branch, used only in `branch` mode; resolved like `stateMode`. */
  stateBranch: Schema.optionalKey(Schema.String),
})
/** The `vcs` section of `.holyagent/config.json`. */
export type VcsSettings = typeof VcsSettings.Type

/** The `intents` section of `.holyagent/config.json`. */
export const IntentSettings = Schema.Struct({
  /**
   * Whether `intent create` needs a ship timing (`--ship`: a release version, `future` or
   * `whenever`), and `status` marks the open Intents that lack one. Off by default: the ship timing
   * is optional unless a project turns this on.
   */
  requireShip: defaulted(Schema.Boolean, false),
})
/** The `intents` section of `.holyagent/config.json`. */
export type IntentSettings = typeof IntentSettings.Type

/** The `t3` section: what HolyAgent cannot read from T3 Code when it starts a specialist there. */
export const T3Settings = Schema.Struct({
  /**
   * What each plan costs a month, in one currency, by the name a dispatch gives its provider
   * (`claude`, `agy`). T3 Code reports a limit as a percentage, which says nothing of the plan's
   * size. Empty by default: every plan then counts as the same size. Once another plan has a price,
   * Claude Code is asked for its own when it has none here.
   */
  plans: defaulted(Schema.Record(Schema.String, Schema.Finite.check(Schema.isGreaterThan(0))), {}),
})
/** The `t3` section. */
export type T3Settings = typeof T3Settings.Type

/**
 * One member of the council: an integration whose models the root may use through that
 * integration's own harness, and the roles it may take (`delegate`, `review`, `opine`; absent means
 * all three, except for Pi, which takes `delegate` only when named, since Pi has no sandbox; a list
 * that is given is not empty and names each role once). It names no model: the model of a member is
 * what that integration has configured for the role.
 */
export const CouncilMember = Schema.Struct({
  integration: Schema.Literals(COUNCIL_INTEGRATIONS),
  roles: Schema.optionalKey(
    Schema.NonEmptyArray(CouncilRole).check(
      Schema.makeFilter((roles) =>
        new Set(roles).size === roles.length ? undefined : "a role is named once",
      ),
    ),
  ),
})
/** One configured council member. */
export type CouncilMember = typeof CouncilMember.Type

/**
 * The `council` section: the user's optional use of other integrations' models, each run in its own
 * harness, for work they delegate, reviews and opinions. Off until the user turns it on, and the
 * user's own config alone decides all of it (a repository has no control over the council; see
 * `USER_ONLY` in `load.ts`). With it on, only the members listed here that are enabled, logged in
 * and not the integration the root runs in take part.
 */
export const CouncilSettings = Schema.Struct({
  /**
   * Whether the council is on. Off by default: nothing that needs another subscription runs
   * unasked.
   */
  enable: defaulted(Schema.Boolean, false),
  /** The integrations that may take part and the roles each may take; one entry per integration. */
  members: defaulted(
    Schema.Array(CouncilMember).check(
      Schema.makeFilter((members) => {
        const repeated = members.find(
          (member, at) =>
            members.findIndex((other) => other.integration === member.integration) !== at,
        )
        return repeated === undefined
          ? undefined
          : `the council names ${repeated.integration} more than once`
      }),
    ),
    [],
  ),
})
/** The `council` section. */
export type CouncilSettings = typeof CouncilSettings.Type

/**
 * The model providers the `pi` section can select. `kimi-coding-global`, the default, is Pi's
 * built-in `kimi-coding` with `pi-provider-kimi-code` on top and `KIMI_CODE_REGION` set to
 * `global`. `openai-codex` is HolyAgent's Codex provider: Pi's built-in ChatGPT-subscription
 * provider of that name, with no package on top (see `pi/codex/`). `minimax`, `zai` and
 * `opencode-go` are Pi's built-in providers of those ids (MiniMax's Token Plan, the Z.ai Coding
 * Plan and OpenCode Go), each with its strong and flash models only.
 */
export const PiProvider = Schema.Literals([
  "kimi-coding-global",
  "openai-codex",
  "minimax",
  "zai",
  "opencode-go",
])
/** One model provider of the `pi` section. */
export type PiProvider = typeof PiProvider.Type

/** Enabled Pi model providers and the default for routes without their own provider. */
export interface PiProviderSelection {
  readonly providers: ReadonlyArray<PiProvider>
}

/** Reasoning levels that Pi's `--thinking` flag takes. */
export const Thinking = Schema.Literals(["off", "minimal", "low", "medium", "high", "xhigh", "max"])
/** One reasoning level. */
export type Thinking = typeof Thinking.Type

/**
 * A model id as the provider names it, such as `kimi-for-coding` or `kimi-coding/kimi-for-coding`:
 * a letter or digit first (so the id is never read as a flag), then letters, digits and `.`, `_`,
 * `-`, `:`, `/`, `@` and `+` (some providers' ids carry the last two), up to 128 characters. The id
 * reaches `--model`, the model's context and the user's terminal in notices, so a control
 * character, space or quote is refused when the config is decoded. It is also checked against the
 * user's catalog at launch.
 */
const ModelId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/))

/** The id of a route-table row: the root, or one of the specialists. */
export type RouteKey = "root" | RoleTask

/** The model and reasoning level of one route-table row. */
export interface RouteChoice {
  /**
   * Explicit provider for this role. With no override, selection uses the applicable routing
   * policy.
   */
  readonly provider?: PiProvider
  readonly model: string
  readonly thinking: Thinking
}

const KIMI_ROOT = "k3.1-pro"
const KIMI_SPECIALIST = "kimi-for-coding"

const kimi = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table, the Kimi table of `docs/pi/providers.md`: the root, the two visual and
 * the two writing specialists (research and artifact review) on `k3.1-pro`, the maintainer's pick
 * for writing; every other specialist on `kimi-for-coding`. Every row runs at high: neither Kimi
 * model has a medium level, Pi maps only high and max for them, and no route runs at low or above
 * `xhigh` (the maintainer's standing ceiling), so high is the only level a row can take.
 */
export const KIMI_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: kimi(KIMI_ROOT, "high"),
  // reads and reports the layout
  "Explorer.map": kimi(KIMI_SPECIALIST, "high"),
  // answers a narrow question from files
  "Explorer.lookup": kimi(KIMI_SPECIALIST, "high"),
  // follows one flow through the code
  "Explorer.trace": kimi(KIMI_SPECIALIST, "high"),
  // fetches one fact from documentation
  "Librarian.lookup": kimi(KIMI_SPECIALIST, "high"),
  // gathers and compares sources: writing goes to Kimi K3.1 Pro first
  "Librarian.research": kimi(KIMI_ROOT, "high"),
  // bounded edits with a known recipe
  "Worker.mechanical": kimi(KIMI_SPECIALIST, "high"),
  // writes the change that gets merged
  "Worker.implementation": kimi(KIMI_SPECIALIST, "high"),
  // spans several systems and contracts
  "Worker.integration": kimi(KIMI_SPECIALIST, "high"),
  // runs commands along a documented procedure
  "Worker.operations": kimi(KIMI_SPECIALIST, "high"),
  // runs the gates and reports their output
  "Worker.validation": kimi(KIMI_SPECIALIST, "high"),
  // root-cause work
  "Worker.debugging": kimi(KIMI_SPECIALIST, "high"),
  // the root makes the final visual pass
  "Worker.visual": kimi(KIMI_ROOT, "high"),
  // the root makes the final visual pass
  "Reviewer.visual": kimi(KIMI_ROOT, "high"),
  // finds defects in the change
  "Reviewer.code": kimi(KIMI_SPECIALIST, "high"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": kimi(KIMI_SPECIALIST, "high"),
  // checks records against evidence
  "Reviewer.audit": kimi(KIMI_SPECIALIST, "high"),
  // judges trust boundaries
  "Reviewer.security": kimi(KIMI_SPECIALIST, "high"),
  // judges instruction text against its requirements: writing goes to Kimi K3.1 Pro first
  "Reviewer.artifact": kimi(KIMI_ROOT, "high"),
}

/**
 * The default route table of each provider: what a config that sets no route resolves to, and the
 * rows a partial `pi.routes` keeps for the keys it leaves out.
 */
export const PROVIDER_ROUTES: Readonly<
  Record<PiProvider, Readonly<Record<RouteKey, RouteChoice>>>
> = {
  "kimi-coding-global": KIMI_ROUTES,
  "openai-codex": CODEX_ROUTES,
  minimax: MINIMAX_ROUTES,
  zai: ZAI_ROUTES,
  "opencode-go": OPENCODE_GO_ROUTES,
}

/** The provider's root default. The `fast` profile never changes it: it moves specialists only. */
export const defaultRootRoute = (provider: PiProvider) => PROVIDER_ROUTES[provider].root

/**
 * The provider's table row of a key under a cost profile: the table's row, or for `fast` the
 * specialist's cheaper row (see `fastRoute`). The root is the same under both profiles.
 */
export const profileRoute = (
  provider: PiProvider,
  key: RouteKey,
  profile: "normal" | "fast" | undefined,
): RouteChoice =>
  key === "root" || profile !== "fast"
    ? PROVIDER_ROUTES[provider][key]
    : fastRoute(provider, key, PROVIDER_ROUTES[provider][key])

/**
 * One route-table row as a config file writes it: either key may be left out, and the selected
 * provider's table fills it (see `PiSection`), since the default depends on `pi.provider`.
 */
const route = () =>
  defaulted(
    Schema.Struct({
      provider: Schema.optionalKey(PiProvider),
      model: Schema.optionalKey(ModelId),
      thinking: Schema.optionalKey(Thinking),
    }),
    {},
  )

/**
 * One schema per route-table row, made from the keys of {@link KIMI_ROUTES}, so the list of rows
 * exists once. The cast only restores the per-key shape that `Object.fromEntries` widens.
 */
const ROUTE_FIELDS = Object.fromEntries(Object.keys(KIMI_ROUTES).map((key) => [key, route()])) as {
  readonly [Key in RouteKey]: ReturnType<typeof route>
}

/**
 * How a session reaches the web: `provider` permits installed native tools, `pi-web-kit` explicitly
 * loads the fallback package, and `false` has no web tools (a 0.4.5 config file spells that
 * `"off"`, which still reads as `false`, see `withLegacyWords` in `load.ts`). No mode enables a
 * provider's tools.
 */
export const WebMode = Schema.Literals(["provider", "pi-web-kit", false])
/** One web mode. */
export type WebMode = typeof WebMode.Type

/** How the `codemode` tool presents other tools: next to them (`on`) or instead of them (`only`). */
export const CodemodeMode = Schema.Literals(["on", "only"])
/** One codemode mode. */
export type CodemodeMode = typeof CodemodeMode.Type

/** Where setup writes the T3 Code settings: for every project, or as overrides of this one. */
export const T3Scope = Schema.Literals(["global", "project"])
/** One T3 settings scope. */
export type T3Scope = typeof T3Scope.Type

const Enabled = Schema.Boolean

/**
 * The policy text of the Codex provider's auto-review (`pi.autoReview`), as Codex's `[auto_review]`
 * table has it: `policy` replaces the default policy, `extraPolicy` is added after whichever policy
 * stands. Both are markdown the reviewer reads; a blank value counts as absent. Only the user-level
 * config sets them: auto-review is a security control, so a project file's value is ignored.
 */
const AutoReviewPolicy = Schema.Struct({
  policy: Schema.optionalKey(Schema.String),
  extraPolicy: Schema.optionalKey(Schema.String),
})

const capabilitySwitch = (on: boolean) => defaulted(Enabled, on)

/**
 * The switch of each optional capability in `pi.features`, each with the default its registry entry
 * names (see `CAPABILITIES`): a capability added there is a key here.
 */
const CAPABILITY_FIELDS = Object.fromEntries(
  CAPABILITIES.map((capability) => [capability.feature, capabilitySwitch(capability.defaultOn)]),
) as { readonly [F in CapabilityFeature]: ReturnType<typeof capabilitySwitch> }

/**
 * The telemetry settings shared by every integration: whether runs are recorded and whether the
 * recorded runs are synced in the background. Only the user-level file decides them (a repository
 * must not switch recording or syncing on), see `USER_ONLY` in `load.ts`.
 */
export const TelemetrySettings = Schema.Struct({
  /** Record runs in the local telemetry repository. */
  enable: defaulted(Enabled, true),
  /** Sync the recorded runs in the background. Off until the user opts in. */
  autosync: defaulted(Enabled, false),
  /**
   * Minutes between background syncs: the period of the machine's scheduled job and of the cloud
   * loop. Only a number the scheduler can repeat evenly on every platform is accepted (see
   * `syncCron`). It is a property of the machine, so no integration overrides it.
   */
  syncInterval: defaulted(
    Schema.Int.check(
      Schema.isBetween({ minimum: 1, maximum: 1440 }),
      Schema.makeFilter((minutes: number) =>
        isSyncInterval(minutes) ? undefined : `must be ${SYNC_INTERVAL_RULE}`,
      ),
    ),
    DEFAULT_SYNC_INTERVAL,
  ),
  /**
   * A readable name for this machine in the shared telemetry repository; unset, the machine is
   * known by its short random id. It is a property of the machine, so no integration overrides it.
   */
  machineName: Schema.optionalKey(
    Schema.String.check(
      Schema.isPattern(MACHINE_NAME),
      Schema.makeFilter((name: string) =>
        isMachineName(name) ? undefined : "a machine name must not look like a credential",
      ),
    ),
  ),
})
/** The shared telemetry settings. */
export type TelemetrySettings = typeof TelemetrySettings.Type

/**
 * One integration's own value of a shared telemetry setting. A key left out inherits the shared
 * `telemetry` value; one that is set wins for that integration.
 */
const TelemetryOverride = Schema.Struct({
  enable: Schema.optionalKey(Enabled),
  autosync: Schema.optionalKey(Enabled),
})

/**
 * The shared settings an integration may override in its own section (`claude.telemetry.enable`
 * over `telemetry.enable`). The overrides sit under `telemetry` in each integration's section, so
 * the key an override has is the shared key with the integration's name in front.
 */
const INTEGRATION_OVERRIDES = { telemetry: Schema.optionalKey(TelemetryOverride) }

const PI_FIELDS = {
  enable: defaulted(Enabled, true),
  provider: defaulted(PiProvider, "kimi-coding-global"),
  providers: Schema.optionalKey(Schema.NonEmptyArray(PiProvider)),
  profile: Schema.optionalKey(Schema.Literals(["normal", "fast"])),
  routes: defaulted(Schema.Struct(ROUTE_FIELDS), {}),
  features: defaulted(
    Schema.Struct({
      web: defaulted(WebMode, "provider"),
      ...CAPABILITY_FIELDS,
    }),
    {},
  ),
  codemode: defaulted(
    Schema.Struct({
      mode: defaulted(CodemodeMode, "only"),
      maxWorkers: defaulted(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 16 })), 4),
    }),
    {},
  ),
  t3: defaulted(
    Schema.Struct({
      scope: defaulted(T3Scope, "global"),
      worktrees: defaulted(Enabled, true),
      deviceAccess: defaulted(Enabled, true),
    }),
    {},
  ),
  autoReview: defaulted(AutoReviewPolicy, {}),
  ...INTEGRATION_OVERRIDES,
}

/** The `pi` section as a file writes it: route rows may still lack a model or a thinking level. */
const PiAsWritten = Schema.Struct(PI_FIELDS)

/** The `pi` section with every route row complete, which is what the program reads. */
const PiResolved = Schema.toType(
  Schema.Struct({
    ...PI_FIELDS,
    routes: Schema.Struct(
      Object.fromEntries(
        Object.keys(KIMI_ROUTES).map((key) => [
          key,
          Schema.Struct({
            provider: Schema.optionalKey(PiProvider),
            model: Schema.String,
            thinking: Thinking,
          }),
        ]),
      ) as {
        readonly [Key in RouteKey]: Schema.Struct<{
          provider: Schema.optionalKey<typeof PiProvider>
          model: Schema.String
          thinking: typeof Thinking
        }>
      },
    ),
  }),
)

/**
 * Fills each route row's missing model and thinking level from the default table of the selected
 * provider, so a file that selects `openai-codex` and sets no route gets the Codex rows, and one
 * that overrides a single key keeps the provider's value for the other.
 */
const withProviderRoutes = (pi: typeof PiAsWritten.Type): typeof PiResolved.Encoded => {
  const defaults = PROVIDER_ROUTES[pi.provider]
  const routes = Object.fromEntries(
    (Object.keys(defaults) as Array<RouteKey>).map((key) => [
      key,
      (() => {
        const override = pi.routes[key]
        const provider =
          override.provider ??
          (pi.providers === undefined
            ? pi.provider
            : (orchestrationOrder(pi.providers)[0] ?? pi.provider))
        const baseline = profileRoute(provider, key, pi.profile)
        return {
          ...(override.provider === undefined ? {} : { provider: override.provider }),
          model: override.model ?? baseline.model,
          thinking: override.thinking ?? baseline.thinking,
        }
      })(),
    ]),
  ) as typeof PiResolved.Encoded.routes
  return { ...pi, routes }
}

/** The `pi` section: read only by the Pi integration. */
const PiSection = defaulted(
  PiAsWritten.pipe(
    Schema.decodeTo(PiResolved, {
      decode: SchemaGetter.transform(withProviderRoutes),
      encode: SchemaGetter.transform((pi) => pi),
    }),
  ),
  {},
)

/** A declared candidate is a configured allowlist entry, not a live entitlement check. */
const DeclaredCandidate = Schema.Struct({
  role: RoleTask,
  harness: Schema.Literals(["pi", "claude"]),
  provider: Schema.Literals([...PiProvider.literals, "anthropic"]),
  model: ModelId,
  effort: Thinking,
  plan: Schema.String,
  tier: Schema.Literals(["normal", "fast"]),
  availability: Schema.Literals(["yes", "no", "unknown"]),
  capabilities: Schema.Record(Schema.String, Schema.Literals(["yes", "no", "unknown"])),
  requiredCapabilities: Schema.Array(Schema.String),
  identityStable: Schema.Boolean,
})

/** The exact benchmark and required model capabilities for one role and harness. */
const RoutingBenchmark = Schema.Struct({
  role: RoleTask,
  harness: Schema.Literals(["pi", "claude"]),
  benchmark: Schema.String,
  benchmarkVersion: Schema.String,
  benchmarkHarness: Schema.String,
  qualityUnit: Schema.String,
  requiredCapabilities: Schema.Array(Schema.String),
})

/** Versioned routing evidence and declared candidate allowlist. */
export const RoutingSettings = Schema.Struct({
  version: Schema.Literal(1),
  evidence: EvidenceDataset,
  candidates: Schema.Array(DeclaredCandidate),
  benchmarks: Schema.Array(RoutingBenchmark),
  maxAgeDays: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 365 })),
})
/** One configured routing dataset. */
export type RoutingSettings = typeof RoutingSettings.Type

/**
 * The `claude` section: read only by the Claude plugin. It holds the integration's switch, `enable`
 * (on until the user turns it off; only the user's config decides it, see `USER_ONLY` in
 * `load.ts`), and its overrides of shared settings.
 */
const ClaudeSection = defaulted(
  Schema.Struct({ enable: defaulted(Enabled, true), ...INTEGRATION_OVERRIDES }),
  {},
)

/**
 * The `codex` section: read only by the Codex integration. Like Claude's it holds the integration's
 * switch, `enable`, and its overrides of shared settings, so a Codex run is recorded under its own
 * harness and reads its own telemetry settings.
 */
const CodexSection = defaulted(
  Schema.Struct({ enable: defaulted(Enabled, true), ...INTEGRATION_OVERRIDES }),
  {},
)

/**
 * The `agy` section: read only by the Antigravity CLI integration. It holds the integration's
 * switch, `enable`, alone: telemetry is the one shared setting an integration overrides, and a run
 * under `agy` is not recorded.
 */
const AgySection = defaulted(Schema.Struct({ enable: defaulted(Enabled, true) }), {})

/**
 * The HolyAgent config as the program uses it: every setting present, from the file or from its
 * default. Decode a merged config file with it. Settings common to every integration sit outside
 * the `pi`, `claude`, `codex` and `agy` sections, and each of those sections but `agy` may override
 * them.
 */
export const Config = Schema.Struct({
  releaseChannel: Schema.optionalKey(ReleaseChannel),
  vcs: defaulted(VcsSettings, {}),
  intents: defaulted(IntentSettings, {}),
  council: defaulted(CouncilSettings, {}),
  t3: defaulted(T3Settings, {}),
  telemetry: defaulted(TelemetrySettings, {}),
  pi: PiSection,
  claude: ClaudeSection,
  codex: CodexSection,
  agy: AgySection,
  routing: Schema.optionalKey(RoutingSettings),
})
/** The HolyAgent config with every default filled in. */
export type Config = typeof Config.Type

/**
 * The shape of one `config.json`, the user's or the project's: the same keys as {@link Config}, each
 * optional. Decode a file with it before merging, so a setting the file leaves out never overrides
 * the other file's value with a default.
 */
export const ConfigFile = Schema.toEncoded(Config)
/** One `config.json` as decoded, before the merge and the defaults. */
export type ConfigFile = typeof ConfigFile.Type

/**
 * The config every setting of which is at its default: what a missing file means. It is an Effect
 * so that building it at import cannot throw; it succeeds for every build of the schema.
 */
export const defaultConfig = Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })({})
